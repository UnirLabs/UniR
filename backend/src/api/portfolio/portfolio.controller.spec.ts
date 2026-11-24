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

import { KeeperPublicDeployment } from '@/api/keeper/keeper-public-deployment';
import { fixture } from '@/background/keeper/keeper-test-fixtures';
import {
  KeeperCursor,
  KeeperEventType,
  VaultEvent,
} from '@/background/keeper/keeper.entity';
import { GlobalExceptionFilter } from '@/filters/global-exception.filter';
import { AuthGuard } from '@/guards/auth.guard';
import { RolesGuard } from '@/guards/roles.guard';

import { PortfolioModule } from './portfolio.module';

// If the HTTP module imports the worker, fail before any queue can be registered.
jest.mock('@/background/keeper/keeper.module', () => {
  throw new Error('HTTP API imported the keeper worker');
});
jest.mock('@/background/keeper/keeper-chain', () => {
  throw new Error('HTTP API imported the keeper signer');
});

const INVESTOR = 'GCZH5LHQCFV37ROQW7ASWFCPR3DUSTLVNSHSNUX7H7CLESFKOKZWCENN';

describe('Portfolio public versioned HTTP API', () => {
  let app: INestApplication;
  let builder: Record<string, jest.Mock>;
  let verifyToken: jest.Mock;
  const f = fixture();

  beforeAll(async () => {
    const vault = f.manifest.contracts.vault;
    const depositEvent = Object.assign(new VaultEvent(), {
      eventId: `${vault}:evt-1`,
      vault,
      type: KeeperEventType.DEPOSIT,
      txHash: '1'.repeat(64),
      ledger: '5552006',
      payload: {
        topics: ['deposit', INVESTOR],
        data: {
          nav: '401',
          shares: '24875',
          price_ts: '1793783657000000',
          usdc_amount: '10000000',
        },
      },
      createdBy: 'PRIVATE_AUDIT',
      createdAt: new Date('2026-11-04T00:00:00Z'),
      updatedAt: new Date('2026-11-04T00:01:00Z'),
    });
    builder = Object.fromEntries(
      ['select', 'where', 'andWhere', 'orderBy', 'addOrderBy', 'take'].map(
        (method) => [method, jest.fn().mockReturnThis()],
      ),
    );
    builder.getMany = jest.fn().mockResolvedValue([depositEvent]);

    const module = await Test.createTestingModule({
      imports: [PortfolioModule],
    })
      .overrideProvider(getRepositoryToken(VaultEvent))
      .useValue({ createQueryBuilder: jest.fn().mockReturnValue(builder) })
      .overrideProvider(getRepositoryToken(KeeperCursor))
      .useValue({
        findOne: jest.fn().mockResolvedValue({ lastLedger: '5875080' }),
      })
      .overrideProvider(KeeperPublicDeployment)
      .useValue({ read: () => ({ enabled: false, manifest: f.manifest }) })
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
      new AuthGuard(reflector, { verifyAccessToken: verifyToken } as never),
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
      new GlobalExceptionFilter({ getOrThrow: () => true } as never),
    );
    app.useGlobalInterceptors(new ClassSerializerInterceptor(reflector));
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => jest.clearAllMocks());

  it('returns public portfolio summary without auth and strips internal fields', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/portfolio/${INVESTOR}`)
      .expect(200);

    expect(verifyToken).not.toHaveBeenCalled();
    expect(response.body).toMatchObject({
      address: INVESTOR,
      vault: f.manifest.contracts.vault,
      sharesFromEvents: '24875',
      totalDepositedUsdc: '10000000',
      costBasisUsdc: '10000000',
      realizedPnlUsdc: '0',
      basisIncomplete: false,
      indexing: {
        enabled: false,
        indexedThroughLedger: '5875080',
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('PRIVATE_AUDIT');
  });

  it('rejects an invalid Stellar address with 422', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/portfolio/NOT_A_VALID_STELLAR_ADDRESS')
      .expect(422);
  });

  it('returns a sanitized 503 when database read fails', async () => {
    builder.getMany.mockRejectedValueOnce(new Error('SQL_SECRET_DETAILS'));
    const response = await request(app.getHttpServer())
      .get(`/api/v1/portfolio/${INVESTOR}`)
      .expect(503);
    expect(JSON.stringify(response.body)).not.toContain('SQL_SECRET_DETAILS');
  });
});
