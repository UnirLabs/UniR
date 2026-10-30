import {
  DeleteObjectCommand,
  PutObjectCommand,
  type PutObjectCommandInput,
  S3Client,
} from '@aws-sdk/client-s3';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AllConfigType } from '@/config/config.type';
import { AWS_S3_CLIENT } from './aws.constants';

export type S3UploadParams = {
  key: string;
  body: NonNullable<PutObjectCommandInput['Body']>;
  contentType?: string;
  contentDisposition?: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
};

export type S3UploadResult = {
  key: string;
  bucket: string;
  url: string;
  etag?: string;
};

@Injectable()
export class S3StorageService {
  constructor(
    @Inject(AWS_S3_CLIENT)
    private readonly s3Client: S3Client,
    private readonly configService: ConfigService<AllConfigType>,
  ) {}

  async upload(params: S3UploadParams): Promise<S3UploadResult> {
    const bucket = this.getBucket();
    const key = this.normalizeKey(params.key);
    const response = await this.s3Client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: params.body,
        ContentType: params.contentType,
        ContentDisposition: params.contentDisposition,
        CacheControl: params.cacheControl,
        Metadata: params.metadata,
      }),
    );

    return {
      key,
      bucket,
      url: this.getFileUrl(key),
      etag: response.ETag,
    };
  }

  async delete(key: string): Promise<void> {
    await this.s3Client.send(
      new DeleteObjectCommand({
        Bucket: this.getBucket(),
        Key: this.normalizeKey(key),
      }),
    );
  }

  getFileUrl(key: string): string {
    const fileUrl = this.configService.getOrThrow('s3.fileUrl', {
      infer: true,
    });

    return `${fileUrl}/${this.normalizeKey(key)}`;
  }

  getManagedKeyFromUrl(url: string): string | null {
    const fileUrl = this.configService.getOrThrow('s3.fileUrl', {
      infer: true,
    });

    if (!url.startsWith(`${fileUrl}/`)) {
      return null;
    }

    return this.normalizeKey(url.slice(fileUrl.length + 1));
  }

  private getBucket(): string {
    return this.configService.getOrThrow('s3.bucket', {
      infer: true,
    });
  }

  private normalizeKey(key: string): string {
    return key.replace(/^\/+/, '');
  }
}
