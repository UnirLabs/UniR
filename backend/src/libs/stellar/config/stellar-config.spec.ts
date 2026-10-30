import stellarConfig from './stellar.config';

const usdcIssuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const usdcContractId =
  'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

describe('StellarConfig', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      STELLAR_NETWORK: 'TESTNET',
      STELLAR_NETWORK_PASSPHRASE: 'Test SDF Network ; September 2015',
      STELLAR_RPC_URL: 'https://soroban-testnet.stellar.org',
      STELLAR_FRIENDBOT_URL: 'https://friendbot.stellar.org',
      STELLAR_EXPLORER_URL: 'https://stellar.expert/explorer/testnet/',
      STELLAR_USDC_CODE: 'USDC',
      STELLAR_USDC_ISSUER: usdcIssuer,
      STELLAR_USDC_CONTRACT_ID: usdcContractId,
    };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  beforeAll(() => {
    jest.spyOn(console, 'error').mockImplementation();
    jest.spyOn(console, 'info').mockImplementation();
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  it('should load Stellar network and USDC settings', async () => {
    const config = await stellarConfig();

    expect(config).toEqual({
      network: 'TESTNET',
      networkPassphrase: 'Test SDF Network ; September 2015',
      rpcUrl: 'https://soroban-testnet.stellar.org',
      friendbotUrl: 'https://friendbot.stellar.org',
      explorerUrl: 'https://stellar.expert/explorer/testnet',
      usdcCode: 'USDC',
      usdcIssuer,
      usdcContractId,
    });
  });

  it('should allow friendbot and contract ID to be disabled', async () => {
    process.env.STELLAR_FRIENDBOT_URL = '';
    process.env.STELLAR_USDC_CONTRACT_ID = '';

    const config = await stellarConfig();

    expect(config.friendbotUrl).toBeUndefined();
    expect(config.usdcContractId).toBeUndefined();
  });

  it.each([
    'STELLAR_NETWORK',
    'STELLAR_NETWORK_PASSPHRASE',
    'STELLAR_RPC_URL',
    'STELLAR_EXPLORER_URL',
    'STELLAR_USDC_CODE',
    'STELLAR_USDC_ISSUER',
  ])('should reject missing %s', async (key) => {
    delete process.env[key];

    await expect(async () => await stellarConfig()).rejects.toThrow(Error);
  });

  it('should reject an unsupported network', async () => {
    process.env.STELLAR_NETWORK = 'FUTURENET';

    await expect(async () => await stellarConfig()).rejects.toThrow(Error);
  });
});
