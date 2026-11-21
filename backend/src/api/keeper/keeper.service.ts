import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type FindOptionsSelect } from 'typeorm';

import {
  KeeperCursor,
  KeeperEventType,
  SwapIntent,
  SwapStatus,
  VaultEvent,
} from '@/background/keeper/keeper.entity';
import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { Order } from '@/constants/app.constant';
import { paginate } from '@/utils/offset-pagination';

import { KeeperIntentResDto } from './dto/keeper-intent.res.dto';
import { KeeperIntentsQueryDto } from './dto/keeper-query.dto';
import {
  KeeperCursorResDto,
  KeeperDeploymentResDto,
  KeeperEventResDto,
  KeeperReadiness,
  KeeperStatusCountDto,
  KeeperStatusResDto,
} from './dto/keeper-status.res.dto';
import { KeeperPublicDeployment } from './keeper-public-deployment';

const intentColumns = [
  'intentId',
  'vault',
  'triggerEvent',
  'side',
  'legIndex',
  'tokenIn',
  'tokenOut',
  'amountIn',
  'minOut',
  'status',
  'txHash',
  'validUntil',
  'amountOut',
  'createdAt',
  'updatedAt',
] as const;
const intentSelect = Object.fromEntries(
  intentColumns.map((key) => [key, true]),
) as FindOptionsSelect<SwapIntent>;
const statuses = [
  SwapStatus.PLANNED,
  SwapStatus.SUBMITTED,
  SwapStatus.CONFIRMED,
  SwapStatus.FAILED,
  SwapStatus.EXPIRED,
  SwapStatus.CANCELLED,
];

@Injectable()
export class KeeperService {
  constructor(
    @InjectRepository(SwapIntent)
    private readonly intents: Repository<SwapIntent>,
    @InjectRepository(KeeperCursor)
    private readonly cursors: Repository<KeeperCursor>,
    @InjectRepository(VaultEvent)
    private readonly events: Repository<VaultEvent>,
    private readonly deployment: KeeperPublicDeployment,
  ) {}

  async findMany(
    query: KeeperIntentsQueryDto,
  ): Promise<OffsetPaginatedDto<KeeperIntentResDto>> {
    return this.read(async () => {
      const builder = this.intents
        .createQueryBuilder('intent')
        .select(intentColumns.map((key) => `intent.${key}`))
        .orderBy('intent.createdAt', query.order ?? Order.ASC)
        .addOrderBy('intent.intentId', query.order ?? Order.ASC);
      if (query.status !== undefined)
        builder.andWhere('intent.status = :status', { status: query.status });
      if (query.depositTx !== undefined) {
        builder.innerJoin(
          VaultEvent,
          'trigger',
          'trigger.eventId = intent.triggerEvent AND trigger.vault = intent.vault AND trigger.type = :depositType AND trigger.txHash = :depositTx',
          {
            depositType: KeeperEventType.DEPOSIT,
            depositTx: query.depositTx.toLowerCase(),
          },
        );
      }
      if (query.triggerTx !== undefined) {
        // Any trigger type (DEPOSIT, REDEEM, REDEEM_IN_KIND…): BUY and SELL legs alike.
        builder.innerJoin(
          VaultEvent,
          'anyTrigger',
          'anyTrigger.eventId = intent.triggerEvent AND anyTrigger.vault = intent.vault AND anyTrigger.txHash = :triggerTx',
          { triggerTx: query.triggerTx.toLowerCase() },
        );
      }
      const [entities, pagination] = await paginate(builder, query, {
        skipCount: false,
        takeAll: false,
      });
      return new OffsetPaginatedDto(
        entities.map(KeeperIntentResDto.from),
        pagination,
      );
    });
  }

  async findOne(intentId: string): Promise<KeeperIntentResDto> {
    const row = await this.read(() =>
      this.intents.findOne({
        select: intentSelect,
        where: { intentId: intentId.toLowerCase() },
      }),
    );
    if (!row) throw new NotFoundException('Keeper intent not found.');
    return KeeperIntentResDto.from(row);
  }

  async status(): Promise<KeeperStatusResDto> {
    const { enabled, manifest } = this.deployment.read();
    const response = Object.assign(new KeeperStatusResDto(), {
      enabled,
      ready: false,
      readiness: enabled
        ? KeeperReadiness.DEPLOYMENT_NOT_READY
        : KeeperReadiness.DISABLED,
      observedAt: new Date(),
      deployment: null,
      cursor: null,
      latestEvent: null,
      latestIntent: null,
      counts: null,
    });
    if (!manifest) return response;
    response.deployment = Object.assign(new KeeperDeploymentResDto(), {
      version: manifest.version,
      network: manifest.network,
      mockOracle: manifest.mockOracle,
      vault: manifest.contracts.vault,
      oracle: manifest.contracts.oracle,
      usdc: manifest.contracts.usdc,
      assetManager: manifest.contracts.mockSodax,
      keeper: manifest.keeper,
      executionStartLedger: manifest.executionStartLedger,
    });
    if (!enabled) return response;
    const snapshot = await this.snapshot(manifest.contracts.vault);
    response.cursor = snapshot.cursor
      ? Object.assign(new KeeperCursorResDto(), {
          lastLedger: snapshot.cursor.lastLedger,
          updatedAt: snapshot.cursor.updatedAt,
        })
      : null;
    response.latestEvent = snapshot.event
      ? this.publicEvent(snapshot.event)
      : null;
    response.latestIntent = snapshot.intent
      ? KeeperIntentResDto.from(snapshot.intent)
      : null;
    response.counts = statuses.map((status) =>
      Object.assign(new KeeperStatusCountDto(), {
        status,
        label: SwapStatus[status],
        count: snapshot.counts.get(status) ?? 0,
      }),
    );
    response.readiness = this.readiness(
      enabled,
      !!snapshot.cursor,
      snapshot.counts,
    );
    response.ready = response.readiness === KeeperReadiness.READY;
    return response;
  }

  private snapshot(vault: string) {
    return this.read(async () => {
      const [cursor, event, intent, grouped] = await Promise.all([
        this.cursors.findOne({
          where: { vault },
          select: { lastLedger: true, updatedAt: true },
        }),
        this.events.findOne({
          where: { vault },
          select: {
            eventId: true,
            type: true,
            txHash: true,
            ledger: true,
            processed: true,
            createdAt: true,
          },
          order: { ledger: 'DESC', eventId: 'DESC' },
        }),
        this.intents.findOne({
          where: { vault },
          select: intentSelect,
          order: { updatedAt: 'DESC', intentId: 'DESC' },
        }),
        this.intents
          .createQueryBuilder('intent')
          .select('intent.status', 'status')
          .addSelect('COUNT(*)', 'count')
          .where('intent.vault = :vault', { vault })
          .groupBy('intent.status')
          .getRawMany<{ status: number; count: string }>(),
      ]);
      const counts = new Map<SwapStatus, number>();
      for (const row of grouped) {
        const count = Number(row.count);
        if (
          !Number.isSafeInteger(count) ||
          count < 0 ||
          !statuses.includes(row.status)
        )
          throw new Error('Invalid read model count.');
        counts.set(row.status, count);
      }
      return { cursor, event, intent, counts };
    });
  }

  private readiness(
    enabled: boolean,
    ingested: boolean,
    counts: Map<SwapStatus, number>,
  ): KeeperReadiness {
    if (!enabled) return KeeperReadiness.DISABLED;
    if (
      (counts.get(SwapStatus.FAILED) ?? 0) +
        (counts.get(SwapStatus.EXPIRED) ?? 0) >
      0
    )
      return KeeperReadiness.MANUAL_REVIEW;
    if ((counts.get(SwapStatus.SUBMITTED) ?? 0) > 0)
      return KeeperReadiness.UNRESOLVED_TRANSACTION;
    return ingested
      ? KeeperReadiness.READY
      : KeeperReadiness.AWAITING_INGESTION;
  }
  private publicEvent(event: VaultEvent): KeeperEventResDto {
    return Object.assign(new KeeperEventResDto(), {
      eventId: event.eventId,
      type: event.type,
      typeLabel: KeeperEventType[event.type] ?? 'UNKNOWN',
      txHash: event.txHash,
      ledger: event.ledger,
      processed: event.processed,
      createdAt: event.createdAt,
    });
  }
  private async read<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch {
      throw new ServiceUnavailableException(
        'Keeper read model is temporarily unavailable.',
      );
    }
  }
}
