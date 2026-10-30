import { StringField } from '@/decorators/field.decorators';

export class StellarLoginReqDto {
  @StringField()
  transaction: string;
}
