import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { Asset } from '@stellar/stellar-sdk';

import { JwtPayloadType } from '@/api/auth/types/jwt-payload.type';
import { AppThrottlerGuard } from '@/guards/throttler.guard';
import { StellarNetwork } from '@/libs/stellar/config/stellar-config.type';
import { StellarService } from '@/libs/stellar/stellar.service';
import { StellarAccountService } from './stellar-account.service';
import { StellarTransactionService } from './stellar-transaction.service';
import { StellarController } from './stellar.controller';

const walletAddress =
  'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const userToken = {
  id: 'user-id',
} as JwtPayloadType;

describe('StellarController', () => {
  let controller: StellarController;
  let stellarAccountService: {
    getAccountStatus: jest.Mock;
  };
  let stellarTransactionService: {
    buildUsdcTrustlineTx: jest.Mock;
    fundWithFriendbot: jest.Mock;
    submitSignedTx: jest.Mock;
  };
  let userRepository: {
    findOneOrFail: jest.Mock;
  };

  beforeEach(async () => {
    stellarAccountService = {
      getAccountStatus: jest.fn(),
    };
    stellarTransactionService = {
      buildUsdcTrustlineTx: jest.fn(),
      fundWithFriendbot: jest.fn(),
      submitSignedTx: jest.fn(),
    };
    userRepository = {
      findOneOrFail: jest.fn().mockResolvedValue({ walletAddress }),
    };

    const stellarService = {
      network: StellarNetwork.TESTNET,
      networkPassphrase: 'Test SDF Network ; September 2015',
      friendbotUrl: 'https://friendbot.stellar.org',
      usdcAsset: new Asset(
        'USDC',
        'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
      ),
      usdcContractId: 'CUSDC',
    } as unknown as StellarService;
    const configService = {
      getOrThrow: jest
        .fn()
        .mockReturnValue('https://stellar.expert/explorer/testnet'),
    } as unknown as ConfigService;

    const module: TestingModule = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }])],
      controllers: [StellarController],
      providers: [
        { provide: AppThrottlerGuard, useValue: { canActivate: () => true } },
        { provide: StellarService, useValue: stellarService },
        { provide: StellarAccountService, useValue: stellarAccountService },
        {
          provide: StellarTransactionService,
          useValue: stellarTransactionService,
        },
        { provide: ConfigService, useValue: configService },
        { provide: 'UserEntityRepository', useValue: userRepository },
      ],
    })
      .overrideProvider('UserEntityRepository')
      .useValue(userRepository)
      .compile();

    controller = new StellarController(
      stellarService,
      stellarAccountService as unknown as StellarAccountService,
      stellarTransactionService as unknown as StellarTransactionService,
      configService,
      userRepository as never,
    );

    expect(module).toBeDefined();
  });

  it('returns the configured network and USDC metadata', () => {
    expect(controller.getNetwork()).toEqual({
      network: StellarNetwork.TESTNET,
      networkPassphrase: 'Test SDF Network ; September 2015',
      explorerUrl: 'https://stellar.expert/explorer/testnet',
      usdc: {
        code: 'USDC',
        issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
        contractId: 'CUSDC',
        decimals: 7,
      },
      friendbotEnabled: true,
    });
  });

  it('delegates account status lookup', async () => {
    const status = { address: walletAddress, exists: false };
    stellarAccountService.getAccountStatus.mockResolvedValue(status);

    await expect(
      controller.getAccountStatus({ address: walletAddress }),
    ).resolves.toBe(status);
    expect(stellarAccountService.getAccountStatus).toHaveBeenCalledWith(
      walletAddress,
    );
  });

  it('resolves the current wallet from the authenticated user', async () => {
    stellarTransactionService.buildUsdcTrustlineTx.mockResolvedValue(
      'unsigned-xdr',
    );
    stellarTransactionService.fundWithFriendbot.mockResolvedValue({
      txHash: 'friendbot-hash',
    });
    stellarTransactionService.submitSignedTx.mockResolvedValue({
      hash: 'tx-hash',
      status: 'SUCCESS',
      explorerUrl: 'https://stellar.expert/tx/tx-hash',
    });

    await expect(controller.fundAccount(userToken)).resolves.toEqual({
      txHash: 'friendbot-hash',
    });
    await expect(controller.buildUsdcTrustline(userToken)).resolves.toEqual({
      transaction: 'unsigned-xdr',
      networkPassphrase: 'Test SDF Network ; September 2015',
    });
    await expect(
      controller.submitTransaction({ transaction: 'signed-xdr' }, userToken),
    ).resolves.toEqual({
      hash: 'tx-hash',
      status: 'SUCCESS',
      explorerUrl: 'https://stellar.expert/tx/tx-hash',
    });

    expect(userRepository.findOneOrFail).toHaveBeenCalledTimes(3);
    expect(stellarTransactionService.fundWithFriendbot).toHaveBeenCalledWith(
      walletAddress,
    );
    expect(stellarTransactionService.buildUsdcTrustlineTx).toHaveBeenCalledWith(
      walletAddress,
    );
    expect(stellarTransactionService.submitSignedTx).toHaveBeenCalledWith(
      'signed-xdr',
      walletAddress,
    );
  });
});
