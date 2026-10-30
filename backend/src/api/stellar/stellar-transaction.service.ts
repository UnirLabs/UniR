import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  BASE_FEE,
  FeeBumpTransaction,
  Operation,
  rpc,
  TransactionBuilder,
  WebAuth,
} from '@stellar/stellar-sdk';
import type { Cache } from 'cache-manager';

import { CacheKey } from '@/constants/cache.constant';
import { ErrorCode } from '@/constants/error-code.constant';
import { ValidationException } from '@/exceptions/validation.exception';
import { StellarNetwork } from '@/libs/stellar/config/stellar-config.type';
import { StellarService } from '@/libs/stellar/stellar.service';
import { createCacheKey } from '@/utils/cache.util';
import { StellarAccountService } from './stellar-account.service';

const TRUSTLINE_TRANSACTION_TIMEOUT = 300;
const TRANSACTION_POLL_ATTEMPTS = 30;

export type StellarTransactionStatus = 'SUCCESS' | 'FAILED' | 'PENDING';

export type StellarTransactionResult = {
  hash: string;
  status: StellarTransactionStatus;
  ledger?: number;
  explorerUrl: string;
};

@Injectable()
export class StellarTransactionService {
  constructor(
    private readonly stellarService: StellarService,
    private readonly stellarAccountService: StellarAccountService,
    @Inject(CACHE_MANAGER)
    private readonly cacheManager: Cache,
  ) {}

  async buildUsdcTrustlineTx(address: string): Promise<string> {
    const accountStatus =
      await this.stellarAccountService.getAccountStatus(address);

    if (!accountStatus.exists) {
      throw new ValidationException(ErrorCode.STELLAR_ACCOUNT_NOT_FOUND);
    }

    if (accountStatus.usdc.hasTrustline) {
      throw new ValidationException(ErrorCode.STELLAR_TRUSTLINE_EXISTS);
    }

    const account = await this.stellarService.rpc.getAccount(address);
    const transaction = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.stellarService.networkPassphrase,
    })
      .addOperation(
        Operation.changeTrust({
          asset: this.stellarService.usdcAsset,
        }),
      )
      .setTimeout(TRUSTLINE_TRANSACTION_TIMEOUT)
      .build();

    return transaction.toXDR();
  }

  async submitSignedTx(
    xdr: string,
    walletAddress: string,
  ): Promise<StellarTransactionResult> {
    const transaction = this.parseTransaction(xdr);

    if (transaction instanceof FeeBumpTransaction) {
      throw new ValidationException(
        ErrorCode.STELLAR_TX_INVALID,
        'Fee-bump transactions are not supported',
      );
    }

    if (transaction.source !== walletAddress) {
      throw new ValidationException(
        ErrorCode.STELLAR_TX_INVALID,
        'Stellar transaction source does not match wallet',
      );
    }

    let signedByWallet: boolean;
    try {
      signedByWallet = WebAuth.verifyTxSignedBy(transaction, walletAddress);
    } catch {
      signedByWallet = false;
    }

    if (!signedByWallet) {
      throw new ValidationException(
        ErrorCode.STELLAR_TX_INVALID,
        'Stellar transaction is not signed',
      );
    }

    const response = await this.stellarService.rpc.sendTransaction(transaction);
    await this.invalidateAccountStatusCache(walletAddress);

    switch (response.status) {
      case 'ERROR':
        throw new ValidationException(
          ErrorCode.STELLAR_TX_FAILED,
          `Stellar transaction failed: ${this.decodeResultCode(response.errorResult)}`,
        );
      case 'TRY_AGAIN_LATER':
        throw new ServiceUnavailableException(
          'Stellar transaction submission should be retried later',
        );
      case 'DUPLICATE':
      case 'PENDING':
        return await this.pollSubmittedTransaction(response.hash);
      default:
        return this.toTransactionResult(response.hash, 'PENDING');
    }
  }

  async fundWithFriendbot(
    address: string,
  ): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
    if (
      this.stellarService.network !== StellarNetwork.TESTNET ||
      !this.stellarService.friendbotUrl
    ) {
      throw new ValidationException(ErrorCode.STELLAR_FRIENDBOT_DISABLED);
    }

    const response = await this.stellarService.rpc.fundAddress(
      address,
      this.stellarService.friendbotUrl,
    );
    await this.invalidateAccountStatusCache(address);

    return response;
  }

  private parseTransaction(xdr: string) {
    try {
      return TransactionBuilder.fromXDR(
        xdr,
        this.stellarService.networkPassphrase,
      );
    } catch {
      throw new ValidationException(ErrorCode.STELLAR_TX_INVALID);
    }
  }

  private async pollSubmittedTransaction(
    hash: string,
  ): Promise<StellarTransactionResult> {
    const response = await this.stellarService.rpc.pollTransaction(hash, {
      attempts: TRANSACTION_POLL_ATTEMPTS,
    });

    switch (response.status) {
      case 'SUCCESS':
        return this.toTransactionResult(hash, 'SUCCESS', response.ledger);
      case 'FAILED':
        return this.toTransactionResult(hash, 'FAILED', response.ledger);
      default:
        return this.toTransactionResult(hash, 'PENDING');
    }
  }

  private toTransactionResult(
    hash: string,
    status: StellarTransactionStatus,
    ledger?: number,
  ): StellarTransactionResult {
    return {
      hash,
      status,
      ...(ledger === undefined ? {} : { ledger }),
      explorerUrl: this.stellarService.explorerUrl.tx(hash),
    };
  }

  private decodeResultCode(errorResult: unknown): string {
    if (!errorResult) {
      return 'unknown';
    }

    const rawResult = (errorResult as { result?: unknown }).result;
    const result =
      typeof rawResult === 'function'
        ? (rawResult as () => unknown).call(errorResult)
        : rawResult;
    if (result && typeof result === 'object') {
      const type = (result as { type?: unknown }).type;
      if (typeof type === 'string') {
        return type;
      }

      const switchMethod = (result as { switch?: () => unknown }).switch;
      if (typeof switchMethod === 'function') {
        const resultCode = switchMethod.call(result) as { name?: unknown };
        if (typeof resultCode?.name === 'string') {
          return resultCode.name;
        }
      }
    }

    return String(errorResult);
  }

  private async invalidateAccountStatusCache(address: string): Promise<void> {
    await this.cacheManager.del(
      createCacheKey(CacheKey.STELLAR_ACCOUNT_STATUS, address),
    );
  }
}
