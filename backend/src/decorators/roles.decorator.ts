import { ROLES_KEY } from '@/constants/app.constant';
import { UserRole } from '@/constants/role.constant';
import { SetMetadata } from '@nestjs/common';

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
