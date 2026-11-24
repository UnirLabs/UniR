import { Exclude, Expose } from 'class-transformer';

import { KeeperEventType } from '@/background/keeper/keeper.entity';
import {
  BooleanField,
  ClassField,
  DateField,
  EnumField,
  StringField,
} from '@/decorators/field.decorators';

import type {
  PortfolioEventItem,
  PortfolioEventPayout,
  PositionSummary,
} from '../position-summary';

@Exclude()
export class PortfolioPayoutResDto {
  @Expose() @StringField() token: string;
  @Expose()
  @StringField({
    description: 'Integer base units encoded as a decimal string.',
  })
  amount: string;

  static from(payout: PortfolioEventPayout): PortfolioPayoutResDto {
    return Object.assign(new PortfolioPayoutResDto(), {
      token: payout.token,
      amount: payout.amount,
    });
  }
}

@Exclude()
export class PortfolioIndexingResDto {
  @Expose() @BooleanField() enabled: boolean;
  @Expose()
  @StringField({
    nullable: true,
    description: 'Highest ledger indexed in keeper_cursor, or null if none.',
  })
  indexedThroughLedger: string | null;
}

@Exclude()
export class PortfolioEventResDto {
  @Expose() @StringField() eventId: string;
  @Expose()
  @EnumField(() => KeeperEventType, { enumName: 'KeeperEventType' })
  type: KeeperEventType;
  @Expose() @StringField() typeLabel: string;
  @Expose() @StringField({ nullable: true }) txHash: string | null;
  @Expose() @StringField() ledger: string;
  @Expose()
  @StringField({
    description: 'uIDX shares in base units (decimal string).',
  })
  shares: string;
  @Expose()
  @StringField({
    nullable: true,
    description:
      'USDC amount in base units (decimal string), null for in-kind.',
  })
  usdcAmount: string | null;
  @Expose()
  @ClassField(() => PortfolioPayoutResDto, {
    each: true,
    isArray: true,
    nullable: true,
  })
  payouts: PortfolioPayoutResDto[] | null;
  @Expose() @DateField() createdAt: Date;

  static from(item: PortfolioEventItem): PortfolioEventResDto {
    return Object.assign(new PortfolioEventResDto(), {
      eventId: item.eventId,
      type: item.type,
      typeLabel: item.typeLabel,
      txHash: item.txHash,
      ledger: item.ledger,
      shares: item.shares,
      usdcAmount: item.usdcAmount,
      payouts: item.payouts
        ? item.payouts.map(PortfolioPayoutResDto.from)
        : null,
      createdAt: item.createdAt,
    });
  }
}

/** Explicit allowlist: no raw event payload, audit identities or worker config. */
@Exclude()
export class PortfolioResDto {
  @Expose() @StringField() address: string;
  @Expose() @StringField() vault: string;
  @Expose() @StringField() sharesFromEvents: string;
  @Expose() @StringField() totalDepositedUsdc: string;
  @Expose() @StringField() totalRedeemedUsdc: string;
  @Expose() @StringField() costBasisUsdc: string;
  @Expose() @StringField() realizedPnlUsdc: string;
  @Expose() @StringField() inKindShares: string;
  @Expose()
  @ClassField(() => PortfolioPayoutResDto, { each: true, isArray: true })
  inKindPayouts: PortfolioPayoutResDto[];
  @Expose() @BooleanField() basisIncomplete: boolean;
  @Expose() @StringField({ nullable: true }) firstDepositLedger: string | null;
  @Expose() @StringField({ nullable: true }) lastEventLedger: string | null;
  @Expose()
  @ClassField(() => PortfolioIndexingResDto)
  indexing: PortfolioIndexingResDto;
  @Expose()
  @ClassField(() => PortfolioEventResDto, { each: true, isArray: true })
  events: PortfolioEventResDto[];

  static from(input: {
    address: string;
    vault: string;
    summary: PositionSummary;
    indexing: { enabled: boolean; indexedThroughLedger: string | null };
  }): PortfolioResDto {
    return Object.assign(new PortfolioResDto(), {
      address: input.address,
      vault: input.vault,
      sharesFromEvents: input.summary.sharesFromEvents,
      totalDepositedUsdc: input.summary.totalDepositedUsdc,
      totalRedeemedUsdc: input.summary.totalRedeemedUsdc,
      costBasisUsdc: input.summary.costBasisUsdc,
      realizedPnlUsdc: input.summary.realizedPnlUsdc,
      inKindShares: input.summary.inKindShares,
      inKindPayouts: input.summary.inKindPayouts.map(
        PortfolioPayoutResDto.from,
      ),
      basisIncomplete: input.summary.basisIncomplete,
      firstDepositLedger: input.summary.firstDepositLedger,
      lastEventLedger: input.summary.lastEventLedger,
      indexing: Object.assign(new PortfolioIndexingResDto(), input.indexing),
      events: input.summary.events.map(PortfolioEventResDto.from),
    });
  }
}
