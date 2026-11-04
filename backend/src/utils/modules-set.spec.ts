import { ApiModule } from '@/api/api.module';
import { BackgroundModule } from '@/background/background.module';
import keeperConfig from '@/background/keeper/keeper.config';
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
  it('does not load worker configuration or register a keeper queue for the API even when enabled', async () => {
    const previous = process.env.KEEPER_ENABLED;
    process.env.KEEPER_ENABLED = 'true';
    const config = jest.spyOn(ConfigModule, 'forRoot');
    const background = jest.spyOn(BackgroundModule, 'register');
    const queue = jest.spyOn(BullModule, 'registerQueue');
    try {
      await getModuleTokens(createApiModules());
      expect(config.mock.calls[0][0].load).not.toContain(keeperConfig);
      expect(background).not.toHaveBeenCalled();
      expect(queue).not.toHaveBeenCalled();
      expect(
        Object.keys(require.cache).some((path) =>
          /background\/keeper\/keeper\.(module|chain)\.[jt]s$/.test(path),
        ),
      ).toBe(false);
    } finally {
      config.mockRestore();
      background.mockRestore();
      queue.mockRestore();
      if (previous === undefined) delete process.env.KEEPER_ENABLED;
      else process.env.KEEPER_ENABLED = previous;
    }
  });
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
