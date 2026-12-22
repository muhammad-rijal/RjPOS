import { BadRequestException } from '@nestjs/common';

/**
 * ANM-36: Konteks outlet/gudang/register/sesi untuk dokumen penjualan yang dibuat dari backoffice
 * (Sales Order TOP, faktur/penjualan langsung, penerimaan pembayaran piutang).
 *
 * Aturan (AGENTS.md §2.2, isolasi multi-outlet & multi-gudang):
 * - Outlet wajib milik organisasi; gudang wajib milik organisasi DAN outlet transaksi.
 * - Tidak pernah memakai gudang/register/sesi dari outlet lain atau organisasi lain sebagai cadangan.
 * - Dokumen backoffice SELALU dicatat pada sesi penampung backoffice per gudang (`SES-BO-<kode gudang>`,
 *   status CLOSED) di register `REG-BACKOFFICE` (status INACTIVE, tidak tampil di pilihan register POS).
 *   Tidak pernah ditempel ke shift kasir (terbuka maupun tertutup), supaya penerimaan uang di kantor/backoffice
 *   tidak mengubah ekspektasi kas laci kasir saat tutup shift (keputusan pemilik produk 15-12-2026).
 */
export interface BackofficeSalesContext {
  outlet: { id: string; code: string; timezone: string | null };
  warehouseId: string;
  warehouseName: string;
  registerId: string;
  posSessionId: string;
}

export async function resolveBackofficeSalesContext(
  tx: any,
  params: {
    organizationId: string;
    actorUserId: string;
    outletId?: string | null;
    warehouseId?: string | null;
    /** false: gudang yang tidak cocok diabaikan & diganti gudang outlet (untuk data lama, mis. pembayaran piutang). */
    strictWarehouse?: boolean;
  },
): Promise<BackofficeSalesContext> {
  const { organizationId, actorUserId } = params;
  const outletId = (params.outletId || '').trim();
  const strictWarehouse = params.strictWarehouse !== false;
  if (!outletId) {
    throw new BadRequestException('Outlet transaksi wajib ditentukan.');
  }

  const outlet = await tx.outlet.findFirst({
    where: { id: outletId, organizationId },
    select: { id: true, code: true, timezone: true },
  });
  if (!outlet) {
    throw new BadRequestException('Outlet transaksi tidak ditemukan di organisasi ini.');
  }

  let warehouse: { id: string; code: string; name: string; outletId: string | null } | null = null;
  if (params.warehouseId) {
    warehouse = await tx.warehouse.findFirst({
      where: { id: params.warehouseId, organizationId },
      select: { id: true, code: true, name: true, outletId: true },
    });
    if (strictWarehouse) {
      if (!warehouse) {
        throw new BadRequestException('Gudang tidak ditemukan di organisasi ini.');
      }
      if (warehouse.outletId !== outlet.id) {
        throw new BadRequestException(
          `Gudang "${warehouse.name}" bukan milik outlet transaksi. Pilih gudang outlet tersebut, atau gunakan dokumen transfer stok antar-outlet.`,
        );
      }
    } else if (warehouse && warehouse.outletId !== outlet.id) {
      warehouse = null;
    }
  }
  if (!warehouse) {
    warehouse = await tx.warehouse.findFirst({
      where: { organizationId, outletId: outlet.id, status: 'ACTIVE' },
      orderBy: [{ isSalesWarehouse: 'desc' }, { createdAt: 'asc' }],
      select: { id: true, code: true, name: true, outletId: true },
    });
  }
  if (!warehouse) {
    throw new BadRequestException('Outlet transaksi belum memiliki gudang aktif. Tambahkan gudang untuk outlet ini terlebih dahulu.');
  }

  // Sesi penampung backoffice per gudang (tidak memakai shift kasir).
  let register = await tx.register.findFirst({
    where: { outletId: outlet.id, code: 'REG-BACKOFFICE' },
    select: { id: true },
  });
  if (!register) {
    register = await tx.register.create({
      data: { outletId: outlet.id, code: 'REG-BACKOFFICE', name: 'Backoffice (Non-Kasir)', status: 'INACTIVE' },
      select: { id: true },
    });
  }

  const sessionNumber = `SES-BO-${warehouse.code}`.slice(0, 100);
  let session = await tx.posSession.findFirst({
    where: { organizationId, sessionNumber },
    select: { id: true, outletId: true, warehouseId: true },
  });
  if (session && (session.outletId !== outlet.id || session.warehouseId !== warehouse.id)) {
    throw new BadRequestException(`Nomor sesi backoffice ${sessionNumber} sudah dipakai outlet/gudang lain. Hubungi administrator.`);
  }
  if (!session) {
    const now = new Date();
    session = await tx.posSession.create({
      data: {
        organizationId,
        outletId: outlet.id,
        warehouseId: warehouse.id,
        registerId: register.id,
        cashierUserId: actorUserId,
        sessionNumber,
        status: 'CLOSED',
        openingCashFloat: 0,
        openedAt: now,
        closedAt: now,
        closingNotes: 'Sesi penampung dokumen backoffice (SO TOP, faktur, pembayaran piutang di luar shift kasir). Bukan shift kasir.',
      },
      select: { id: true, outletId: true, warehouseId: true },
    });
  }

  return { outlet, warehouseId: warehouse.id, warehouseName: warehouse.name, registerId: register.id, posSessionId: session.id };
}
