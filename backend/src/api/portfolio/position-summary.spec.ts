import { KeeperEventType } from '@/background/keeper/keeper.entity';

import {
  summarizePosition,
  type PortfolioVaultEventRecord,
} from './position-summary';

const INVESTOR = 'GCZH5LHQCFV37ROQW7ASWFCPR3DUSTLVNSHSNUX7H7CLESFKOKZWCENN';
const USDC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
const AAPL = 'CDWRNMT73UJQTOAKELN5EK5QDB2YJVQHEBA4IIW6YPA4AOGWRC2Z5G2N';
const NVDA = 'CCKYXWPZ6P6IDYMGET2RBZMOLIQC7C76KU3JV7JMOWSPP4CYY4RFFLJS';
const TSLA = 'CCJIXJ7ZU7WZ2OTOQIIIEEGARGRKCLZHHFIEYFQZ3ZMXGTZSL3TQHALI';
const SPY = 'CC7SC7CCDZVKPEZFTZ6R2BFPYZ7X7OR7WQSQ3PC4NEZ7RD4DDRS2IP4H';

function makeEvent(
  index: number,
  type: KeeperEventType,
  ledger: string,
  data: Record<string, unknown>,
): PortfolioVaultEventRecord {
  const topicName =
    type === KeeperEventType.DEPOSIT
      ? 'deposit'
      : type === KeeperEventType.REDEEM
        ? 'redeem'
        : 'redeem_in_kind';
  return {
    eventId: `vault:${ledger}-${index}`,
    type,
    txHash: `${index}`.padStart(64, 'a'),
    ledger,
    payload: {
      topics: [topicName, INVESTOR],
      data,
    },
    createdAt: new Date(1793783657000 + index * 1000),
  };
}

describe('summarizePosition', () => {
  it('returns zeroed summary when there are no events', () => {
    const result = summarizePosition([]);
    expect(result).toEqual({
      sharesFromEvents: '0',
      totalDepositedUsdc: '0',
      totalRedeemedUsdc: '0',
      costBasisUsdc: '0',
      realizedPnlUsdc: '0',
      inKindShares: '0',
      inKindPayouts: [],
      basisIncomplete: false,
      firstDepositLedger: null,
      lastEventLedger: null,
      events: [],
    });
  });

  it('reproduces exact average-cost summary for the 12 testnet vault events', () => {
    const events: PortfolioVaultEventRecord[] = [
      makeEvent(1, KeeperEventType.DEPOSIT, '5552006', {
        nav: '401',
        shares: '24875',
        price_ts: '1793783657000000',
        usdc_amount: '10000000',
      }),
      makeEvent(2, KeeperEventType.DEPOSIT, '5552177', {
        nav: '10000145',
        shares: '24875',
        price_ts: '1793784508000000',
        usdc_amount: '10000000',
      }),
      makeEvent(3, KeeperEventType.DEPOSIT, '5552291', {
        nav: '20000053',
        shares: '24875',
        price_ts: '1793785078000000',
        usdc_amount: '10000000',
      }),
      makeEvent(4, KeeperEventType.DEPOSIT, '5552410', {
        nav: '30000020',
        shares: '24875',
        price_ts: '1793785675000000',
        usdc_amount: '10000000',
      }),
      makeEvent(5, KeeperEventType.REDEEM, '5552748', {
        nav: '40000008',
        shares: '8955',
        price_ts: '1793787359000000',
        usdc_amount: '3599964',
      }),
      makeEvent(6, KeeperEventType.REDEEM, '5552834', {
        nav: '36400044',
        shares: '1814',
        price_ts: '1793787801000000',
        usdc_amount: '729239',
      }),
      makeEvent(7, KeeperEventType.REDEEM_IN_KIND, '5552849', {
        shares: '88731',
        payouts: [
          [USDC, '2918673'],
          [AAPL, '81968'],
          [NVDA, '81886'],
          [TSLA, '81845'],
          [SPY, '81818'],
        ],
      }),
      makeEvent(8, KeeperEventType.DEPOSIT, '5850166', {
        nav: '432',
        shares: '46189',
        price_ts: '1795274455201000',
        usdc_amount: '20000000',
      }),
      makeEvent(9, KeeperEventType.REDEEM, '5850231', {
        nav: '20000157',
        shares: '2310',
        price_ts: '1795274785889000',
        usdc_amount: '1000224',
      }),
      makeEvent(10, KeeperEventType.DEPOSIT, '5850735', {
        nav: '18999933',
        shares: '46189',
        price_ts: '1795277312000000',
        usdc_amount: '20000000',
      }),
      makeEvent(11, KeeperEventType.REDEEM, '5850755', {
        nav: '38999692',
        shares: '8106',
        price_ts: '1795277413000000',
        usdc_amount: '3509881',
      }),
      makeEvent(12, KeeperEventType.REDEEM_IN_KIND, '5851311', {
        shares: '38083',
        payouts: [
          [USDC, '1652624'],
          [AAPL, '37132'],
          [NVDA, '37096'],
          [TSLA, '37077'],
          [SPY, '37065'],
        ],
      }),
    ];

    const summary = summarizePosition(events);
    expect(summary.sharesFromEvents).toBe('43879');
    expect(summary.costBasisUsdc).toBe('18999763');
    expect(summary.realizedPnlUsdc).toBe('-102');
    expect(summary.totalDepositedUsdc).toBe('80000000');
    expect(summary.totalRedeemedUsdc).toBe('8839308');
    expect(summary.inKindShares).toBe('126814');
    expect(summary.inKindPayouts).toEqual([
      { token: USDC, amount: '4571297' },
      { token: AAPL, amount: '119100' },
      { token: NVDA, amount: '118982' },
      { token: TSLA, amount: '118922' },
      { token: SPY, amount: '118883' },
    ]);
    expect(summary.basisIncomplete).toBe(false);
    expect(summary.firstDepositLedger).toBe('5552006');
    expect(summary.lastEventLedger).toBe('5851311');
    expect(summary.events).toHaveLength(12);
    expect(summary.events[0]).toMatchObject({
      type: KeeperEventType.DEPOSIT,
      typeLabel: 'DEPOSIT',
      ledger: '5552006',
      shares: '24875',
      usdcAmount: '10000000',
      payouts: null,
    });
  });

  it('clamps shares and flags basisIncomplete when redeeming more than tracked shares', () => {
    const events: PortfolioVaultEventRecord[] = [
      makeEvent(1, KeeperEventType.DEPOSIT, '100', {
        shares: '1000',
        usdc_amount: '5000000',
      }),
      makeEvent(2, KeeperEventType.REDEEM, '101', {
        shares: '1500',
        usdc_amount: '9000000',
      }),
    ];
    const summary = summarizePosition(events);
    expect(summary.sharesFromEvents).toBe('0');
    expect(summary.costBasisUsdc).toBe('0');
    expect(summary.realizedPnlUsdc).toBe('4000000');
    expect(summary.basisIncomplete).toBe(true);
  });

  it('flags basisIncomplete on redeem_in_kind without prior deposit and does not touch realizedPnl', () => {
    const events: PortfolioVaultEventRecord[] = [
      makeEvent(1, KeeperEventType.REDEEM_IN_KIND, '200', {
        shares: '500',
        payouts: [[USDC, '100000']],
      }),
    ];
    const summary = summarizePosition(events);
    expect(summary.sharesFromEvents).toBe('0');
    expect(summary.costBasisUsdc).toBe('0');
    expect(summary.realizedPnlUsdc).toBe('0');
    expect(summary.inKindShares).toBe('500');
    expect(summary.basisIncomplete).toBe(true);
  });
});
