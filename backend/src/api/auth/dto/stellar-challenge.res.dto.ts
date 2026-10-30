import { StringField } from '@/decorators/field.decorators';
import { Exclude, Expose } from 'class-transformer';

@Exclude()
export class StellarChallengeResDto {
  @Expose()
  @StringField()
  transaction: string;

  @Expose()
  @StringField()
  networkPassphrase: string;
}
