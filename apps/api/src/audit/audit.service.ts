import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../generated/prisma-rbac/client';
import { PrismaService } from '../database/prisma.service';
import { sanitizeSecrets } from '../common/security/secret-sanitizer';

export interface AuditLogFilterDto {
  page?: number;
  limit?: number;
  search?: string;
  action?: string;
  entityType?: string;
  actorUserId?: string;
  startDate?: string;
  endDate?: string;
}

@Injectable()
export class AuditService implements OnModuleInit, OnModuleDestroy {
  private autoPurgeTimer?: NodeJS.Timeout;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  onModuleInit() {
    // Run automated purge 1 minute after application boot, then periodically every 24 hours
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    setTimeout(() => {
      this.runAutomatedPurge();
    }, 60 * 1000);

    this.autoPurgeTimer = setInterval(() => {
      this.runAutomatedPurge();
    }, ONE_DAY_MS);
  }

  onModuleDestroy() {
    if (this.autoPurgeTimer) {
      clearInterval(this.autoPurgeTimer);
    }
  }

  async runAutomatedPurge() {
    try {
      const retentionDays = Number(process.env.AUDIT_LOG_RETENTION_DAYS) || 365; // Default 365 days retention
      const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
      const result = await this.prisma.auditLog.deleteMany({
        where: {
          createdAt: { lt: cutoffDate },
        },
      });
      if (result.count > 0) {
        console.log(
          `[AuditService] Auto-purged ${result.count} audit log records older than ${retentionDays} days (cutoff: ${cutoffDate.toISOString()}).`,
        );
      }
    } catch (err) {
      console.warn('[AuditService] Automated audit log purge encountered an error:', err);
    }
  }

  async record(input: {
    organizationId: string;
    actorUserId?: string;
    action: string;
    entityType: string;
    entityId?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const sanitizedMetadata = input.metadata ? sanitizeSecrets(input.metadata) : undefined;

    await this.prisma.auditLog.create({
      data: {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: sanitizedMetadata as Prisma.InputJsonObject | undefined,
      },
    });
  }

  async findAll(organizationId: string, filter: AuditLogFilterDto) {
    const page = Math.max(1, Number(filter.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filter.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = {
      organizationId,
    };

    if (filter.action) {
      where.action = filter.action;
    }

    if (filter.entityType) {
      where.entityType = filter.entityType;
    }

    if (filter.actorUserId) {
      where.actorUserId = filter.actorUserId;
    }

    if (filter.startDate || filter.endDate) {
      where.createdAt = {};
      if (filter.startDate) {
        where.createdAt.gte = new Date(filter.startDate);
      }
      if (filter.endDate) {
        const end = new Date(filter.endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim();
      where.OR = [
        { action: { contains: q } },
        { entityType: { contains: q } },
        { entityId: { contains: q } },
        { actor: { displayName: { contains: q } } },
        { actor: { email: { contains: q } } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        include: {
          actor: {
            select: {
              id: true,
              displayName: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async getFilterOptions(organizationId: string) {
    const [actions, entityTypes, users] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { organizationId },
        select: { action: true },
        distinct: ['action'],
        orderBy: { action: 'asc' },
      }),
      this.prisma.auditLog.findMany({
        where: { organizationId },
        select: { entityType: true },
        distinct: ['entityType'],
        orderBy: { entityType: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { organizationId },
        select: {
          id: true,
          displayName: true,
          email: true,
        },
        orderBy: { displayName: 'asc' },
      }),
    ]);

    return {
      actions: actions.map((a) => a.action),
      entityTypes: entityTypes.map((e) => e.entityType),
      actors: users,
    };
  }

  async getRetentionStats(organizationId: string) {
    const totalCount = await this.prisma.auditLog.count({ where: { organizationId } });
    const oldestLog = await this.prisma.auditLog.findFirst({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });

    const now = new Date();
    const days30Ago = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const days90Ago = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const days180Ago = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000);
    const days365Ago = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);

    const [olderThan30, olderThan90, olderThan180, olderThan365] = await Promise.all([
      this.prisma.auditLog.count({ where: { organizationId, createdAt: { lt: days30Ago } } }),
      this.prisma.auditLog.count({ where: { organizationId, createdAt: { lt: days90Ago } } }),
      this.prisma.auditLog.count({ where: { organizationId, createdAt: { lt: days180Ago } } }),
      this.prisma.auditLog.count({ where: { organizationId, createdAt: { lt: days365Ago } } }),
    ]);

    return {
      totalCount,
      oldestLogDate: oldestLog?.createdAt || null,
      breakdown: {
        olderThan30Days: olderThan30,
        olderThan90Days: olderThan90,
        olderThan180Days: olderThan180,
        olderThan365Days: olderThan365,
      },
    };
  }

  async purgeOldLogs(organizationId: string, retentionDays: number, actorUserId?: string) {
    if (!retentionDays || retentionDays < 7) {
      throw new Error('Retensi minimal adalah 7 hari untuk alasan kepatuhan audit');
    }

    const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const deleteResult = await this.prisma.auditLog.deleteMany({
      where: {
        organizationId,
        createdAt: { lt: cutoffDate },
      },
    });

    if (actorUserId) {
      await this.record({
        organizationId,
        actorUserId,
        action: 'audit.logs.purged',
        entityType: 'AuditLog',
        metadata: {
          retentionDays,
          cutoffDate: cutoffDate.toISOString(),
          purgedCount: deleteResult.count,
        },
      });
    }

    return {
      success: true,
      purgedCount: deleteResult.count,
      cutoffDate,
      message: `Berhasil membersihkan ${deleteResult.count} catatan audit log yang lebih lama dari ${retentionDays} hari.`,
    };
  }
}

