import {
  KeeperEventType,
  type VaultEvent,
} from '@/background/keeper/keeper.entity';

export type PortfolioEventPayout = {
  token: string;
  amount: string;
};

export type PortfolioEventItem = {
  eventId: string;
  type: KeeperEventType;
  typeLabel: string;
  txHash: string | null;
  ledger: string;
  shares: string;
  usdcAmount: string | null;
  payouts: PortfolioEventPayout[] | null;
  createdAt: Date;
};

export type PositionSummary = {
  sharesFromEvents: string;
  totalDepositedUsdc: string;
  totalRedeemedUsdc: string;
  costBasisUsdc: string;
  realizedPnlUsdc: string;
  inKindShares: string;
  inKindPayouts: PortfolioEventPayout[];
  basisIncomplete: boolean;
  firstDepositLedger: string | null;
  lastEventLedger: string | null;
  events: PortfolioEventItem[];
};

export type PortfolioVaultEventRecord = Pick<
  VaultEvent,
  'eventId' | 'type' | 'txHash' | 'ledger' | 'payload' | 'createdAt'
>;

function parseNonNegBigInt(value: unknown, field: string): bigint {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new Error(
      `Invalid unsigned integer field "${field}" in vault event.`,
    );
  }
  return BigInt(value);
}

function readData(payload: Record<string, unknown>): Record<string, unknown> {
  const data = payload?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Malformed vault event payload.');
  }
  return data as Record<string, unknown>;
}

function parsePayouts(raw: unknown): PortfolioEventPayout[] {
  if (!Array.isArray(raw)) {
    throw new Error('Invalid payouts array in redeem_in_kind event.');
  }
  return raw.map((entry) => {
    if (!Array.isArray(entry) || entry.length !== 2) {
      throw new Error('Invalid payout tuple in redeem_in_kind event.');
    }
    const [token, amount] = entry;
    if (typeof token !== 'string' || token.length === 0) {
      throw new Error('Invalid payout token in redeem_in_kind event.');
    }
    const parsedAmount = parseNonNegBigInt(amount, 'payout.amount');
    return { token, amount: parsedAmount.toString() };
  });
}

/** Investor address from the indexed `topics[1]` (same JSON path as the DB index). */
export function eventInvestor(payload: Record<string, unknown>): string {
  const topics = payload?.topics;
  const investor = Array.isArray(topics) ? topics[1] : undefined;
  if (typeof investor !== 'string' || investor.length === 0) {
    throw new Error('Missing investor topic in vault event.');
  }
  return investor;
}

/** Decodes one DEPOSIT / REDEEM / REDEEM_IN_KIND row; other types return null. */
export function decodeInvestorEvent(
  record: PortfolioVaultEventRecord,
): PortfolioEventItem | null {
  if (
    record.type !== KeeperEventType.DEPOSIT &&
    record.type !== KeeperEventType.REDEEM &&
    record.type !== KeeperEventType.REDEEM_IN_KIND
  ) {
    return null;
  }
  const data = readData(record.payload);
  const inKind = record.type === KeeperEventType.REDEEM_IN_KIND;
  return {
    eventId: record.eventId,
    type: record.type,
    typeLabel: KeeperEventType[record.type] ?? 'UNKNOWN',
    txHash: record.txHash,
    ledger: record.ledger,
    shares: parseNonNegBigInt(data.shares, 'shares').toString(),
    usdcAmount: inKind
      ? null
      : parseNonNegBigInt(data.usdc_amount, 'usdc_amount').toString(),
    payouts: inKind ? parsePayouts(data.payouts) : null,
    createdAt: record.createdAt,
  };
}

/**
 * Average-cost position calculation across chronological investor vault events.
 *
 * - DEPOSIT adds USDC to cost basis and mints shares.
 * - REDEEM removes proportional cost basis (`cost * sharesOut / sharesHeld`)
 *   and books `usdcOut - removed` as realized PnL.
 * - REDEEM_IN_KIND removes proportional cost basis only; in-kind token payouts
 *   have no execution price in the event and are tracked separately without
 *   contributing to realized PnL.
 * - If a redemption exceeds tracked shares (e.g. shares received via SEP-41
 *   transfer), remaining cost basis and shares clamp to 0 and `basisIncomplete`
 *   is flagged.
 */
export function summarizePosition(
  records: readonly PortfolioVaultEventRecord[],
): PositionSummary {
  let shares = 0n;
  let costBasis = 0n;
  let totalDeposited = 0n;
  let totalRedeemed = 0n;
  let realizedPnl = 0n;
  let inKindShares = 0n;
  let basisIncomplete = false;
  let firstDepositLedger: string | null = null;
  let lastEventLedger: string | null = null;
  const inKindByToken = new Map<string, bigint>();
  const events: PortfolioEventItem[] = [];

  for (const record of records) {
    const item = decodeInvestorEvent(record);
    if (!item) continue;
    const s = BigInt(item.shares);

    if (item.type === KeeperEventType.DEPOSIT) {
      const u = BigInt(item.usdcAmount!);
      totalDeposited += u;
      costBasis += u;
      shares += s;
      if (firstDepositLedger === null) firstDepositLedger = record.ledger;
    } else if (item.type === KeeperEventType.REDEEM) {
      const u = BigInt(item.usdcAmount!);
      totalRedeemed += u;
      if (shares === 0n || s > shares) {
        basisIncomplete = true;
        const removed = costBasis;
        realizedPnl += u - removed;
        costBasis = 0n;
        shares = 0n;
      } else {
        const removed = (costBasis * s) / shares;
        realizedPnl += u - removed;
        costBasis -= removed;
        shares -= s;
      }
    } else {
      inKindShares += s;
      for (const payout of item.payouts ?? []) {
        const amt = BigInt(payout.amount);
        if (amt > 0n) {
          inKindByToken.set(
            payout.token,
            (inKindByToken.get(payout.token) ?? 0n) + amt,
          );
        }
      }
      if (shares === 0n || s > shares) {
        basisIncomplete = true;
        costBasis = 0n;
        shares = 0n;
      } else {
        const removed = (costBasis * s) / shares;
        costBasis -= removed;
        shares -= s;
      }
    }
    lastEventLedger = record.ledger;
    events.push(item);
  }

  return {
    sharesFromEvents: shares.toString(),
    totalDepositedUsdc: totalDeposited.toString(),
    totalRedeemedUsdc: totalRedeemed.toString(),
    costBasisUsdc: costBasis.toString(),
    realizedPnlUsdc: realizedPnl.toString(),
    inKindShares: inKindShares.toString(),
    inKindPayouts: Array.from(inKindByToken.entries()).map(
      ([token, amount]) => ({
        token,
        amount: amount.toString(),
      }),
    ),
    basisIncomplete,
    firstDepositLedger,
    lastEventLedger,
    events,
  };
}
