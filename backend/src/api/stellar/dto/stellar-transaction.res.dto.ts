import { Exclude, Expose } from 'class-transformer';

import {
  NumberFieldOptional,
  StringField,
} from '@/decorators/field.decorators';

@Exclude()
export class StellarTransactionResDto {
  @Expose()
  @StringField()
  hash: string;

  @Expose()
  @StringField()
  status: string;

  @Expose()
  @NumberFieldOptional({ int: true })
  ledger?: number;

  @Expose()
  @StringField()
  explorerUrl: string;
}
