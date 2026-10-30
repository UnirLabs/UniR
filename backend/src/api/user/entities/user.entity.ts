import { PostEntity } from '@/api/post/entities/post.entity';
import { Uuid } from '@/common/types/common.type';
import { UserRole } from '@/constants/role.constant';
import { AbstractEntity } from '@/database/entities/abstract.entity';
import {
  Column,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  Relation,
} from 'typeorm';
import { SessionEntity } from './session.entity';

@Entity('user')
export class UserEntity extends AbstractEntity {
  constructor(data?: Partial<UserEntity>) {
    super();
    Object.assign(this, data);
  }

  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_user_id' })
  id!: Uuid;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  @Index('UQ_user_username', {
    where: '"deleted_at" IS NULL',
    unique: true,
  })
  username?: string | null;

  @Column({ name: 'wallet_address', type: 'varchar', length: 56 })
  @Index('UQ_user_wallet_address', {
    where: '"deleted_at" IS NULL',
    unique: true,
  })
  walletAddress!: string;

  @Column({ default: '' })
  bio?: string;

  @Column({ default: '' })
  image?: string;

  @Column({ type: 'int', default: UserRole.USER })
  role!: UserRole;

  @DeleteDateColumn({
    name: 'deleted_at',
    type: 'timestamptz',
    default: null,
  })
  deletedAt: Date;

  @OneToMany(() => SessionEntity, (session) => session.user)
  sessions?: SessionEntity[];

  @OneToMany(() => PostEntity, (post) => post.user)
  posts: Relation<PostEntity[]>;
}
