import { S3Client } from '@aws-sdk/client-s3';
import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';

import type { AllConfigType } from '@/config/config.type';
import { AWS_S3_CLIENT } from './aws.constants';
import { S3StorageService } from './s3-storage.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: AWS_S3_CLIENT,
      useFactory: (configService: ConfigService<AllConfigType>) =>
        new S3Client({
          region: configService.getOrThrow('s3.region', {
            infer: true,
          }),
          credentials: {
            accessKeyId: configService.getOrThrow('s3.accessKeyId', {
              infer: true,
            }),
            secretAccessKey: configService.getOrThrow('s3.secretAccessKey', {
              infer: true,
            }),
          },
          endpoint: configService.get('s3.endpoint', {
            infer: true,
          }),
          forcePathStyle: configService.getOrThrow('s3.forcePathStyle', {
            infer: true,
          }),
        }),
      inject: [ConfigService],
    },
    S3StorageService,
  ],
  exports: [AWS_S3_CLIENT, S3StorageService],
})
export class AwsModule {}
