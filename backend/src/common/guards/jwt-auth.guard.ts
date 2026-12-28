import { Injectable, CanActivate, ExecutionContext, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';

// Minimal authenticated-user shape attached to every request by the guard.
export interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  status: string;
  twoFactorEnabled: boolean;
}

declare module 'express' {
  interface Request {
    user?: AuthenticatedUser;
    id?: string;
  }
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private reflector: Reflector,
    private jwtService: JwtService,
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException('Missing authentication token');
    }

    const payload = await this.jwtService.verifyAsync(token).catch(() => {
      throw new UnauthorizedException('Invalid or expired token');
    });

    try {
      // Check if token is blacklisted in Redis
      const isBlacklisted = await this.redis.get(`blacklist:token:${payload.jti}`);
      if (isBlacklisted) {
        throw new UnauthorizedException('Token has been revoked');
      }

      // Fetch user from database
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          twoFactorEnabled: true,
        },
      });

      if (!user) {
        throw new UnauthorizedException('User not found');
      }

      if (user.status !== 'ACTIVE') {
        throw new UnauthorizedException('Account is not active');
      }

      request.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        status: user.status,
        twoFactorEnabled: user.twoFactorEnabled,
      };
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      // The database or Redis did not answer. A 401 would sign everybody out over a short outage.
      // Not as an error: Sentry would get one for every request until it is back.
      this.logger.warn(`A session could not be checked: ${(error as Error).message}`);
      throw new ServiceUnavailableException('The service is not available for a moment. Please try again');
    }
  }

  private extractToken(request: any): string | null {
    // Check Authorization header
    const authHeader = request.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    // Check cookie
    return request.cookies?.access_token || null;
  }
}
