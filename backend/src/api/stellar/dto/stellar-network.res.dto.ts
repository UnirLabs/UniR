import { Exclude, Expose } from 'class-transformer';

import {
  BooleanField,
  ClassField,
  NumberField,
  StellarAddressField,
  StringField,
} from '@/decorators/field.decorators';

@Exclude()
export class StellarUsdcNetworkResDto {
  @Expose()
  @StringField()
  code: string;

  @Expose()
  @StellarAddressField()
  issuer: string;

  @Expose()
  @StringField()
  contractId: string;

  @Expose()
  @NumberField({ int: true })
  decimals: number;
}

@Exclude()
export class StellarNetworkResDto {
  @Expose()
  @StringField()
  network: string;

  @Expose()
  @StringField()
  networkPassphrase: string;

  @Expose()
  @StringField()
  explorerUrl: string;

  @Expose()
  @ClassField(() => StellarUsdcNetworkResDto)
  usdc: StellarUsdcNetworkResDto;

  @Expose()
  @BooleanField()
  friendbotEnabled: boolean;
}
