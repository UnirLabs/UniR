import { Networks } from '@stellar/stellar-sdk';

import {
  keeperSwapFeeCap,
  testnetCallFeeCap,
} from '@/libs/soroban/testnet-safety';

const testnet = {
  STELLAR_NETWORK: 'TESTNET',
  STELLAR_NETWORK_PASSPHRASE: Networks.TESTNET,
};
const high = { ...testnet, KEEPER_TESTNET_MAX_SWAP_FEE_STROOPS: '1000000000' };

describe('keeper-only TESTNET swap cap', () => {
  it('preserves defaults and legacy caps; scripts never use the keeper override', () => {
    expect(keeperSwapFeeCap({})).toBe(10_000_000n);
    const legacy = {
      ...testnet,
      UNIR_TESTNET_MAX_CALL_FEE_STROOPS: '100000000',
    };
    expect(keeperSwapFeeCap(legacy)).toBe(100_000_000n);
    expect(keeperSwapFeeCap({ ...legacy, ...high })).toBe(1_000_000_000n);
    expect(testnetCallFeeCap(high)).toBe(10_000_000n);
    expect(testnetCallFeeCap({ ...legacy, ...high })).toBe(100_000_000n);
  });
  it.each(['1000000001', '0', '-1', '1.5', '1e9', '', ' 12'])(
    'rejects invalid keeper cap %j',
    (value) => {
      expect(() =>
        keeperSwapFeeCap({
          ...testnet,
          KEEPER_TESTNET_MAX_SWAP_FEE_STROOPS: value,
        }),
      ).toThrow();
    },
  );
  it.each([
    { STELLAR_NETWORK: 'PUBLIC' },
    { STELLAR_NETWORK_PASSPHRASE: Networks.PUBLIC },
    { STELLAR_NETWORK_PASSPHRASE: undefined },
  ])('requires the exact TESTNET configuration', (change) => {
    expect(() => keeperSwapFeeCap({ ...high, ...change })).toThrow('TESTNET');
  });
});
