import { Exclude, Expose } from 'class-transformer';

import { PostResDto } from '@/api/post/dto/post.res.dto';
import { WrapperType } from '@/common/types/types';
import { UserRole } from '@/constants/role.constant';
import {
  ClassField,
  DateField,
  EnumField,
  StringField,
  StringFieldOptional,
  UUIDField,
} from '@/decorators/field.decorators';

@Exclude()
export class UserResDto {
  @UUIDField()
  @Expose()
  id: string;

  @StringFieldOptional({ nullable: true })
  @Expose()
  username?: string | null;

  @StringField({ maxLength: 56 })
  @Expose()
  walletAddress: string;

  @EnumField(() => UserRole)
  @Expose()
  role: UserRole;

  @StringFieldOptional()
  @Expose()
  bio?: string;

  @StringField()
  @Expose()
  image: string;

  @ClassField(() => PostResDto)
  @Expose()
  posts?: WrapperType<PostResDto[]>;

  @DateField()
  @Expose()
  createdAt: Date;

  @DateField()
  @Expose()
  updatedAt: Date;
}
