import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { KeeperPublicDeployment } from '@/api/keeper/keeper-public-deployment';
import { VaultEvent } from '@/background/keeper/keeper.entity';
import { NavSnapshot } from '@/background/nav-history/nav-snapshot.entity';

import { VaultController } from './vault.controller';
import { VaultService } from './vault.service';

/** Read-only vault API over entities only. Never imports background worker modules. */
@Module({
  imports: [TypeOrmModule.forFeature([NavSnapshot, VaultEvent])],
  controllers: [VaultController],
  providers: [VaultService, KeeperPublicDeployment],
})
export class VaultReadModule {}
