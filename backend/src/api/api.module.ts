import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { KeeperReadModule } from './keeper/keeper.module';
import { OracleModule } from './oracle/oracle.module';
import { StellarModule } from './stellar/stellar.module';
import { UserModule } from './user/user.module';

@Module({
  imports: [
    UserModule,
    HealthModule,
    AuthModule,
    StellarModule,
    KeeperReadModule,
    OracleModule,
  ],
})
export class ApiModule {}
