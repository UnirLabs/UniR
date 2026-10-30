import { StellarAddressField } from '@/decorators/field.decorators';

export class StellarAccountReqDto {
  @StellarAddressField()
  address: string;
}
