import { IsInt, Matches } from 'class-validator';

import { SwapStatus } from '@/background/keeper/keeper.entity';
import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_PAGE_LIMIT,
} from '@/constants/app.constant';
import {
  EnumFieldOptional,
  NumberFieldOptional,
  StringField,
  StringFieldOptional,
} from '@/decorators/field.decorators';

export class KeeperIntentsQueryDto extends PageOptionsDto {
  @NumberFieldOptional({
    min: 1,
    max: 100,
    int: true,
    default: DEFAULT_PAGE_LIMIT,
  })
  readonly limit?: number = DEFAULT_PAGE_LIMIT;

  @NumberFieldOptional({
    min: 1,
    max: 1000000,
    int: true,
    default: DEFAULT_CURRENT_PAGE,
  })
  readonly page?: number = DEFAULT_CURRENT_PAGE;

  @StringFieldOptional({
    minLength: 64,
    maxLength: 64,
    description: 'Deposit transaction hash, not the swap transaction hash.',
  })
  @Matches(/^[a-f0-9]{64}$/i)
  depositTx?: string;

  @StringFieldOptional({
    minLength: 64,
    maxLength: 64,
    description:
      'Investor transaction hash of the triggering vault event (deposit, redeem or in-kind redeem).',
  })
  @Matches(/^[a-f0-9]{64}$/i)
  triggerTx?: string;

  @EnumFieldOptional(() => SwapStatus, {
    enumName: 'SwapStatus',
    description: '1 PLANNED, 2 SUBMITTED, 3 CONFIRMED, 4 FAILED, 5 EXPIRED.',
  })
  @IsInt()
  status?: SwapStatus;
}

export class KeeperIntentParamsDto {
  @StringField({ minLength: 64, maxLength: 64 })
  @Matches(/^[a-f0-9]{64}$/i)
  intentId: string;
}
