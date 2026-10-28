import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  AuditQueryDto,
  CreateRoleDto,
  CreateUserDto,
  PurgeAuditDto,
  UpdateRoleDto,
  UpdateUserDto,
} from './access.dto';

@Injectable()
export class AccessService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  private static readonly RESTAURANT_PERMISSIONS: ReadonlyArray<readonly [string, string, string]> = [
    ['inventory.bom.view', 'inventory', 'bom.view'],
    ['inventory.bom.manage', 'inventory', 'bom.manage'],
    ['pos.waiter.order', 'pos', 'waiter.order'],
    ['restaurant.tables.view', 'restaurant', 'tables.view'],
    ['restaurant.tables.manage', 'restaurant', 'tables.manage'],
    ['restaurant.stations.manage', 'restaurant', 'stations.manage'],
    ['restaurant.kds.view', 'restaurant', 'kds.view'],
    ['restaurant.reservations.view', 'restaurant', 'reservations.view'],
    ['restaurant.reservations.manage', 'restaurant', 'reservations.manage'],
  ];

  private async ensureRestaurantPermissions(organizationId: string) {
    const existing = await this.prisma.permission.findMany({
      where: {
        organizationId,
        code: { in: AccessService.RESTAURANT_PERMISSIONS.map(([code]) => code) },
      },
      select: { id: true, code: true },
    });

    if (existing.length === AccessService.RESTAURANT_PERMISSIONS.length) {
      return;
    }

    const adminRole = await this.prisma.role.findFirst({
      where: { organizationId, code: 'ADMIN' },
      select: { id: true },
    });

    for (const [code, resource, action] of AccessService.RESTAURANT_PERMISSIONS) {
      const perm = await this.prisma.permission.upsert({
        where: { organizationId_code: { organizationId, code } },
        update: { resource, action },
        create: { organizationId, code, resource, action },
      });

      if (adminRole) {
        await this.prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: adminRole.id, permissionId: perm.id } },
          update: {},
          create: { roleId: adminRole.id, permissionId: perm.id },
        });
      }
    }
  }

  private mapOutletSummary(outlet: any, defaultOutletId?: string | null) {
    return {
      id: outlet.id,
      code: outlet.code,
      name: outlet.name,
      isDefault: outlet.id === defaultOutletId,
      outletType: outlet.outletType ?? 'RETAIL',
      restaurantPaymentTiming: outlet.restaurantPaymentTiming ?? 'PAY_LATER',
      enableServiceCharge: outlet.enableServiceCharge ?? false,
      serviceChargeRate: outlet.serviceChargeRate ?? 0,
      serviceChargeScope: outlet.serviceChargeScope ?? 'DINE_IN_ONLY',
      taxCalculationBase: outlet.taxCalculationBase ?? 'AFTER_SERVICE_CHARGE',
    };
  }

  async getMyAccess(userId: string) {
    const actorOrg = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { organizationId: true },
    });
    await this.ensureRestaurantPermissions(actorOrg.organizationId);

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
        outletAccess: { include: { outlet: true } },
        defaultOutlet: true,
      },
    });

    return {
      roles: user.roles.map(({ role }) => role.code),
      permissions: [
        ...new Set(
          user.roles.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.code)),
        ),
      ],
      defaultOutletId: user.defaultOutletId,
      defaultOutlet: user.defaultOutlet
        ? this.mapOutletSummary(user.defaultOutlet, user.defaultOutletId)
        : null,
      outlets: user.outletAccess.map(({ outlet }) =>
        this.mapOutletSummary(outlet, user.defaultOutletId),
      ),
    };
  }

  async getAuditLogs(userId: string, query?: AuditQueryDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query?.limit) || 50));
    const skip = (page - 1) * limit;

    const where: any = {
      organizationId: user.organizationId,
    };

    if (query?.action) {
      where.action = { contains: query.action };
    }
    if (query?.entityType) {
      where.entityType = query.entityType;
    }
    if (query?.actorUserId) {
      where.actorUserId = query.actorUserId;
    }
    if (query?.startDate || query?.endDate) {
      where.createdAt = {};
      if (query.startDate) where.createdAt.gte = new Date(query.startDate);
      if (query.endDate) where.createdAt.lte = new Date(query.endDate);
    }

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          actor: { select: { id: true, email: true, displayName: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async purgeAuditLogs(userId: string, dto?: PurgeAuditDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const retentionDays = dto?.retentionDays ?? 90;
    const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

    const result = await this.prisma.auditLog.deleteMany({
      where: {
        organizationId: user.organizationId,
        createdAt: { lt: cutoffDate },
      },
    });

    await this.auditService.record({
      organizationId: user.organizationId,
      actorUserId: userId,
      action: 'access.audit.purge',
      entityType: 'AuditLog',
      metadata: { retentionDays, deletedCount: result.count, cutoffDate: cutoffDate.toISOString() },
    });

    return {
      message: `Audit logs older than ${retentionDays} days purged successfully`,
      deletedCount: result.count,
      cutoffDate,
    };
  }

  async listUsers(userId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const users = await this.prisma.user.findMany({
      where: { organizationId: actor.organizationId },
      include: {
        roles: { include: { role: true } },
        outletAccess: { include: { outlet: true } },
        defaultOutlet: true,
      },
      orderBy: { displayName: 'asc' },
    });

    return users.map((user) => ({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      status: user.status,
      twoFactorEnabled: !!user.twoFactorEnabled,
      defaultOutletId: user.defaultOutletId,
      defaultOutlet: user.defaultOutlet
        ? this.mapOutletSummary(user.defaultOutlet, user.defaultOutletId)
        : null,
      roles: user.roles.map(({ role }) => ({ id: role.id, code: role.code, name: role.name })),
      outlets: user.outletAccess.map(({ outlet }) =>
        this.mapOutletSummary(outlet, user.defaultOutletId),
      ),
    }));
  }

  async createUser(actorUserId: string, dto: CreateUserDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException(`User with email ${dto.email} already exists`);
    }

    const passwordHash = await argon2.hash(dto.password);
    const pinHash = dto.pin ? await argon2.hash(dto.pin) : null;

    const effectiveOutletIds = dto.outletIds ? [...dto.outletIds] : [];
    let defaultOutletId: string | null = null;
    if (dto.defaultOutletId) {
      const outletExists = await this.prisma.outlet.findFirst({
        where: { id: dto.defaultOutletId, organizationId: actor.organizationId },
      });
      if (!outletExists) {
        throw new NotFoundException(`Outlet default dengan ID ${dto.defaultOutletId} tidak ditemukan`);
      }
      defaultOutletId = dto.defaultOutletId;
      if (!effectiveOutletIds.includes(defaultOutletId)) {
        effectiveOutletIds.push(defaultOutletId);
      }
    } else if (effectiveOutletIds.length > 0) {
      defaultOutletId = effectiveOutletIds[0] || null;
    }

    const newUser = await this.prisma.user.create({
      data: {
        organizationId: actor.organizationId,
        email: dto.email,
        displayName: dto.displayName,
        passwordHash,
        pinHash,
        status: dto.status ?? 'ACTIVE',
        twoFactorEnabled: dto.twoFactorEnabled ?? false,
        defaultOutletId,
        roles: dto.roleIds?.length
          ? { create: dto.roleIds.map((roleId) => ({ roleId })) }
          : undefined,
        outletAccess: effectiveOutletIds.length
          ? { create: effectiveOutletIds.map((outletId) => ({ outletId })) }
          : undefined,
      },
      include: {
        roles: { include: { role: true } },
        outletAccess: { include: { outlet: true } },
        defaultOutlet: true,
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'access.user.create',
      entityType: 'User',
      entityId: newUser.id,
      metadata: { email: newUser.email, displayName: newUser.displayName, defaultOutletId },
    });

    return {
      id: newUser.id,
      email: newUser.email,
      displayName: newUser.displayName,
      status: newUser.status,
      twoFactorEnabled: newUser.twoFactorEnabled,
      defaultOutletId: newUser.defaultOutletId,
      defaultOutlet: newUser.defaultOutlet
        ? { id: newUser.defaultOutlet.id, code: newUser.defaultOutlet.code, name: newUser.defaultOutlet.name }
        : null,
      roles: newUser.roles.map(({ role }) => ({ id: role.id, code: role.code })),
      outlets: newUser.outletAccess.map(({ outlet }) => ({
        id: outlet.id,
        code: outlet.code,
        name: outlet.name,
        isDefault: outlet.id === newUser.defaultOutletId,
      })),
    };
  }

  async updateUser(actorUserId: string, targetUserId: string, dto: UpdateUserDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const targetUser = await this.prisma.user.findFirst({
      where: { id: targetUserId, organizationId: actor.organizationId },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID ${targetUserId} not found`);
    }

    const updateData: any = {};
    if (dto.displayName !== undefined) updateData.displayName = dto.displayName;
    if (dto.status !== undefined) {
      if (dto.status === 'INACTIVE') {
        const activeSession = await this.prisma.posSession.findFirst({
          where: {
            cashierUserId: targetUserId,
            status: { in: ['OPEN', 'ACTIVE'] },
          },
        });
        if (activeSession) {
          throw new BadRequestException(
            `Gagal menonaktifkan pengguna: Staf kasir sedang membuka sesi kasir aktif (${activeSession.sessionNumber}). Kasir wajib melakukan closing shift kasir terlebih dahulu.`,
          );
        }
      }
      updateData.status = dto.status;
    }
    if (dto.twoFactorEnabled !== undefined) updateData.twoFactorEnabled = dto.twoFactorEnabled;
    if (dto.email !== undefined && dto.email !== targetUser.email) {
      const emailTaken = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (emailTaken) throw new ConflictException(`Email ${dto.email} is already in use`);
      updateData.email = dto.email;
    }
    if (dto.password) {
      updateData.passwordHash = await argon2.hash(dto.password);
    }
    if (dto.pin !== undefined) {
      updateData.pinHash = dto.pin ? await argon2.hash(dto.pin) : null;
    }

    if (dto.roleIds !== undefined) {
      await this.prisma.userRole.deleteMany({ where: { userId: targetUserId } });
      if (dto.roleIds.length > 0) {
        updateData.roles = {
          create: dto.roleIds.map((roleId) => ({ roleId })),
        };
      }
    }

    const newOutletIds = dto.outletIds ? [...dto.outletIds] : undefined;
    if (dto.outletIds !== undefined) {
      await this.prisma.userOutletAccess.deleteMany({ where: { userId: targetUserId } });
      if (dto.outletIds.length > 0) {
        updateData.outletAccess = {
          create: dto.outletIds.map((outletId) => ({ outletId })),
        };
      }
    }

    if (dto.defaultOutletId !== undefined) {
      if (dto.defaultOutletId) {
        const outletExists = await this.prisma.outlet.findFirst({
          where: { id: dto.defaultOutletId, organizationId: actor.organizationId },
        });
        if (!outletExists) {
          throw new NotFoundException(`Outlet default dengan ID ${dto.defaultOutletId} tidak ditemukan`);
        }
        updateData.defaultOutletId = dto.defaultOutletId;
        if (newOutletIds && !newOutletIds.includes(dto.defaultOutletId)) {
          await this.prisma.userOutletAccess.upsert({
            where: { userId_outletId: { userId: targetUserId, outletId: dto.defaultOutletId } },
            update: {},
            create: { userId: targetUserId, outletId: dto.defaultOutletId },
          });
        }
      } else {
        updateData.defaultOutletId = null;
      }
    } else if (newOutletIds !== undefined) {
      if (targetUser.defaultOutletId && !newOutletIds.includes(targetUser.defaultOutletId)) {
        updateData.defaultOutletId = newOutletIds.length > 0 ? newOutletIds[0] : null;
      } else if (!targetUser.defaultOutletId && newOutletIds.length > 0) {
        updateData.defaultOutletId = newOutletIds[0];
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: updateData,
      include: {
        roles: { include: { role: true } },
        outletAccess: { include: { outlet: true } },
        defaultOutlet: true,
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'access.user.update',
      entityType: 'User',
      entityId: targetUserId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return {
      id: updated.id,
      email: updated.email,
      displayName: updated.displayName,
      status: updated.status,
      twoFactorEnabled: updated.twoFactorEnabled,
      defaultOutletId: updated.defaultOutletId,
      defaultOutlet: updated.defaultOutlet
        ? { id: updated.defaultOutlet.id, code: updated.defaultOutlet.code, name: updated.defaultOutlet.name }
        : null,
      roles: updated.roles.map(({ role }) => ({ id: role.id, code: role.code })),
      outlets: updated.outletAccess.map(({ outlet }) => ({
        id: outlet.id,
        code: outlet.code,
        name: outlet.name,
        isDefault: outlet.id === updated.defaultOutletId,
      })),
    };
  }

  async deleteUser(actorUserId: string, targetUserId: string) {
    if (actorUserId === targetUserId) {
      throw new BadRequestException('Tidak dapat menghapus akun pengguna Anda sendiri yang sedang aktif');
    }

    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const targetUser = await this.prisma.user.findFirst({
      where: { id: targetUserId, organizationId: actor.organizationId },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID ${targetUserId} not found`);
    }

    // 1. Cek apakah pengguna sedang menjalankan sesi kasir aktif
    const activeSession = await this.prisma.posSession.findFirst({
      where: {
        cashierUserId: targetUserId,
        status: { in: ['OPEN', 'ACTIVE'] },
      },
    });
    if (activeSession) {
      throw new BadRequestException(
        `Gagal menghapus pengguna: Staf kasir sedang membuka sesi kasir aktif (${activeSession.sessionNumber}). Kasir wajib melakukan closing shift kasir terlebih dahulu.`,
      );
    }

    // 2. Syarat mutlak: Tidak boleh ada yang berelasi dengannya (belum pernah lakukan transaksi)
    const [
      posSessionCount,
      salesOrderCount,
      salesPaymentCount,
      salesReturnCount,
      stockMovementCount,
      poCreatedCount,
      poApprovedCount,
      receiptCount,
      adjCreatedCount,
      adjApprovedCount,
      opnameCount,
      transferCount,
    ] = await Promise.all([
      this.prisma.posSession.count({ where: { cashierUserId: targetUserId } }),
      this.prisma.salesOrder.count({ where: { cashierUserId: targetUserId } }),
      this.prisma.salesPayment.count({ where: { cashierUserId: targetUserId } }),
      this.prisma.salesReturn.count({ where: { cashierUserId: targetUserId } }),
      this.prisma.stockMovement.count({ where: { actorUserId: targetUserId } }),
      this.prisma.purchaseOrder.count({ where: { createdById: targetUserId } }),
      this.prisma.purchaseOrder.count({ where: { approvedById: targetUserId } }),
      this.prisma.purchaseReceipt.count({ where: { receivedById: targetUserId } }),
      this.prisma.stockAdjustment.count({ where: { createdById: targetUserId } }),
      this.prisma.stockAdjustment.count({ where: { approvedById: targetUserId } }),
      this.prisma.stockOpname.count({ where: { createdById: targetUserId } }),
      this.prisma.stockTransfer.count({ where: { createdById: targetUserId } }),
    ]);

    const totalTransactions =
      posSessionCount +
      salesOrderCount +
      salesPaymentCount +
      salesReturnCount +
      stockMovementCount +
      poCreatedCount +
      poApprovedCount +
      receiptCount +
      adjCreatedCount +
      adjApprovedCount +
      opnameCount +
      transferCount;

    if (totalTransactions > 0) {
      throw new BadRequestException(
        `Pengguna "${targetUser.displayName}" tidak dapat dihapus karena telah berelasi dengan data riwayat transaksi (${totalTransactions} transaksi terkait). Sebagai gantinya, silakan nonaktifkan akun pengguna ini.`,
      );
    }

    // 3. Pengguna belum pernah melakukan transaksi sama sekali -> Aman dihapus permanen
    // Lepaskan referensi pada audit_logs jika ada audit record terdahulu
    await this.prisma.auditLog.updateMany({
      where: { actorUserId: targetUserId },
      data: { actorUserId: null },
    });

    // Hapus child/junction records yang berelasi langsung dengan akun pengguna
    await this.prisma.posCartLine.deleteMany({
      where: { cart: { cashierUserId: targetUserId } },
    });
    await this.prisma.posCart.deleteMany({
      where: { cashierUserId: targetUserId },
    });
    await this.prisma.userRole.deleteMany({
      where: { userId: targetUserId },
    });
    await this.prisma.userOutletAccess.deleteMany({
      where: { userId: targetUserId },
    });
    await this.prisma.userSession.deleteMany({
      where: { userId: targetUserId },
    });
    await this.prisma.userOtp.deleteMany({
      where: { userId: targetUserId },
    });
    await this.prisma.trustedDevice.deleteMany({
      where: { userId: targetUserId },
    });

    // Hapus record User dari database
    await this.prisma.user.delete({
      where: { id: targetUserId },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'access.user.delete',
      entityType: 'User',
      entityId: targetUserId,
      metadata: { email: targetUser.email, displayName: targetUser.displayName },
    });

    return {
      message: `Pengguna "${targetUser.displayName}" (${targetUser.email}) berhasil dihapus permanen dari sistem.`,
      success: true,
    };
  }

  async listPermissions(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    await this.ensureRestaurantPermissions(actor.organizationId);
    return this.prisma.permission.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { code: 'asc' },
    });
  }

  async listRoles(userId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    await this.ensureRestaurantPermissions(actor.organizationId);
    const roles = await this.prisma.role.findMany({
      where: { organizationId: actor.organizationId },
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
      orderBy: { code: 'asc' },
    });

    return roles.map((role) => ({
      id: role.id,
      code: role.code,
      name: role.name,
      userCount: role._count?.users || 0,
      permissions: role.permissions.map(({ permission }) => ({
        id: permission.id,
        code: permission.code,
        resource: permission.resource,
        action: permission.action,
      })),
    }));
  }

  async createRole(actorUserId: string, dto: CreateRoleDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const existing = await this.prisma.role.findFirst({
      where: { organizationId: actor.organizationId, code: dto.code },
    });
    if (existing) {
      throw new ConflictException(`Role with code ${dto.code} already exists`);
    }

    const role = await this.prisma.role.create({
      data: {
        organizationId: actor.organizationId,
        code: dto.code,
        name: dto.name,
        permissions: dto.permissionIds?.length
          ? { create: dto.permissionIds.map((permissionId) => ({ permissionId })) }
          : undefined,
      },
      include: { permissions: { include: { permission: true } } },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'access.role.create',
      entityType: 'Role',
      entityId: role.id,
      metadata: { code: role.code, name: role.name },
    });

    return {
      id: role.id,
      code: role.code,
      name: role.name,
      permissions: role.permissions.map(({ permission }) => permission.code),
    };
  }

  async updateRole(actorUserId: string, roleId: string, dto: UpdateRoleDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.role.findFirst({
      where: { id: roleId, organizationId: actor.organizationId },
    });

    if (!existing) {
      throw new NotFoundException(`Role with ID ${roleId} not found`);
    }

    const updateData: any = {};
    if (dto.name !== undefined) updateData.name = dto.name;

    if (dto.permissionIds !== undefined) {
      await this.prisma.rolePermission.deleteMany({ where: { roleId } });
      if (dto.permissionIds.length > 0) {
        updateData.permissions = {
          create: dto.permissionIds.map((permissionId) => ({ permissionId })),
        };
      }
    }

    const updated = await this.prisma.role.update({
      where: { id: roleId },
      data: updateData,
      include: { permissions: { include: { permission: true } } },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'access.role.update',
      entityType: 'Role',
      entityId: roleId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      permissions: updated.permissions.map(({ permission }) => permission.code),
    };
  }

  async deleteRole(actorUserId: string, roleId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.role.findFirst({
      where: { id: roleId, organizationId: actor.organizationId },
      include: { users: true },
    });

    if (!existing) {
      throw new NotFoundException(`Role with ID ${roleId} not found`);
    }

    if (existing.code === 'ADMIN') {
      throw new BadRequestException('Role Administrator adalah role utama sistem dan tidak dapat dihapus');
    }

    if (existing.users.length > 0) {
      throw new ConflictException(`Role is currently assigned to ${existing.users.length} active users`);
    }

    await this.prisma.rolePermission.deleteMany({ where: { roleId } });
    await this.prisma.role.delete({ where: { id: roleId } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'access.role.delete',
      entityType: 'Role',
      entityId: roleId,
      metadata: { code: existing.code, name: existing.name },
    });

    return { message: `Role ${existing.code} deleted successfully` };
  }
}
