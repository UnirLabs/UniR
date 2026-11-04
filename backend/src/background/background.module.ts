import { Module, type DynamicModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

@Module({})
export class BackgroundModule {
  static async register(): Promise<DynamicModule> {
    await ConfigModule.envVariablesLoaded;
    const imports =
      process.env.KEEPER_ENABLED === 'true'
        ? [(await import('./keeper/keeper.module')).KeeperModule]
        : [];
    return {
      module: BackgroundModule,
      // Disabled means no keeper queue, consumer, scheduler or RPC/key loading.
      imports,
    };
  }
}
