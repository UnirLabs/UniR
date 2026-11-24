import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { KeeperPublicDeployment } from '@/api/keeper/keeper-public-deployment';
import { KeeperCursor, VaultEvent } from '@/background/keeper/keeper.entity';

import { PortfolioController } from './portfolio.controller';
import { PortfolioService } from './portfolio.service';

/** Read-only portfolio aggregation over indexed vault events. Never imports the keeper worker. */
@Module({
  imports: [TypeOrmModule.forFeature([KeeperCursor, VaultEvent])],
  controllers: [PortfolioController],
  providers: [PortfolioService, KeeperPublicDeployment],
})
export class PortfolioModule {}
