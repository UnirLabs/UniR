import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';

import { KeeperPublicDeployment } from '@/api/keeper/keeper-public-deployment';
import {
  decodeInvestorEvent,
  eventInvestor,
} from '@/api/portfolio/position-summary';
import { KeeperEventType, VaultEvent } from '@/background/keeper/keeper.entity';
import { NavSnapshot } from '@/background/nav-history/nav-snapshot.entity';
import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { paginate } from '@/utils/offset-pagination';

import {
  NavChangeResDto,
  NavHistoryResDto,
  NavPointResDto,
  NavStatsResDto,
} from './dto/nav-history.res.dto';
import { VaultActivityResDto } from './dto/vault-activity.res.dto';
import { VaultActivityQueryDto } from './dto/vault-query.dto';
import {
  annualizedBps,
  apyWindowDays,
  bucketSeconds,
  DAY_MS,
  navChange,
  NavRange,
  RANGE_WINDOW_MS,
  type NavPoint,
} from './nav-history';

export const ACTIVITY_EVENT_TYPES = [
  KeeperEventType.DEPOSIT,
  KeeperEventType.REDEEM,
  KeeperEventType.REDEEM_IN_KIND,
] as const;

type RawPoint = { t: Date | string; nav: string; tv: string | null };

const POINTS_SQL = `
  SELECT DISTINCT ON (floor(extract(epoch FROM s.sampled_at) / $3))
    s.sampled_at AS t, s.nav_per_share::text AS nav, s.total_value::text AS tv
  FROM nav_snapshot s
  WHERE s.vault = $1 AND ($2::timestamptz IS NULL OR s.sampled_at >= $2::timestamptz)
  ORDER BY floor(extract(epoch FROM s.sampled_at) / $3), s.sampled_at DESC`;
const RAW_POINTS_SQL = `
  SELECT s.sampled_at AS t, s.nav_per_share::text AS nav, s.total_value::text AS tv
  FROM nav_snapshot s
  WHERE s.vault = $1 AND ($2::timestamptz IS NULL OR s.sampled_at >= $2::timestamptz)
  ORDER BY s.sampled_at ASC`;
/** Uses the IDX_vault_event_investor_ledger JSON-path index from the portfolio API. */
const DEPOSITORS_SQL = `
  SELECT COUNT(*)::int AS count FROM (
    SELECT e.payload->'topics'->>1 AS investor,
      SUM(CASE WHEN e.type = 1 THEN (e.payload->'data'->>'shares')::numeric
               ELSE -(e.payload->'data'->>'shares')::numeric END) AS net
    FROM vault_event e
    WHERE e.vault = $1 AND e.type IN (1, 2, 3)
      AND e.payload->'data'->>'shares' ~ '^[0-9]+$'
    GROUP BY 1
  ) holders
  WHERE holders.investor IS NOT NULL AND holders.net > 0`;

function decimal(value: unknown): bigint {
  if (typeof value !== 'string' || !/^\d+$/.test(value))
    throw new Error('Invalid NAV snapshot amount.');
  return BigInt(value);
}
function toPoint(row: RawPoint): NavPoint {
  const t = row.t instanceof Date ? row.t : new Date(row.t);
  if (Number.isNaN(t.getTime())) throw new Error('Invalid NAV snapshot time.');
  return {
    t,
    navPerShare: decimal(row.nav),
    totalValue: row.tv === null ? null : decimal(row.tv),
  };
}
function snapshotPoint(row: NavSnapshot): NavPoint {
  return toPoint({
    t: row.sampledAt,
    nav: row.navPerShare,
    tv: row.totalValue,
  });
}

@Injectable()
export class VaultService {
  constructor(
    @InjectRepository(NavSnapshot)
    private readonly snapshots: Repository<NavSnapshot>,
    @InjectRepository(VaultEvent)
    private readonly events: Repository<VaultEvent>,
    private readonly deployment: KeeperPublicDeployment,
  ) {}

  async navHistory(
    range: NavRange = NavRange.ONE_MONTH,
    now: Date = new Date(),
  ): Promise<NavHistoryResDto> {
    const manifest = this.manifest();
    const vault = manifest.contracts.vault;
    const { points, latest, apy, depositors } = await this.read(async () => {
      const select = { sampledAt: true, navPerShare: true, totalValue: true };
      const [first, last, holders] = await Promise.all([
        this.snapshots.findOne({
          where: { vault },
          select,
          order: { sampledAt: 'ASC' },
        }),
        this.snapshots.findOne({
          where: { vault },
          select,
          order: { sampledAt: 'DESC' },
        }),
        this.events.query(DEPOSITORS_SQL, [vault]) as Promise<
          { count: number | string }[]
        >,
      ]);
      const count = Number(holders[0]?.count ?? 0);
      if (!Number.isSafeInteger(count) || count < 0)
        throw new Error('Invalid depositor count.');
      if (!first || !last)
        return { points: [], latest: null, apy: null, depositors: count };

      const windowMs = RANGE_WINDOW_MS[range];
      const from =
        windowMs === null ? null : new Date(now.getTime() - windowMs);
      const spanStart = from ?? first.sampledAt;
      const bucket = bucketSeconds(range, now.getTime() - spanStart.getTime());
      const rows = (await (bucket > 0
        ? this.snapshots.query(POINTS_SQL, [vault, from, bucket])
        : this.snapshots.query(RAW_POINTS_SQL, [vault, from]))) as RawPoint[];
      const series = rows
        .map(toPoint)
        .sort((a, b) => a.t.getTime() - b.t.getTime());

      const latestPoint = snapshotPoint(last);
      const days = apyWindowDays(first.sampledAt, last.sampledAt);
      let apyResult: { bps: number | null; days: number } | null = null;
      if (days !== null) {
        const base = await this.snapshots.findOne({
          where: {
            vault,
            sampledAt: LessThanOrEqual(
              new Date(last.sampledAt.getTime() - days * DAY_MS),
            ),
          },
          select,
          order: { sampledAt: 'DESC' },
        });
        apyResult = {
          days,
          bps: base
            ? annualizedBps(
                latestPoint.navPerShare,
                snapshotPoint(base).navPerShare,
                days,
              )
            : null,
        };
      }
      return {
        points: series,
        latest: latestPoint,
        apy: apyResult,
        depositors: count,
      };
    });

    return Object.assign(new NavHistoryResDto(), {
      vault,
      range,
      launchAt: new Date(manifest.createdAt),
      points: points.map(NavPointResDto.from),
      stats: Object.assign(new NavStatsResDto(), {
        change: Object.assign(new NavChangeResDto(), navChange(points)),
        apyBps: apy?.bps ?? null,
        apyWindowDays: apy && apy.bps !== null ? apy.days : null,
        depositors,
        latest: latest ? NavPointResDto.from(latest) : null,
      }),
    });
  }

  async activity(
    query: VaultActivityQueryDto,
  ): Promise<OffsetPaginatedDto<VaultActivityResDto>> {
    const vault = this.manifest().contracts.vault;
    return this.read(async () => {
      const builder = this.events
        .createQueryBuilder('event')
        .select([
          'event.eventId',
          'event.type',
          'event.txHash',
          'event.ledger',
          'event.payload',
          'event.createdAt',
        ])
        .where('event.vault = :vault', { vault })
        .andWhere('event.type IN (:...types)', {
          types: query.type !== undefined ? [query.type] : ACTIVITY_EVENT_TYPES,
        })
        .orderBy('event.ledger', 'DESC')
        .addOrderBy('event.eventId', 'DESC');
      const [rows, pagination] = await paginate(builder, query, {
        skipCount: false,
        takeAll: false,
      });
      const data = rows.map((row) => {
        const item = decodeInvestorEvent(row);
        if (!item) throw new Error('Unexpected vault event type.');
        return VaultActivityResDto.from(item, eventInvestor(row.payload));
      });
      return new OffsetPaginatedDto(data, pagination);
    });
  }

  private manifest() {
    const { manifest } = this.deployment.read();
    if (!manifest)
      throw new ServiceUnavailableException('Vault read model unavailable.');
    return manifest;
  }

  private async read<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch {
      throw new ServiceUnavailableException(
        'Vault read model is temporarily unavailable.',
      );
    }
  }
}
