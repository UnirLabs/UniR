import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import {
  KeeperCursor,
  SwapIntent,
  VaultEvent,
} from '@/background/keeper/keeper.entity';

import { KeeperPublicDeployment } from './keeper-public-deployment';
import { KeeperController } from './keeper.controller';
import { KeeperService } from './keeper.service';

/** Read-only repository wiring. Never import the background KeeperModule here. */
@Module({
  imports: [TypeOrmModule.forFeature([KeeperCursor, SwapIntent, VaultEvent])],
  controllers: [KeeperController],
  providers: [KeeperService, KeeperPublicDeployment],
})
export class KeeperReadModule {}
