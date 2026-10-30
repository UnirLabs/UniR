import { StellarAddressField } from '@/decorators/field.decorators';

export class StellarChallengeReqDto {
  @StellarAddressField()
  address: string;
}
