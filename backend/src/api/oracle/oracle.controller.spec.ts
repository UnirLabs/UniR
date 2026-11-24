import {
  ClassSerializerInterceptor,
  type INestApplication,
  VersioningType,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthGuard } from '@/guards/auth.guard';
import { RolesGuard } from '@/guards/roles.guard';
import marketPriceConfig from '@/libs/market-price/market-price.config';
import {
  MarketPriceService,
  type PriceSnapshot,
} from '@/libs/market-price/market-price.service';

import { OracleModule } from './oracle.module';

describe('Oracle public versioned HTTP API', () => {
  let app: INestApplication;
  let getSnapshot: jest.Mock<Promise<PriceSnapshot>, []>;
  let verifyToken: jest.Mock;

  beforeAll(async () => {
    getSnapshot = jest.fn();
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [marketPriceConfig],
        }),
        OracleModule,
      ],
    })
      .overrideProvider(MarketPriceService)
      .useValue({ get: getSnapshot })
      .compile();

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
    app.useGlobalInterceptors(new ClassSerializerInterceptor(reflector));
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => jest.clearAllMocks());

  it('serves cached yahoo prices publicly with stringified bigint prices', async () => {
    getSnapshot.mockResolvedValueOnce({
      source: 'yahoo',
      fetchedAt: '2026-11-24T20:05:00.000Z',
      feeds: [
        {
          code: 'AAPL',
          feedId: 922,
          price: 34_908_000n,
          exponent: -5,
          quotedAt: '2026-11-24T20:00:01.000Z',
          stale: false,
        },
        {
          code: 'SPY',
          feedId: 1398,
          price: 72_229_000n,
          exponent: -5,
          quotedAt: '2026-11-24T20:00:00.000Z',
          stale: false,
        },
      ],
    });

    const response = await request(app.getHttpServer())
      .get('/api/v1/oracle/prices')
      .expect(200);

    expect(response.body).toEqual({
      source: 'yahoo',
      fetchedAt: '2026-11-24T20:05:00.000Z',
      feeds: [
        {
          code: 'AAPL',
          feedId: 922,
          price: '34908000',
          exponent: -5,
          quotedAt: '2026-11-24T20:00:01.000Z',
          stale: false,
        },
        {
          code: 'SPY',
          feedId: 1398,
          price: '72229000',
          exponent: -5,
          quotedAt: '2026-11-24T20:00:00.000Z',
          stale: false,
        },
      ],
    });
    expect(verifyToken).not.toHaveBeenCalled();
  });

  it('surfaces fallback source and stale flag when upstream failed', async () => {
    getSnapshot.mockResolvedValueOnce({
      source: 'fallback',
      fetchedAt: '2026-11-24T20:05:00.000Z',
      feeds: [
        {
          code: 'AAPL',
          feedId: 922,
          price: 10_000_000n,
          exponent: -5,
          quotedAt: '2026-11-24T20:05:00.000Z',
          stale: true,
        },
      ],
    });

    const response = await request(app.getHttpServer())
      .get('/api/v1/oracle/prices')
      .expect(200);

    expect(response.body.source).toBe('fallback');
    expect(response.body.feeds[0]).toMatchObject({
      code: 'AAPL',
      price: '10000000',
      stale: true,
    });
  });

  it('is read-only and honors the /api/v1 prefix', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/oracle/prices')
      .send({})
      .expect(404);
    await request(app.getHttpServer()).get('/v1/oracle/prices').expect(404);
    await request(app.getHttpServer()).get('/api/oracle/prices').expect(404);
  });
});
