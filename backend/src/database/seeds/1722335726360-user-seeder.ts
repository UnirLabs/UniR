import { UserEntity } from '@/api/user/entities/user.entity';
import { Uuid } from '@/common/types/common.type';
import { SYSTEM_USER_ID } from '@/constants/app.constant';
import { UserRole } from '@/constants/role.constant';
import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

export class UserSeeder1722335726360 implements Seeder {
  track = false;

  public async run(dataSource: DataSource): Promise<void> {
    const walletAddress = process.env.SEED_ADMIN_WALLET_ADDRESS;
    if (!walletAddress) {
      return;
    }

    const repository = dataSource.getRepository(UserEntity);
    const adminUser = await repository.findOneBy({ walletAddress });

    if (!adminUser) {
      await repository.insert(
        new UserEntity({
          id: '00000000-0000-7000-8000-000000000000' as Uuid,
          username: 'admin',
          walletAddress,
          bio: "hello, i'm a backend developer",
          image: 'https://picsum.photos/300',
          createdBy: SYSTEM_USER_ID,
          updatedBy: SYSTEM_USER_ID,
          role: UserRole.ADMIN,
        }),
      );
    }
  }
}
