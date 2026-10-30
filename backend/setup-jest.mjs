/* eslint-disable no-undef */
process.env.NODE_ENV = 'test';
process.env.APP_NAME = 'NestJS API';
process.env.APP_URL = 'http://localhost:3000';
process.env.APP_PORT = '3000';
process.env.APP_DEBUG = 'false';
process.env.APP_LOG_LEVEL = 'debug';
process.env.APP_LOG_SERVICE = 'console';
process.env.APP_CORS_ORIGIN = 'http://localhost:3000,http://example.com';
process.env.DATABASE_TYPE = 'postgres';
process.env.DATABASE_HOST = 'localhost';
process.env.DATABASE_PORT = '5432';
process.env.DATABASE_USERNAME = 'postgres';
process.env.DATABASE_PASSWORD = 'postgres';
process.env.DATABASE_NAME = 'nestjs';
process.env.DATABASE_LOGGING = 'true';
process.env.DATABASE_SYNCHRONIZE = 'false';
process.env.DATABASE_MAX_CONNECTIONS = '100';
process.env.DATABASE_SSL_ENABLED = 'false';
process.env.DATABASE_REJECT_UNAUTHORIZED = 'false';
process.env.DATABASE_CA = '';
process.env.DATABASE_KEY = '';
process.env.DATABASE_CERT = '';
process.env.AUTH_JWT_SECRET = 'secret';
process.env.AUTH_JWT_TOKEN_EXPIRES_IN = '1d';
process.env.AUTH_REFRESH_SECRET = 'secret_for_refresh';
process.env.AUTH_REFRESH_TOKEN_EXPIRES_IN = '365d';
process.env.AUTH_STELLAR_SIGNING_SECRET =
  'SBDJYD35R4SYI2KPFCJPAQCFUK3XAKJ36EFPB3LL7XFAP2PFKUVGIPYH';
process.env.AUTH_STELLAR_NETWORK_PASSPHRASE =
  'Test SDF Network ; September 2015';
process.env.AUTH_STELLAR_HOME_DOMAIN = 'localhost:3001';
process.env.AUTH_STELLAR_WEB_AUTH_DOMAIN = 'localhost:3000';
process.env.AUTH_STELLAR_CHALLENGE_TIMEOUT = '300';
