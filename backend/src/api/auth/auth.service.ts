import { Uuid } from '@/common/types/common.type';
import { Branded } from '@/common/types/types';
import type { AllConfigType } from '@/config/config.type';
import { SYSTEM_USER_ID } from '@/constants/app.constant';
import { CacheKey } from '@/constants/cache.constant';
import { UserRole } from '@/constants/role.constant';
import { StellarService } from '@/libs/stellar/stellar.service';
import { createCacheKey } from '@/utils/cache.util';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Keypair, TransactionBuilder, WebAuth } from '@stellar/stellar-sdk';
import { Cache } from 'cache-manager';
import ms from 'ms';
import crypto from 'node:crypto';
import {
  DataSource,
  EntityManager,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { SessionEntity } from '../user/entities/session.entity';
import { UserEntity } from '../user/entities/user.entity';
import { LoginResDto } from './dto/login.res.dto';
import { RefreshReqDto } from './dto/refresh.req.dto';
import { RefreshResDto } from './dto/refresh.res.dto';
import { StellarChallengeReqDto } from './dto/stellar-challenge.req.dto';
import { StellarChallengeResDto } from './dto/stellar-challenge.res.dto';
import { StellarLoginReqDto } from './dto/stellar-login.req.dto';
import { JwtPayloadType } from './types/jwt-payload.type';
import { JwtRefreshPayloadType } from './types/jwt-refresh-payload.type';

const STELLAR_SIGN_IN_FAILED =
  'Stellar wallet sign-in failed. Please try again.';

type Token = Branded<
  {
    accessToken: string;
    refreshToken: string;
    tokenExpires: number;
  },
  'token'
>;

type SessionUser = Pick<UserEntity, 'id' | 'role'>;

@Injectable()
export class AuthService {
  constructor(
    private readonly configService: ConfigService<AllConfigType>,
    private readonly stellarService: StellarService,
    private readonly jwtService: JwtService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(SessionEntity)
    private readonly sessionRepository: Repository<SessionEntity>,
    @Inject(CACHE_MANAGER)
    private readonly cacheManager: Cache,
  ) {}

  async createStellarChallenge(
    dto: StellarChallengeReqDto,
  ): Promise<StellarChallengeResDto> {
    const config = this.getStellarConfig();
    const serverKeypair = this.getServerKeypair();
    const transaction = WebAuth.buildChallengeTx(
      serverKeypair,
      dto.address,
      config.homeDomain,
      config.challengeTimeout,
      config.networkPassphrase,
      config.webAuthDomain,
    );
    const challengeHash = this.getChallengeHash(
      transaction,
      config.networkPassphrase,
    );

    await this.cacheManager.set(
      createCacheKey(CacheKey.STELLAR_CHALLENGE, challengeHash),
      dto.address,
      config.challengeTimeout * 1000,
    );

    return {
      transaction,
      networkPassphrase: config.networkPassphrase,
    };
  }

  async signInWithStellar(dto: StellarLoginReqDto): Promise<LoginResDto> {
    const config = this.getStellarConfig();
    const serverKeypair = this.getServerKeypair();

    try {
      const { clientAccountID } = WebAuth.readChallengeTx(
        dto.transaction,
        serverKeypair.publicKey(),
        config.networkPassphrase,
        config.homeDomain,
        config.webAuthDomain,
      );

      const signers = WebAuth.verifyChallengeTxSigners(
        dto.transaction,
        serverKeypair.publicKey(),
        config.networkPassphrase,
        [clientAccountID],
        config.homeDomain,
        config.webAuthDomain,
      );

      if (!signers.includes(clientAccountID)) {
        throw this.stellarSignInFailed();
      }

      const challengeHash = this.getChallengeHash(
        dto.transaction,
        config.networkPassphrase,
      );
      const cacheKey = createCacheKey(
        CacheKey.STELLAR_CHALLENGE,
        challengeHash,
      );
      const expectedAddress = await this.cacheManager.get<string>(cacheKey);

      if (!expectedAddress || expectedAddress !== clientAccountID) {
        throw this.stellarSignInFailed();
      }

      await this.cacheManager.del(cacheKey);

      let user: SessionUser;
      try {
        user = await this.dataSource.transaction((manager) =>
          this.resolveWalletUser(manager, clientAccountID),
        );
      } catch (error) {
        if (!this.isUniqueViolation(error)) {
          throw error;
        }

        const existingUser = await this.findWalletUser(
          this.dataSource.manager,
          clientAccountID,
        );
        user = this.getEligibleWalletUser(existingUser);
      }

      return await this.createLoginSession(user);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      throw this.stellarSignInFailed();
    }
  }

  async getUserJwt(userId: Uuid): Promise<LoginResDto> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'role'],
    });

    if (!user) {
      throw new UnauthorizedException();
    }

    return await this.createLoginSession(user);
  }

  async logout(userToken: JwtPayloadType): Promise<void> {
    await this.cacheManager.store.set<boolean>(
      createCacheKey(CacheKey.SESSION_BLACKLIST, userToken.sessionId),
      true,
      userToken.exp * 1000 - Date.now(),
    );
    await this.sessionRepository.delete(userToken.sessionId);
  }

  async refreshToken(dto: RefreshReqDto): Promise<RefreshResDto> {
    const { sessionId, hash } = this.verifyRefreshToken(dto.refreshToken);
    const session = await this.sessionRepository.findOneBy({ id: sessionId });

    if (!session || session.hash !== hash) {
      throw new UnauthorizedException();
    }

    const user = await this.userRepository.findOneOrFail({
      where: { id: session.userId },
      select: ['id', 'role'],
    });

    const newHash = crypto
      .createHash('sha256')
      .update(crypto.randomUUID())
      .digest('hex');

    await this.sessionRepository.update(session.id, { hash: newHash });

    return await this.createToken({
      id: user.id,
      role: user.role,
      sessionId: session.id,
      hash: newHash,
    });
  }

  async verifyAccessToken(token: string): Promise<JwtPayloadType> {
    let payload: JwtPayloadType;
    try {
      payload = this.jwtService.verify(token, {
        secret: this.configService.getOrThrow('auth.secret', { infer: true }),
      });
    } catch {
      throw new UnauthorizedException();
    }

    const isSessionBlacklisted = await this.cacheManager.store.get<boolean>(
      createCacheKey(CacheKey.SESSION_BLACKLIST, payload.sessionId),
    );

    if (isSessionBlacklisted) {
      throw new UnauthorizedException();
    }

    return payload;
  }

  private async resolveWalletUser(
    manager: EntityManager,
    walletAddress: string,
  ): Promise<SessionUser> {
    const existingUser = await this.findWalletUser(manager, walletAddress);

    if (existingUser) {
      return this.getEligibleWalletUser(existingUser);
    }

    return await manager.save(
      new UserEntity({
        walletAddress,
        username: null,
        createdBy: SYSTEM_USER_ID,
        updatedBy: SYSTEM_USER_ID,
      }),
    );
  }

  private async findWalletUser(
    manager: EntityManager,
    walletAddress: string,
  ): Promise<UserEntity | null> {
    return await manager
      .getRepository(UserEntity)
      .createQueryBuilder('user')
      .withDeleted()
      .where('user.wallet_address = :walletAddress', { walletAddress })
      .getOne();
  }

  private getEligibleWalletUser(user: UserEntity | null): SessionUser {
    if (!user || user.deletedAt) {
      throw this.stellarSignInFailed();
    }

    return user;
  }

  private getStellarConfig() {
    return {
      networkPassphrase: this.stellarService.networkPassphrase,
      homeDomain: this.configService.getOrThrow('auth.stellarHomeDomain', {
        infer: true,
      }),
      webAuthDomain: this.configService.getOrThrow(
        'auth.stellarWebAuthDomain',
        { infer: true },
      ),
      challengeTimeout: this.configService.getOrThrow(
        'auth.stellarChallengeTimeout',
        { infer: true },
      ),
    };
  }

  private getServerKeypair(): Keypair {
    try {
      return Keypair.fromSecret(
        this.configService.getOrThrow('auth.stellarSigningSecret', {
          infer: true,
        }),
      );
    } catch {
      throw this.stellarSignInFailed();
    }
  }

  private getChallengeHash(
    transaction: string,
    networkPassphrase: string,
  ): string {
    const parsedTransaction = TransactionBuilder.fromXDR(
      transaction,
      networkPassphrase,
    );
    return Buffer.from(parsedTransaction.hash()).toString('hex');
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      error instanceof QueryFailedError && error.driverError?.code === '23505'
    );
  }

  private stellarSignInFailed(): UnauthorizedException {
    return new UnauthorizedException(STELLAR_SIGN_IN_FAILED);
  }

  private async createLoginSession(user: SessionUser): Promise<LoginResDto> {
    const hash = crypto
      .createHash('sha256')
      .update(crypto.randomUUID())
      .digest('hex');

    const session = await this.sessionRepository.save(
      new SessionEntity({
        hash,
        userId: user.id,
        createdBy: SYSTEM_USER_ID,
        updatedBy: SYSTEM_USER_ID,
      }),
    );

    const token = await this.createToken({
      id: user.id,
      role: user.role,
      sessionId: session.id,
      hash,
    });

    return {
      userId: user.id,
      ...token,
    };
  }

  private verifyRefreshToken(token: string): JwtRefreshPayloadType {
    try {
      return this.jwtService.verify(token, {
        secret: this.configService.getOrThrow('auth.refreshSecret', {
          infer: true,
        }),
      });
    } catch {
      throw new UnauthorizedException();
    }
  }

  private async createToken(data: {
    id: string;
    role: UserRole;
    sessionId: string;
    hash: string;
  }): Promise<Token> {
    const tokenExpiresIn = this.configService.getOrThrow('auth.expires', {
      infer: true,
    });
    const tokenExpires = Date.now() + ms(tokenExpiresIn);

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          id: data.id,
          role: data.role,
          sessionId: data.sessionId,
        },
        {
          secret: this.configService.getOrThrow('auth.secret', { infer: true }),
          expiresIn: tokenExpiresIn,
        },
      ),
      this.jwtService.signAsync(
        {
          sessionId: data.sessionId,
          hash: data.hash,
        },
        {
          secret: this.configService.getOrThrow('auth.refreshSecret', {
            infer: true,
          }),
          expiresIn: this.configService.getOrThrow('auth.refreshExpires', {
            infer: true,
          }),
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
      tokenExpires,
    } as Token;
  }
}
