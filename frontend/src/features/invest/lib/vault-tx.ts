import {
  Address,
  Contract,
  nativeToScVal,
  scValToNative,
  TransactionBuilder,
  type Account,
  type Transaction,
  type xdr
} from "@stellar/stellar-sdk";
import { z } from "zod";

import { contractsConfig } from "@/config/contracts.config";

import { formatUnits } from "@/lib/format-units";

import { getMockPrices } from "@/features/vault/api/get-mock-prices.api";
import { encodeLazerPayload, mockPrices } from "@/features/vault/lib/lazer-payload";

/** Prepared fees (inclusive of Soroban resources/rent) up to this are signed without extra consent. */
export const MAX_PREPARED_FEE_STROOPS = 20_000_000n; // 2 testnet XLM
/** Absolute ceiling, even with explicit investor consent (TTL/rent extensions can cost more). */
export const HARD_FEE_LIMIT_STROOPS = 100_000_000n; // 10 testnet XLM
export const TX_TIMEOUT_SECONDS = 120;
/** Per-operation inclusion fee for classic (trustline) transactions. */
export const CLASSIC_FEE = "1000";

export type VaultMethod = "deposit" | "redeem" | "redeem_in_kind";

const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });

/** TESTNET MOCK ONLY: prices from backend oracle endpoint, built immediately before each simulation. */
async function freshPricePayload(now = Date.now()): Promise<Uint8Array> {
  const prices = await getMockPrices();
  const timestamp = BigInt(now - 2000) * 1000n;
  return encodeLazerPayload(timestamp, mockPrices(timestamp, contractsConfig.feeds, prices));
}

export async function depositArgs(
  from: string,
  usdcAmount: bigint,
  minShares: bigint,
  payload?: Uint8Array
): Promise<xdr.ScVal[]> {
  const resolved = payload ?? (await freshPricePayload());
  return [
    new Address(from).toScVal(),
    i128(usdcAmount),
    i128(minShares),
    nativeToScVal(resolved, { type: "bytes" })
  ];
}

export async function redeemArgs(
  from: string,
  shares: bigint,
  minUsdc: bigint,
  payload?: Uint8Array
): Promise<xdr.ScVal[]> {
  const resolved = payload ?? (await freshPricePayload());
  return [
    new Address(from).toScVal(),
    i128(shares),
    i128(minUsdc),
    nativeToScVal(resolved, { type: "bytes" })
  ];
}

export function redeemInKindArgs(from: string, shares: bigint): xdr.ScVal[] {
  return [new Address(from).toScVal(), i128(shares)];
}

export function buildVaultInvocation(
  account: Account,
  method: VaultMethod,
  args: xdr.ScVal[]
): Transaction {
  return new TransactionBuilder(account, {
    fee: "100",
    networkPassphrase: contractsConfig.networkPassphrase
  })
    .addOperation(new Contract(contractsConfig.vault).call(method, ...args))
    .setTimeout(TX_TIMEOUT_SECONDS)
    .build();
}

export function assertFeeCap(fee: string | bigint, cap = MAX_PREPARED_FEE_STROOPS): bigint {
  const value = BigInt(fee);
  if (cap > HARD_FEE_LIMIT_STROOPS) cap = HARD_FEE_LIMIT_STROOPS;
  if (value > cap) {
    throw new Error(
      `The prepared network fee (${formatUnits(value)} XLM) exceeds the ${formatUnits(cap)} XLM safety cap. Nothing was signed.`
    );
  }
  return value;
}

const amount = z.union([z.bigint(), z.string().regex(/^\d+$/)]).pipe(z.coerce.bigint());
const PayoutsSchema = z.array(z.tuple([z.string().refine((value) => value.length === 56), amount]));

/** i128 return values of deposit/redeem; never a JS number. */
export function decodeAmount(value: xdr.ScVal | undefined): bigint {
  if (!value) throw new Error("The transaction returned no value.");
  return amount.parse(scValToNative(value));
}

export function decodePayouts(value: xdr.ScVal | undefined): [string, bigint][] {
  if (!value) throw new Error("The transaction returned no value.");
  return PayoutsSchema.parse(scValToNative(value));
}

/** Short, public result code such as `txFailed/invokeHostFunctionTrapped`. */
export function transactionResultCode(result: xdr.TransactionResult | undefined): string {
  if (!result) return "unknown";
  try {
    const outer = result.result;
    const operation = "results" in outer ? outer.results[0] : undefined;
    const inner =
      operation?.type === "opInner"
        ? (operation.tr.value as { type?: unknown } | undefined)?.type
        : operation?.type;
    return typeof inner === "string" ? `${outer.type}/${inner}` : outer.type;
  } catch {
    return "unknown";
  }
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
