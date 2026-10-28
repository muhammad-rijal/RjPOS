'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';

type TableReservationStatus = 'PENDING' | 'CONFIRMED' | 'SEATED' | 'CANCELLED' | 'NO_SHOW';

interface OutletOption {
  id: string;
  code: string;
  name: string;
  outletType?: 'RETAIL' | 'RESTAURANT';
}

interface RestaurantTableOption {
  id: string;
  code: string;
  name?: string | null;
  capacity: number;
  status: string;
  section?: { id: string; name: string };
}

interface ReservationItem {
  id: string;
  organizationId: string;
  outletId: string;
  tableId?: string | null;
  customerId?: string | null;
  reservationNo: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  reservationTime: string;
  durationMinutes: number;
  guestCount: number;
  status: TableReservationStatus;
  depositAmount: number;
  depositPaid: boolean;
  specialRequests?: string | null;
  notes?: string | null;
  createdAt: string;
  table?: {
    id: string;
    code: string;
    name?: string | null;
    capacity: number;
    status: string;
    section?: { id: string; name: string };
  } | null;
  customer?: { id: string; name: string; phone?: string; email?: string } | null;
  createdBy?: { id: string; displayName?: string } | null;
}

const STATUS_META: Record<
  TableReservationStatus,
  { label: string; bg: string; text: string; icon: string }
> = {
  PENDING: {
    label: 'Menunggu Konfirmasi',
    bg: 'rgba(245, 158, 11, 0.15)',
    text: '#d97706',
    icon: '⏳',
  },
  CONFIRMED: {
    label: 'Dikonfirmasi',
    bg: 'rgba(59, 130, 246, 0.15)',
    text: '#2563eb',
    icon: '📅',
  },
  SEATED: {
    label: 'Hadir / Duduk',
    bg: 'rgba(16, 185, 129, 0.15)',
    text: '#059669',
    icon: '🍽️',
  },
  CANCELLED: {
    label: 'Dibatalkan',
    bg: 'rgba(239, 68, 68, 0.14)',
    text: '#dc2626',
    icon: '✕',
  },
  NO_SHOW: {
    label: 'Tidak Hadir (No Show)',
    bg: 'rgba(107, 114, 128, 0.18)',
    text: '#4b5563',
    icon: '⚠️',
  },
};

export default function RestaurantReservationsPage() {
  const router = useRouter();
  const { activeOutlet, hasPermission } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission('restaurant.reservations.manage');

  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [reservations, setReservations] = useState<ReservationItem[]>([]);
  const [availableTables, setAvailableTables] = useState<RestaurantTableOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters
  const [dateFilter, setDateFilter] = useState<string>(() => {
    return new Date().toISOString().slice(0, 10);
  });
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  // Modal State
  const [formModalOpen, setFormModalOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<{
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    reservationTime: string;
    durationMinutes: number;
    guestCount: number;
    tableId: string;
    depositAmount: number;
    depositPaid: boolean;
    specialRequests: string;
    notes: string;
  }>({
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    reservationTime: '',
    durationMinutes: 120,
    guestCount: 2,
    tableId: '',
    depositAmount: 0,
    depositPaid: false,
    specialRequests: '',
    notes: '',
  });
  const [savingForm, setSavingForm] = useState<boolean>(false);

  // Check-in Modal
  const [checkInModal, setCheckInModal] = useState<{
    open: boolean;
    item: ReservationItem | null;
    selectedTableId: string;
  }>({ open: false, item: null, selectedTableId: '' });
  const [checkingIn, setCheckingIn] = useState<boolean>(false);

  // Status Change Confirmation
  const [confirmStatus, setConfirmStatus] = useState<{
    open: boolean;
    id: string;
    status: TableReservationStatus;
    title: string;
    message: string;
  }>({ open: false, id: '', status: 'CANCELLED', title: '', message: '' });

  // 1. Load Outlets on Mount
  useEffect(() => {
    async function loadOutlets() {
      try {
        const res = await api.get<OutletOption[]>('/company/outlets');
        const list = Array.isArray(res) ? res : [];
        setOutlets(list);
        if (activeOutlet?.id) {
          setSelectedOutletId(activeOutlet.id);
        } else if (list.length > 0) {
          const restOutlet = list.find((o) => o.outletType === 'RESTAURANT') || list[0];
          if (restOutlet) setSelectedOutletId(restOutlet.id);
        }
      } catch {
        if (activeOutlet?.id) {
          setSelectedOutletId(activeOutlet.id);
        }
      }
    }
    loadOutlets();
  }, [activeOutlet?.id]);

  // 2. Load Reservations & Tables for Selected Outlet
  const fetchReservations = async (outletId: string) => {
    if (!outletId) return;
    setLoading(true);
    try {
      const qParams = new URLSearchParams();
      qParams.append('outletId', outletId);
      if (dateFilter) qParams.append('date', dateFilter);
      if (statusFilter !== 'ALL') qParams.append('status', statusFilter);
      if (searchQuery.trim()) qParams.append('search', searchQuery.trim());

      const [rsvData, tableData] = await Promise.all([
        api.get<ReservationItem[]>(`/restaurant/reservations?${qParams.toString()}`),
        api.get<RestaurantTableOption[]>(`/restaurant/tables?outletId=${outletId}`),
      ]);

      setReservations(Array.isArray(rsvData) ? rsvData : []);
      setAvailableTables(Array.isArray(tableData) ? tableData : []);
    } catch (err: any) {
      showToast(err?.message || 'Gagal memuat daftar reservasi', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedOutletId) {
      fetchReservations(selectedOutletId);
    }
  }, [selectedOutletId, dateFilter, statusFilter, searchQuery]);

  // KPI Computations
  const kpi = useMemo(() => {
    return {
      total: reservations.length,
      confirmed: reservations.filter((r) => r.status === 'CONFIRMED').length,
      seated: reservations.filter((r) => r.status === 'SEATED').length,
      pending: reservations.filter((r) => r.status === 'PENDING').length,
      cancelledOrNoShow: reservations.filter((r) => r.status === 'CANCELLED' || r.status === 'NO_SHOW').length,
    };
  }, [reservations]);

  // Paginated Table Data
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return reservations.slice(start, start + pageSize);
  }, [reservations, currentPage, pageSize]);

  // Handlers
  const openCreateModal = () => {
    const now = new Date();
    now.setHours(now.getHours() + 1, 0, 0, 0);
    // Format YYYY-MM-DDTHH:mm
    const pad = (n: number) => String(n).padStart(2, '0');
    const localIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;

    setEditingId(null);
    setForm({
      customerName: '',
      customerPhone: '',
      customerEmail: '',
      reservationTime: localIso,
      durationMinutes: 120,
      guestCount: 2,
      tableId: '',
      depositAmount: 0,
      depositPaid: false,
      specialRequests: '',
      notes: '',
    });
    setFormModalOpen(true);
  };

  const openEditModal = (rsv: ReservationItem) => {
    const d = new Date(rsv.reservationTime);
    const pad = (n: number) => String(n).padStart(2, '0');
    const localIso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    setEditingId(rsv.id);
    setForm({
      customerName: rsv.customerName,
      customerPhone: rsv.customerPhone,
      customerEmail: rsv.customerEmail || '',
      reservationTime: localIso,
      durationMinutes: rsv.durationMinutes || 120,
      guestCount: rsv.guestCount || 2,
      tableId: rsv.tableId || '',
      depositAmount: rsv.depositAmount || 0,
      depositPaid: rsv.depositPaid || false,
      specialRequests: rsv.specialRequests || '',
      notes: rsv.notes || '',
    });
    setFormModalOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customerName || !form.customerPhone || !form.reservationTime) {
      showToast('Lengkapi nama tamu, nomor telepon, dan jam reservasi', 'warning');
      return;
    }

    setSavingForm(true);
    try {
      const payload = {
        outletId: selectedOutletId,
        ...form,
        reservationTime: new Date(form.reservationTime).toISOString(),
        tableId: form.tableId || undefined,
        customerEmail: form.customerEmail.trim() || undefined,
        specialRequests: form.specialRequests.trim() || undefined,
        notes: form.notes.trim() || undefined,
      };

      if (editingId) {
        await api.put(`/restaurant/reservations/${editingId}`, payload);
        showToast('Data reservasi berhasil diperbarui', 'success');
      } else {
        await api.post('/restaurant/reservations', payload);
        showToast('Reservasi baru berhasil dibuat & dikonfirmasi', 'success');
      }

      setFormModalOpen(false);
      await fetchReservations(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan data reservasi', 'error');
    } finally {
      setSavingForm(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: TableReservationStatus) => {
    try {
      await api.put(`/restaurant/reservations/${id}/status`, { status });
      showToast(`Status reservasi diubah menjadi ${STATUS_META[status].label}`, 'success');
      setConfirmStatus({ open: false, id: '', status: 'CANCELLED', title: '', message: '' });
      await fetchReservations(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengubah status reservasi', 'error');
    }
  };

  const openCheckInModal = (rsv: ReservationItem) => {
    setCheckInModal({
      open: true,
      item: rsv,
      selectedTableId: rsv.tableId || (availableTables[0]?.id || ''),
    });
  };

  const handleExecuteCheckIn = async () => {
    if (!checkInModal.item) return;
    setCheckingIn(true);
    try {
      const res: any = await api.post(`/restaurant/reservations/${checkInModal.item.id}/check-in`, {
        tableId: checkInModal.selectedTableId || undefined,
        openTableCart: true,
      });
      showToast(res?.message || 'Tamu berhasil check-in', 'success');
      setCheckInModal({ open: false, item: null, selectedTableId: '' });
      await fetchReservations(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal check-in tamu', 'error');
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h1 className="page-title">📅 Buku Reservasi Meja (Table Reservations)</h1>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '999px',
                background: 'rgba(59, 130, 246, 0.15)',
                color: '#2563eb',
              }}
            >
              🍽️ F&B Restaurant Mode
            </span>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
            Catat pemesanan meja tamu lebih awal, kelola uang muka (DP), dan dudukkan tamu (check-in) secara instan.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* Outlet Selector */}
          <select
            className="form-input"
            style={{ minWidth: '220px', fontWeight: 600 }}
            value={selectedOutletId}
            onChange={(e) => setSelectedOutletId(e.target.value)}
          >
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.outletType === 'RESTAURANT' ? '🍽️ ' : '🏪 '}
                {o.code} - {o.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => router.push('/restaurant/tables')}
            title="Lihat Tata Letak Meja"
          >
            🗺️ Denah Meja
          </button>

          {canManage && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openCreateModal}
            >
              + Reservasi Baru
            </button>
          )}
        </div>
      </div>

      {/* KPI Counters */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px',
        }}
      >
        <div className="card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)' }}>
            TOTAL RESERVASI
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px' }}>
            {kpi.total}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #2563eb' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb' }}>
            📅 DIKONFIRMASI (CONFIRMED)
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#2563eb' }}>
            {kpi.confirmed}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #10b981' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#059669' }}>
            🍽️ HADIR / SEATED
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#059669' }}>
            {kpi.seated}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #f59e0b' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#d97706' }}>
            ⏳ MENUNGGU (PENDING)
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#d97706' }}>
            {kpi.pending}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #6b7280' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#4b5563' }}>
            ✕ BATAL / NO-SHOW
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#4b5563' }}>
            {kpi.cancelledOrNoShow}
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div
        className="card"
        style={{
          padding: '12px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div>
            <input
              type="date"
              className="form-input"
              style={{ fontWeight: 600 }}
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              title="Filter Tanggal Reservasi"
            />
          </div>

          {dateFilter && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setDateFilter('')}
            >
              Semua Tanggal
            </button>
          )}

          <select
            className="form-input"
            style={{ fontWeight: 600, minWidth: '170px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">Semua Status</option>
            <option value="CONFIRMED">📅 Dikonfirmasi</option>
            <option value="SEATED">🍽️ Hadir / Duduk</option>
            <option value="PENDING">⏳ Menunggu</option>
            <option value="CANCELLED">✕ Dibatalkan</option>
            <option value="NO_SHOW">⚠️ No Show</option>
          </select>
        </div>

        <div style={{ minWidth: '240px' }}>
          <input
            type="text"
            className="form-input"
            placeholder="Cari nama tamu, telepon, meja..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Table Content */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-container">
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>No. Reservasi</th>
                <th>Waktu Kedatangan</th>
                <th>Meja & Area</th>
                <th>Tamu & Kontak</th>
                <th style={{ textAlign: 'center' }}>Pax</th>
                <th style={{ textAlign: 'right' }}>DP / Uang Muka</th>
                <th>Status</th>
                <th style={{ textAlign: 'center', width: '80px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ padding: '36px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Memuat data reservasi...
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '36px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Tidak ada reservasi yang ditemukan.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((rsv) => {
                  const meta = STATUS_META[rsv.status] || STATUS_META.CONFIRMED;
                  const rsvDate = new Date(rsv.reservationTime);
                  const isToday = rsvDate.toDateString() === new Date().toDateString();

                  return (
                    <tr key={rsv.id}>
                      <td>
                        <div style={{ fontWeight: 800 }}>{rsv.reservationNo}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                          Dibuat: {new Date(rsv.createdAt).toLocaleDateString('id-ID')}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, color: isToday ? 'var(--brand-ocean)' : 'var(--text-primary)' }}>
                          {rsvDate.toLocaleDateString('id-ID', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div style={{ fontSize: '12px', fontWeight: 800, marginTop: '2px' }}>
                          ⏰{' '}
                          {rsvDate.toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-secondary)' }}>
                            ({rsv.durationMinutes || 120} mnt)
                          </span>
                        </div>
                      </td>
                      <td>
                        {rsv.table ? (
                          <div>
                            <span
                              style={{
                                fontWeight: 800,
                                padding: '2px 6px',
                                borderRadius: '4px',
                                background: 'rgba(37, 141, 203, 0.12)',
                                color: 'var(--brand-ocean)',
                              }}
                            >
                              🪑 {rsv.table.code}
                            </span>
                            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                              📍 {rsv.table.section?.name || 'Area'} • Kapasitas: {rsv.table.capacity} Pax
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)', fontStyle: 'italic', fontSize: '12px' }}>
                            (Meja Belum Dipilih)
                          </span>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 800 }}>{rsv.customerName}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          📞 {rsv.customerPhone}
                        </div>
                        {rsv.specialRequests && (
                          <div
                            style={{
                              fontSize: '11px',
                              color: '#d97706',
                              marginTop: '2px',
                              fontStyle: 'italic',
                            }}
                          >
                            💬 &quot;{rsv.specialRequests}&quot;
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 800 }}>
                        👥 {rsv.guestCount}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {rsv.depositAmount > 0 ? (
                          <div>
                            <div style={{ fontWeight: 700 }}>
                              Rp {rsv.depositAmount.toLocaleString('id-ID')}
                            </div>
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: rsv.depositPaid ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.14)',
                                color: rsv.depositPaid ? '#059669' : '#dc2626',
                              }}
                            >
                              {rsv.depositPaid ? 'LUNAS' : 'BELUM DP'}
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>-</span>
                        )}
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '999px',
                            background: meta.bg,
                            color: meta.text,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          {meta.icon} {meta.label}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <ActionMenu
                          items={[
                            ...(rsv.status === 'CONFIRMED' || rsv.status === 'PENDING'
                              ? [
                                  {
                                    label: '🍽️ Check-in / Dudukkan Tamu',
                                    onClick: () => openCheckInModal(rsv),
                                  },
                                ]
                              : []),
                            ...(rsv.status === 'PENDING'
                              ? [
                                  {
                                    label: '✅ Konfirmasi Reservasi',
                                    onClick: () => handleUpdateStatus(rsv.id, 'CONFIRMED'),
                                  },
                                ]
                              : []),
                            ...(canManage && rsv.status !== 'SEATED' && rsv.status !== 'CANCELLED'
                              ? [
                                  {
                                    label: '✏️ Edit Reservasi',
                                    onClick: () => openEditModal(rsv),
                                  },
                                  {
                                    label: '⚠️ Tandai No-Show',
                                    onClick: () =>
                                      setConfirmStatus({
                                        open: true,
                                        id: rsv.id,
                                        status: 'NO_SHOW',
                                        title: 'Tandai Tamu Tidak Hadir (No Show)?',
                                        message: `Reservasi #${rsv.reservationNo} a/n ${rsv.customerName} akan ditandai Tidak Hadir. Meja yang dipesan akan otomatis dibebaskan kembali menjadi Tersedia (AVAILABLE).`,
                                      }),
                                  },
                                  {
                                    label: '✕ Batalkan Reservasi',
                                    danger: true,
                                    onClick: () =>
                                      setConfirmStatus({
                                        open: true,
                                        id: rsv.id,
                                        status: 'CANCELLED',
                                        title: 'Batalkan Reservasi?',
                                        message: `Reservasi #${rsv.reservationNo} a/n ${rsv.customerName} akan dibatalkan. Meja yang dipesan akan otomatis dibebaskan kembali menjadi Tersedia (AVAILABLE).`,
                                      }),
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={reservations.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* MODAL: CREATE / EDIT RESERVATION */}
      <ModalPortal isOpen={formModalOpen} onClose={() => setFormModalOpen(false)}>
        <div
          className="modal-content"
          style={{ maxWidth: '560px', width: '100%' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
              {editingId ? '✏️ Edit Data Reservasi' : '📅 Buat Reservasi Meja Baru'}
            </h3>
            <button
              type="button"
              className="modal-close"
              onClick={() => setFormModalOpen(false)}
            >
              ✕
            </button>
          </div>
          <form onSubmit={handleSaveForm}>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Nama Tamu / Pemesan *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Contoh: Bpk. Hendra"
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">No. Telepon / WhatsApp *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Contoh: 08123456789"
                    value={form.customerPhone}
                    onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Tanggal & Jam Kedatangan *</label>
                  <input
                    type="datetime-local"
                    className="form-input"
                    value={form.reservationTime}
                    onChange={(e) => setForm({ ...form, reservationTime: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">Jumlah Tamu (Pax) *</label>
                  <input
                    type="number"
                    min={1}
                    className="form-input"
                    value={form.guestCount}
                    onChange={(e) =>
                      setForm({ ...form, guestCount: Math.max(1, Number(e.target.value) || 1) })
                    }
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Pilih Meja Restoran (Opsional)</label>
                  <select
                    className="form-input"
                    value={form.tableId}
                    onChange={(e) => setForm({ ...form, tableId: e.target.value })}
                  >
                    <option value="">-- Tentukan Meja Nanti Saat Tamu Datang --</option>
                    {availableTables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.code} {t.name ? `(${t.name})` : ''} - {t.section?.name || 'Area'} (Kapasitas: {t.capacity} Pax)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label">Estimasi Durasi (Mnt)</label>
                  <input
                    type="number"
                    min={15}
                    step={15}
                    className="form-input"
                    value={form.durationMinutes}
                    onChange={(e) =>
                      setForm({ ...form, durationMinutes: Math.max(15, Number(e.target.value) || 120) })
                    }
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Nominal Uang Muka / DP (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    className="form-input"
                    placeholder="0"
                    value={form.depositAmount || ''}
                    onChange={(e) =>
                      setForm({ ...form, depositAmount: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', paddingBottom: '6px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={form.depositPaid}
                      onChange={(e) => setForm({ ...form, depositPaid: e.target.checked })}
                    />
                    DP Sudah Lunas
                  </label>
                </div>
              </div>

              <div>
                <label className="form-label">Permintaan Khusus Tamu (Special Requests)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Contoh: Meja dekat jendela, minta 1 baby chair, perayaan ultah"
                  value={form.specialRequests}
                  onChange={(e) => setForm({ ...form, specialRequests: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label">Catatan Tambahan (Internal Staf)</label>
                <textarea
                  className="form-input"
                  rows={2}
                  placeholder="Catatan dari staf reservasi..."
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setFormModalOpen(false)}
              >
                Batal
              </button>
              <button type="submit" className="btn btn-primary" disabled={savingForm}>
                {savingForm ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Konfirmasi Reservasi'}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* MODAL: CHECK-IN RESERVATION */}
      <ModalPortal isOpen={checkInModal.open} onClose={() => setCheckInModal({ open: false, item: null, selectedTableId: '' })}>
        <div
          className="modal-content"
          style={{ maxWidth: '460px', width: '100%' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
              🍽️ Check-In Tamu Reservasi
            </h3>
            <button
              type="button"
              className="modal-close"
              onClick={() => setCheckInModal({ open: false, item: null, selectedTableId: '' })}
            >
              ✕
            </button>
          </div>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div
              style={{
                padding: '12px',
                borderRadius: '8px',
                background: 'rgba(37, 141, 203, 0.08)',
                border: '1px solid rgba(37, 141, 203, 0.25)',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '15px' }}>
                {checkInModal.item?.customerName} ({checkInModal.item?.guestCount} Pax)
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                No. Reservasi: <strong>{checkInModal.item?.reservationNo}</strong> • Telepon:{' '}
                {checkInModal.item?.customerPhone}
              </div>
              {checkInModal.item?.specialRequests && (
                <div style={{ fontSize: '12px', color: '#d97706', marginTop: '6px' }}>
                  💬 Catatan Tamu: &quot;{checkInModal.item.specialRequests}&quot;
                </div>
              )}
            </div>

            <div>
              <label className="form-label">Dudukkan di Meja Mana? *</label>
              <select
                className="form-input"
                style={{ fontWeight: 700 }}
                value={checkInModal.selectedTableId}
                onChange={(e) =>
                  setCheckInModal({ ...checkInModal, selectedTableId: e.target.value })
                }
              >
                <option value="">-- Pilih Meja --</option>
                {availableTables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} {t.name ? `(${t.name})` : ''} - {t.section?.name || 'Area'} (Kapasitas: {t.capacity} Pax) - Status: {t.status}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              ℹ️ Meja yang dipilih akan otomatis diubah statusnya menjadi <strong>Terisi (OCCUPIED)</strong> dan siap dipesankan menu melalui waiter/kasir.
            </div>
          </div>
          <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setCheckInModal({ open: false, item: null, selectedTableId: '' })}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={checkingIn || !checkInModal.selectedTableId}
              onClick={handleExecuteCheckIn}
            >
              {checkingIn ? 'Memproses...' : 'Dudukkan Tamu Sekarang'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* CONFIRM STATUS MODAL */}
      <ConfirmationModal
        isOpen={confirmStatus.open}
        title={confirmStatus.title}
        message={confirmStatus.message}
        confirmLabel="Ya, Lanjutkan"
        cancelLabel="Batal"
        variant={confirmStatus.status === 'CANCELLED' ? 'danger' : 'warning'}
        onConfirm={() => handleUpdateStatus(confirmStatus.id, confirmStatus.status)}
        onCancel={() => setConfirmStatus({ open: false, id: '', status: 'CANCELLED', title: '', message: '' })}
      />
    </div>
  );
}

