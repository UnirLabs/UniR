import { StringField } from '@/decorators/field.decorators';

export class StellarTransactionReqDto {
  @StringField()
  transaction: string;
}
