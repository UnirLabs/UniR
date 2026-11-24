import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose, Type } from 'class-transformer';

import {
  BooleanField,
  NumberField,
  StringField,
} from '@/decorators/field.decorators';
import type { SnapshotSource } from '@/libs/market-price/market-price.service';

@Exclude()
export class OraclePriceFeedResDto {
  @Expose() @StringField() code: string;
  @Expose() @NumberField({ int: true }) feedId: number;
  @Expose()
  @StringField({
    description: 'Signed 64-bit integer price encoded as decimal string.',
  })
  price: string;
  @Expose() @NumberField({ int: true }) exponent: number;
  @Expose() @StringField() quotedAt: string;
  @Expose() @BooleanField() stale: boolean;
}

@Exclude()
export class OraclePricesResDto {
  @Expose()
  @ApiProperty({ enum: ['yahoo', 'fixed', 'fallback'] })
  source: SnapshotSource;

  @Expose() @StringField() fetchedAt: string;

  @Expose()
  @Type(() => OraclePriceFeedResDto)
  @ApiProperty({ type: OraclePriceFeedResDto, isArray: true })
  feeds: OraclePriceFeedResDto[];
}
