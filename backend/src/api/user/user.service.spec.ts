import { Uuid } from '@/common/types/common.type';
import { UserRole } from '@/constants/role.constant';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateUserReqDto } from './dto/create-user.req.dto';
import { UpdateUserReqDto } from './dto/update-user.req.dto';
import { UserEntity } from './entities/user.entity';
import { UserService } from './user.service';

describe('UserService', () => {
  let service: UserService;
  let userRepositoryValue: Partial<
    Record<keyof Repository<UserEntity>, jest.Mock>
  >;

  beforeEach(async () => {
    userRepositoryValue = {
      findOne: jest.fn(),
      findOneByOrFail: jest.fn(),
      save: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        {
          provide: getRepositoryToken(UserEntity),
          useValue: userRepositoryValue,
        },
      ],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('creates a user with a Stellar wallet address', async () => {
    const dto = {
      username: 'wallet-user',
      walletAddress:
        'GABCDEFGHIJKLMNOPQRSTUVWXYZ234567890123456789012345678901',
      bio: 'bio',
      image: 'image',
    } as CreateUserReqDto;
    const savedUser = new UserEntity({ ...dto, id: 'user-id' as Uuid });

    userRepositoryValue.findOne!.mockResolvedValue(null);
    userRepositoryValue.save!.mockResolvedValue(savedUser);

    await expect(service.create(dto)).resolves.toBeDefined();
    expect(userRepositoryValue.findOne).toHaveBeenCalledWith({
      where: [
        { username: 'wallet-user' },
        { walletAddress: dto.walletAddress },
      ],
    });
    expect(userRepositoryValue.save).toHaveBeenCalledWith(
      expect.objectContaining({
        username: dto.username,
        walletAddress: dto.walletAddress,
      }),
    );
  });

  describe('update', () => {
    const id = 'user-uuid' as Uuid;

    it('updates profile fields but not role when omitted', async () => {
      const user = new UserEntity({
        id,
        walletAddress: 'Gwallet',
        bio: 'old bio',
        image: 'old image',
        role: UserRole.USER,
      });
      const dto = { bio: 'new bio', image: 'new image' } as UpdateUserReqDto;

      userRepositoryValue.findOneByOrFail!.mockResolvedValue(user);
      userRepositoryValue.save!.mockResolvedValue(user);

      await service.update(id, dto);

      expect(user.bio).toBe('new bio');
      expect(user.image).toBe('new image');
      expect(user.role).toBe(UserRole.USER);
      expect(userRepositoryValue.save).toHaveBeenCalledWith(user);
    });

    it('updates role when provided', async () => {
      const user = new UserEntity({
        id,
        walletAddress: 'Gwallet',
        bio: 'old bio',
        image: 'old image',
        role: UserRole.USER,
      });
      const dto = {
        bio: 'new bio',
        image: 'new image',
        role: UserRole.MOD,
      } as UpdateUserReqDto;

      userRepositoryValue.findOneByOrFail!.mockResolvedValue(user);
      userRepositoryValue.save!.mockResolvedValue(user);

      await service.update(id, dto);

      expect(user.role).toBe(UserRole.MOD);
      expect(userRepositoryValue.save).toHaveBeenCalledWith(user);
    });
  });
});
