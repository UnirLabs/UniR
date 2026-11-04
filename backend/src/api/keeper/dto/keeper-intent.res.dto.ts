import { Exclude, Expose } from 'class-transformer';

import {
  SwapIntent,
  SwapSide,
  SwapStatus,
} from '@/background/keeper/keeper.entity';
import {
  DateField,
  EnumField,
  NumberField,
  StringField,
} from '@/decorators/field.decorators';

/** Explicit allowlist: no error text, event payload, audit identities or configuration. */
@Exclude()
export class KeeperIntentResDto {
  @Expose() @StringField() intentId: string;
  @Expose() @StringField() vault: string;
  @Expose() @StringField() triggerEvent: string;
  @Expose() @EnumField(() => SwapSide, { enumName: 'SwapSide' }) side: SwapSide;
  @Expose() @StringField() sideLabel: string;
  @Expose() @NumberField({ int: true }) legIndex: number;
  @Expose() @StringField() tokenIn: string;
  @Expose() @StringField() tokenOut: string;
  @Expose()
  @StringField({
    description: 'Integer base units encoded as a decimal string.',
  })
  amountIn: string;
  @Expose() @StringField() minOut: string;
  @Expose()
  @EnumField(() => SwapStatus, { enumName: 'SwapStatus' })
  status: SwapStatus;
  @Expose() @StringField() statusLabel: string;
  @Expose() @StringField({ nullable: true }) txHash: string | null;
  @Expose()
  @StringField({
    nullable: true,
    description: 'Unix seconds as a decimal string.',
  })
  validUntil: string | null;
  @Expose() @StringField({ nullable: true }) amountOut: string | null;
  @Expose() @StringField({ nullable: true }) explorerUrl: string | null;
  @Expose() @DateField() createdAt: Date;
  @Expose() @DateField() updatedAt: Date;

  static from(entity: SwapIntent): KeeperIntentResDto {
    return Object.assign(new KeeperIntentResDto(), {
      intentId: entity.intentId,
      vault: entity.vault,
      triggerEvent: entity.triggerEvent,
      side: entity.side,
      sideLabel: SwapSide[entity.side] ?? 'UNKNOWN',
      legIndex: entity.legIndex,
      tokenIn: entity.tokenIn,
      tokenOut: entity.tokenOut,
      amountIn: entity.amountIn,
      minOut: entity.minOut,
      status: entity.status,
      statusLabel: SwapStatus[entity.status] ?? 'UNKNOWN',
      txHash: entity.txHash,
      validUntil: entity.validUntil,
      amountOut: entity.amountOut,
      explorerUrl:
        entity.txHash && /^[a-f0-9]{64}$/.test(entity.txHash)
          ? `https://stellar.expert/explorer/testnet/tx/${entity.txHash}`
          : null,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    });
  }
}
