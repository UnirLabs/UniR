import { BadRequestException } from '@nestjs/common';
import { Asset, Keypair } from '@stellar/stellar-sdk';
import type { Cache } from 'cache-manager';

import { CacheKey } from '@/constants/cache.constant';
import { StellarService } from '@/libs/stellar/stellar.service';
import { createCacheKey } from '@/utils/cache.util';
import { StellarAccountService } from './stellar-account.service';
const usdcIssuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const usdcContractId =
  'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

const accountAddress = Keypair.random().publicKey();

describe('StellarAccountService', () => {
  let service: StellarAccountService;
  let getLedgerEntries: jest.Mock;
  let cacheGet: jest.Mock;
  let cacheSet: jest.Mock;
  let cacheValues: Map<string, unknown>;

  beforeEach(() => {
    cacheValues = new Map();
    cacheGet = jest.fn(async (key: string) => cacheValues.get(key));
    cacheSet = jest.fn(async (key: string, value: unknown) => {
      cacheValues.set(key, value);
    });
    getLedgerEntries = jest.fn();

    const stellarService = {
      rpc: { getLedgerEntries },
      usdcAsset: new Asset('USDC', usdcIssuer),
      usdcContractId,
      explorerUrl: {
        account: (address: string) =>
          `https://stellar.expert/account/${address}`,
      },
    } as unknown as StellarService;
    const cacheManager = {
      get: cacheGet,
      set: cacheSet,
    } as unknown as Cache;

    service = new StellarAccountService(stellarService, cacheManager);
  });

  it('reads account and USDC trustline state with one RPC call', async () => {
    getLedgerEntries.mockResolvedValue({
      entries: [
        {
          val: {
            type: 'account',
            value: {
              balance: 25_000_000n,
              numSubEntries: 3,
            },
          },
        },
        {
          val: {
            type: 'trustline',
            value: {
              balance: 12_345_678n,
              flags: 1,
            },
          },
        },
      ],
    });

    const status = await service.getAccountStatus(accountAddress);

    expect(status).toEqual({
      address: accountAddress,
      exists: true,
      xlm: {
        balance: '2.5000000',
        minimumBalance: '2.5000000',
      },
      usdc: {
        code: 'USDC',
        issuer: usdcIssuer,
        contractId: usdcContractId,
        hasTrustline: true,
        authorized: true,
        balance: '1.2345678',
      },
      canReceiveUsdc: true,
      explorerUrl: `https://stellar.expert/account/${accountAddress}`,
    });
    expect(getLedgerEntries).toHaveBeenCalledTimes(1);
    expect(getLedgerEntries).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'account' }),
      expect.objectContaining({ type: 'trustline' }),
    );
    expect(cacheSet).toHaveBeenCalledWith(
      createCacheKey(CacheKey.STELLAR_ACCOUNT_STATUS, accountAddress),
      status,
      5_000,
    );
  });

  it('uses the five-second cache and does not make a second RPC call', async () => {
    getLedgerEntries.mockResolvedValue({
      entries: [
        {
          val: {
            type: 'account',
            value: {
              balance: 10_000_000n,
              numSubEntries: 0,
            },
          },
        },
      ],
    });

    const firstStatus = await service.getAccountStatus(accountAddress);
    const secondStatus = await service.getAccountStatus(accountAddress);

    expect(secondStatus).toEqual(firstStatus);
    expect(getLedgerEntries).toHaveBeenCalledTimes(1);
    expect(cacheGet).toHaveBeenCalledTimes(2);
  });

  it('reports a missing account and an account without a trustline', async () => {
    getLedgerEntries.mockResolvedValueOnce({
      entries: [
        {
          val: {
            type: 'account',
            value: {
              balance: 10_000_000n,
              numSubEntries: 0,
            },
          },
        },
      ],
    });

    const withoutTrustline = await service.getAccountStatus(accountAddress);

    expect(withoutTrustline.exists).toBe(true);
    expect(withoutTrustline.xlm).toEqual({
      balance: '1.0000000',
      minimumBalance: '1.0000000',
    });
    expect(withoutTrustline.usdc).toMatchObject({
      hasTrustline: false,
      authorized: false,
      balance: '0.0000000',
    });
    expect(withoutTrustline.canReceiveUsdc).toBe(false);

    const missingAddress = Keypair.random().publicKey();
    getLedgerEntries.mockResolvedValueOnce({ entries: [] });
    const missing = await service.getAccountStatus(missingAddress);

    expect(missing).toMatchObject({
      address: missingAddress,
      exists: false,
      xlm: null,
      canReceiveUsdc: false,
    });
    expect(missing.usdc).toMatchObject({
      hasTrustline: false,
      authorized: false,
      balance: '0.0000000',
    });
  });

  it('asserts that an account can receive USDC', async () => {
    getLedgerEntries.mockResolvedValue({
      entries: [
        {
          val: {
            type: 'account',
            value: {
              balance: 10_000_000n,
              numSubEntries: 1,
            },
          },
        },
        {
          val: {
            type: 'trustline',
            value: {
              balance: 0n,
              flags: 1,
            },
          },
        },
      ],
    });

    await expect(
      service.assertCanReceiveUsdc(accountAddress),
    ).resolves.toBeUndefined();

    const unavailableAddress = Keypair.random().publicKey();
    getLedgerEntries.mockResolvedValueOnce({ entries: [] });
    await expect(
      service.assertCanReceiveUsdc(unavailableAddress),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
