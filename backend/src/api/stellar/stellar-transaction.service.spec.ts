import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  Account,
  Asset,
  BASE_FEE,
  Keypair,
  Networks,
  Operation,
  Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import type { Cache } from 'cache-manager';

import { CacheKey } from '@/constants/cache.constant';
import { StellarNetwork } from '@/libs/stellar/config/stellar-config.type';
import { StellarService } from '@/libs/stellar/stellar.service';
import { createCacheKey } from '@/utils/cache.util';
import { StellarAccountService } from './stellar-account.service';
import { StellarTransactionService } from './stellar-transaction.service';

const usdcIssuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const walletKeypair = Keypair.random();
const walletAddress = walletKeypair.publicKey();
const explorerUrl = 'https://stellar.expert/explorer/testnet/tx/';

const accountStatus = {
  address: walletAddress,
  exists: true,
  xlm: { balance: '10.0000000', minimumBalance: '1.0000000' },
  usdc: {
    code: 'USDC',
    issuer: usdcIssuer,
    contractId: 'CUSDC',
    hasTrustline: false,
    authorized: false,
    balance: '0.0000000',
  },
  canReceiveUsdc: false,
  explorerUrl: `https://stellar.expert/explorer/testnet/account/${walletAddress}`,
};

describe('StellarTransactionService', () => {
  let service: StellarTransactionService;
  let getAccount: jest.Mock;
  let sendTransaction: jest.Mock;
  let pollTransaction: jest.Mock;
  let fundAddress: jest.Mock;
  let getAccountStatus: jest.Mock;
  let cacheDel: jest.Mock;
  let stellarService: StellarService;

  beforeEach(() => {
    getAccount = jest.fn(async (address: string) => new Account(address, '1'));
    sendTransaction = jest.fn();
    pollTransaction = jest.fn();
    fundAddress = jest.fn();
    getAccountStatus = jest.fn(async () => accountStatus);
    cacheDel = jest.fn(async () => undefined);

    stellarService = {
      network: StellarNetwork.TESTNET,
      networkPassphrase: Networks.TESTNET,
      friendbotUrl: 'https://friendbot.stellar.org',
      usdcAsset: new Asset('USDC', usdcIssuer),
      rpc: {
        getAccount,
        sendTransaction,
        pollTransaction,
        fundAddress,
      },
      explorerUrl: {
        tx: (hash: string) => `${explorerUrl}${hash}`,
      },
    } as unknown as StellarService;

    service = new StellarTransactionService(
      stellarService,
      { getAccountStatus } as unknown as StellarAccountService,
      { del: cacheDel } as unknown as Cache,
    );
  });

  it('builds an unsigned USDC change-trust transaction', async () => {
    const now = Math.floor(Date.now() / 1000);
    const xdr = await service.buildUsdcTrustlineTx(walletAddress);
    const transaction = TransactionBuilder.fromXDR(
      xdr,
      Networks.TESTNET,
    ) as Transaction;

    expect(transaction.source).toBe(walletAddress);
    expect(transaction.fee).toBe(BASE_FEE);
    expect(Number(transaction.timeBounds?.maxTime)).toBeGreaterThanOrEqual(
      now + 300,
    );
    expect(Number(transaction.timeBounds?.maxTime)).toBeLessThanOrEqual(
      now + 301,
    );
    expect(transaction.operations).toHaveLength(1);
    expect(transaction.operations[0].type).toBe('changeTrust');
    expect(transaction.signatures).toHaveLength(0);
    expect(getAccount).toHaveBeenCalledWith(walletAddress);
  });

  it('rejects a missing account or an existing USDC trustline', async () => {
    getAccountStatus.mockResolvedValueOnce({
      ...accountStatus,
      exists: false,
    });
    await expect(
      service.buildUsdcTrustlineTx(walletAddress),
    ).rejects.toBeInstanceOf(BadRequestException);

    getAccountStatus.mockResolvedValueOnce({
      ...accountStatus,
      usdc: { ...accountStatus.usdc, hasTrustline: true },
    });
    await expect(
      service.buildUsdcTrustlineTx(walletAddress),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(getAccount).not.toHaveBeenCalled();
  });

  it('submits a wallet-signed transaction and returns its polled result', async () => {
    const xdr = await buildSignedTransaction(walletKeypair);
    sendTransaction.mockResolvedValue({ status: 'PENDING', hash: 'tx-hash' });
    pollTransaction.mockResolvedValue({ status: 'SUCCESS', ledger: 42 });

    await expect(service.submitSignedTx(xdr, walletAddress)).resolves.toEqual({
      hash: 'tx-hash',
      status: 'SUCCESS',
      ledger: 42,
      explorerUrl: `${explorerUrl}tx-hash`,
    });
    expect(sendTransaction).toHaveBeenCalledWith(expect.anything());
    expect(pollTransaction).toHaveBeenCalledWith('tx-hash', { attempts: 30 });
    expect(cacheDel).toHaveBeenCalledWith(
      createCacheKey(CacheKey.STELLAR_ACCOUNT_STATUS, walletAddress),
    );
  });

  it('returns pending after polling finds no transaction', async () => {
    const xdr = await buildSignedTransaction(walletKeypair);
    sendTransaction.mockResolvedValue({ status: 'DUPLICATE', hash: 'tx-hash' });
    pollTransaction.mockResolvedValue({ status: 'NOT_FOUND' });

    await expect(service.submitSignedTx(xdr, walletAddress)).resolves.toEqual({
      hash: 'tx-hash',
      status: 'PENDING',
      explorerUrl: `${explorerUrl}tx-hash`,
    });
  });

  it('rejects invalid sources, unsigned transactions, and fee bumps', async () => {
    const xdr = await buildSignedTransaction(walletKeypair);
    const otherAddress = Keypair.random().publicKey();

    await expect(
      service.submitSignedTx(xdr, otherAddress),
    ).rejects.toBeInstanceOf(BadRequestException);

    const unsigned = TransactionBuilder.fromXDR(
      xdr,
      Networks.TESTNET,
    ) as Transaction;
    unsigned.signatures.length = 0;
    await expect(
      service.submitSignedTx(unsigned.toXDR(), walletAddress),
    ).rejects.toBeInstanceOf(BadRequestException);

    const inner = TransactionBuilder.fromXDR(
      xdr,
      Networks.TESTNET,
    ) as Transaction;
    const feeBump = TransactionBuilder.buildFeeBumpTransaction(
      Keypair.random(),
      '1000',
      inner,
      Networks.TESTNET,
    );
    await expect(
      service.submitSignedTx(feeBump.toXDR(), walletAddress),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('maps RPC submission errors to HTTP exceptions with decoded result codes', async () => {
    const xdr = await buildSignedTransaction(walletKeypair);
    sendTransaction.mockResolvedValue({
      status: 'ERROR',
      hash: 'tx-hash',
      errorResult: { result: { type: 'txBadAuth' } },
    });

    await expect(service.submitSignedTx(xdr, walletAddress)).rejects.toThrow(
      'txBadAuth',
    );

    sendTransaction.mockResolvedValue({
      status: 'TRY_AGAIN_LATER',
      hash: 'tx-hash',
    });
    await expect(
      service.submitSignedTx(xdr, walletAddress),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('funds only configured testnet accounts and invalidates the status cache', async () => {
    const friendbotResponse = { txHash: 'friendbot-hash', ledger: 10 };
    fundAddress.mockResolvedValue(friendbotResponse);

    await expect(service.fundWithFriendbot(walletAddress)).resolves.toBe(
      friendbotResponse,
    );
    expect(fundAddress).toHaveBeenCalledWith(
      walletAddress,
      'https://friendbot.stellar.org',
    );
    expect(cacheDel).toHaveBeenCalledWith(
      createCacheKey(CacheKey.STELLAR_ACCOUNT_STATUS, walletAddress),
    );

    (stellarService as unknown as { network: StellarNetwork }).network =
      StellarNetwork.PUBLIC;
    await expect(
      service.fundWithFriendbot(walletAddress),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(fundAddress).toHaveBeenCalledTimes(1);
  });
});

async function buildSignedTransaction(keypair: Keypair): Promise<string> {
  const transaction = new TransactionBuilder(
    new Account(keypair.publicKey(), '1'),
    {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    },
  )
    .addOperation(
      Operation.changeTrust({
        asset: new Asset('USDC', usdcIssuer),
      }),
    )
    .setTimeout(300)
    .build();

  transaction.sign(keypair);
  return transaction.toXDR();
}
