import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  nativeToScVal,
  Networks,
  rpc,
  scValToNative,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import { FixedPriceProvider } from '@/libs/market-price/fixed-price.provider';
import {
  MarketPriceService,
  type SnapshotSource,
} from '@/libs/market-price/market-price.service';
import type { KeeperDeployment } from '@/libs/soroban/keeper-deployment';
import { encodeLazerPayload, pricedFeeds } from '@/libs/soroban/lazer-payload';
import {
  assertTestnet,
  check,
  currentTimestampUs,
  keeperSwapFeeCap,
  RPC_TIMEOUT_MS,
  simulationError,
  TX_TIMEOUT_SECONDS,
} from '@/libs/soroban/testnet-safety';

import type { Basket } from './keeper-planner';
import type { KeeperConfig } from './keeper.config';
import type { SwapIntent } from './keeper.entity';

export type SwapRecord = {
  token_in: string;
  token_out: string;
  amount_in: bigint;
  amount_out: bigint;
  ledger: number;
};
function struct(value: unknown): Record<string, any> {
  check(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    'Invalid on-chain keeper view.',
  );
  return value as Record<string, any>;
}
function amount(value: unknown): bigint {
  check(
    typeof value === 'bigint' && value >= 0n && value < 1n << 127n,
    'Invalid on-chain amount.',
  );
  return value;
}
function positivePrice(value: unknown): bigint {
  check(
    typeof value === 'bigint' && value > 0n && value < 1n << 63n,
    'Invalid on-chain price.',
  );
  return value;
}
function priceExponent(value: unknown): number {
  check(
    typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= -18 &&
      value <= 18,
    'Invalid on-chain price exponent.',
  );
  return value;
}
export function matchesRecord(intent: SwapIntent, record: SwapRecord): boolean {
  return (
    record.token_in === intent.tokenIn &&
    record.token_out === intent.tokenOut &&
    record.amount_in === BigInt(intent.amountIn) &&
    record.amount_out >= BigInt(intent.minOut) &&
    Number.isSafeInteger(record.ledger) &&
    record.ledger > 0
  );
}

export class KeeperChain {
  readonly server: rpc.Server;
  readonly manifest: KeeperDeployment;
  private readonly maxSwapFee = keeperSwapFeeCap();
  private readonly key: Keypair;
  private readonly marketPrice: MarketPriceService;
  private lastSource: SnapshotSource = 'fixed';
  constructor(config: KeeperConfig, marketPrice?: MarketPriceService) {
    check(
      config.enabled && config.manifest && config.secretKey && config.rpcUrl,
      'Keeper is disabled or incomplete.',
    );
    this.manifest = config.manifest;
    this.key = Keypair.fromSecret(config.secretKey);
    this.server = new rpc.Server(config.rpcUrl, { timeout: RPC_TIMEOUT_MS });
    this.marketPrice =
      marketPrice ??
      new MarketPriceService({
        provider: new FixedPriceProvider(),
        feeds: config.manifest.feeds,
      });
  }
  get priceSource(): SnapshotSource {
    return this.lastSource;
  }
  private async raw(method: string, args: xdr.ScVal[]): Promise<Transaction> {
    const account = await this.server.getAccount(this.manifest.keeper);
    return new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        new Contract(this.manifest.contracts.vault).call(method, ...args),
      )
      .setTimeout(TX_TIMEOUT_SECONDS)
      .build();
  }
  async read(
    method: string,
    args: xdr.ScVal[] = [],
    minLedger = 0,
  ): Promise<unknown> {
    const result = await this.server.simulateTransaction(
      await this.raw(method, args),
    );
    if (rpc.Api.isSimulationError(result)) throw simulationError(result.error);
    check(
      rpc.Api.isSimulationSuccess(result) &&
        !rpc.Api.isSimulationRestore(result) &&
        result.result,
      'View requires restoration or returned no result; unresolved.',
    );
    check(
      Number.isSafeInteger(result.latestLedger) &&
        result.latestLedger >= minLedger,
      'Stale simulation ledger; outcome unresolved.',
    );
    return scValToNative(result.result.retval);
  }
  async verify(): Promise<{ reserveBps: number; slippageBps: number }> {
    await assertTestnet(this.server);
    await currentTimestampUs(this.server);
    const m = this.manifest;
    await Promise.all(
      [
        [m.contracts.vault, m.wasmHashes.indexVault],
        [m.contracts.oracle, m.wasmHashes.mockPythLazer],
        [m.contracts.mockSodax, m.wasmHashes.mockSodax],
      ].map(async ([id, hash]) => {
        const instance = await this.server.getContractInstance(id);
        check(
          instance.executable.type === 'contractExecutableWasm' &&
            Buffer.from(instance.executable.wasmHash.value).toString('hex') ===
              hash,
          'On-chain WASM differs from keeper manifest.',
        );
      }),
    );
    // Independent simulated views can share the same account sequence: none submit.
    const [configView, executionView, constituents] = await Promise.all([
      this.read('config'),
      this.read('execution_config'),
      this.read('constituents'),
    ]);
    const cfg = struct(configView);
    const execution = struct(executionView);
    check(
      cfg.admin === m.issuer &&
        cfg.usdc === m.contracts.usdc &&
        cfg.oracle === m.contracts.oracle &&
        cfg.paused === false,
      'Vault config differs from keeper deployment or is paused.',
    );
    check(
      execution.keeper === m.keeper &&
        execution.asset_manager === m.contracts.mockSodax &&
        execution.reserve_bps === 1000 &&
        execution.max_slippage_bps === 100,
      'Execution config differs from approved keeper/reserve/slippage.',
    );
    check(
      Array.isArray(constituents) &&
        constituents.length === m.feeds.length &&
        m.feeds.every((feed, i) => {
          const h = struct(constituents[i]);
          return (
            h.token === feed.token &&
            h.feed_id === feed.feedId &&
            h.weight_bps === feed.weightBps &&
            h.decimals === 7
          );
        }),
      'On-chain basket differs from public manifest.',
    );
    return {
      reserveBps: execution.reserve_bps,
      slippageBps: execution.max_slippage_bps,
    };
  }
  async prices(): Promise<xdr.ScVal> {
    const [timestamp, snapshot] = await Promise.all([
      currentTimestampUs(this.server),
      this.marketPrice.get(),
    ]);
    this.lastSource = snapshot.source;
    return nativeToScVal(
      encodeLazerPayload(
        timestamp,
        pricedFeeds(timestamp, snapshot, this.manifest.feeds),
      ),
      {
        type: 'bytes',
      },
    );
  }
  async snapshot(): Promise<Basket> {
    const execution = await this.verify();
    const nav = struct(await this.read('nav', [await this.prices()]));
    check(
      Array.isArray(nav.holdings) &&
        nav.holdings.length === this.manifest.feeds.length,
      'Invalid NAV holdings.',
    );
    return {
      ...execution,
      cash: amount(nav.usdc_balance),
      nav: amount(nav.total_value),
      supply: amount(nav.total_supply),
      holdings: this.manifest.feeds.map((f, i) => {
        const h = struct(nav.holdings[i]);
        check(h.token === f.token, 'Invalid NAV holding token.');
        return {
          token: f.token,
          weightBps: f.weightBps,
          balance: amount(h.balance),
          price: positivePrice(h.price),
          exponent: priceExponent(h.exponent),
          value: amount(h.value),
        };
      }),
    };
  }
  async record(intentId: string, minLedger = 0): Promise<SwapRecord | null> {
    const result = await this.read(
      'swap_record',
      [nativeToScVal(Buffer.from(intentId, 'hex'), { type: 'bytes' })],
      minLedger,
    );
    if (result === null || result === undefined) return null;
    const r = struct(result);
    check(
      typeof r.token_in === 'string' &&
        typeof r.token_out === 'string' &&
        Number.isSafeInteger(r.ledger),
      'Invalid swap receipt.',
    );
    return {
      token_in: r.token_in,
      token_out: r.token_out,
      amount_in: amount(r.amount_in),
      amount_out: amount(r.amount_out),
      ledger: r.ledger,
    };
  }
  async prepare(intent: SwapIntent): Promise<{
    tx: Transaction;
    submissionLedger: string;
    validUntil: string;
  }> {
    await this.verify();
    check(
      intent.vault === this.manifest.contracts.vault &&
        intent.signer === this.key.publicKey() &&
        BigInt(intent.minOut) > 0n,
      'Invalid keeper intent identity/minimum.',
    );
    const args = [
      nativeToScVal(Buffer.from(intent.intentId, 'hex'), { type: 'bytes' }),
      new Address(intent.tokenIn).toScVal(),
      new Address(intent.tokenOut).toScVal(),
      nativeToScVal(BigInt(intent.amountIn), { type: 'i128' }),
      nativeToScVal(BigInt(intent.minOut), { type: 'i128' }),
      await this.prices(),
    ];
    const raw = await this.raw('execute_swap', args); // Exact ABI: no deadline argument.
    const simulation = await this.server.simulateTransaction(raw);
    if (rpc.Api.isSimulationError(simulation))
      throw simulationError(simulation.error);
    check(
      rpc.Api.isSimulationSuccess(simulation) &&
        !rpc.Api.isSimulationRestore(simulation) &&
        simulation.result,
      'Swap requires restore or has no simulation result.',
    );
    const auth = simulation.result.auth;
    check(
      auth.length === 1 &&
        auth.every(
          (a) => a.credentials.type === 'sorobanCredentialsSourceAccount',
        ),
      'Keeper accepts source-account authorization only.',
    );
    const invocation = auth[0].rootInvocation.function;
    check(
      invocation.type === 'sorobanAuthorizedFunctionTypeContractFn' &&
        Address.fromScAddress(invocation.value.contractAddress).toString() ===
          intent.vault &&
        invocation.value.functionName.toString() === 'execute_swap' &&
        invocation.value.args.length === args.length &&
        invocation.value.args.every(
          (arg, i) => arg.toXDR('base64') === args[i].toXDR('base64'),
        ),
      'Unexpected keeper authorization root.',
    );
    const tx = rpc.assembleTransaction(raw, simulation).build();
    check(
      BigInt(tx.fee) <= this.maxSwapFee && BigInt(tx.fee) > 0n,
      'Keeper transaction exceeds fee ceiling.',
    );
    await assertTestnet(this.server); // Immediately before signature, not just startup.
    await currentTimestampUs(this.server);
    const ledger = await this.server.getLatestLedger();
    check(
      Number(tx.timeBounds?.maxTime) > Number(ledger.closeTime),
      'Prepared keeper transaction is already expired.',
    );
    tx.sign(this.key);
    check(
      tx.source === this.key.publicKey() &&
        tx.signatures.length === 1 &&
        this.key.verify(tx.hash(), tx.signatures[0].signature),
      'Invalid source-account transaction signature.',
    );
    return {
      tx,
      submissionLedger: String(ledger.sequence),
      validUntil: tx.timeBounds!.maxTime,
    };
  }
  /** Verify the actual transaction, not merely a provider status string. */
  receiptMatches(
    intent: SwapIntent,
    response: rpc.Api.GetSuccessfulTransactionResponse,
    record: SwapRecord,
  ): boolean {
    try {
      const tx = TransactionBuilder.fromXDR(
        response.envelopeXdr,
        Networks.TESTNET,
      );
      if (
        !(tx instanceof Transaction) ||
        response.feeBump ||
        Buffer.from(tx.hash()).toString('hex') !== intent.txHash ||
        response.txHash !== intent.txHash ||
        tx.source !== intent.signer ||
        response.resultXdr.result.type !== 'txSuccess' ||
        tx.operations.length !== 1 ||
        !response.returnValue
      )
        return false;
      const operation = tx.operations[0];
      if (
        operation.type !== 'invokeHostFunction' ||
        operation.func.type !== 'hostFunctionTypeInvokeContract'
      )
        return false;
      const call = operation.func.value;
      const args = call.args.map(scValToNative);
      return (
        Address.fromScAddress(call.contractAddress).toString() ===
          intent.vault &&
        call.functionName.toString() === 'execute_swap' &&
        args.length === 6 &&
        args[0] instanceof Uint8Array &&
        Buffer.from(args[0]).toString('hex') === intent.intentId &&
        args[1] === intent.tokenIn &&
        args[2] === intent.tokenOut &&
        args[3] === BigInt(intent.amountIn) &&
        args[4] === BigInt(intent.minOut) &&
        matchesRecord(intent, record) &&
        record.ledger === response.ledger &&
        scValToNative(response.returnValue) === record.amount_out
      );
    } catch {
      return false;
    }
  }
}
