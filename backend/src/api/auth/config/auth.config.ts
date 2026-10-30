import { IsMs } from '@/decorators/validators/is-ms.decorator';
import validateConfig from '@/utils/validate-config';
import { registerAs } from '@nestjs/config';
import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';
import { AuthConfig } from './auth-config.type';

class EnvironmentVariablesValidator {
  @IsString()
  @IsNotEmpty()
  AUTH_JWT_SECRET: string;

  @IsString()
  @IsNotEmpty()
  @IsMs()
  AUTH_JWT_TOKEN_EXPIRES_IN: string;

  @IsString()
  @IsNotEmpty()
  AUTH_REFRESH_SECRET: string;

  @IsString()
  @IsNotEmpty()
  @IsMs()
  AUTH_REFRESH_TOKEN_EXPIRES_IN: string;

  @IsString()
  @IsNotEmpty()
  AUTH_STELLAR_SIGNING_SECRET: string;

  @IsString()
  @IsNotEmpty()
  AUTH_STELLAR_NETWORK_PASSPHRASE: string;

  @IsString()
  @IsNotEmpty()
  AUTH_STELLAR_HOME_DOMAIN: string;

  @IsString()
  @IsNotEmpty()
  AUTH_STELLAR_WEB_AUTH_DOMAIN: string;

  @IsInt()
  @Min(1)
  AUTH_STELLAR_CHALLENGE_TIMEOUT: number;
}

export default registerAs<AuthConfig>('auth', () => {
  console.info(`Register AuthConfig from environment variables`);
  const config = validateConfig(process.env, EnvironmentVariablesValidator);

  return {
    secret: config.AUTH_JWT_SECRET,
    expires: config.AUTH_JWT_TOKEN_EXPIRES_IN,
    refreshSecret: config.AUTH_REFRESH_SECRET,
    refreshExpires: config.AUTH_REFRESH_TOKEN_EXPIRES_IN,
    stellarSigningSecret: config.AUTH_STELLAR_SIGNING_SECRET,
    stellarNetworkPassphrase: config.AUTH_STELLAR_NETWORK_PASSPHRASE,
    stellarHomeDomain: config.AUTH_STELLAR_HOME_DOMAIN,
    stellarWebAuthDomain: config.AUTH_STELLAR_WEB_AUTH_DOMAIN,
    stellarChallengeTimeout: config.AUTH_STELLAR_CHALLENGE_TIMEOUT,
  };
});
