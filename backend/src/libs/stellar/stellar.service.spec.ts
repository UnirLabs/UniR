import { ConfigService } from '@nestjs/config';
import { Asset, Networks } from '@stellar/stellar-sdk';
import { StellarNetwork } from './config/stellar-config.type';
import { StellarService } from './stellar.service';

const usdcIssuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const usdcContractId =
  'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

const baseConfig = {
  network: StellarNetwork.TESTNET,
  networkPassphrase: Networks.TESTNET,
  rpcUrl: 'https://soroban-testnet.stellar.org',
  friendbotUrl: 'https://friendbot.stellar.org',
  explorerUrl: 'https://stellar.expert/explorer/testnet/',
  usdcCode: 'USDC',
  usdcIssuer,
};

describe('StellarService', () => {
  it('should expose the configured network, RPC, asset, and explorer URLs', () => {
    const service = new StellarService({
      getOrThrow: jest.fn(() => baseConfig),
    } as unknown as ConfigService);

    expect(service.network).toBe(StellarNetwork.TESTNET);
    expect(service.networkPassphrase).toBe(Networks.TESTNET);
    expect(service.rpc.serverURL.toString()).toBe(
      'https://soroban-testnet.stellar.org/',
    );
    expect(service.usdcAsset).toEqual(new Asset('USDC', usdcIssuer));
    expect(service.usdcContractId).toBe(
      new Asset('USDC', usdcIssuer).contractId(Networks.TESTNET),
    );
    expect(service.explorerUrl).toEqual({
      tx: expect.any(Function),
      account: expect.any(Function),
      contract: expect.any(Function),
    });
    expect(service.explorerUrl.tx('tx-hash')).toBe(
      'https://stellar.expert/explorer/testnet/tx/tx-hash',
    );
    expect(service.explorerUrl.account('GABC')).toBe(
      'https://stellar.expert/explorer/testnet/account/GABC',
    );
    expect(service.explorerUrl.contract('CABC')).toBe(
      'https://stellar.expert/explorer/testnet/contract/CABC',
    );
  });

  it('should use a configured USDC contract ID', () => {
    const service = new StellarService({
      getOrThrow: jest.fn(() => ({
        ...baseConfig,
        usdcContractId,
      })),
    } as unknown as ConfigService);

    expect(service.usdcContractId).toBe(usdcContractId);
  });
});
