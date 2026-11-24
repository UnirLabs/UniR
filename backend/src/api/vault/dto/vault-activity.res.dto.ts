import { Exclude, Expose } from 'class-transformer';

import { KeeperEventType } from '@/background/keeper/keeper.entity';
import {
  DateField,
  EnumField,
  StringField,
} from '@/decorators/field.decorators';

import type { PortfolioEventItem } from '@/api/portfolio/position-summary';

/** Explicit projection: never the raw event payload or processing state. */
@Exclude()
export class VaultActivityResDto {
  @Expose() @StringField() eventId: string;
  @Expose()
  @EnumField(() => KeeperEventType, { enumName: 'KeeperEventType' })
  type: KeeperEventType;
  @Expose() @StringField() typeLabel: string;
  @Expose() @StringField({ description: 'Full G… address.' }) investor: string;
  @Expose()
  @StringField({ description: 'uIDX shares in base units (decimal string).' })
  shares: string;
  @Expose()
  @StringField({
    nullable: true,
    description: 'USDC base units (decimal string); null for in-kind.',
  })
  usdcAmount: string | null;
  @Expose() @StringField({ nullable: true }) txHash: string | null;
  @Expose() @StringField() ledger: string;
  @Expose() @DateField() createdAt: Date;

  static from(item: PortfolioEventItem, investor: string): VaultActivityResDto {
    return Object.assign(new VaultActivityResDto(), {
      eventId: item.eventId,
      type: item.type,
      typeLabel: item.typeLabel,
      investor,
      shares: item.shares,
      usdcAmount: item.usdcAmount,
      txHash: item.txHash,
      ledger: item.ledger,
      createdAt: item.createdAt,
    });
  }
}
