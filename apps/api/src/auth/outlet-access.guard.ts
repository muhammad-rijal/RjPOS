import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { AuthenticatedUser } from './jwt-auth.guard';

@Injectable()
export class OutletAccessService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Asserts whether the given user has permission to access the target outlet.
   * SuperAdmins/Owners are allowed access to all outlets in their organization.
   */
  async assertOutletAccess(userOrUserId: AuthenticatedUser | string, outletId: string): Promise<boolean> {
    if (!outletId) {
      throw new ForbiddenException('Outlet ID is required');
    }

    if (typeof userOrUserId !== 'string') {
      const user = userOrUserId;
      // ANM-24: jangan pakai bypass isSuperAdmin (juga mencakup STORE_MANAGER/MANAGER).
      // SUPER_ADMIN/OWNER/ADMIN sudah mendapat seluruh outlet organisasi di allowedOutletIds (jwt-auth.guard).
      if (user.allowedOutletIds && user.allowedOutletIds.includes(outletId)) {
        return true;
      }
      throw new ForbiddenException(`You do not have permission to access outlet ${outletId}`);
    }

    // Fallback if raw userId is passed
    const access = await this.prisma.userOutletAccess.findUnique({
      where: {
        userId_outletId: {
          userId: userOrUserId,
          outletId,
        },
      },
    });

    if (!access) {
      // Check if user is super admin
      const userWithRoles = await this.prisma.user.findUnique({
        where: { id: userOrUserId },
        include: { roles: { include: { role: true } } },
      });
      const isSuper = userWithRoles?.roles.some((r) =>
        ['SUPER_ADMIN', 'ADMIN', 'OWNER'].includes(r.role.code.toUpperCase()),
      );
      if (isSuper) return true;

      throw new ForbiddenException(`User does not have access to outlet ${outletId}`);
    }

    return true;
  }

  /**
   * ANM-47/49/50: user wajib berhak atas outlet pemilik setiap gudang yang disentuh transaksi stok.
   * Gudang tanpa outlet (gudang pusat) hanya untuk peran admin organisasi (SUPER_ADMIN/OWNER/ADMIN).
   */
  async assertWarehouseAccess(user: AuthenticatedUser, warehouseIds: Array<string | null | undefined>, label = 'gudang'): Promise<void> {
    const ids = [...new Set(warehouseIds.filter((id): id is string => !!id))];
    if (ids.length === 0) return;
    const warehouses = await this.prisma.warehouse.findMany({
      where: { id: { in: ids }, organizationId: user.organizationId },
      select: { id: true, name: true, outletId: true },
    });
    const isOrgAdmin = (user.roles || []).some((r) => ['SUPER_ADMIN', 'OWNER', 'ADMIN'].includes(String(r).toUpperCase()));
    for (const id of ids) {
      const wh = warehouses.find((w) => w.id === id);
      if (!wh) continue; // tidak ditemukan → biarkan service memberi 404/400 yang sesuai
      const allowed = wh.outletId ? user.allowedOutletIds.includes(wh.outletId) : isOrgAdmin;
      if (!allowed) {
        throw new ForbiddenException(`Anda tidak memiliki akses ke ${label} "${wh.name}".`);
      }
    }
  }

  /** ANM-50: akses gudang sumber (kirim) atau tujuan (terima) dari dokumen transfer. */
  async assertTransferWarehouseAccess(user: AuthenticatedUser, transferId: string, side: 'from' | 'to'): Promise<void> {
    const transfer = await this.prisma.stockTransfer.findFirst({
      where: { id: transferId, organizationId: user.organizationId },
      select: { fromWarehouseId: true, toWarehouseId: true },
    });
    if (!transfer) return; // biarkan service memberi 404
    await this.assertWarehouseAccess(
      user,
      [side === 'from' ? transfer.fromWarehouseId : transfer.toWarehouseId],
      side === 'from' ? 'gudang pengirim' : 'gudang penerima',
    );
  }

  /** Untuk pemeriksaan per baris (impor massal): apakah user berhak atas gudang ini. */
  canAccessWarehouse(user: AuthenticatedUser, wh: { outletId: string | null }): boolean {
    if (wh.outletId) return user.allowedOutletIds.includes(wh.outletId);
    return (user.roles || []).some((r) => ['SUPER_ADMIN', 'OWNER', 'ADMIN'].includes(String(r).toUpperCase()));
  }

  /**
   * Resolves the target outlet for a write/creation operation.
   * If an explicit outlet ID is provided, it is validated against allowed outlets.
   * Otherwise, the user's activeOutletId is returned.
   */
  resolveWriteOutlet(user: AuthenticatedUser, explicitOutletId?: string): string {
    const target = (explicitOutletId || user.activeOutletId || '').trim();
    if (!target) {
      throw new ForbiddenException('No active outlet context is selected for this transaction');
    }

    if (!user.allowedOutletIds.includes(target)) {
      throw new ForbiddenException(`You do not have access to create transactions for outlet ${target}`);
    }

    return target;
  }

  /**
   * Resolves read filter for Prisma where clause.
   * If a specific outlet is filtered in the query, validates that it is allowed.
   * If omitted, filters by effective selected outlet IDs.
   */
  getReadOutletWhere(user: AuthenticatedUser, queryOutletId?: string): { in: string[] } | string {
    if (queryOutletId && queryOutletId.trim() !== '' && queryOutletId !== 'ALL') {
      const target = queryOutletId.trim();
      if (!user.allowedOutletIds.includes(target)) {
        throw new ForbiddenException(`Access denied to outlet ${target}`);
      }
      return target;
    }

    const scope = (user.effectiveOutletIds && user.effectiveOutletIds.length > 0)
      ? user.effectiveOutletIds
      : user.allowedOutletIds;

    return { in: scope };
  }

  /**
   * Resolves the list of outlet IDs for read filtering.
   * If queryOutletId is provided and valid, returns [queryOutletId].
   * Otherwise returns user's effectiveOutletIds (or allowedOutletIds).
   */
  resolveEffectiveOutletIds(user: AuthenticatedUser, queryOutletId?: string): string[] {
    if (queryOutletId && queryOutletId.trim() !== '' && queryOutletId !== 'ALL') {
      const target = queryOutletId.trim();
      if (!user.allowedOutletIds.includes(target)) {
        throw new ForbiddenException(`Access denied to outlet ${target}`);
      }
      return [target];
    }

    if (user.effectiveOutletIds && user.effectiveOutletIds.length > 0) {
      return user.effectiveOutletIds;
    }

    return user.allowedOutletIds;
  }
}

