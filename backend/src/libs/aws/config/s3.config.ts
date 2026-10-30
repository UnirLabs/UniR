import { registerAs } from '@nestjs/config';
import { IsNotEmpty, IsOptional, IsString, IsUrl } from 'class-validator';

import validateConfig from '@/utils/validate-config';
import type { S3Config } from './s3-config.type';

class EnvironmentVariablesValidator {
  @IsUrl({ require_tld: false, require_protocol: true })
  @IsNotEmpty()
  S3_FILE_URL: string;

  @IsString()
  @IsNotEmpty()
  S3_ACCESS_KEY_ID: string;

  @IsString()
  @IsNotEmpty()
  S3_SECRET_ACCESS_KEY: string;

  @IsString()
  @IsNotEmpty()
  S3_REGION: string;

  @IsString()
  @IsNotEmpty()
  S3_BUCKET: string;

  @IsUrl({ require_tld: false, require_protocol: true })
  @IsOptional()
  S3_ENDPOINT?: string;
}

export default registerAs<S3Config>('s3', () => {
  console.info(`Register S3Config from environment variables`);
  validateConfig(process.env, EnvironmentVariablesValidator);

  const endpoint = normalizeUrl(process.env.S3_ENDPOINT);

  return {
    fileUrl: normalizeUrl(process.env.S3_FILE_URL) || '',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    region: process.env.S3_REGION || '',
    bucket: process.env.S3_BUCKET || '',
    endpoint,
    forcePathStyle: Boolean(endpoint),
  };
});

function normalizeUrl(url?: string) {
  return url?.replace(/\/+$/, '');
}
