import { UserRole } from '@/constants/role.constant';
import { EnumFieldOptional } from '@/decorators/field.decorators';
import { OmitType } from '@nestjs/swagger';
import { CreateUserReqDto } from './create-user.req.dto';

export class UpdateUserReqDto extends OmitType(CreateUserReqDto, [
  'username',
  'walletAddress',
] as const) {
  @EnumFieldOptional(() => UserRole)
  role?: UserRole;
}
