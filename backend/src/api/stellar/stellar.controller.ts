import { CurrentUser } from '@/decorators/current-user.decorator';
import { ApiAuth, ApiPublic } from '@/decorators/http.decorators';
import { Throttle } from '@/decorators/throttle.decorator';
import { AppThrottlerGuard } from '@/guards/throttler.guard';
import { StellarNetwork } from '@/libs/stellar/config/stellar-config.type';
import { StellarService } from '@/libs/stellar/stellar.service';
import { STELLAR_DECIMAL_PLACES } from '@/utils/stellar-amount';
import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { rpc } from '@stellar/stellar-sdk';
import { Repository } from 'typeorm';

import type { JwtPayloadType } from '@/api/auth/types/jwt-payload.type';
import { UserEntity } from '@/api/user/entities/user.entity';
import type { Uuid } from '@/common/types/common.type';
import type { AllConfigType } from '@/config/config.type';
import { StellarAccountReqDto } from './dto/stellar-account.req.dto';
import { StellarAccountResDto } from './dto/stellar-account.res.dto';
import { StellarNetworkResDto } from './dto/stellar-network.res.dto';
import { StellarTransactionReqDto } from './dto/stellar-transaction.req.dto';
import { StellarTransactionResDto } from './dto/stellar-transaction.res.dto';
import { StellarTrustlineResDto } from './dto/stellar-trustline.res.dto';
import { StellarAccountService } from './stellar-account.service';
import { StellarTransactionService } from './stellar-transaction.service';

@ApiTags('stellar')
@Controller({
  path: 'stellar',
  version: '1',
})
export class StellarController {
  constructor(
    private readonly stellarService: StellarService,
    private readonly stellarAccountService: StellarAccountService,
    private readonly stellarTransactionService: StellarTransactionService,
    private readonly configService: ConfigService<AllConfigType>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
  ) {}

  @Get('network')
  @ApiPublic({
    type: StellarNetworkResDto,
    summary: 'Get Stellar network configuration',
  })
  getNetwork(): StellarNetworkResDto {
    return {
      network: this.stellarService.network,
      networkPassphrase: this.stellarService.networkPassphrase,
      explorerUrl: this.configService.getOrThrow('stellar.explorerUrl', {
        infer: true,
      }),
      usdc: {
        code: this.stellarService.usdcAsset.getCode(),
        issuer: this.stellarService.usdcAsset.getIssuer(),
        contractId: this.stellarService.usdcContractId,
        decimals: STELLAR_DECIMAL_PLACES,
      },
      friendbotEnabled:
        this.stellarService.network === StellarNetwork.TESTNET &&
        Boolean(this.stellarService.friendbotUrl),
    };
  }

  @Get('accounts/:address')
  @ApiAuth({
    type: StellarAccountResDto,
    summary: 'Get Stellar account status',
  })
  @ApiParam({ name: 'address', type: 'String' })
  async getAccountStatus(
    @Param() reqDto: StellarAccountReqDto,
  ): Promise<StellarAccountResDto> {
    return await this.stellarAccountService.getAccountStatus(reqDto.address);
  }

  @Post('accounts/me/fund')
  @ApiAuth({ summary: 'Fund the current Stellar account with Friendbot' })
  @UseGuards(AppThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 1 } })
  async fundAccount(
    @CurrentUser() userToken: JwtPayloadType,
  ): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
    const walletAddress = await this.getWalletAddress(userToken);

    return await this.stellarTransactionService.fundWithFriendbot(
      walletAddress,
    );
  }

  @Post('accounts/me/usdc-trustline')
  @ApiAuth({
    type: StellarTrustlineResDto,
    summary: 'Build an unsigned USDC trustline transaction',
  })
  async buildUsdcTrustline(
    @CurrentUser() userToken: JwtPayloadType,
  ): Promise<StellarTrustlineResDto> {
    const walletAddress = await this.getWalletAddress(userToken);

    return {
      transaction:
        await this.stellarTransactionService.buildUsdcTrustlineTx(
          walletAddress,
        ),
      networkPassphrase: this.stellarService.networkPassphrase,
    };
  }

  @Post('transactions')
  @ApiAuth({
    type: StellarTransactionResDto,
    summary: 'Submit a signed Stellar transaction',
  })
  @UseGuards(AppThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  async submitTransaction(
    @Body() reqDto: StellarTransactionReqDto,
    @CurrentUser() userToken: JwtPayloadType,
  ): Promise<StellarTransactionResDto> {
    const walletAddress = await this.getWalletAddress(userToken);

    return await this.stellarTransactionService.submitSignedTx(
      reqDto.transaction,
      walletAddress,
    );
  }

  private async getWalletAddress(userToken: JwtPayloadType): Promise<string> {
    const user = await this.userRepository.findOneOrFail({
      where: { id: userToken.id as Uuid },
    });

    return user.walletAddress;
  }
}
