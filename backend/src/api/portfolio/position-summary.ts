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
    const data = readData(record.payload);
    const typeLabel = KeeperEventType[record.type] ?? 'UNKNOWN';

    if (record.type === KeeperEventType.DEPOSIT) {
      const s = parseNonNegBigInt(data.shares, 'shares');
      const u = parseNonNegBigInt(data.usdc_amount, 'usdc_amount');
      totalDeposited += u;
      costBasis += u;
      shares += s;
      if (firstDepositLedger === null) firstDepositLedger = record.ledger;
      lastEventLedger = record.ledger;
      events.push({
        eventId: record.eventId,
        type: record.type,
        typeLabel,
        txHash: record.txHash,
        ledger: record.ledger,
        shares: s.toString(),
        usdcAmount: u.toString(),
        payouts: null,
        createdAt: record.createdAt,
      });
    } else if (record.type === KeeperEventType.REDEEM) {
      const s = parseNonNegBigInt(data.shares, 'shares');
      const u = parseNonNegBigInt(data.usdc_amount, 'usdc_amount');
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
      lastEventLedger = record.ledger;
      events.push({
        eventId: record.eventId,
        type: record.type,
        typeLabel,
        txHash: record.txHash,
        ledger: record.ledger,
        shares: s.toString(),
        usdcAmount: u.toString(),
        payouts: null,
        createdAt: record.createdAt,
      });
    } else if (record.type === KeeperEventType.REDEEM_IN_KIND) {
      const s = parseNonNegBigInt(data.shares, 'shares');
      const payouts = parsePayouts(data.payouts);
      inKindShares += s;
      for (const payout of payouts) {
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
      lastEventLedger = record.ledger;
      events.push({
        eventId: record.eventId,
        type: record.type,
        typeLabel,
        txHash: record.txHash,
        ledger: record.ledger,
        shares: s.toString(),
        usdcAmount: null,
        payouts,
        createdAt: record.createdAt,
      });
    }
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
