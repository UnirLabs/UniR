import { Exclude, Expose } from 'class-transformer';

import { StringField } from '@/decorators/field.decorators';

@Exclude()
export class StellarTrustlineResDto {
  @Expose()
  @StringField()
  transaction: string;

  @Expose()
  @StringField()
  networkPassphrase: string;
}
