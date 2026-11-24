import {
  BASE_FEE,
  Contract,
  nativeToScVal,
  Networks,
  rpc,
  scValToNative,
  TransactionBuilder,
  type xdr,
} from '@stellar/stellar-sdk';

import type {
  MarketPriceService,
  SnapshotSource,
} from '@/libs/market-price/market-price.service';

import type { KeeperDeployment } from './keeper-deployment';
import { encodeLazerPayload, pricedFeeds } from './lazer-payload';
import {
  check,
  currentTimestampUs,
  RPC_TIMEOUT_MS,
  simulationError,
  TX_TIMEOUT_SECONDS,
} from './testnet-safety';

export type VaultNavReading = {
  /** Ledger the simulation was evaluated against. */
  ledger: number;
  navPerShare: bigint;
  totalValue: bigint;
  totalSupply: bigint;
  usdcBalance: bigint;
  priceSource: SnapshotSource;
  /** True when the price service served last-known quotes after an upstream failure. */
  priceStale: boolean;
};

export type VaultReaderServer = Pick<
  rpc.Server,
  'getAccount' | 'getLatestLedger' | 'getNetwork' | 'simulateTransaction'
>;

export type VaultReaderOptions = {
  manifest: KeeperDeployment;
  marketPrice: MarketPriceService;
  rpcUrl?: string;
  /** Injected for tests; defaults to a Stellar RPC client for `rpcUrl`. */
  server?: VaultReaderServer;
};

function amount(value: unknown): bigint {
  check(
    typeof value === 'bigint' && value >= 0n && value < 1n << 127n,
    'Invalid on-chain NAV amount.',
  );
  return value;
}

/**
 * Read-only vault NAV view. Simulates `nav(prices)` with the public keeper account as
 * the simulation source only: it holds no secret key and can never sign or submit.
 */
export class VaultReader {
  private readonly server: VaultReaderServer;
  private networkChecked = false;

  constructor(private readonly options: VaultReaderOptions) {
    if (options.server) {
      this.server = options.server;
    } else {
      check(options.rpcUrl, 'Vault reader requires an RPC URL.');
      this.server = new rpc.Server(options.rpcUrl, { timeout: RPC_TIMEOUT_MS });
    }
  }

  get vault(): string {
    return this.options.manifest.contracts.vault;
  }

  async nav(): Promise<VaultNavReading> {
    if (!this.networkChecked) {
      check(
        (await this.server.getNetwork()).passphrase === Networks.TESTNET,
        'RPC network passphrase is not TESTNET.',
      );
      this.networkChecked = true;
    }
    const { manifest, marketPrice } = this.options;
    const [timestamp, snapshot, account] = await Promise.all([
      currentTimestampUs(this.server),
      marketPrice.get(),
      this.server.getAccount(manifest.keeper),
    ]);
    const prices: xdr.ScVal = nativeToScVal(
      encodeLazerPayload(
        timestamp,
        pricedFeeds(timestamp, snapshot, manifest.feeds),
      ),
      { type: 'bytes' },
    );
    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(new Contract(manifest.contracts.vault).call('nav', prices))
      .setTimeout(TX_TIMEOUT_SECONDS)
      .build();
    const result = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(result)) throw simulationError(result.error);
    check(
      rpc.Api.isSimulationSuccess(result) &&
        !rpc.Api.isSimulationRestore(result) &&
        result.result,
      'NAV view requires restoration or returned no result.',
    );
    check(
      Number.isSafeInteger(result.latestLedger) && result.latestLedger > 0,
      'Invalid simulation ledger.',
    );
    const nav = scValToNative(result.result.retval) as unknown;
    check(
      nav !== null && typeof nav === 'object' && !Array.isArray(nav),
      'Invalid on-chain NAV view.',
    );
    const view = nav as Record<string, unknown>;
    const navPerShare = amount(view.nav_per_share);
    check(navPerShare > 0n, 'Invalid on-chain NAV per share.');
    return {
      ledger: result.latestLedger,
      navPerShare,
      totalValue: amount(view.total_value),
      totalSupply: amount(view.total_supply),
      usdcBalance: amount(view.usdc_balance),
      priceSource: snapshot.source,
      priceStale: snapshot.feeds.some((feed) => feed.stale),
    };
  }
}
