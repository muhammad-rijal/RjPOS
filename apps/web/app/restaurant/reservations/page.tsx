'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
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

interface CustomerOption {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  memberLevel?: { id: string; name: string; discountPct?: number } | null;
  customerType?: string | null;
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
  const { locale } = useI18n();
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
  const [memberFilter, setMemberFilter] = useState<'ALL' | 'MEMBER' | 'NON_MEMBER'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Customers (Master Pelanggan / Members)
  const [customers, setCustomers] = useState<CustomerOption[]>([]);

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  // Modal State
  const [formModalOpen, setFormModalOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<{
    customerType: 'NON_MEMBER' | 'MEMBER';
    customerId: string;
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
    customerType: 'NON_MEMBER',
    customerId: '',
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

  // 1. Load Outlets and Customers on Mount
  useEffect(() => {
    async function loadInitialData() {
      try {
        const [outletsRes, customersRes] = await Promise.all([
          api.get<OutletOption[]>('/company/outlets').catch(() => []),
          api.get<CustomerOption[]>('/contacts/customers').catch(() => []),
        ]);
        const list = Array.isArray(outletsRes) ? outletsRes : [];
        setOutlets(list);
        setCustomers(Array.isArray(customersRes) ? customersRes : []);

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
    loadInitialData();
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

  // Filtered reservations by Member / Non-Member
  const filteredReservations = useMemo(() => {
    if (memberFilter === 'MEMBER') {
      return reservations.filter((r) => Boolean(r.customerId || r.customer));
    }
    if (memberFilter === 'NON_MEMBER') {
      return reservations.filter((r) => !r.customerId && !r.customer);
    }
    return reservations;
  }, [reservations, memberFilter]);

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
    return filteredReservations.slice(start, start + pageSize);
  }, [filteredReservations, currentPage, pageSize]);

  // Handlers
  const openCreateModal = () => {
    const now = new Date();
    now.setHours(now.getHours() + 1, 0, 0, 0);
    // Format YYYY-MM-DDTHH:mm
    const pad = (n: number) => String(n).padStart(2, '0');
    const localIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;

    setEditingId(null);
    setForm({
      customerType: 'NON_MEMBER',
      customerId: '',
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
      customerType: rsv.customerId ? 'MEMBER' : 'NON_MEMBER',
      customerId: rsv.customerId || '',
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
        customerId: form.customerType === 'MEMBER' && form.customerId ? form.customerId : undefined,
        customerName: form.customerName.trim(),
        customerPhone: form.customerPhone.trim(),
        customerEmail: form.customerEmail.trim() || undefined,
        reservationTime: new Date(form.reservationTime).toISOString(),
        tableId: form.tableId || undefined,
        durationMinutes: form.durationMinutes,
        guestCount: form.guestCount,
        depositAmount: form.depositAmount,
        depositPaid: form.depositPaid,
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
            <h1 className="page-title" style={{ color: 'var(--text-main)' }}>
              📅 {locale === 'id' ? 'Buku Reservasi Meja (Table Reservations)' : 'Table Reservations Book'}
            </h1>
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
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id'
              ? 'Catat pemesanan meja tamu lebih awal, kelola uang muka (DP), dan dudukkan tamu (check-in) secara instan.'
              : 'Book guest tables in advance, manage down payments (DP), and check-in guests instantly.'}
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
            🗺️ {locale === 'id' ? 'Denah Meja' : 'Floor Plan'}
          </button>

          {canManage && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openCreateModal}
            >
              + {locale === 'id' ? 'Reservasi Baru' : 'New Reservation'}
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
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
            {locale === 'id' ? 'TOTAL RESERVASI' : 'TOTAL RESERVATIONS'}
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: 'var(--text-main)' }}>
            {kpi.total}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #2563eb' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb' }}>
            📅 {locale === 'id' ? 'DIKONFIRMASI (CONFIRMED)' : 'CONFIRMED'}
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#2563eb' }}>
            {kpi.confirmed}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #10b981' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#059669' }}>
            🍽️ {locale === 'id' ? 'HADIR / SEATED' : 'SEATED'}
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#059669' }}>
            {kpi.seated}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #f59e0b' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#d97706' }}>
            ⏳ {locale === 'id' ? 'MENUNGGU (PENDING)' : 'PENDING'}
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#d97706' }}>
            {kpi.pending}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #6b7280' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#4b5563' }}>
            ✕ {locale === 'id' ? 'BATAL / NO-SHOW' : 'CANCELLED / NO-SHOW'}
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
              {locale === 'id' ? 'Semua Tanggal' : 'All Dates'}
            </button>
          )}

          <select
            className="form-input"
            style={{ fontWeight: 600, minWidth: '170px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">{locale === 'id' ? 'Semua Status' : 'All Status'}</option>
            <option value="CONFIRMED">{locale === 'id' ? '📅 Dikonfirmasi' : '📅 Confirmed'}</option>
            <option value="SEATED">{locale === 'id' ? '🍽️ Hadir / Duduk' : '🍽️ Seated'}</option>
            <option value="PENDING">{locale === 'id' ? '⏳ Menunggu' : '⏳ Pending'}</option>
            <option value="CANCELLED">{locale === 'id' ? '✕ Dibatalkan' : '✕ Cancelled'}</option>
            <option value="NO_SHOW">{locale === 'id' ? '⚠️ No Show' : '⚠️ No Show'}</option>
          </select>

          <select
            className="form-input"
            style={{ fontWeight: 600, minWidth: '170px' }}
            value={memberFilter}
            onChange={(e) => setMemberFilter(e.target.value as any)}
          >
            <option value="ALL">{locale === 'id' ? '👥 Semua Tamu (Member/Non)' : '👥 All (Member/Non)'}</option>
            <option value="MEMBER">{locale === 'id' ? '⭐ Hanya Member Terdaftar' : '⭐ Members Only'}</option>
            <option value="NON_MEMBER">{locale === 'id' ? '👤 Hanya Non-Member (Umum)' : '👤 Non-Members Only'}</option>
          </select>
        </div>

        <div style={{ minWidth: '240px' }}>
          <input
            type="text"
            className="form-input"
            placeholder={locale === 'id' ? 'Cari nama tamu, telepon, meja...' : 'Search guest name, phone, table...'}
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
                <th>{locale === 'id' ? 'No. Reservasi' : 'Reservation No.'}</th>
                <th>{locale === 'id' ? 'Waktu Kedatangan' : 'Arrival Time'}</th>
                <th>{locale === 'id' ? 'Meja & Area' : 'Table & Area'}</th>
                <th>{locale === 'id' ? 'Tamu & Kontak' : 'Guest & Contact'}</th>
                <th style={{ textAlign: 'center' }}>Pax</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'DP / Uang Muka' : 'Deposit'}</th>
                <th>Status</th>
                <th style={{ textAlign: 'center', width: '80px' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Memuat data reservasi...' : 'Loading reservation data...'}
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Tidak ada reservasi yang ditemukan.' : 'No reservations found.'}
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
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Dibuat: ' : 'Created: '}
                          {new Date(rsv.createdAt).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, color: isToday ? 'var(--brand-ocean)' : 'var(--text-main)' }}>
                          {rsvDate.toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div style={{ fontSize: '12px', fontWeight: 800, marginTop: '2px' }}>
                          ⏰{' '}
                          {rsvDate.toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>
                            ({rsv.durationMinutes || 120} {locale === 'id' ? 'mnt' : 'min'})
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
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                              📍 {rsv.table.section?.name || 'Area'} • {locale === 'id' ? 'Kapasitas' : 'Capacity'}: {rsv.table.capacity} Pax
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontSize: '12px' }}>
                            ({locale === 'id' ? 'Meja Belum Dipilih' : 'Table Not Selected'})
                          </span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800 }}>{rsv.customerName}</span>
                          {rsv.customerId || rsv.customer ? (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 800,
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: 'rgba(245, 158, 11, 0.15)',
                                color: '#d97706',
                                border: '1px solid rgba(245, 158, 11, 0.35)',
                              }}
                              title={rsv.customer?.name ? `Member: ${rsv.customer.name}` : 'Member Terdaftar'}
                            >
                              ⭐ Member
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 600,
                                padding: '1px 5px',
                                borderRadius: '4px',
                                background: 'var(--bg-canvas)',
                                color: 'var(--text-muted)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              Non-Member
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          📞 {rsv.customerPhone} {rsv.customerEmail && `• ✉️ ${rsv.customerEmail}`}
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
                            <div style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                              Rp {rsv.depositAmount.toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}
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
                              {rsv.depositPaid
                                ? (locale === 'id' ? 'LUNAS' : 'PAID')
                                : (locale === 'id' ? 'BELUM DP' : 'UNPAID')}
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>-</span>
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
          className="modal-card modal-card-md"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
              {editingId
                ? (locale === 'id' ? '✏️ Edit Data Reservasi' : '✏️ Edit Reservation Data')
                : (locale === 'id' ? '📅 Buat Reservasi Meja Baru' : '📅 Create New Table Reservation')}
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
              {/* Customer Category Toggle: Non-Member vs Member */}
              <div>
                <label className="form-label" style={{ marginBottom: '6px' }}>
                  {locale === 'id' ? 'Kategori Tamu / Pemesan *' : 'Guest / Customer Category *'}
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({
                        ...prev,
                        customerType: 'NON_MEMBER',
                        customerId: '',
                      }));
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: form.customerType === 'NON_MEMBER' ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                      background: form.customerType === 'NON_MEMBER' ? 'rgba(37, 141, 203, 0.12)' : 'var(--bg-canvas)',
                      color: form.customerType === 'NON_MEMBER' ? 'var(--brand-ocean)' : 'var(--text-main)',
                      fontWeight: form.customerType === 'NON_MEMBER' ? 800 : 600,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      fontSize: '13px',
                    }}
                  >
                    <span>👤</span>
                    <span>{locale === 'id' ? 'Tamu Umum (Non-Member)' : 'Walk-in / Non-Member'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({
                        ...prev,
                        customerType: 'MEMBER',
                      }));
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: form.customerType === 'MEMBER' ? '2px solid #f59e0b' : '1px solid var(--border-subtle)',
                      background: form.customerType === 'MEMBER' ? 'rgba(245, 158, 11, 0.12)' : 'var(--bg-canvas)',
                      color: form.customerType === 'MEMBER' ? '#d97706' : 'var(--text-main)',
                      fontWeight: form.customerType === 'MEMBER' ? 800 : 600,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      fontSize: '13px',
                    }}
                  >
                    <span>⭐</span>
                    <span>{locale === 'id' ? 'Pelanggan Terdaftar (Member)' : 'Registered Member'}</span>
                  </button>
                </div>
              </div>

              {/* If Member: Selection Dropdown & Info Card */}
              {form.customerType === 'MEMBER' && (
                <div
                  style={{
                    background: 'var(--bg-canvas)',
                    border: '1px solid #f59e0b',
                    borderRadius: '8px',
                    padding: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ margin: 0, fontSize: '12px', fontWeight: 700, color: '#d97706' }}>
                      ⭐ {locale === 'id' ? 'Pilih Akun Member dari Database Master' : 'Select Registered Member'}
                    </label>
                    {form.customerId && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '11px', padding: '2px 8px' }}
                        onClick={() => {
                          setForm((prev) => ({
                            ...prev,
                            customerId: '',
                            customerName: '',
                            customerPhone: '',
                            customerEmail: '',
                          }));
                        }}
                      >
                        ✕ {locale === 'id' ? 'Lepas Pilihan Member' : 'Clear Member'}
                      </button>
                    )}
                  </div>

                  <select
                    className="form-input"
                    value={form.customerId}
                    onChange={(e) => {
                      const selectedId = e.target.value;
                      const member = customers.find((c) => c.id === selectedId);
                      if (member) {
                        setForm((prev) => ({
                          ...prev,
                          customerId: member.id,
                          customerName: member.name,
                          customerPhone: member.phone || '',
                          customerEmail: member.email || '',
                        }));
                      } else {
                        setForm((prev) => ({
                          ...prev,
                          customerId: '',
                        }));
                      }
                    }}
                  >
                    <option value="">-- {locale === 'id' ? 'Cari / Pilih Member Terdaftar...' : 'Search / Select Registered Member...'} --</option>
                    {customers.map((c) => {
                      const tier = c.memberLevel?.name ? ` [Tier: ${c.memberLevel.name}]` : '';
                      const phone = c.phone ? ` (${c.phone})` : '';
                      return (
                        <option key={c.id} value={c.id}>
                          {c.name} {phone} {tier}
                        </option>
                      );
                    })}
                  </select>

                  {form.customerId && (() => {
                    const selectedMember = customers.find((c) => c.id === form.customerId);
                    if (!selectedMember) return null;
                    return (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          background: 'rgba(245, 158, 11, 0.08)',
                          padding: '8px 12px',
                          borderRadius: '6px',
                          border: '1px dashed #f59e0b',
                        }}
                      >
                        <div style={{ fontSize: '20px' }}>⭐</div>
                        <div style={{ flex: 1, fontSize: '12px' }}>
                          <div style={{ fontWeight: 800, color: 'var(--text-main)' }}>
                            {selectedMember.name}{' '}
                            {selectedMember.memberLevel && (
                              <span style={{ fontSize: '10.5px', color: '#d97706', fontWeight: 700 }}>
                                ({selectedMember.memberLevel.name})
                              </span>
                            )}
                          </div>
                          <div style={{ color: 'var(--text-muted)', fontSize: '11px', marginTop: '2px' }}>
                            📞 {selectedMember.phone || '-'} • ✉️ {selectedMember.email || '-'}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Guest Details: Name, Phone, Email */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Nama Tamu / Pemesan *' : 'Guest / Customer Name *'}</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={locale === 'id' ? 'Contoh: Bpk. Hendra' : 'e.g., Mr. Hendra'}
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">{locale === 'id' ? 'No. Telepon / WhatsApp *' : 'Phone / WhatsApp *'}</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="08123456789"
                    value={form.customerPhone}
                    onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Email (Opsional)' : 'Email (Optional)'}</label>
                  <input
                    type="email"
                    className="form-input"
                    placeholder="nama@email.com"
                    value={form.customerEmail}
                    onChange={(e) => setForm({ ...form, customerEmail: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Tanggal & Jam Kedatangan *' : 'Reservation Date & Time *'}</label>
                  <input
                    type="datetime-local"
                    className="form-input"
                    value={form.reservationTime}
                    onChange={(e) => setForm({ ...form, reservationTime: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Jumlah Tamu (Pax) *' : 'Number of Guests (Pax) *'}</label>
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
                  <label className="form-label">{locale === 'id' ? 'Pilih Meja Restoran (Opsional)' : 'Select Restaurant Table (Optional)'}</label>
                  <select
                    className="form-input"
                    value={form.tableId}
                    onChange={(e) => setForm({ ...form, tableId: e.target.value })}
                  >
                    <option value="">{locale === 'id' ? '-- Tentukan Meja Nanti Saat Tamu Datang --' : '-- Assign Table Later Upon Arrival --'}</option>
                    {availableTables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.code} {t.name ? `(${t.name})` : ''} - {t.section?.name || 'Area'} ({locale === 'id' ? 'Kapasitas' : 'Capacity'}: {t.capacity} Pax)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Estimasi Durasi (Mnt)' : 'Est. Duration (Min)'}</label>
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
                  <label className="form-label">{locale === 'id' ? 'Nominal Uang Muka / DP (Rp)' : 'Deposit Amount (Rp)'}</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    className="form-input"
                    placeholder="0"
                    value={form.depositAmount || ''}
                    onChange={(e) =>
                      setForm({ ...form, depositAmount: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0) })
                    }
                    onFocus={(e) => e.target.select()}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', paddingBottom: '6px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={form.depositPaid}
                      onChange={(e) => setForm({ ...form, depositPaid: e.target.checked })}
                    />
                    {locale === 'id' ? 'DP Sudah Lunas' : 'Deposit Paid'}
                  </label>
                </div>
              </div>

              <div>
                <label className="form-label">{locale === 'id' ? 'Permintaan Khusus Tamu (Special Requests)' : 'Guest Special Requests'}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? 'Contoh: Meja dekat jendela, minta 1 baby chair, perayaan ultah' : 'e.g. Window side, baby chair, birthday celebration'}
                  value={form.specialRequests}
                  onChange={(e) => setForm({ ...form, specialRequests: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label">{locale === 'id' ? 'Catatan Tambahan (Internal Staf)' : 'Internal Staff Notes'}</label>
                <textarea
                  className="form-input"
                  rows={2}
                  placeholder={locale === 'id' ? 'Catatan dari staf reservasi...' : 'Notes from reservation staff...'}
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
                {locale === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={savingForm}>
                {savingForm
                  ? (locale === 'id' ? 'Menyimpan...' : 'Saving...')
                  : editingId
                  ? (locale === 'id' ? 'Simpan Perubahan' : 'Save Changes')
                  : (locale === 'id' ? 'Konfirmasi Reservasi' : 'Confirm Reservation')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* MODAL: CHECK-IN RESERVATION */}
      <ModalPortal isOpen={checkInModal.open} onClose={() => setCheckInModal({ open: false, item: null, selectedTableId: '' })}>
        <div
          className="modal-card modal-card-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
              {locale === 'id' ? '🍽️ Check-In Tamu Reservasi' : '🍽️ Reservation Guest Check-In'}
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
              <div style={{ fontWeight: 800, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>{checkInModal.item?.customerName}</span>
                {checkInModal.item?.customerId && (
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 800,
                      padding: '1px 6px',
                      borderRadius: '4px',
                      background: 'rgba(245, 158, 11, 0.15)',
                      color: '#d97706',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                    }}
                  >
                    ⭐ Member
                  </span>
                )}
                <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>({checkInModal.item?.guestCount} Pax)</span>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {locale === 'id' ? 'No. Reservasi:' : 'Reservation No:'} <strong>{checkInModal.item?.reservationNo}</strong> • {locale === 'id' ? 'Telepon:' : 'Phone:'}{' '}
                {checkInModal.item?.customerPhone}
              </div>
              {checkInModal.item?.specialRequests && (
                <div style={{ fontSize: '12px', color: '#d97706', marginTop: '6px' }}>
                  💬 {locale === 'id' ? 'Catatan Tamu:' : 'Guest Note:'} &quot;{checkInModal.item.specialRequests}&quot;
                </div>
              )}
            </div>

            <div>
              <label className="form-label">{locale === 'id' ? 'Dudukkan di Meja Mana? *' : 'Assign to Which Table? *'}</label>
              <select
                className="form-input"
                style={{ fontWeight: 700 }}
                value={checkInModal.selectedTableId}
                onChange={(e) =>
                  setCheckInModal({ ...checkInModal, selectedTableId: e.target.value })
                }
              >
                <option value="">{locale === 'id' ? '-- Pilih Meja --' : '-- Select Table --'}</option>
                {availableTables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} {t.name ? `(${t.name})` : ''} - {t.section?.name || 'Area'} ({locale === 'id' ? 'Kapasitas' : 'Capacity'}: {t.capacity} Pax) - Status: {t.status}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              ℹ️ {locale === 'id'
                ? 'Meja yang dipilih akan otomatis diubah statusnya menjadi Terisi (OCCUPIED) dan siap dipesankan menu melalui waiter/kasir.'
                : 'The selected table status will automatically change to OCCUPIED and be ready for order entry via waiter/cashier.'}
            </div>
          </div>
          <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setCheckInModal({ open: false, item: null, selectedTableId: '' })}
            >
              {locale === 'id' ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={checkingIn || !checkInModal.selectedTableId}
              onClick={handleExecuteCheckIn}
            >
              {checkingIn
                ? (locale === 'id' ? 'Memproses...' : 'Processing...')
                : (locale === 'id' ? 'Dudukkan Tamu Sekarang' : 'Seat Guests Now')}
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

