import {
  StellarAddressField,
  StringFieldOptional,
} from '@/decorators/field.decorators';
import { lowerCaseTransformer } from '@/utils/transformers/lower-case.transformer';
import { Transform } from 'class-transformer';

export class CreateUserReqDto {
  @StringFieldOptional({ maxLength: 50 })
  @Transform(lowerCaseTransformer)
  username?: string;

  @StellarAddressField()
  walletAddress: string;

  @StringFieldOptional()
  bio?: string;

  @StringFieldOptional()
  image?: string;
}
