import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { KeeperReadModule } from './keeper/keeper.module';
import { OracleModule } from './oracle/oracle.module';
import { PortfolioModule } from './portfolio/portfolio.module';
import { StellarModule } from './stellar/stellar.module';
import { UserModule } from './user/user.module';
import { VaultReadModule } from './vault/vault.module';

@Module({
  imports: [
    UserModule,
    HealthModule,
    AuthModule,
    StellarModule,
    KeeperReadModule,
    OracleModule,
    PortfolioModule,
    VaultReadModule,
  ],
})
export class ApiModule {}
