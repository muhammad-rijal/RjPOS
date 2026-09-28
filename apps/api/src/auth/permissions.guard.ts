import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../database/prisma.service';
import { REQUIRED_PERMISSIONS } from './require-permissions.decorator';
import type { AuthenticatedRequest } from './jwt-auth.guard';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(REQUIRED_PERMISSIONS, [
      context.getHandler(),
      context.getClass(),
    ]) ?? [];

    if (required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user?.sub) {
      throw new UnauthorizedException();
    }

    const assignments = await this.prisma.userRole.findMany({
      where: { userId: request.user.sub },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });

    const isSuperOrAdmin = assignments.some((assignment) => {
      const code = assignment.role.code.toUpperCase();
      return ['SUPER_ADMIN', 'ADMIN', 'OWNER', 'STORE_MANAGER', 'MANAGER'].includes(code);
    });
    if (isSuperOrAdmin) {
      return true;
    }

    const granted = new Set(
      assignments.flatMap((assignment) => assignment.role.permissions.map((item) => item.permission.code)),
    );

    if (granted.has('*')) {
      return true;
    }

    if (required.some((permission) => !granted.has(permission))) {
      throw new ForbiddenException('Required permission is missing');
    }

    return true;
  }
}
