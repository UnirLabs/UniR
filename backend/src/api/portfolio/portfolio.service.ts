import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { KeeperPublicDeployment } from '@/api/keeper/keeper-public-deployment';
import {
  KeeperCursor,
  KeeperEventType,
  VaultEvent,
} from '@/background/keeper/keeper.entity';

import { PortfolioResDto } from './dto/portfolio.res.dto';
import { summarizePosition } from './position-summary';

export const PORTFOLIO_EVENT_LIMIT = 1000;
export const PORTFOLIO_EVENT_TYPES = [
  KeeperEventType.DEPOSIT,
  KeeperEventType.REDEEM,
  KeeperEventType.REDEEM_IN_KIND,
] as const;

@Injectable()
export class PortfolioService {
  constructor(
    @InjectRepository(VaultEvent)
    private readonly events: Repository<VaultEvent>,
    @InjectRepository(KeeperCursor)
    private readonly cursors: Repository<KeeperCursor>,
    private readonly deployment: KeeperPublicDeployment,
  ) {}

  async getPortfolio(address: string): Promise<PortfolioResDto> {
    const { enabled, manifest } = this.deployment.read();
    if (!manifest) {
      throw new ServiceUnavailableException(
        'Portfolio read model unavailable.',
      );
    }

    const vault = manifest.contracts.vault;
    const { rows, cursor } = await this.read(async () => {
      const [eventRows, cursorRow] = await Promise.all([
        this.events
          .createQueryBuilder('event')
          .select([
            'event.eventId',
            'event.type',
            'event.txHash',
            'event.ledger',
            'event.payload',
            'event.createdAt',
          ])
          .where('event.vault = :vault', { vault })
          .andWhere('event.type IN (:...types)', {
            types: PORTFOLIO_EVENT_TYPES,
          })
          .andWhere(`event.payload->'topics'->>1 = :address`, { address })
          .orderBy('event.ledger', 'ASC')
          .addOrderBy('event.eventId', 'ASC')
          .take(PORTFOLIO_EVENT_LIMIT)
          .getMany(),
        this.cursors.findOne({
          where: { vault },
          select: { lastLedger: true },
        }),
      ]);
      return { rows: eventRows, cursor: cursorRow };
    });

    const summary = await this.read(() =>
      Promise.resolve(summarizePosition(rows)),
    );

    return PortfolioResDto.from({
      address,
      vault,
      summary,
      indexing: {
        enabled,
        indexedThroughLedger: cursor?.lastLedger ?? null,
      },
    });
  }

  private async read<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch {
      throw new ServiceUnavailableException(
        'Portfolio read model is temporarily unavailable.',
      );
    }
  }
}
