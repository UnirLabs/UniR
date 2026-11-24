import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import { DEFAULT_CURRENT_PAGE } from '@/constants/app.constant';
import {
  EnumFieldOptional,
  NumberFieldOptional,
} from '@/decorators/field.decorators';

import { NavRange } from '../nav-history';

export const DEFAULT_ACTIVITY_LIMIT = 20;

/** Investor-facing subset of KeeperEventType (same numeric values). */
export enum VaultActivityType {
  DEPOSIT = 1,
  REDEEM = 2,
  REDEEM_IN_KIND = 3,
}

export class NavHistoryQueryDto {
  @EnumFieldOptional(() => NavRange, {
    enumName: 'NavRange',
    default: NavRange.ONE_MONTH,
  })
  readonly range?: NavRange = NavRange.ONE_MONTH;
}

export class VaultActivityQueryDto extends PageOptionsDto {
  @NumberFieldOptional({
    min: 1,
    max: 50,
    int: true,
    default: DEFAULT_ACTIVITY_LIMIT,
  })
  readonly limit?: number = DEFAULT_ACTIVITY_LIMIT;

  @NumberFieldOptional({
    min: 1,
    max: 1000000,
    int: true,
    default: DEFAULT_CURRENT_PAGE,
  })
  readonly page?: number = DEFAULT_CURRENT_PAGE;

  @EnumFieldOptional(() => VaultActivityType, {
    enumName: 'VaultActivityType',
    description: '1 DEPOSIT, 2 REDEEM, 3 REDEEM_IN_KIND.',
  })
  readonly type?: VaultActivityType;
}
