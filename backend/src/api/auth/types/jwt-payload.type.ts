import { UserRole } from '@/constants/role.constant';

export type JwtPayloadType = {
  id: string;
  role: UserRole;
  sessionId: string;
  iat: number;
  exp: number;
};
