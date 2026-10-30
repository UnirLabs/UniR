import type { JwtPayloadType } from '@/api/auth/types/jwt-payload.type';
import { IS_PUBLIC, ROLES_KEY } from '@/constants/app.constant';
import { UserRole } from '@/constants/role.constant';
import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!roles?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request['user'] as JwtPayloadType | undefined;

    if (user?.role === undefined || user.role === null) {
      throw new ForbiddenException();
    }

    if (!roles.includes(user.role)) {
      throw new ForbiddenException();
    }

    return true;
  }
}
