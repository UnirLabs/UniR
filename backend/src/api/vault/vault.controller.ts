import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { ApiPublic } from '@/decorators/http.decorators';

import { NavHistoryResDto } from './dto/nav-history.res.dto';
import { VaultActivityResDto } from './dto/vault-activity.res.dto';
import {
  NavHistoryQueryDto,
  VaultActivityQueryDto,
} from './dto/vault-query.dto';
import { VaultService } from './vault.service';

@ApiTags('vault')
@Controller({ path: 'vault', version: '1' })
export class VaultController {
  constructor(private readonly vault: VaultService) {}

  @Get('nav-history')
  @ApiPublic({
    type: NavHistoryResDto,
    summary: 'Downsampled NAV/share history with change, APY and depositors',
  })
  navHistory(@Query() query: NavHistoryQueryDto): Promise<NavHistoryResDto> {
    return this.vault.navHistory(query.range);
  }

  @Get('activity')
  @ApiPublic({
    type: VaultActivityResDto,
    isPaginated: true,
    summary: 'List public vault deposits and redemptions, newest first',
  })
  activity(
    @Query() query: VaultActivityQueryDto,
  ): Promise<OffsetPaginatedDto<VaultActivityResDto>> {
    return this.vault.activity(query);
  }
}
