import { Uuid } from '@/common/types/common.type';
import { UserRole } from '@/constants/role.constant';
import { StellarService } from '@/libs/stellar/stellar.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import {
  Keypair,
  Networks,
  TransactionBuilder,
  WebAuth,
} from '@stellar/stellar-sdk';
import { Repository } from 'typeorm';
import { SessionEntity } from '../user/entities/session.entity';
import { UserEntity } from '../user/entities/user.entity';
import { AuthService } from './auth.service';
import { StellarChallengeReqDto } from './dto/stellar-challenge.req.dto';

const serverKeypair = Keypair.random();
const clientKeypair = Keypair.random();

const authConfig = {
  'auth.secret': 'jwt-secret',
  'auth.expires': '1d',
  'auth.refreshSecret': 'refresh-secret',
  'auth.refreshExpires': '365d',
  'auth.stellarSigningSecret': serverKeypair.secret(),
  'auth.stellarHomeDomain': 'localhost:3001',
  'auth.stellarWebAuthDomain': 'localhost:3000',
  'auth.stellarChallengeTimeout': 300,
};

describe('AuthService', () => {
  let service: AuthService;
  let cacheValues: Map<string, string>;
  let sessionRepositoryValue: Partial<
    Record<keyof Repository<SessionEntity>, jest.Mock>
  >;
  let userRepositoryValue: Partial<
    Record<keyof Repository<UserEntity>, jest.Mock>
  >;

  beforeEach(async () => {
    cacheValues = new Map();
    const cacheValue = {
      set: jest.fn(async (key: string, value: string) => {
        cacheValues.set(key, value);
      }),
      get: jest.fn(async (key: string) => cacheValues.get(key)),
      del: jest.fn(async (key: string) => {
        cacheValues.delete(key);
      }),
      store: {
        set: jest.fn(),
        get: jest.fn(),
      },
    };

    sessionRepositoryValue = {
      save: jest.fn(
        async (session: SessionEntity) =>
          new SessionEntity({ ...session, id: 'session-id' as Uuid }),
      ),
    };
    userRepositoryValue = {
      findOne: jest.fn(),
    };

    const queryBuilder = {
      withDeleted: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };
    const managerRepository = {
      createQueryBuilder: jest.fn(() => queryBuilder),
    };
    type MockManager = {
      getRepository: jest.Mock;
      save: jest.Mock;
    };
    const manager: MockManager = {
      getRepository: jest.fn(() => managerRepository),
      save: jest.fn(
        async (user: UserEntity) =>
          new UserEntity({
            ...user,
            id: 'user-id' as Uuid,
            role: UserRole.USER,
          }),
      ),
    };
    const dataSourceValue = {
      transaction: jest.fn(
        async (callback: (manager: MockManager) => unknown) =>
          callback(manager),
      ),
      manager,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: jest.fn((key: string) => authConfig[key]),
          },
        },
        {
          provide: StellarService,
          useValue: {
            networkPassphrase: Networks.TESTNET,
          },
        },
        {
          provide: JwtService,
          useValue: {
            signAsync: jest
              .fn()
              .mockResolvedValueOnce('access-token')
              .mockResolvedValueOnce('refresh-token'),
            verify: jest.fn(),
          },
        },
        {
          provide: getDataSourceToken(),
          useValue: dataSourceValue,
        },
        {
          provide: getRepositoryToken(UserEntity),
          useValue: userRepositoryValue,
        },
        {
          provide: getRepositoryToken(SessionEntity),
          useValue: sessionRepositoryValue,
        },
        {
          provide: CACHE_MANAGER,
          useValue: cacheValue,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('creates a challenge and signs in a new wallet user once', async () => {
    const challenge = await service.createStellarChallenge({
      address: clientKeypair.publicKey(),
    } as StellarChallengeReqDto);

    const transaction = TransactionBuilder.fromXDR(
      challenge.transaction,
      Networks.TESTNET,
    );
    transaction.sign(clientKeypair);

    const session = await service.signInWithStellar({
      transaction: transaction.toXDR(),
    });

    expect(session).toEqual({
      userId: 'user-id',
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      tokenExpires: expect.any(Number),
    });

    await expect(
      service.signInWithStellar({ transaction: transaction.toXDR() }),
    ).rejects.toThrow('Stellar wallet sign-in failed');
  });

  it('rejects a challenge without a client signature', async () => {
    const challenge = await service.createStellarChallenge({
      address: clientKeypair.publicKey(),
    } as StellarChallengeReqDto);

    await expect(
      service.signInWithStellar({ transaction: challenge.transaction }),
    ).rejects.toThrow('Stellar wallet sign-in failed');
  });

  it('rejects a challenge signed by a different wallet', async () => {
    const challenge = await service.createStellarChallenge({
      address: clientKeypair.publicKey(),
    } as StellarChallengeReqDto);
    const transaction = TransactionBuilder.fromXDR(
      challenge.transaction,
      Networks.TESTNET,
    );
    transaction.sign(Keypair.random());

    await expect(
      service.signInWithStellar({ transaction: transaction.toXDR() }),
    ).rejects.toThrow('Stellar wallet sign-in failed');
  });

  it('builds SEP-10 challenges with the configured domains', async () => {
    const challenge = await service.createStellarChallenge({
      address: clientKeypair.publicKey(),
    } as StellarChallengeReqDto);
    const parsed = WebAuth.readChallengeTx(
      challenge.transaction,
      serverKeypair.publicKey(),
      Networks.TESTNET,
      'localhost:3001',
      'localhost:3000',
    );

    expect(parsed.clientAccountID).toBe(clientKeypair.publicKey());
  });
});
