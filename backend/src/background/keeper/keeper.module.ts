import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Module, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { rpc } from '@stellar/stellar-sdk';
import { Job, Queue } from 'bullmq';
import { DataSource } from 'typeorm';

import type { AllConfigType } from '@/config/config.type';
import {
  createMarketPriceService,
  type MarketPriceConfig,
} from '@/libs/market-price/market-price.config';
import { assertTestnet, RPC_TIMEOUT_MS } from '@/libs/soroban/testnet-safety';

import { KeeperChain } from './keeper-chain';
import { keeperTick, observeTick } from './keeper-engine';
import { withKeeperLock } from './keeper-store';
import type { KeeperConfig } from './keeper.config';

@Processor('keeper', { concurrency: 1 })
export class KeeperWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(KeeperWorker.name);
  private readonly settings: KeeperConfig;
  private readonly marketPriceConfig: MarketPriceConfig;
  /** Exactly one is set: the signer chain (execute) or a key-less RPC client (observe). */
  private readonly chain?: KeeperChain;
  private readonly observer?: rpc.Server;
  constructor(
    config: ConfigService<AllConfigType>,
    private readonly database: DataSource,
    @InjectQueue('keeper') private readonly queue: Queue,
  ) {
    super();
    this.settings = config.getOrThrow('keeper', { infer: true });
    this.marketPriceConfig = config.getOrThrow('marketPrice', { infer: true });
    if (!this.settings.enabled) return;
    if (this.settings.mode === 'observe') {
      this.observer = new rpc.Server(this.settings.rpcUrl!, {
        timeout: RPC_TIMEOUT_MS,
      });
      return;
    }
    const marketPrice = createMarketPriceService(this.marketPriceConfig, {
      feeds: this.settings.manifest?.feeds,
      onError: (message) => this.logger.warn(message),
    });
    this.chain = new KeeperChain(this.settings, marketPrice);
  }
  async onModuleInit(): Promise<void> {
    if (!this.settings.enabled) return;
    try {
      if (this.observer) await assertTestnet(this.observer);
      else await this.chain!.verify();
      await this.queue.add(
        'tick',
        {},
        {
          jobId: 'keeper-tick',
          repeat: { every: this.settings.pollIntervalMs },
          attempts: 1,
          removeOnComplete: 10,
          removeOnFail: 20,
        },
      );
      this.logger.log(
        this.observer
          ? 'TESTNET keeper OBSERVE mode: ingesting vault events only; no signing key, planning or swaps.'
          : `TESTNET MOCK keeper enabled; mock oracle prices (${this.marketPriceConfig.source}), not authenticated.`,
      );
    } catch {
      throw new Error(
        'Keeper initialization failed; check public deployment/configuration (details withheld).',
      );
    }
  }
  async process(job: Job): Promise<void> {
    if (!this.settings.enabled || job.name !== 'tick') return;
    try {
      const { manifest } = this.settings;
      await withKeeperLock(this.database, manifest!.keeper, async (store) => {
        if (this.observer) {
          await observeTick(this.settings, this.observer, store);
          return;
        }
        await keeperTick(this.settings, this.chain!, store, (entry) =>
          this.logger.log(entry),
        );
      });
    } catch {
      // Never let BullMQ persist raw SDK/env/SQL errors or credentials in Redis.
      this.logger.error(
        'Keeper tick stopped safely; check public state/history/configuration. Raw details withheld.',
      );
      throw new Error(
        'Keeper tick stopped safely; manual inspection may be required.',
      );
    }
  }
}
@Module({
  imports: [BullModule.registerQueue({ name: 'keeper' })],
  providers: [KeeperWorker],
})
export class KeeperModule {}
