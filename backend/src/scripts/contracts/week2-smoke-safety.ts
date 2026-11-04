import { scValToNative, type rpc } from '@stellar/stellar-sdk';

import { check } from './testnet-env';

export type SmokeResumeMode = 'new' | 'empty' | 'confirmed';

/** These are operator-requested resumes, never automatic transaction retries. */
export function assertSmokeResume(
  previous: unknown,
  mode: SmokeResumeMode,
): void {
  const journal = previous as {
    complete?: boolean;
    transactions?: Record<string, { status?: string }>;
  };
  check(
    journal &&
      journal.complete === false &&
      journal.transactions &&
      typeof journal.transactions === 'object',
    'Only an incomplete, valid smoke journal can be resumed.',
  );
  const receipts = Object.entries(journal.transactions);
  check(
    (mode === 'empty' && receipts.length === 0) ||
      (mode === 'confirmed' &&
        receipts.length > 0 &&
        receipts.every(
          ([label, r]) =>
            /^(deposit-[1-4]|stock-trustlines)$/.test(label) &&
            r.status === 'SUCCESS',
        )),
    'Resume requires an empty journal or exclusively confirmed deposit-stage receipts. No unresolved or withdrawal-stage replay.',
  );
}

export function isSwapEvent(
  event: Pick<
    rpc.Api.EventResponse,
    'type' | 'topic' | 'inSuccessfulContractCall'
  >,
): boolean {
  // Current RPC omits the deprecated success flag for contract events. Every
  // accepted fill is additionally verified against a SUCCESS tx and vault receipt.
  return (
    event.type === 'contract' &&
    event.inSuccessfulContractCall !== false &&
    event.topic.length === 2 &&
    scValToNative(event.topic[0]) === 'swap_executed'
  );
}

export function isAddressCredential(type: string): boolean {
  // Protocol 30 uses AddressV2. Neither form is source-account authorization.
  return (
    type === 'sorobanCredentialsAddress' ||
    type === 'sorobanCredentialsAddressV2'
  );
}
