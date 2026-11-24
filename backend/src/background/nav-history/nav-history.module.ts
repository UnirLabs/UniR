import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Module, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Job, Queue } from 'bullmq';
import { Repository } from 'typeorm';

import type { AllConfigType } from '@/config/config.type';
import { createMarketPriceService } from '@/libs/market-price/market-price.config';
import { PublicError } from '@/libs/soroban/testnet-safety';
import { VaultReader } from '@/libs/soroban/vault-reader';

import type { NavHistoryConfig } from './nav-history.config';
import { sampleNav, type UntrustedPriceReason } from './nav-sampler';
import { NavSnapshot } from './nav-snapshot.entity';

export const NAV_HISTORY_QUEUE = 'nav-history';

const SKIP_MESSAGES: Record<UntrustedPriceReason, string> = {
  fallback: 'market prices unavailable (fallback $100 quotes).',
  fixed: 'price source is fixed ($100 smoke-test quotes).',
  stale: 'one or more feed quotes are stale.',
};

@Processor(NAV_HISTORY_QUEUE, { concurrency: 1 })
export class NavHistoryWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(NavHistoryWorker.name);
  private readonly settings: NavHistoryConfig;
  private readonly reader: VaultReader | null;
  constructor(
    config: ConfigService<AllConfigType>,
    @InjectRepository(NavSnapshot)
    private readonly snapshots: Repository<NavSnapshot>,
    @InjectQueue(NAV_HISTORY_QUEUE) private readonly queue: Queue,
  ) {
    super();
    this.settings = config.getOrThrow('navHistory', { infer: true });
    const manifest = this.settings.manifest;
    this.reader =
      this.settings.enabled && manifest
        ? new VaultReader({
            manifest,
            rpcUrl: this.settings.rpcUrl,
            marketPrice: createMarketPriceService(
              config.getOrThrow('marketPrice', { infer: true }),
              {
                feeds: manifest.feeds,
                onError: (message) => this.logger.warn(message),
              },
            ),
          })
        : null;
  }
  async onModuleInit(): Promise<void> {
    if (!this.reader) return;
    // Upsert keeps a single scheduler even when NAV_HISTORY_INTERVAL_MS changes.
    await this.queue.upsertJobScheduler(
      'nav-history-sample',
      { every: this.settings.intervalMs },
      {
        name: 'sample',
        data: {},
        opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 20 },
      },
    );
    this.logger.log(
      `NAV history sampler enabled every ${this.settings.intervalMs} ms (read-only simulation, no signing key).`,
    );
  }
  async process(job: Job): Promise<void> {
    if (!this.reader || job.name !== 'sample') return;
    try {
      const outcome = await sampleNav(this.reader, {
        save: async (row) => {
          await this.snapshots
            .createQueryBuilder()
            .insert()
            .into(NavSnapshot)
            .values(row)
            .orIgnore()
            .execute();
        },
      });
      if (outcome.status === 'SKIPPED_UNTRUSTED_PRICES')
        this.logger.warn(
          `NAV sample skipped: ${SKIP_MESSAGES[outcome.reason]} Only fresh live quotes are persisted.`,
        );
      else
        this.logger.debug(
          `NAV sample stored at ledger ${outcome.snapshot.ledger} (${outcome.snapshot.priceSource}).`,
        );
    } catch (error) {
      // Never persist raw SDK/SQL errors in Redis; public messages are safe to log.
      const reason =
        error instanceof PublicError ? error.message : 'details withheld';
      this.logger.error(`NAV sample failed (${reason}).`);
      throw new Error('NAV sample failed; will retry on the next interval.');
    }
  }
}

@Module({
  imports: [
    BullModule.registerQueue({ name: NAV_HISTORY_QUEUE }),
    TypeOrmModule.forFeature([NavSnapshot]),
  ],
  providers: [NavHistoryWorker],
})
export class NavHistoryModule {}
