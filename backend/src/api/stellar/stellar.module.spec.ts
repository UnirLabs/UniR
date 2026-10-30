import { MODULE_METADATA } from '@nestjs/common/constants';

import { AppThrottlerGuard } from '@/guards/throttler.guard';
import { StellarAccountService } from './stellar-account.service';
import { StellarTransactionService } from './stellar-transaction.service';
import { StellarController } from './stellar.controller';
import { StellarModule } from './stellar.module';

describe('StellarModule', () => {
  it('registers the Stellar API controller and services', () => {
    expect(
      Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, StellarModule),
    ).toEqual([StellarController]);
    expect(
      Reflect.getMetadata(MODULE_METADATA.PROVIDERS, StellarModule),
    ).toEqual(
      expect.arrayContaining([
        AppThrottlerGuard,
        StellarAccountService,
        StellarTransactionService,
      ]),
    );
  });
});
