import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import { ApiPublic } from '@/decorators/http.decorators';
import { MarketPriceService } from '@/libs/market-price/market-price.service';

import { OraclePricesResDto } from './dto/oracle-prices.res.dto';

@ApiTags('oracle')
@Controller({ path: 'oracle', version: '1' })
export class OracleController {
  constructor(private readonly marketPrice: MarketPriceService) {}

  @Get('prices')
  @ApiPublic({
    type: OraclePricesResDto,
    summary:
      'Get cached testnet mock oracle prices anchored to market quotes (not cryptographically signed)',
  })
  async prices(): Promise<OraclePricesResDto> {
    const snapshot = await this.marketPrice.get();
    return plainToInstance(
      OraclePricesResDto,
      {
        source: snapshot.source,
        fetchedAt: snapshot.fetchedAt,
        feeds: snapshot.feeds.map((feed) => ({
          code: feed.code,
          feedId: feed.feedId,
          price: feed.price.toString(),
          exponent: feed.exponent,
          quotedAt: feed.quotedAt,
          stale: feed.stale,
        })),
      },
      { excludeExtraneousValues: true },
    );
  }
}
