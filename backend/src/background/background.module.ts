import { Module, type DynamicModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

@Module({})
export class BackgroundModule {
  static async register(): Promise<DynamicModule> {
    await ConfigModule.envVariablesLoaded;
    const imports: DynamicModule['imports'] = [];
    if (process.env.KEEPER_ENABLED === 'true')
      imports.push((await import('./keeper/keeper.module')).KeeperModule);
    // Independent of the keeper: read-only NAV sampling needs no signing key.
    if (process.env.NAV_HISTORY_ENABLED === 'true')
      imports.push(
        (await import('./nav-history/nav-history.module')).NavHistoryModule,
      );
    return {
      module: BackgroundModule,
      // Disabled means no queue, consumer, scheduler or RPC/key loading.
      imports,
    };
  }
}
