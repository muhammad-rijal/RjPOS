import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../database/prisma.service';

export type AuthenticatedUser = {
  sub: string;
  id: string;
  email: string;
  organizationId: string;
  roles: string[];
  permissions: string[];
  isSuperAdmin: boolean;
  allowedOutletIds: string[];
  activeOutletId: string;
  defaultOutletId?: string | null;
  selectedOutletIds: string[];
  effectiveOutletIds: string[];
  activeWarehouseId?: string;
};

export type AuthenticatedRequest = Request & {
  user: AuthenticatedUser;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const [scheme, token] = authorization?.split(' ') ?? [];

    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Bearer token is required');
    }

    let payload: { sub: string; email: string; organizationId: string };
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid token payload');
    }

    // Resolve user details, roles, and allowed outlet scopes
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        organizationId: true,
        status: true,
        defaultOutletId: true,
        roles: {
          select: {
            role: {
              select: {
                code: true,
                permissions: { select: { permission: { select: { code: true } } } },
              },
            },
          },
        },
        outletAccess: {
          select: {
            outletId: true,
          },
        },
      },
    });

    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('User account is inactive or not found');
    }

    const roles = user.roles.map((r) => r.role.code.toUpperCase());
    const isSuperAdmin = roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'OWNER', 'STORE_MANAGER', 'MANAGER'].includes(r),
    );

    let allowedOutletIds: string[] = [];
    if (roles.some((r) => ['SUPER_ADMIN', 'OWNER', 'ADMIN'].includes(r))) {
      const allOutlets = await this.prisma.outlet.findMany({
        where: { organizationId: user.organizationId },
        select: { id: true },
      });
      allowedOutletIds = allOutlets.map((o) => o.id);
    } else {
      allowedOutletIds = user.outletAccess.map((oa) => oa.outletId);
    }

    // Extract requested active outlet from header
    const rawHeaderOutlet = ((request.headers['x-outlet-id'] || request.headers['x-active-outlet-id']) as string)?.trim();
    let activeOutletId = '';

    if (rawHeaderOutlet && allowedOutletIds.includes(rawHeaderOutlet)) {
      activeOutletId = rawHeaderOutlet;
    } else if (user.defaultOutletId && allowedOutletIds.includes(user.defaultOutletId)) {
      activeOutletId = user.defaultOutletId;
    } else if (allowedOutletIds.length > 0) {
      activeOutletId = allowedOutletIds[0] || '';
    } else {
      activeOutletId = '';
    }

    // Extract requested selected outlets from header (e.g. "outlet1,outlet2")
    const rawHeaderSelected = (request.headers['x-selected-outlet-ids'] as string)?.trim();
    let selectedOutletIds: string[] = [];
    if (rawHeaderSelected) {
      selectedOutletIds = rawHeaderSelected
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && allowedOutletIds.includes(s));
    }

    // Determine effective outlet scope:
    // 1. If explicit multi-outlet selection in header, use it
    // 2. Else if active outlet is set, use [activeOutletId]
    // 3. Otherwise, use all allowed outlet IDs
    let effectiveOutletIds: string[] = [];
    if (selectedOutletIds.length > 0) {
      effectiveOutletIds = selectedOutletIds;
    } else if (activeOutletId) {
      effectiveOutletIds = [activeOutletId];
    } else {
      effectiveOutletIds = allowedOutletIds;
    }

    // Extract requested warehouse or fallback to active outlet's warehouse
    const rawHeaderWarehouse = (request.headers['x-warehouse-id'] as string)?.trim();
    let activeWarehouseId: string | undefined = rawHeaderWarehouse || undefined;

    const permissions = [
      ...new Set(
        user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.code)),
      ),
    ];

    request.user = {
      sub: user.id,
      id: user.id,
      email: user.email,
      organizationId: user.organizationId,
      roles,
      permissions,
      isSuperAdmin,
      allowedOutletIds,
      activeOutletId,
      defaultOutletId: user.defaultOutletId,
      selectedOutletIds,
      effectiveOutletIds,
      activeWarehouseId,
    };

    return true;
  }
}

