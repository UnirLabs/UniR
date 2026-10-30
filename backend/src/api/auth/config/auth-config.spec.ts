import authConfig from './auth.config';

describe('AuthConfig', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      AUTH_JWT_SECRET: 'jwt-secret',
      AUTH_JWT_TOKEN_EXPIRES_IN: '1d',
      AUTH_REFRESH_SECRET: 'refresh-secret',
      AUTH_REFRESH_TOKEN_EXPIRES_IN: '365d',
      AUTH_STELLAR_SIGNING_SECRET:
        'SBDJYD35R4SYI2KPFCJPAQCFUK3XAKJ36EFPB3LL7XFAP2PFKUVGIPYH',
      AUTH_STELLAR_NETWORK_PASSPHRASE: 'Test SDF Network ; September 2015',
      AUTH_STELLAR_HOME_DOMAIN: 'localhost:3001',
      AUTH_STELLAR_WEB_AUTH_DOMAIN: 'localhost:3000',
      AUTH_STELLAR_CHALLENGE_TIMEOUT: '300',
    };
  });

  beforeAll(() => {
    jest.spyOn(console, 'error').mockImplementation();
    jest.spyOn(console, 'info').mockImplementation();
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  it('should load JWT and Stellar authentication settings', async () => {
    const config = await authConfig();

    expect(config).toEqual({
      secret: 'jwt-secret',
      expires: '1d',
      refreshSecret: 'refresh-secret',
      refreshExpires: '365d',
      stellarSigningSecret:
        'SBDJYD35R4SYI2KPFCJPAQCFUK3XAKJ36EFPB3LL7XFAP2PFKUVGIPYH',
      stellarNetworkPassphrase: 'Test SDF Network ; September 2015',
      stellarHomeDomain: 'localhost:3001',
      stellarWebAuthDomain: 'localhost:3000',
      stellarChallengeTimeout: 300,
    });
  });

  it.each([
    'AUTH_JWT_SECRET',
    'AUTH_JWT_TOKEN_EXPIRES_IN',
    'AUTH_REFRESH_SECRET',
    'AUTH_REFRESH_TOKEN_EXPIRES_IN',
    'AUTH_STELLAR_SIGNING_SECRET',
    'AUTH_STELLAR_NETWORK_PASSPHRASE',
    'AUTH_STELLAR_HOME_DOMAIN',
    'AUTH_STELLAR_WEB_AUTH_DOMAIN',
    'AUTH_STELLAR_CHALLENGE_TIMEOUT',
  ])('should reject missing %s', async (key) => {
    delete process.env[key];
    await expect(async () => await authConfig()).rejects.toThrow(Error);
  });

  it('should reject an invalid JWT duration', async () => {
    process.env.AUTH_JWT_TOKEN_EXPIRES_IN = 'invalid';
    await expect(async () => await authConfig()).rejects.toThrow(Error);
  });

  it('should reject a non-positive challenge timeout', async () => {
    process.env.AUTH_STELLAR_CHALLENGE_TIMEOUT = '0';
    await expect(async () => await authConfig()).rejects.toThrow(Error);
  });
});
