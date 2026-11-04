import { nativeToScVal, type rpc } from '@stellar/stellar-sdk';

import {
  assertSmokeResume,
  isAddressCredential,
  isSwapEvent,
} from './week2-smoke-safety';

describe('live protocol-30 smoke regressions', () => {
  const event = (
    successful?: boolean,
  ): Pick<
    rpc.Api.EventResponse,
    'type' | 'topic' | 'inSuccessfulContractCall'
  > => ({
    type: 'contract',
    inSuccessfulContractCall: successful,
    topic: [
      nativeToScVal('swap_executed', { type: 'symbol' }),
      nativeToScVal(Buffer.alloc(32), { type: 'bytes' }),
    ],
  });
  it('accepts current RPC events with an omitted deprecated success flag, but not explicit failure', () => {
    expect(isSwapEvent(event())).toBe(true);
    expect(isSwapEvent(event(true))).toBe(true);
    expect(isSwapEvent(event(false))).toBe(false);
    expect(isSwapEvent({ ...event(), type: 'system' })).toBe(false);
    expect(isSwapEvent({ ...event(), topic: [] })).toBe(false);
    expect(
      isSwapEvent({
        ...event(),
        topic: [nativeToScVal('deposit', { type: 'symbol' })],
      }),
    ).toBe(false);
  });
  it('recognizes both legacy and protocol-30 address credentials without allowing source-account auth', () => {
    expect(isAddressCredential('sorobanCredentialsAddress')).toBe(true);
    expect(isAddressCredential('sorobanCredentialsAddressV2')).toBe(true);
    expect(isAddressCredential('sorobanCredentialsSourceAccount')).toBe(false);
    expect(isAddressCredential('unknown')).toBe(false);
  });
  it('requires explicit empty resume and never treats a spent journal as empty', () => {
    expect(() =>
      assertSmokeResume({ complete: false, transactions: {} }, 'empty'),
    ).not.toThrow();
    expect(() =>
      assertSmokeResume({ complete: false, transactions: {} }, 'new'),
    ).toThrow();
    expect(() =>
      assertSmokeResume(
        {
          complete: false,
          transactions: { 'deposit-1': { status: 'SUCCESS' } },
        },
        'empty',
      ),
    ).toThrow();
  });
  it.each(['PENDING', 'FAILED', 'NOT_FOUND'])(
    'refuses %s receipt resumption',
    (status) => {
      expect(() =>
        assertSmokeResume(
          { complete: false, transactions: { 'deposit-1': { status } } },
          'confirmed',
        ),
      ).toThrow();
    },
  );
  it('permits only confirmed pre-withdrawal checkpoints; no completed or withdrawal replay', () => {
    const transactions = {
      'deposit-1': { status: 'SUCCESS' },
      'deposit-2': { status: 'SUCCESS' },
    };
    expect(() =>
      assertSmokeResume({ complete: false, transactions }, 'confirmed'),
    ).not.toThrow();
    expect(() =>
      assertSmokeResume({ complete: true, transactions }, 'confirmed'),
    ).toThrow();
    expect(() =>
      assertSmokeResume(
        {
          complete: false,
          transactions: {
            ...transactions,
            'redeem-in-kind': { status: 'SUCCESS' },
          },
        },
        'confirmed',
      ),
    ).toThrow();
    expect(() =>
      assertSmokeResume({ complete: false, transactions: {} }, 'confirmed'),
    ).toThrow();
  });
});
