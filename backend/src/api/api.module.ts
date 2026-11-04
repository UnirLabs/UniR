import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { KeeperReadModule } from './keeper/keeper.module';
import { StellarModule } from './stellar/stellar.module';
import { UserModule } from './user/user.module';

@Module({
  imports: [
    UserModule,
    HealthModule,
    AuthModule,
    StellarModule,
    KeeperReadModule,
  ],
})
export class ApiModule {}
