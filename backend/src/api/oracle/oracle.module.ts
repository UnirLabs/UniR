import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AllConfigType } from '@/config/config.type';
import { createMarketPriceService } from '@/libs/market-price/market-price.config';
import { MarketPriceService } from '@/libs/market-price/market-price.service';

import { OracleController } from './oracle.controller';

@Module({
  controllers: [OracleController],
  providers: [
    {
      provide: MarketPriceService,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AllConfigType>) => {
        const logger = new Logger(OracleModule.name);
        const settings = config.getOrThrow('marketPrice', { infer: true });
        return createMarketPriceService(settings, {
          onError: (message) => logger.warn(message),
        });
      },
    },
  ],
})
export class OracleModule {}
