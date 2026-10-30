import { AppThrottlerGuard } from '@/guards/throttler.guard';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let controller: AuthController;
  let authServiceValue: Partial<Record<keyof AuthService, jest.Mock>>;

  beforeEach(async () => {
    authServiceValue = {
      createStellarChallenge: jest.fn(),
      signInWithStellar: jest.fn(),
      logout: jest.fn(),
      refreshToken: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }])],
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authServiceValue },
        { provide: AppThrottlerGuard, useValue: { canActivate: () => true } },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates Stellar challenge creation', async () => {
    const dto = { address: 'GADDRESS' } as any;
    const response = { transaction: 'challenge', networkPassphrase: 'testnet' };
    authServiceValue.createStellarChallenge!.mockResolvedValue(response);

    await expect(controller.createStellarChallenge(dto)).resolves.toBe(
      response,
    );
    expect(authServiceValue.createStellarChallenge).toHaveBeenCalledWith(dto);
  });

  it('delegates Stellar sign-in', async () => {
    const dto = { transaction: 'signed-challenge' } as any;
    const response = { userId: 'user-id' };
    authServiceValue.signInWithStellar!.mockResolvedValue(response);

    await expect(controller.signInWithStellar(dto)).resolves.toBe(response);
    expect(authServiceValue.signInWithStellar).toHaveBeenCalledWith(dto);
  });
});
