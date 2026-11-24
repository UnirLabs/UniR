import { Exclude, Expose } from 'class-transformer';

import {
  ClassField,
  DateField,
  EnumField,
  NumberField,
  StringField,
} from '@/decorators/field.decorators';

import { NavRange, type NavPoint } from '../nav-history';

@Exclude()
export class NavPointResDto {
  @Expose() @DateField() t: Date;
  @Expose()
  @StringField({
    description:
      'USDC base units (7 decimals) per whole share, decimal string.',
  })
  navPerShare: string;
  @Expose()
  @StringField({
    nullable: true,
    description: 'Total vault value in USDC base units; null for backfill.',
  })
  totalValue: string | null;

  static from(point: NavPoint): NavPointResDto {
    return Object.assign(new NavPointResDto(), {
      t: point.t,
      navPerShare: point.navPerShare.toString(),
      totalValue:
        point.totalValue === null ? null : point.totalValue.toString(),
    });
  }
}

@Exclude()
export class NavChangeResDto {
  @Expose()
  @StringField({
    description: 'Signed last − first navPerShare in the window.',
  })
  abs: string;
  @Expose() @NumberField({ int: true, nullable: true }) bps: number | null;
}

@Exclude()
export class NavStatsResDto {
  @Expose() @ClassField(() => NavChangeResDto) change: NavChangeResDto;
  @Expose()
  @NumberField({
    int: true,
    nullable: true,
    description:
      'Annualized NAV/share return in bps; null with < 7 days of data.',
  })
  apyBps: number | null;
  @Expose() @NumberField({ int: true, nullable: true }) apyWindowDays:
    number | null;
  @Expose()
  @NumberField({
    int: true,
    description: 'Distinct investors with net shares > 0 from vault events.',
  })
  depositors: number;
  @Expose()
  @ClassField(() => NavPointResDto, { nullable: true })
  latest: NavPointResDto | null;
}

/** Explicit allowlist: snapshot kind, ledger and price source are not exposed. */
@Exclude()
export class NavHistoryResDto {
  @Expose() @StringField() vault: string;
  @Expose()
  @EnumField(() => NavRange, { enumName: 'NavRange' })
  range: NavRange;
  @Expose()
  @DateField({ description: 'Public deployment createdAt (inception).' })
  launchAt: Date;
  @Expose()
  @ClassField(() => NavPointResDto, { each: true, isArray: true })
  points: NavPointResDto[];
  @Expose() @ClassField(() => NavStatsResDto) stats: NavStatsResDto;
}
