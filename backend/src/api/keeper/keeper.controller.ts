import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { ApiPublic } from '@/decorators/http.decorators';

import { KeeperIntentResDto } from './dto/keeper-intent.res.dto';
import {
  KeeperIntentParamsDto,
  KeeperIntentsQueryDto,
} from './dto/keeper-query.dto';
import { KeeperStatusResDto } from './dto/keeper-status.res.dto';
import { KeeperService } from './keeper.service';

@ApiTags('keeper')
@Controller({ path: 'keeper', version: '1' })
export class KeeperController {
  constructor(private readonly keeper: KeeperService) {}

  @Get('status')
  @ApiPublic({
    type: KeeperStatusResDto,
    summary: 'Read keeper database/deployment readiness (not worker liveness)',
  })
  status(): Promise<KeeperStatusResDto> {
    return this.keeper.status();
  }

  @Get('intents')
  @ApiPublic({
    type: KeeperIntentResDto,
    isPaginated: true,
    summary: 'List public keeper swap intents',
  })
  intents(
    @Query() query: KeeperIntentsQueryDto,
  ): Promise<OffsetPaginatedDto<KeeperIntentResDto>> {
    return this.keeper.findMany(query);
  }

  @Get('intents/:intentId')
  @ApiPublic({
    type: KeeperIntentResDto,
    summary: 'Get a public keeper swap intent',
  })
  intent(@Param() params: KeeperIntentParamsDto): Promise<KeeperIntentResDto> {
    return this.keeper.findOne(params.intentId);
  }
}
