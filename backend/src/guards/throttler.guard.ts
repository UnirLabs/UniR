import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const typedReq = req as Request & { user?: { id?: string } };

    // Track authenticated users by user ID to avoid penalising shared IPs (NAT, proxies)
    if (typedReq.user?.id) {
      return `uid:${typedReq.user.id}`;
    }

    // Fall back to IP address for anonymous / public routes
    const ip =
      (typedReq.headers['x-forwarded-for'] as string | undefined)
        ?.split(',')[0]
        ?.trim() ??
      typedReq.ip ??
      'unknown';

    return ip;
  }

  protected async throwThrottlingException(
    _context: ExecutionContext,
  ): Promise<void> {
    throw new ThrottlerException('Too many requests. Please try again later.');
  }
}
