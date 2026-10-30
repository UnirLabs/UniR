import { ApiModule } from '@/api/api.module';
import { BackgroundModule } from '@/background/background.module';
import { AwsModule } from '@/libs/aws/aws.module';
import { StellarModule } from '@/libs/stellar/stellar.module';
import { BullModule } from '@nestjs/bullmq';
import { CacheModule } from '@nestjs/cache-manager';
import { type DynamicModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { createApiModules, createBackgroundModules } from './modules-set';

async function getModuleTokens(modules: ReturnType<typeof createApiModules>) {
  return Promise.all(
    modules.map(async (moduleRef) => {
      const resolvedModuleRef = await moduleRef;

      if (typeof resolvedModuleRef === 'function') {
        return resolvedModuleRef;
      }

      return (resolvedModuleRef as DynamicModule).module;
    }),
  );
}

describe('modules-set', () => {
  it('should return API server modules', async () => {
    const moduleTokens = await getModuleTokens(createApiModules());

    expect(moduleTokens).toEqual([
      ConfigModule,
      LoggerModule,
      TypeOrmModule,
      BullModule,
      CacheModule,
      StellarModule,
      ApiModule,
      AwsModule,
    ]);
  });

  it('should return background worker modules', async () => {
    const moduleTokens = await getModuleTokens(createBackgroundModules());

    expect(moduleTokens).toEqual([
      ConfigModule,
      LoggerModule,
      TypeOrmModule,
      BullModule,
      CacheModule,
      StellarModule,
      BackgroundModule,
      AwsModule,
    ]);
  });
});
