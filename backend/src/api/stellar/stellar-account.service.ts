import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { Keypair, xdr } from '@stellar/stellar-sdk';
import type { Cache } from 'cache-manager';

import { CacheKey } from '@/constants/cache.constant';
import { ErrorCode } from '@/constants/error-code.constant';
import { ValidationException } from '@/exceptions/validation.exception';
import { StellarService } from '@/libs/stellar/stellar.service';
import { createCacheKey } from '@/utils/cache.util';
import { atomicToDecimal } from '@/utils/stellar-amount';

const ACCOUNT_STATUS_CACHE_TTL = 5_000;
const STROOPS_PER_RESERVE = 5_000_000n;
const BASE_ACCOUNT_SUBENTRIES = 2n;

export type StellarAccountStatus = {
  address: string;
  exists: boolean;
  xlm: {
    balance: string;
    minimumBalance: string;
  } | null;
  usdc: {
    code: string;
    issuer: string;
    contractId: string;
    hasTrustline: boolean;
    authorized: boolean;
    balance: string;
  };
  canReceiveUsdc: boolean;
  explorerUrl: string;
};

@Injectable()
export class StellarAccountService {
  constructor(
    private readonly stellarService: StellarService,
    @Inject(CACHE_MANAGER)
    private readonly cacheManager: Cache,
  ) {}

  /**
   * Reads the account and configured USDC trustline in one RPC request.
   *
   * The minimum balance intentionally ignores sponsorships and uses the
   * protocol's base reserve of 0.5 XLM per account subentry.
   */
  async getAccountStatus(address: string): Promise<StellarAccountStatus> {
    const cacheKey = createCacheKey(CacheKey.STELLAR_ACCOUNT_STATUS, address);
    const cached = await this.cacheManager.get<StellarAccountStatus>(cacheKey);

    if (cached) {
      return cached;
    }

    const accountKey = this.createAccountKey(address);
    const trustlineKey = this.createTrustlineKey(address);
    const response = await this.stellarService.rpc.getLedgerEntries(
      accountKey,
      trustlineKey,
    );

    const accountEntry = response.entries.find(
      (entry) => entry.val.type === 'account',
    );
    const trustlineEntry = response.entries.find(
      (entry) => entry.val.type === 'trustline',
    );
    const account =
      accountEntry?.val.type === 'account' ? accountEntry.val.value : null;
    const trustline =
      trustlineEntry?.val.type === 'trustline'
        ? trustlineEntry.val.value
        : null;
    const hasTrustline = trustline !== null;
    const authorized =
      hasTrustline &&
      (trustline.flags & xdr.TrustLineFlags.authorizedFlag.value) !== 0;
    const usdcBalance = trustline
      ? atomicToDecimal(trustline.balance.toString())
      : atomicToDecimal('0');
    const exists = account !== null;
    const status: StellarAccountStatus = {
      address,
      exists,
      xlm: account
        ? {
            balance: atomicToDecimal(account.balance.toString()),
            minimumBalance: this.getMinimumBalance(account.numSubEntries),
          }
        : null,
      usdc: {
        code: this.stellarService.usdcAsset.getCode(),
        issuer: this.stellarService.usdcAsset.getIssuer(),
        contractId: this.stellarService.usdcContractId,
        hasTrustline,
        authorized,
        balance: usdcBalance,
      },
      canReceiveUsdc: exists && hasTrustline && authorized,
      explorerUrl: this.stellarService.explorerUrl.account(address),
    };

    await this.cacheManager.set(cacheKey, status, ACCOUNT_STATUS_CACHE_TTL);

    return status;
  }

  async assertCanReceiveUsdc(address: string): Promise<void> {
    const status = await this.getAccountStatus(address);

    if (!status.exists) {
      throw new ValidationException(ErrorCode.STELLAR_ACCOUNT_NOT_FOUND);
    }

    if (!status.canReceiveUsdc) {
      throw new BadRequestException('Stellar account cannot receive USDC');
    }
  }

  private createAccountKey(address: string): xdr.LedgerKey {
    return xdr.LedgerKey.account(
      new xdr.LedgerKeyAccount({
        accountId: Keypair.fromPublicKey(address).xdrPublicKey(),
      }),
    );
  }

  private createTrustlineKey(address: string): xdr.LedgerKey {
    return xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({
        accountId: Keypair.fromPublicKey(address).xdrAccountId(),
        asset: this.stellarService.usdcAsset.toTrustLineXdrObject(),
      }),
    );
  }

  private getMinimumBalance(numSubEntries: number): string {
    const reserveStroops =
      (BASE_ACCOUNT_SUBENTRIES + BigInt(numSubEntries)) * STROOPS_PER_RESERVE;

    return atomicToDecimal(reserveStroops.toString());
  }
}
