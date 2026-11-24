import { ServiceUnavailableException } from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';

import { fixture } from '@/background/keeper/keeper-test-fixtures';
import { KeeperEventType, VaultEvent } from '@/background/keeper/keeper.entity';

import {
  PORTFOLIO_EVENT_LIMIT,
  PORTFOLIO_EVENT_TYPES,
  PortfolioService,
} from './portfolio.service';

const INVESTOR = 'GCZH5LHQCFV37ROQW7ASWFCPR3DUSTLVNSHSNUX7H7CLESFKOKZWCENN';

function setup() {
  const f = fixture();
  const vault = f.manifest.contracts.vault;
  const depositEvent = Object.assign(new VaultEvent(), {
    eventId: `${vault}:evt-1`,
    vault,
    type: KeeperEventType.DEPOSIT,
    txHash: '1'.repeat(64),
    ledger: '5552006',
    payload: {
      topics: ['deposit', INVESTOR],
      data: {
        nav: '401',
        shares: '24875',
        price_ts: '1793783657000000',
        usdc_amount: '10000000',
      },
    },
    processed: true,
    createdBy: 'PRIVATE_AUDIT',
    createdAt: new Date('2026-11-04T00:00:00Z'),
    updatedAt: new Date('2026-11-04T00:01:00Z'),
  });
  const builder = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([depositEvent]),
  };
  const events = {
    createQueryBuilder: jest.fn().mockReturnValue(builder),
  };
  const cursors = {
    findOne: jest.fn().mockResolvedValue({ lastLedger: '5875080' }),
  };
  const deployment = {
    read: jest.fn().mockReturnValue({
      enabled: false,
      manifest: f.manifest,
    }),
  };
  const service = new PortfolioService(
    events as never,
    cursors as never,
    deployment as never,
  );
  return { vault, f, service, builder, events, cursors, deployment };
}

describe('PortfolioService', () => {
  it('filters vault events by vault, types, and investor topic with limit and returns allowlisted DTO', async () => {
    const { vault, service, builder } = setup();
    const res = await service.getPortfolio(INVESTOR);

    expect(builder.where).toHaveBeenCalledWith('event.vault = :vault', {
      vault,
    });
    expect(builder.andWhere).toHaveBeenCalledWith('event.type IN (:...types)', {
      types: PORTFOLIO_EVENT_TYPES,
    });
    expect(builder.andWhere).toHaveBeenCalledWith(
      `event.payload->'topics'->>1 = :address`,
      { address: INVESTOR },
    );
    expect(builder.orderBy).toHaveBeenCalledWith('event.ledger', 'ASC');
    expect(builder.addOrderBy).toHaveBeenCalledWith('event.eventId', 'ASC');
    expect(builder.take).toHaveBeenCalledWith(PORTFOLIO_EVENT_LIMIT);

    const plain = instanceToPlain(res);
    expect(plain).toMatchObject({
      address: INVESTOR,
      vault,
      sharesFromEvents: '24875',
      totalDepositedUsdc: '10000000',
      totalRedeemedUsdc: '0',
      costBasisUsdc: '10000000',
      realizedPnlUsdc: '0',
      inKindShares: '0',
      inKindPayouts: [],
      basisIncomplete: false,
      firstDepositLedger: '5552006',
      lastEventLedger: '5552006',
      indexing: {
        enabled: false,
        indexedThroughLedger: '5875080',
      },
    });
    expect(JSON.stringify(plain)).not.toContain('PRIVATE_AUDIT');
    expect(JSON.stringify(plain)).not.toContain('price_ts');
  });

  it('throws 503 when manifest is missing', async () => {
    const { service, deployment } = setup();
    deployment.read.mockReturnValue({ enabled: false, manifest: null });
    await expect(service.getPortfolio(INVESTOR)).rejects.toThrow(
      new ServiceUnavailableException('Portfolio read model unavailable.'),
    );
  });

  it('maps database failures to a fixed 503 without leaking SQL details', async () => {
    const { service, builder } = setup();
    builder.getMany.mockRejectedValue(
      new Error('ECONNREFUSED postgres://secret@127.0.0.1/unir'),
    );
    await expect(service.getPortfolio(INVESTOR)).rejects.toThrow(
      new ServiceUnavailableException(
        'Portfolio read model is temporarily unavailable.',
      ),
    );
  });

  it('returns null indexedThroughLedger when cursor does not exist yet', async () => {
    const { service, cursors, builder } = setup();
    cursors.findOne.mockResolvedValue(null);
    builder.getMany.mockResolvedValue([]);
    const res = await service.getPortfolio(INVESTOR);
    expect(res.sharesFromEvents).toBe('0');
    expect(res.indexing).toEqual({
      enabled: false,
      indexedThroughLedger: null,
    });
  });
});
