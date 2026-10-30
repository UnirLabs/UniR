import { CurrentUser } from '@/decorators/current-user.decorator';
import { ApiAuth, ApiPublic } from '@/decorators/http.decorators';
import { Throttle } from '@/decorators/throttle.decorator';
import { AppThrottlerGuard } from '@/guards/throttler.guard';
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginResDto } from './dto/login.res.dto';
import { RefreshReqDto } from './dto/refresh.req.dto';
import { RefreshResDto } from './dto/refresh.res.dto';
import { StellarChallengeReqDto } from './dto/stellar-challenge.req.dto';
import { StellarChallengeResDto } from './dto/stellar-challenge.res.dto';
import { StellarLoginReqDto } from './dto/stellar-login.req.dto';
import { JwtPayloadType } from './types/jwt-payload.type';

@ApiTags('auth')
@Controller({
  path: 'auth',
  version: '1',
})
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiPublic({
    type: StellarChallengeResDto,
    summary: 'Create a Stellar SEP-10 challenge',
  })
  @UseGuards(AppThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('stellar/challenge')
  async createStellarChallenge(
    @Body() dto: StellarChallengeReqDto,
  ): Promise<StellarChallengeResDto> {
    return await this.authService.createStellarChallenge(dto);
  }

  @ApiPublic({
    type: LoginResDto,
    summary: 'Sign in with a Stellar wallet',
  })
  @UseGuards(AppThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('stellar/login')
  async signInWithStellar(
    @Body() dto: StellarLoginReqDto,
  ): Promise<LoginResDto> {
    return await this.authService.signInWithStellar(dto);
  }

  @ApiAuth({
    summary: 'Logout',
    errorResponses: [400, 401, 403, 500],
  })
  @Post('logout')
  async logout(@CurrentUser() userToken: JwtPayloadType): Promise<void> {
    await this.authService.logout(userToken);
  }

  @ApiPublic({
    type: RefreshResDto,
    summary: 'Refresh token',
  })
  @Post('refresh')
  async refresh(@Body() dto: RefreshReqDto): Promise<RefreshResDto> {
    return await this.authService.refreshToken(dto);
  }
}
