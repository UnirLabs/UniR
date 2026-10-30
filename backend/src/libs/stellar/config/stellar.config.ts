import { IsStellarAddress } from '@/decorators/validators/is-stellar-address.decorator';
import validateConfig from '@/utils/validate-config';
import { registerAs } from '@nestjs/config';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
} from 'class-validator';
import { StellarNetwork, type StellarConfig } from './stellar-config.type';

class EnvironmentVariablesValidator {
  @IsEnum(StellarNetwork)
  STELLAR_NETWORK: StellarNetwork;

  @IsString()
  @IsNotEmpty()
  STELLAR_NETWORK_PASSPHRASE: string;

  @IsUrl({ require_protocol: true, require_tld: false })
  STELLAR_RPC_URL: string;

  @IsUrl({ require_protocol: true, require_tld: false })
  @IsOptional()
  STELLAR_FRIENDBOT_URL?: string;

  @IsUrl({ require_protocol: true, require_tld: false })
  STELLAR_EXPLORER_URL: string;

  @IsString()
  @IsNotEmpty()
  STELLAR_USDC_CODE: string;

  @IsStellarAddress()
  STELLAR_USDC_ISSUER: string;

  @IsString()
  @IsOptional()
  STELLAR_USDC_CONTRACT_ID?: string;
}

export default registerAs<StellarConfig>('stellar', () => {
  console.info(`Register StellarConfig from environment variables`);
  const config = validateConfig(
    {
      ...process.env,
      STELLAR_FRIENDBOT_URL: process.env.STELLAR_FRIENDBOT_URL || undefined,
      STELLAR_USDC_CONTRACT_ID:
        process.env.STELLAR_USDC_CONTRACT_ID || undefined,
    },
    EnvironmentVariablesValidator,
  );

  return {
    network: config.STELLAR_NETWORK,
    networkPassphrase: config.STELLAR_NETWORK_PASSPHRASE,
    rpcUrl: config.STELLAR_RPC_URL,
    friendbotUrl: config.STELLAR_FRIENDBOT_URL,
    explorerUrl: normalizeUrl(config.STELLAR_EXPLORER_URL),
    usdcCode: config.STELLAR_USDC_CODE,
    usdcIssuer: config.STELLAR_USDC_ISSUER,
    usdcContractId: config.STELLAR_USDC_CONTRACT_ID,
  };
});

function normalizeUrl(url?: string): string | undefined {
  return url?.replace(/\/+$/, '');
}
