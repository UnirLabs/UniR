import type { JwtPayloadType } from '@/api/auth/types/jwt-payload.type';
import { Uuid } from '@/common/types/common.type';
import { UserRole } from '@/constants/role.constant';
import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Keypair } from '@stellar/stellar-sdk';
import { CreateUserReqDto } from './dto/create-user.req.dto';
import { UpdateUserReqDto } from './dto/update-user.req.dto';
import { UserResDto } from './dto/user.res.dto';
import { UserController } from './user.controller';
import { UserService } from './user.service';

const walletAddress = Keypair.random().publicKey();

describe('UserController', () => {
  let controller: UserController;
  let userServiceValue: Partial<Record<keyof UserService, jest.Mock>>;

  beforeEach(async () => {
    userServiceValue = {
      findOne: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserController],
      providers: [{ provide: UserService, useValue: userServiceValue }],
    }).compile();

    controller = module.get<UserController>(UserController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates current user lookup', async () => {
    const response = new UserResDto();
    userServiceValue.findOne!.mockResolvedValue(response);

    await expect(controller.getCurrentUser('user-id' as Uuid)).resolves.toBe(
      response,
    );
    expect(userServiceValue.findOne).toHaveBeenCalledWith('user-id');
  });

  it('delegates user creation with a wallet address', async () => {
    const dto = {
      username: 'wallet-user',
      walletAddress,
    } as CreateUserReqDto;
    const response = new UserResDto();
    userServiceValue.create!.mockResolvedValue(response);

    await expect(controller.createUser(dto)).resolves.toBe(response);
    expect(userServiceValue.create).toHaveBeenCalledWith(dto);
  });

  it('allows an admin to update a role', async () => {
    const dto = { role: UserRole.MOD } as UpdateUserReqDto;
    const currentUser = {
      id: 'admin-id',
      role: UserRole.ADMIN,
    } as JwtPayloadType;

    expect(
      controller.updateUser('user-id' as Uuid, dto, currentUser),
    ).toBeUndefined();
    expect(userServiceValue.update).toHaveBeenCalledWith('user-id', dto);
  });

  it('rejects a moderator changing a role', () => {
    const dto = { role: UserRole.MOD } as UpdateUserReqDto;
    const currentUser = { id: 'mod-id', role: UserRole.MOD } as JwtPayloadType;

    expect(() =>
      controller.updateUser('user-id' as Uuid, dto, currentUser),
    ).toThrow(ForbiddenException);
    expect(userServiceValue.update).not.toHaveBeenCalled();
  });
});
