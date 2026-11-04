import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

import { KeeperEventType, SwapStatus } from '@/background/keeper/keeper.entity';
import {
  BooleanField,
  ClassField,
  DateField,
  EnumField,
  NumberField,
  StringField,
} from '@/decorators/field.decorators';

import { KeeperIntentResDto } from './keeper-intent.res.dto';

export enum KeeperReadiness {
  DISABLED = 'DISABLED',
  DEPLOYMENT_NOT_READY = 'DEPLOYMENT_NOT_READY',
  AWAITING_INGESTION = 'AWAITING_INGESTION',
  MANUAL_REVIEW = 'MANUAL_REVIEW',
  UNRESOLVED_TRANSACTION = 'UNRESOLVED_TRANSACTION',
  READY = 'READY',
}
@Exclude()
export class KeeperDeploymentResDto {
  @Expose() @NumberField({ int: true }) version: number;
  @Expose() @StringField() network: string;
  @Expose() @BooleanField() mockOracle: boolean;
  @Expose() @StringField() vault: string;
  @Expose() @StringField() oracle: string;
  @Expose() @StringField() usdc: string;
  @Expose() @StringField() assetManager: string;
  @Expose() @StringField() keeper: string;
  @Expose() @NumberField({ int: true }) executionStartLedger: number;
}
@Exclude()
export class KeeperCursorResDto {
  @Expose() @StringField() lastLedger: string;
  @Expose() @DateField() updatedAt: Date;
}
@Exclude()
export class KeeperEventResDto {
  @Expose() @StringField() eventId: string;
  @Expose()
  @EnumField(() => KeeperEventType, { enumName: 'KeeperEventType' })
  type: KeeperEventType;
  @Expose() @StringField() typeLabel: string;
  @Expose() @StringField({ nullable: true }) txHash: string | null;
  @Expose() @StringField() ledger: string;
  @Expose() @BooleanField() processed: boolean;
  @Expose() @DateField() createdAt: Date;
}
@Exclude()
export class KeeperStatusCountDto {
  @Expose()
  @EnumField(() => SwapStatus, { enumName: 'SwapStatus' })
  status: SwapStatus;
  @Expose() @StringField() label: string;
  @Expose() @NumberField({ int: true }) count: number;
}
@Exclude()
export class KeeperStatusResDto {
  @Expose() @BooleanField() enabled: boolean;
  @Expose()
  @BooleanField({
    description:
      'Read-model readiness only; does not attest worker liveness or current on-chain configuration.',
  })
  ready: boolean;
  @Expose() @EnumField(() => KeeperReadiness) readiness: KeeperReadiness;
  @Expose() @StringField() readinessSource = 'DATABASE_AND_PUBLIC_MANIFEST';
  @Expose() @StringField() workerLiveness = 'UNKNOWN';
  @Expose() @StringField() pricing = 'MOCK_FIXED_100_USD';
  @Expose() @DateField() observedAt: Date;
  @Expose()
  @ClassField(() => KeeperDeploymentResDto, { nullable: true })
  deployment: KeeperDeploymentResDto | null;
  @Expose()
  @ClassField(() => KeeperCursorResDto, { nullable: true })
  cursor: KeeperCursorResDto | null;
  @Expose()
  @ClassField(() => KeeperEventResDto, { nullable: true })
  latestEvent: KeeperEventResDto | null;
  @Expose()
  @ClassField(() => KeeperIntentResDto, { nullable: true })
  latestIntent: KeeperIntentResDto | null;
  @Expose()
  @ApiProperty({
    type: KeeperStatusCountDto,
    isArray: true,
    nullable: true,
    description:
      'Null when no supported public deployment is available; counts are scoped to the deployment vault.',
  })
  counts: KeeperStatusCountDto[] | null;
}
