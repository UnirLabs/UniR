import { ServiceUnavailableException } from '@nestjs/common';
import { instanceToPlain, plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { fixture } from '@/background/keeper/keeper-test-fixtures';
import { KeeperEventType } from '@/background/keeper/keeper.entity';

import {
  NavHistoryQueryDto,
  VaultActivityQueryDto,
} from './dto/vault-query.dto';
import { DAY_MS, NavRange } from './nav-history';
import { VaultService } from './vault.service';

const NOW = new Date('2026-11-24T12:00:00.000Z');
const ago = (days: number) => new Date(NOW.getTime() - days * DAY_MS);
const snap = (t: Date, nav: string, tv: string | null = '71210002') => ({
  sampledAt: t,
  navPerShare: nav,
  totalValue: tv,
  kind: 2,
  priceSource: 'PRIVATE_SOURCE',
});

function setup(
  options: {
    first?: ReturnType<typeof snap> | null;
    last?: ReturnType<typeof snap> | null;
    base?: ReturnType<typeof snap> | null;
  } = {},
) {
  const f = fixture();
  const first =
    options.first === undefined
      ? snap(ago(24), '10000000', null)
      : options.first;
  const last =
    options.last === undefined ? snap(ago(0.01), '10100000') : options.last;
  const base =
    options.base === undefined ? snap(ago(24), '10000000') : options.base;
  const findOne = jest.fn().mockImplementation(async (opts: any) => {
    if (opts.where.sampledAt) return base;
    return opts.order.sampledAt === 'ASC' ? first : last;
  });
  const snapshots = {
    findOne,
    query: jest.fn().mockResolvedValue([
      { t: ago(2), nav: '10050000', tv: null },
      { t: ago(1), nav: '10100000', tv: '71210002' },
    ]),
  };
  const builder = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([
      {
        eventId: 'e2',
        type: KeeperEventType.REDEEM_IN_KIND,
        txHash: 'c'.repeat(64),
        ledger: '200',
        createdAt: ago(1),
        payload: {
          topics: ['redeem_in_kind', 'GINVESTOR'],
          data: { shares: '5', payouts: [['CTOKEN', '7']], secret: 'PRIVATE' },
        },
        processed: true,
      },
      {
        eventId: 'e1',
        type: KeeperEventType.DEPOSIT,
        txHash: 'b'.repeat(64),
        ledger: '100',
        createdAt: ago(2),
        payload: {
          topics: ['deposit', 'GINVESTOR'],
          data: { shares: '43879', usdc_amount: '71210002', nav: 'PRIVATE' },
        },
      },
    ]),
    getCount: jest.fn().mockResolvedValue(42),
  };
  const events = {
    query: jest.fn().mockResolvedValue([{ count: 3 }]),
    createQueryBuilder: jest.fn().mockReturnValue(builder),
  };
  const deployment = {
    read: jest.fn().mockReturnValue({ enabled: false, manifest: f.manifest }),
  };
  const service = new VaultService(
    snapshots as any,
    events as any,
    deployment as any,
  );
  return { ...f, service, snapshots, events, builder, deployment, findOne };
}

describe('VaultService nav-history', () => {
  it('returns contract-shaped downsampled points, change, APY and depositors', async () => {
    const s = setup();
    const result = await s.service.navHistory(NavRange.ONE_MONTH, NOW);
    const json = JSON.parse(JSON.stringify(instanceToPlain(result)));
    expect(json).toEqual({
      vault: s.manifest.contracts.vault,
      range: '1M',
      launchAt: new Date(s.manifest.createdAt).toISOString(),
      points: [
        { t: ago(2).toISOString(), navPerShare: '10050000', totalValue: null },
        {
          t: ago(1).toISOString(),
          navPerShare: '10100000',
          totalValue: '71210002',
        },
      ],
      stats: {
        change: { abs: '50000', bps: 50 },
        apyBps: expect.any(Number),
        apyWindowDays: 23,
        depositors: 3,
        latest: {
          t: ago(0.01).toISOString(),
          navPerShare: '10100000',
          totalValue: '71210002',
        },
      },
    });
    expect(json.stats.apyBps).toBeGreaterThan(1500);
    expect(JSON.stringify(json)).not.toMatch(/PRIVATE|kind/);
    const [sql, params] = s.snapshots.query.mock.calls[0];
    expect(sql).toContain('DISTINCT ON');
    expect(params).toEqual([s.manifest.contracts.vault, ago(30), 4 * 3600]);
    expect(s.events.query.mock.calls[0][1]).toEqual([
      s.manifest.contracts.vault,
    ]);
  });

  it('queries ALL without a window start, bucketed daily', async () => {
    const s = setup();
    await s.service.navHistory(NavRange.ALL, NOW);
    expect(s.snapshots.query.mock.calls[0][1]).toEqual([
      s.manifest.contracts.vault,
      null,
      86_400,
    ]);
  });

  it('returns an empty series for an empty table', async () => {
    const s = setup({ first: null, last: null });
    const result = await s.service.navHistory(NavRange.ONE_DAY, NOW);
    expect(instanceToPlain(result)).toMatchObject({
      points: [],
      stats: {
        change: { abs: '0', bps: null },
        apyBps: null,
        apyWindowDays: null,
        depositors: 3,
        latest: null,
      },
    });
    expect(s.snapshots.query).not.toHaveBeenCalled();
  });

  it('returns null APY with less than seven days of history', async () => {
    const s = setup({ first: snap(ago(3), '10000000') });
    const result = await s.service.navHistory(NavRange.ONE_WEEK, NOW);
    expect(result.stats.apyBps).toBeNull();
    expect(result.stats.apyWindowDays).toBeNull();
  });

  it('maps database and manifest failures to a sanitized 503', async () => {
    const s = setup();
    s.snapshots.query.mockRejectedValue(new Error('PRIVATE SQL'));
    await expect(s.service.navHistory(NavRange.ONE_MONTH, NOW)).rejects.toThrow(
      new ServiceUnavailableException(
        'Vault read model is temporarily unavailable.',
      ),
    );
    s.deployment.read.mockReturnValue({ enabled: false, manifest: null });
    await expect(s.service.navHistory()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});

describe('VaultService activity', () => {
  it('pages newest-first investor events with an explicit projection', async () => {
    const s = setup();
    const query = plainToInstance(VaultActivityQueryDto, {
      page: '2',
      limit: '20',
    });
    const result = await s.service.activity(query);
    expect(s.builder.orderBy).toHaveBeenCalledWith('event.ledger', 'DESC');
    expect(s.builder.addOrderBy).toHaveBeenCalledWith('event.eventId', 'DESC');
    expect(s.builder.andWhere).toHaveBeenCalledWith(
      'event.type IN (:...types)',
      { types: [1, 2, 3] },
    );
    expect(s.builder.skip).toHaveBeenCalledWith(20);
    expect(s.builder.take).toHaveBeenCalledWith(20);
    const json = JSON.parse(JSON.stringify(instanceToPlain(result)));
    expect(json.data).toEqual([
      {
        eventId: 'e2',
        type: 3,
        typeLabel: 'REDEEM_IN_KIND',
        investor: 'GINVESTOR',
        shares: '5',
        usdcAmount: null,
        txHash: 'c'.repeat(64),
        ledger: '200',
        createdAt: ago(1).toISOString(),
      },
      {
        eventId: 'e1',
        type: 1,
        typeLabel: 'DEPOSIT',
        investor: 'GINVESTOR',
        shares: '43879',
        usdcAmount: '71210002',
        txHash: 'b'.repeat(64),
        ledger: '100',
        createdAt: ago(2).toISOString(),
      },
    ]);
    expect(json.pagination).toMatchObject({
      limit: 20,
      currentPage: 2,
      totalRecords: 42,
      totalPages: 3,
    });
    expect(JSON.stringify(json)).not.toMatch(/PRIVATE|payload|processed/);
  });

  it('filters by a single type', async () => {
    const s = setup();
    await s.service.activity(
      plainToInstance(VaultActivityQueryDto, { type: '2' }),
    );
    expect(s.builder.andWhere).toHaveBeenCalledWith(
      'event.type IN (:...types)',
      { types: [KeeperEventType.REDEEM] },
    );
  });

  it('returns a sanitized 503 on malformed rows or DB errors', async () => {
    const s = setup();
    s.builder.getMany.mockResolvedValue([
      {
        eventId: 'x',
        type: 1,
        txHash: null,
        ledger: '1',
        createdAt: NOW,
        payload: { topics: ['deposit'], data: { shares: '-1' } },
      },
    ]);
    await expect(
      s.service.activity(plainToInstance(VaultActivityQueryDto, {})),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('vault query DTOs', () => {
  const errors = async (cls: any, value: object) =>
    (await validate(plainToInstance(cls, value) as object)).map(
      (e) => e.property,
    );
  it('defaults the range to 1M and rejects unknown ranges', async () => {
    expect(plainToInstance(NavHistoryQueryDto, {}).range).toBe('1M');
    expect(await errors(NavHistoryQueryDto, { range: '3M' })).toEqual([]);
    expect(await errors(NavHistoryQueryDto, { range: '2Y' })).toEqual([
      'range',
    ]);
  });
  it('bounds activity limit to 1–50 and type to investor events', async () => {
    expect(plainToInstance(VaultActivityQueryDto, {}).limit).toBe(20);
    expect(await errors(VaultActivityQueryDto, { limit: '50' })).toEqual([]);
    expect(await errors(VaultActivityQueryDto, { limit: '51' })).toEqual([
      'limit',
    ]);
    expect(await errors(VaultActivityQueryDto, { type: '3' })).toEqual([]);
    expect(await errors(VaultActivityQueryDto, { type: '4' })).toEqual([
      'type',
    ]);
  });
});
