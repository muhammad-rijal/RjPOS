/**
 * Centralized Timezone Utilities for RjPOS
 * Provides outlet-aware timezone calculations and calendar day boundaries.
 * Default system timezone: 'Asia/Makassar' (WITA, UTC+8)
 */

export const DEFAULT_OUTLET_TIMEZONE = 'Asia/Makassar';

/**
 * Calculates the millisecond offset between a given IANA timezone and UTC for a specific date.
 */
export function getTimezoneOffsetMs(timeZone: string = DEFAULT_OUTLET_TIMEZONE, date: Date = new Date()): number {
  try {
    const tzDate = new Date(date.toLocaleString('en-US', { timeZone }));
    const utcDate = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
    return tzDate.getTime() - utcDate.getTime();
  } catch {
    // Fallback for Asia/Makassar (+8 hours = 28,800,000 ms)
    return 8 * 60 * 60 * 1000;
  }
}

/**
 * Computes the exact start of day (00:00:00.000) and end of day (23:59:59.999)
 * in UTC Date objects for a given calendar day in the specified outlet timezone.
 * Also returns `dateStr` (e.g. '20261101') and `ymd` (e.g. '2026-11-01').
 */
export function getStartAndEndOfDayInTimezone(
  date: Date = new Date(),
  timeZone: string = DEFAULT_OUTLET_TIMEZONE,
): { startOfDay: Date; endOfDay: Date; dateStr: string; ymd: string } {
  try {
    const tz = timeZone || DEFAULT_OUTLET_TIMEZONE;
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const ymd = formatter.format(date); // "YYYY-MM-DD"
    const parts = ymd.split('-').map(Number);
    const year = parts[0] ?? date.getFullYear();
    const month = parts[1] ?? (date.getMonth() + 1);
    const day = parts[2] ?? date.getDate();
    const dateStr = ymd.replace(/-/g, '');
    const offsetMs = getTimezoneOffsetMs(tz, date);

    const startOfDay = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0) - offsetMs);
    const endOfDay = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999) - offsetMs);

    return { startOfDay, endOfDay, dateStr, ymd };
  } catch {
    const offsetMs = 8 * 60 * 60 * 1000;
    const nowLocal = new Date(date.getTime() + offsetMs);
    const y = nowLocal.getUTCFullYear();
    const m = nowLocal.getUTCMonth();
    const d = nowLocal.getUTCDate();
    const startOfDay = new Date(Date.UTC(y, m, d, 0, 0, 0, 0) - offsetMs);
    const endOfDay = new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - offsetMs);
    const dateStr = `${y}${String(m + 1).padStart(2, '0')}${String(d).padStart(2, '0')}`;
    const ymd = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return { startOfDay, endOfDay, dateStr, ymd };
  }
}

/**
 * Formats a Date into a human-readable string in the outlet's timezone.
 * Format: "YYYY-MM-DD HH:mm:ss"
 */
export function formatDateTimeInTimezone(
  date: Date | string | null | undefined,
  timeZone: string = DEFAULT_OUTLET_TIMEZONE,
  _locale: string = 'id-ID',
): string {
  if (!date) return '-';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '-';

  try {
    const tz = timeZone || DEFAULT_OUTLET_TIMEZONE;
    // Format to YYYY-MM-DD HH:mm:ss
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(d);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
  } catch {
    return d.toISOString().replace('T', ' ').slice(0, 19);
  }
}


/**
 * Zona waktu untuk penomoran dokumen: zona waktu outlet (langsung atau via gudang), fallback DEFAULT_OUTLET_TIMEZONE.
 * `db` = PrismaService atau klien transaksi.
 */
export async function resolveDocumentTimezone(
  db: any,
  organizationId: string,
  hint: { outletId?: string | null; warehouseId?: string | null },
): Promise<string> {
  try {
    let outletId = hint.outletId || null;
    if (!outletId && hint.warehouseId) {
      const wh = await db.warehouse.findFirst({ where: { id: hint.warehouseId, organizationId }, select: { outletId: true } });
      outletId = wh?.outletId || null;
    }
    if (outletId) {
      const outlet = await db.outlet.findFirst({ where: { id: outletId, organizationId }, select: { timezone: true } });
      if (outlet?.timezone) return outlet.timezone;
    }
  } catch {
    // abaikan: pakai zona waktu bawaan
  }
  return DEFAULT_OUTLET_TIMEZONE;
}

/** 'YYYYMM' menurut kalender zona waktu yang diberikan (bukan jam server/UTC). */
export function yearMonthInTimezone(timeZone: string = DEFAULT_OUTLET_TIMEZONE, date: Date = new Date()): string {
  return getStartAndEndOfDayInTimezone(date, timeZone).dateStr.slice(0, 6);
}
