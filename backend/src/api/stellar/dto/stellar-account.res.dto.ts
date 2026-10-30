import { Exclude, Expose } from 'class-transformer';

import {
  BooleanField,
  ClassField,
  StellarAddressField,
  StringField,
} from '@/decorators/field.decorators';

@Exclude()
export class StellarXlmStatusResDto {
  @Expose()
  @StringField()
  balance: string;

  @Expose()
  @StringField()
  minimumBalance: string;
}

@Exclude()
export class StellarUsdcStatusResDto {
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
  @BooleanField()
  hasTrustline: boolean;

  @Expose()
  @BooleanField()
  authorized: boolean;

  @Expose()
  @StringField()
  balance: string;
}

@Exclude()
export class StellarAccountResDto {
  @Expose()
  @StellarAddressField()
  address: string;

  @Expose()
  @BooleanField()
  exists: boolean;

  @Expose()
  @ClassField(() => StellarXlmStatusResDto, { nullable: true })
  xlm: StellarXlmStatusResDto | null;

  @Expose()
  @ClassField(() => StellarUsdcStatusResDto)
  usdc: StellarUsdcStatusResDto;

  @Expose()
  @BooleanField()
  canReceiveUsdc: boolean;

  @Expose()
  @StringField()
  explorerUrl: string;
}
