import { Controller, Get, Param } from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';

import { ApiPublic } from '@/decorators/http.decorators';

import { PortfolioParamsDto } from './dto/portfolio-params.dto';
import { PortfolioResDto } from './dto/portfolio.res.dto';
import { PortfolioService } from './portfolio.service';

@ApiTags('portfolio')
@Controller({ path: 'portfolio', version: '1' })
export class PortfolioController {
  constructor(private readonly portfolio: PortfolioService) {}

  @Get(':address')
  @ApiPublic({
    type: PortfolioResDto,
    summary:
      'Summarize investor position, cost basis and realized PnL from indexed vault events',
  })
  @ApiParam({ name: 'address', type: 'String' })
  getPortfolio(@Param() params: PortfolioParamsDto): Promise<PortfolioResDto> {
    return this.portfolio.getPortfolio(params.address);
  }
}
