import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { instanceToPlain, plainToInstance } from 'class-transformer';
import { DataSource } from 'typeorm';

import { fixture } from '@/background/keeper/keeper-test-fixtures';
import {
  KeeperCursor,
  KeeperEventType,
  SwapIntent,
  SwapStatus,
  VaultEvent,
} from '@/background/keeper/keeper.entity';
import { Order } from '@/constants/app.constant';

import { KeeperIntentsQueryDto } from './dto/keeper-query.dto';
import { KeeperReadiness } from './dto/keeper-status.res.dto';
import { KeeperService } from './keeper.service';

function setup() {
  const f = fixture();
  Object.assign(f.intent, {
    amountIn: '123456789012345678901234567890',
    error: 'PRIVATE_SQL_ERROR',
    createdBy: 'PRIVATE_AUDIT',
    createdAt: new Date('2026-11-04T00:00:00Z'),
    updatedAt: new Date('2026-11-04T00:01:00Z'),
  });
  const builder = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([f.intent]),
    getCount: jest.fn().mockResolvedValue(8),
    getRawMany: jest
      .fn()
      .mockResolvedValue([{ status: SwapStatus.CONFIRMED, count: '8' }]),
  };
  const intents = {
    createQueryBuilder: jest.fn().mockReturnValue(builder),
    findOne: jest.fn().mockResolvedValue(f.intent),
  };
  const cursors = {
    findOne: jest.fn().mockResolvedValue({
      lastLedger: '123',
      cursor: 'PRIVATE_INTERNAL_CURSOR',
      updatedAt: f.intent.updatedAt,
    }),
  };
  const events = {
    findOne: jest.fn().mockResolvedValue({
      eventId: 'event',
      type: KeeperEventType.DEPOSIT,
      txHash: 'a'.repeat(64),
      ledger: '123',
      processed: true,
      createdAt: f.intent.createdAt,
      payload: 'PRIVATE_EVENT_PAYLOAD',
    }),
  };
  const deployment = {
    read: jest.fn().mockReturnValue({
      enabled: true,
      manifest: { ...f.manifest, privateField: 'PRIVATE_CONFIG' },
    }),
  };
  const service = new KeeperService(
    intents as any,
    cursors as any,
    events as any,
    deployment as any,
  );
  return { ...f, service, builder, intents, cursors, events, deployment };
}

describe('KeeperService public read model', () => {
  it('uses bounded offset pagination, stable ordering and a deposit-only parameterized join', async () => {
    const s = setup();
    const query = plainToInstance(KeeperIntentsQueryDto, {
      page: '2',
      limit: '3',
      status: '3',
      depositTx: 'A'.repeat(64),
      order: 'DESC',
    });
    const result = await s.service.findMany(query);
    expect(s.builder.skip).toHaveBeenCalledWith(3);
    expect(s.builder.take).toHaveBeenCalledWith(3);
    expect(s.builder.getCount).toHaveBeenCalledTimes(1);
    expect(s.builder.orderBy).toHaveBeenCalledWith(
      'intent.createdAt',
      Order.DESC,
    );
    expect(s.builder.addOrderBy).toHaveBeenCalledWith(
      'intent.intentId',
      Order.DESC,
    );
    expect(s.builder.andWhere).toHaveBeenCalledWith('intent.status = :status', {
      status: SwapStatus.CONFIRMED,
    });
    expect(s.builder.innerJoin).toHaveBeenCalledWith(
      VaultEvent,
      'trigger',
      expect.stringContaining('trigger.type = :depositType'),
      { depositType: KeeperEventType.DEPOSIT, depositTx: 'a'.repeat(64) },
    );
    expect(result.pagination).toMatchObject({
      currentPage: 2,
      limit: 3,
      totalRecords: 8,
      totalPages: 3,
      previousPage: 1,
      nextPage: 3,
    });
    expect(result.data[0].amountIn).toBe('123456789012345678901234567890');
    expect(result.data[0]).toMatchObject({
      status: 1,
      statusLabel: 'PLANNED',
      side: 1,
      sideLabel: 'BUY',
    });
    expect(JSON.stringify(instanceToPlain(result))).not.toContain('PRIVATE');
    // Activity tab merges intents with vault events by this ISO creation time.
    expect(
      JSON.parse(JSON.stringify(instanceToPlain(result))).data[0].createdAt,
    ).toBe('2026-11-04T00:00:00.000Z');
    expect(s.builder.select.mock.calls[0][0]).not.toContain('intent.error');
  });
  it('filters by any trigger transaction (deposit or redeem) case-insensitively', async () => {
    const s = setup();
    await s.service.findMany(
      plainToInstance(KeeperIntentsQueryDto, { triggerTx: 'B'.repeat(64) }),
    );
    expect(s.builder.innerJoin).toHaveBeenCalledTimes(1);
    const [entity, alias, condition, parameters] =
      s.builder.innerJoin.mock.calls[0];
    expect(entity).toBe(VaultEvent);
    expect(alias).toBe('anyTrigger');
    expect(condition).toContain('anyTrigger.txHash = :triggerTx');
    expect(condition).not.toContain('type');
    expect(parameters).toEqual({ triggerTx: 'b'.repeat(64) });
  });
  it('supports empty pages without a filter and preserves count metadata', async () => {
    const s = setup();
    s.builder.getMany.mockResolvedValue([]);
    s.builder.getCount.mockResolvedValue(0);
    const result = await s.service.findMany(new KeeperIntentsQueryDto());
    expect(result.data).toEqual([]);
    expect(result.pagination.totalRecords).toBe(0);
    expect(s.builder.andWhere).not.toHaveBeenCalled();
    expect(s.builder.innerJoin).not.toHaveBeenCalled();
  });
  it('selects only public detail fields, normalizes hex, and returns 404 without raw database errors', async () => {
    const s = setup();
    const result = await s.service.findOne(s.intent.intentId.toUpperCase());
    expect(s.intents.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { intentId: s.intent.intentId } }),
    );
    expect(s.intents.findOne.mock.calls[0][0].select).not.toHaveProperty(
      'error',
    );
    expect(result).not.toHaveProperty('error');
    expect(result).not.toHaveProperty('createdBy');
    s.intents.findOne.mockResolvedValue(null);
    await expect(s.service.findOne('a'.repeat(64))).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('returns DB counts/cursor/latest summaries and never returns arbitrary manifest, event or intent data', async () => {
    const s = setup();
    const result = await s.service.status();
    expect(result).toMatchObject({
      enabled: true,
      ready: true,
      readiness: KeeperReadiness.READY,
      workerLiveness: 'UNKNOWN',
      readinessSource: 'DATABASE_AND_PUBLIC_MANIFEST',
    });
    expect(result.counts).toHaveLength(6);
    expect(result.counts[2]).toEqual({
      status: SwapStatus.CONFIRMED,
      label: 'CONFIRMED',
      count: 8,
    });
    expect(result.cursor.lastLedger).toBe('123');
    expect(result.latestEvent.typeLabel).toBe('DEPOSIT');
    expect(s.builder.where).toHaveBeenCalledWith('intent.vault = :vault', {
      vault: s.manifest.contracts.vault,
    });
    expect(s.events.findOne.mock.calls[0][0].select).not.toHaveProperty(
      'payload',
    );
    expect(JSON.stringify(instanceToPlain(result))).not.toContain('PRIVATE');
  });
  it('reports CANCELLED=6 as safe no-execution without blocking readiness', async () => {
    const s = setup();
    s.intent.status = SwapStatus.CANCELLED;
    s.builder.getRawMany.mockResolvedValue([
      { status: SwapStatus.CANCELLED, count: '1' },
    ]);
    const result = await s.service.status();
    expect(result.ready).toBe(true);
    expect(result.readiness).toBe(KeeperReadiness.READY);
    expect(result.counts[5]).toEqual({
      status: 6,
      label: 'CANCELLED',
      count: 1,
    });
    expect(result.latestIntent).toMatchObject({
      status: 6,
      statusLabel: 'CANCELLED',
      txHash: null,
    });
  });
  it.each([SwapStatus.FAILED, SwapStatus.EXPIRED, SwapStatus.SUBMITTED])(
    'reports blocked readiness for status %s',
    async (status) => {
      const s = setup();
      s.builder.getRawMany.mockResolvedValue([{ status, count: '1' }]);
      const result = await s.service.status();
      expect(result.ready).toBe(false);
      expect(result.readiness).toBe(
        status === SwapStatus.SUBMITTED
          ? KeeperReadiness.UNRESOLVED_TRANSACTION
          : KeeperReadiness.MANUAL_REVIEW,
      );
    },
  );
  it('reports missing ingestion, disabled and unsupported deployment gracefully (no fake zero counts)', async () => {
    const s = setup();
    s.cursors.findOne.mockResolvedValue(null);
    expect((await s.service.status()).readiness).toBe(
      KeeperReadiness.AWAITING_INGESTION,
    );
    s.intents.createQueryBuilder.mockClear();
    s.deployment.read.mockReturnValueOnce({
      enabled: false,
      manifest: s.manifest,
    });
    expect(await s.service.status()).toMatchObject({
      enabled: false,
      ready: false,
      readiness: KeeperReadiness.DISABLED,
      counts: null,
    });
    s.deployment.read.mockReturnValueOnce({ enabled: true, manifest: null });
    expect(await s.service.status()).toMatchObject({
      ready: false,
      readiness: KeeperReadiness.DEPLOYMENT_NOT_READY,
      counts: null,
    });
    expect(s.intents.createQueryBuilder).not.toHaveBeenCalled();
  });
  it('replaces SQL/driver errors with a fresh safe 503, including status errors', async () => {
    const s = setup();
    const secret =
      'postgres://user:PRIVATE_PASSWORD@host SELECT * FROM private';
    s.builder.getMany.mockRejectedValue(new Error(secret));
    s.intents.findOne.mockRejectedValue(new Error(secret));
    s.builder.getRawMany.mockRejectedValue(new Error(secret));
    for (const run of [
      () => s.service.findMany(new KeeperIntentsQueryDto()),
      () => s.service.findOne('a'.repeat(64)),
      () => s.service.status(),
    ]) {
      try {
        await run();
        throw new Error('Expected failure');
      } catch (error) {
        expect(error).toBeInstanceOf(ServiceUnavailableException);
        expect(JSON.stringify(error)).not.toContain('PRIVATE');
        expect((error as Error).message).toBe(
          'Keeper read model is temporarily unavailable.',
        );
        expect((error as Error).cause).toBeUndefined();
      }
    }
  });
  it('builds real TypeORM SQL without joining payload/error or interpolating a supplied hash', async () => {
    const database = new DataSource({
      type: 'postgres',
      entities: [SwapIntent, VaultEvent, KeeperCursor],
    });
    await (database as any).buildMetadatas(); // Metadata only: no connection or schema changes.
    const intents = database.getRepository(SwapIntent);
    const builder = intents.createQueryBuilder('intent');
    jest.spyOn(intents, 'createQueryBuilder').mockReturnValue(builder);
    jest.spyOn(builder, 'getMany').mockResolvedValue([]);
    jest.spyOn(builder, 'getCount').mockResolvedValue(0);
    const service = new KeeperService(intents, null, null, null);
    await service.findMany(
      plainToInstance(KeeperIntentsQueryDto, {
        depositTx: 'a'.repeat(64),
        status: '2',
      }),
    );
    const [sql, parameters] = builder.getQueryAndParameters();
    expect(sql).toContain('"trigger"."event_id" = "intent"."trigger_event"');
    expect(sql).not.toContain('a'.repeat(64));
    expect(sql).not.toContain('"payload"');
    expect(sql).not.toContain('"error"');
    expect(parameters).toContain('a'.repeat(64));
    expect(parameters).toContain(KeeperEventType.DEPOSIT);
  });
  it('combines depositTx and triggerTx joins in real SQL with bound parameters', async () => {
    const database = new DataSource({
      type: 'postgres',
      entities: [SwapIntent, VaultEvent, KeeperCursor],
    });
    await (database as any).buildMetadatas();
    const intents = database.getRepository(SwapIntent);
    const builder = intents.createQueryBuilder('intent');
    jest.spyOn(intents, 'createQueryBuilder').mockReturnValue(builder);
    jest.spyOn(builder, 'getMany').mockResolvedValue([]);
    jest.spyOn(builder, 'getCount').mockResolvedValue(0);
    const service = new KeeperService(intents, null, null, null);
    await service.findMany(
      plainToInstance(KeeperIntentsQueryDto, {
        depositTx: 'a'.repeat(64),
        triggerTx: 'C'.repeat(64),
      }),
    );
    const [sql, parameters] = builder.getQueryAndParameters();
    expect(sql).toContain('"anyTrigger"."event_id" = "intent"."trigger_event"');
    expect(sql).not.toContain('c'.repeat(64));
    expect(parameters).toContain('c'.repeat(64));
    expect(parameters).toContain('a'.repeat(64));
  });
});
