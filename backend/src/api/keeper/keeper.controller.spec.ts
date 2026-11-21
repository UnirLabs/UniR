import {
  ClassSerializerInterceptor,
  HttpStatus,
  type INestApplication,
  UnprocessableEntityException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';

import { fixture } from '@/background/keeper/keeper-test-fixtures';
import {
  KeeperCursor,
  SwapIntent,
  SwapStatus,
  VaultEvent,
} from '@/background/keeper/keeper.entity';
import { GlobalExceptionFilter } from '@/filters/global-exception.filter';
import { AuthGuard } from '@/guards/auth.guard';
import { RolesGuard } from '@/guards/roles.guard';

import { KeeperPublicDeployment } from './keeper-public-deployment';
import { KeeperReadModule } from './keeper.module';

// If the HTTP module imports the worker, fail before any queue can be registered.
jest.mock('@/background/keeper/keeper.module', () => {
  throw new Error('HTTP API imported the keeper worker');
});
jest.mock('@/background/keeper/keeper-chain', () => {
  throw new Error('HTTP API imported the keeper signer');
});

describe('Keeper public versioned HTTP API', () => {
  let app: INestApplication;
  let intents: { createQueryBuilder: jest.Mock; findOne: jest.Mock };
  let builder: Record<string, jest.Mock>;
  let verifyToken: jest.Mock;
  const f = fixture();
  const previousEnabled = process.env.KEEPER_ENABLED;
  const previousSecret = process.env.UNIR_KEEPER_SECRET_KEY;

  beforeAll(async () => {
    process.env.KEEPER_ENABLED = 'true';
    process.env.UNIR_KEEPER_SECRET_KEY =
      'INVALID_SECRET_MUST_NOT_BE_PARSED_BY_API';
    Object.assign(f.intent, {
      error: 'PRIVATE_DATABASE_ERROR',
      createdBy: 'PRIVATE_AUDIT',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    builder = Object.fromEntries(
      [
        'select',
        'addSelect',
        'where',
        'groupBy',
        'orderBy',
        'addOrderBy',
        'andWhere',
        'innerJoin',
        'skip',
        'take',
      ].map((method) => [method, jest.fn().mockReturnThis()]),
    );
    Object.assign(builder, {
      getMany: jest.fn().mockResolvedValue([f.intent]),
      getCount: jest.fn().mockResolvedValue(1),
      getRawMany: jest
        .fn()
        .mockResolvedValue([{ status: SwapStatus.PLANNED, count: '1' }]),
    });
    intents = {
      createQueryBuilder: jest.fn().mockReturnValue(builder),
      findOne: jest.fn().mockResolvedValue(f.intent),
    };
    const module = await Test.createTestingModule({
      imports: [KeeperReadModule],
    })
      .overrideProvider(getRepositoryToken(SwapIntent))
      .useValue(intents)
      .overrideProvider(getRepositoryToken(KeeperCursor))
      .useValue({
        findOne: jest
          .fn()
          .mockResolvedValue({ lastLedger: '123', updatedAt: new Date() }),
      })
      .overrideProvider(getRepositoryToken(VaultEvent))
      .useValue({ findOne: jest.fn().mockResolvedValue(null) })
      .overrideProvider(KeeperPublicDeployment)
      .useValue({ read: () => ({ enabled: true, manifest: f.manifest }) })
      .compile();
    // No ConfigModule, worker, signer, BullMQ or network service needed.
    app = module.createNestApplication();
    app.useLogger(false);
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    const reflector = new Reflector();
    verifyToken = jest
      .fn()
      .mockRejectedValue(new Error('Auth should not run for public routes'));
    app.useGlobalGuards(
      new AuthGuard(reflector, { verifyAccessToken: verifyToken } as any),
      new RolesGuard(reflector),
    );
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        exceptionFactory: (errors) => new UnprocessableEntityException(errors),
      }),
    );
    app.useGlobalFilters(
      new GlobalExceptionFilter({ getOrThrow: () => true } as any),
    );
    app.useGlobalInterceptors(new ClassSerializerInterceptor(reflector));
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    if (previousEnabled === undefined) delete process.env.KEEPER_ENABLED;
    else process.env.KEEPER_ENABLED = previousEnabled;
    if (previousSecret === undefined) delete process.env.UNIR_KEEPER_SECRET_KEY;
    else process.env.UNIR_KEEPER_SECRET_KEY = previousSecret;
  });
  beforeEach(() => jest.clearAllMocks());

  it('serves public status without authentication or signer config and describes read-model-only readiness', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/keeper/status')
      .expect(200);
    expect(response.body).toMatchObject({
      enabled: true,
      ready: true,
      workerLiveness: 'UNKNOWN',
      readinessSource: 'DATABASE_AND_PUBLIC_MANIFEST',
      pricing: 'MOCK_FIXED_100_USD',
    });
    expect(response.body.counts[0]).toEqual({
      status: 1,
      label: 'PLANNED',
      count: 1,
    });
    expect(verifyToken).not.toHaveBeenCalled();
    expect(JSON.stringify(response.body)).not.toContain('PRIVATE');
    expect(JSON.stringify(response.body)).not.toContain('INVALID_SECRET');
  });
  it('serves offset-paginated intents and validated detail with readable numeric statuses', async () => {
    const page = await request(app.getHttpServer())
      .get('/api/v1/keeper/intents')
      .query({
        depositTx: 'A'.repeat(64),
        status: '1',
        page: '1',
        limit: '10',
        order: 'DESC',
      })
      .expect(200);
    expect(page.body.data).toHaveLength(1);
    expect(page.body.pagination).toMatchObject({
      currentPage: 1,
      limit: 10,
      totalRecords: 1,
    });
    expect(page.body.data[0]).toMatchObject({
      status: 1,
      statusLabel: 'PLANNED',
      side: 1,
      sideLabel: 'BUY',
    });
    expect(builder.andWhere).toHaveBeenCalledWith('intent.status = :status', {
      status: 1,
    });
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/keeper/intents/${f.intent.intentId.toUpperCase()}`)
      .expect(200);
    expect(detail.body.intentId).toBe(f.intent.intentId);
    expect(detail.body).not.toHaveProperty('error');
    expect(verifyToken).not.toHaveBeenCalled();
  });
  it('accepts numeric CANCELLED=6 filters and exposes the no-transaction label', async () => {
    builder.getMany.mockResolvedValueOnce([
      { ...f.intent, status: SwapStatus.CANCELLED },
    ]);
    const page = await request(app.getHttpServer())
      .get('/api/v1/keeper/intents')
      .query({ status: '6' })
      .expect(200);
    expect(builder.andWhere).toHaveBeenCalledWith('intent.status = :status', {
      status: 6,
    });
    expect(page.body.data[0]).toMatchObject({
      status: 6,
      statusLabel: 'CANCELLED',
      txHash: null,
    });
  });
  it.each([
    { page: '0' },
    { page: '1000001' },
    { limit: '101' },
    { limit: '-1' },
    { limit: '1e309' },
    { status: 'CONFIRMED' },
    { status: '0' },
    { status: '7' },
    { status: ['1', '2'] },
    { order: 'DROP TABLE' },
    { depositTx: 'bad' },
    { depositTx: ['a'.repeat(64), 'b'.repeat(64)] },
    { triggerTx: 'bad' },
    { triggerTx: 'g'.repeat(64) },
    { triggerTx: ['a'.repeat(64), 'b'.repeat(64)] },
  ])('rejects invalid query %p before reading the database', async (query) => {
    await request(app.getHttpServer())
      .get('/api/v1/keeper/intents')
      .query(query)
      .expect(422);
    expect(intents.createQueryBuilder).not.toHaveBeenCalled();
  });
  it('rejects invalid IDs and returns a safe 404 for unknown valid IDs', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/keeper/intents/not-a-hash')
      .expect(422);
    expect(intents.findOne).not.toHaveBeenCalled();
    intents.findOne.mockResolvedValueOnce(null);
    const response = await request(app.getHttpServer())
      .get(`/api/v1/keeper/intents/${'e'.repeat(64)}`)
      .expect(404);
    expect(response.body.message).toBe('Keeper intent not found.');
  });
  it('does not leak database errors even through the development global exception filter', async () => {
    builder.getMany.mockRejectedValueOnce(
      new Error('PRIVATE_SQL SELECT password FROM internal; RPC_KEY=SECRET'),
    );
    const response = await request(app.getHttpServer())
      .get('/api/v1/keeper/intents')
      .expect(503);
    expect(response.body.message).toBe(
      'Keeper read model is temporarily unavailable.',
    );
    expect(JSON.stringify(response.body)).not.toContain('PRIVATE_SQL');
    expect(JSON.stringify(response.body)).not.toContain('RPC_KEY');
  });
  it('has no write routes and honors the global prefix/version exactly once', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/keeper/intents')
      .send({})
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/keeper/intents/${f.intent.intentId}`)
      .expect(404);
    await request(app.getHttpServer()).get('/v1/keeper/status').expect(404);
    await request(app.getHttpServer()).get('/api/keeper/status').expect(404);
    await request(app.getHttpServer()).get('/api/v2/keeper/status').expect(404);
  });
});
