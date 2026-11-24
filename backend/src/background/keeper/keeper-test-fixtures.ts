import { Asset, Keypair, Networks, StrKey } from '@stellar/stellar-sdk';

import type {
  KeeperDeployment,
  PublicDeploymentV1,
} from '@/libs/soroban/keeper-deployment';
import { FEEDS } from '@/libs/soroban/lazer-payload';

import type { KeeperConfig } from './keeper.config';
import { SwapIntent, SwapSide, SwapStatus } from './keeper.entity';

export const contractId = (byte: number) =>
  StrKey.encodeContract(Buffer.alloc(32, byte));
export function fixture() {
  const key = Keypair.random();
  const issuer = Keypair.random().publicKey();
  const usdcIssuer = Keypair.random().publicKey();
  const receipt = {
    status: 'SUCCESS' as const,
    hash: 'a'.repeat(64),
    ledger: 100,
  };
  const prior: PublicDeploymentV1 = {
    version: 1,
    network: 'TESTNET',
    networkPassphrase: Networks.TESTNET,
    mockOracle: true,
    runId: 'test',
    createdAt: '2026-11-04T00:00:00Z',
    issuer,
    usdcIssuer,
    contracts: {
      vault: contractId(1),
      oracle: contractId(2),
      usdc: new Asset('USDC', usdcIssuer).contractId(Networks.TESTNET),
    },
    feeds: FEEDS.map((f) => ({
      ...f,
      token: new Asset(f.code, issuer).contractId(Networks.TESTNET),
      weightBps: 2500,
    })),
    wasmHashes: { indexVault: '1'.repeat(64), mockPythLazer: '2'.repeat(64) },
    transactions: { deploy: receipt },
  };
  const manifest: KeeperDeployment = {
    ...prior,
    version: 2,
    contracts: { ...prior.contracts, mockSodax: contractId(3) },
    wasmHashes: {
      ...prior.wasmHashes,
      indexVault: '3'.repeat(64),
      mockSodax: '4'.repeat(64),
    },
    keeper: key.publicKey(),
    executionStartLedger: 100,
    history: [prior],
    upgrades: [
      {
        createdAt: prior.createdAt,
        fromWasmHash: prior.wasmHashes.indexVault,
        toWasmHash: '3'.repeat(64),
        transactions: { set_execution: receipt },
      },
    ],
  };
  const config: KeeperConfig = {
    enabled: true,
    mode: 'execute',
    pollIntervalMs: 5000,
    minLeg: '100000',
    lowWatermarkBps: 5000,
    startLedger: 100,
    manifest,
    secretKey: key.secret(),
    rpcUrl: 'https://soroban-testnet.stellar.org',
  };
  const intent = Object.assign(new SwapIntent(), {
    intentId: 'b'.repeat(64),
    vault: manifest.contracts.vault,
    signer: manifest.keeper,
    triggerEvent: 'deposit:1',
    side: SwapSide.BUY,
    legIndex: 0,
    tokenIn: manifest.contracts.usdc,
    tokenOut: manifest.feeds[0].token,
    amountIn: '2250000',
    minOut: '22275',
    status: SwapStatus.PLANNED,
    txHash: null,
    validUntil: null,
    submissionLedger: null,
    amountOut: null,
    error: null,
  });
  return { key, manifest, prior, config, intent };
}
