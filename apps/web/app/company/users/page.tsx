'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/lib/toast-context';

interface RoleOption {
  id: string;
  code: string;
  name: string;
  userCount?: number;
}

interface OutletOption {
  id: string;
  code: string;
  name: string;
}

interface UserItem {
  id: string;
  email: string;
  displayName: string;
  status: 'ACTIVE' | 'INACTIVE';
  twoFactorEnabled?: boolean;
  defaultOutletId?: string | null;
  defaultOutlet?: { id: string; code: string; name?: string } | null;
  roles: Array<{ id: string; code: string; name?: string }>;
  outlets: Array<{ id: string; code: string; name?: string; isDefault?: boolean }>;
}

export default function UsersPage() {
  const { locale, t } = useI18n();
  const { toast } = useToast();
  const [users, setUsers] = useState<UserItem[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState('');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal State: Create / Edit User
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<{
    displayName: string;
    email: string;
    password: string;
    pin: string;
    status: 'ACTIVE' | 'INACTIVE';
    twoFactorEnabled: boolean;
    roleIds: string[];
    outletIds: string[];
    defaultOutletId: string;
  }>({
    displayName: '',
    email: '',
    password: '',
    pin: '',
    status: 'ACTIVE',
    twoFactorEnabled: false,
    roleIds: [],
    outletIds: [],
    defaultOutletId: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Standardized Notification Modal (UAT-MD-011)
  const [notificationModal, setNotificationModal] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    description?: React.ReactNode;
    variant: 'success' | 'danger' | 'warning' | 'primary';
    confirmLabel?: string;
  }>({
    isOpen: false,
    title: '',
    message: null,
    description: null,
    variant: 'success',
    confirmLabel: 'Tutup',
  });

  // Standardized Confirmation Modal (Status Toggle / Delete)
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    confirmLabel: string;
    cancelLabel?: string;
    variant: 'danger' | 'warning' | 'primary';
    onConfirm: () => Promise<void>;
  }>({
    isOpen: false,
    title: '',
    message: null,
    confirmLabel: 'Konfirmasi',
    cancelLabel: 'Batal',
    variant: 'warning',
    onConfirm: async () => {},
  });
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);

  const showNotification = (type: 'success' | 'error' | 'warning', message: string, title?: string) => {
    if (type === 'success') {
      toast.success(message, title || (locale === 'id' ? 'Berhasil' : 'Success'));
    } else if (type === 'warning') {
      toast.warning(message, title || (locale === 'id' ? 'Peringatan' : 'Warning'));
    } else {
      toast.error(message, title || (locale === 'id' ? 'Terjadi Kesalahan' : 'Error Occurred'));
    }
  };

  // Load Data
  const loadData = async () => {
    setLoading(true);
    try {
      const [usersRes, rolesRes, outletsRes] = await Promise.all([
        api.get<UserItem[]>('/access/users'),
        api.get<RoleOption[]>('/access/roles'),
        api.get<OutletOption[]>('/company/outlets'),
      ]);
      setUsers(usersRes || []);
      setRoles(rolesRes || []);
      setOutlets(outletsRes || []);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat data pengguna' : 'Failed to load users data'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Open Create Modal
  const openCreateModal = () => {
    setEditingId(null);
    const initialOutlets = outlets.map((o) => o.id);
    setFormData({
      displayName: '',
      email: '',
      password: '',
      pin: '',
      status: 'ACTIVE',
      twoFactorEnabled: false,
      roleIds: [],
      outletIds: initialOutlets,
      defaultOutletId: initialOutlets[0] || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (u: UserItem) => {
    setEditingId(u.id);
    const assignedOutletIds = u.outlets.map((o) => o.id);
    const resolvedDefaultId =
      u.defaultOutletId ||
      u.outlets.find((o) => o.isDefault)?.id ||
      assignedOutletIds[0] ||
      (outlets[0]?.id ?? '');
    setFormData({
      displayName: u.displayName,
      email: u.email,
      password: '', // blank unless updating
      pin: '',
      status: u.status,
      twoFactorEnabled: !!u.twoFactorEnabled,
      roleIds: u.roles.map((r) => r.id),
      outletIds: assignedOutletIds,
      defaultOutletId: resolvedDefaultId,
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Save User
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.displayName.trim() || !formData.email.trim()) {
      const msg = locale === 'id' ? 'Mohon lengkapi Nama Pengguna dan Email' : 'Please fill in Name and Email';
      setFormError(msg);
      showNotification('error', msg);
      return;
    }

    if (!editingId && (!formData.password || formData.password.length < 6)) {
      const msg = locale === 'id' ? 'Password awal minimal 6 karakter' : 'Initial password must be at least 6 characters';
      setFormError(msg);
      showNotification('error', msg);
      return;
    }

    if (formData.pin && formData.pin.length > 0 && formData.pin.length < 4) {
      const msg = locale === 'id' ? 'PIN Otorisasi Kasir / Supervisor wajib 4 hingga 6 digit angka' : 'Cashier / Supervisor PIN must be 4 to 6 digits';
      setFormError(msg);
      showNotification('error', msg);
      return;
    }

    if (formData.roleIds.length === 0) {
      const msg = locale === 'id' ? 'Pengguna wajib memiliki setidaknya 1 Role' : 'User must have at least 1 role assigned';
      setFormError(msg);
      showNotification('error', msg);
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      if (editingId) {
        const payload: any = {
          displayName: formData.displayName.trim(),
          email: formData.email.trim(),
          status: formData.status,
          twoFactorEnabled: formData.twoFactorEnabled,
          roleIds: formData.roleIds,
          outletIds: formData.outletIds,
          defaultOutletId: formData.defaultOutletId || null,
        };
        if (formData.password) {
          payload.password = formData.password;
        }
        if (formData.pin) {
          payload.pin = formData.pin;
        }
        await api.put(`/access/users/${editingId}`, payload);
        showNotification(
          'success',
          locale === 'id' ? `Data pengguna "${formData.displayName}" berhasil diperbarui!` : `User data for "${formData.displayName}" updated successfully!`,
        );
      } else {
        await api.post('/access/users', {
          displayName: formData.displayName.trim(),
          email: formData.email.trim(),
          password: formData.password,
          pin: formData.pin || undefined,
          status: formData.status,
          twoFactorEnabled: formData.twoFactorEnabled,
          roleIds: formData.roleIds,
          outletIds: formData.outletIds,
          defaultOutletId: formData.defaultOutletId || null,
        });

        // Trigger Standard Success Notification Toast
        showNotification(
          'success',
          locale === 'id'
            ? `Pengguna kasir baru "${formData.displayName}" berhasil didaftarkan!`
            : `New user "${formData.displayName}" registered successfully!`,
        );

        // Trigger Standard Notification Modal (UAT-MD-011)
        const assignedRoleNames = formData.roleIds
          .map((id) => roles.find((r) => r.id === id)?.name || id)
          .join(', ');
        const assignedOutletNames =
          formData.outletIds.length === outlets.length
            ? (locale === 'id' ? 'Seluruh Outlet' : 'All Outlets')
            : formData.outletIds.map((id) => outlets.find((o) => o.id === id)?.name || id).join(', ');

        setNotificationModal({
          isOpen: true,
          variant: 'success',
          title: locale === 'id' ? 'Pengguna Kasir Berhasil Didaftarkan' : 'Cashier User Registered Successfully',
          confirmLabel: locale === 'id' ? 'Selesai & Tutup' : 'Done & Close',
          message: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <p style={{ margin: 0, fontWeight: 700, fontSize: '14px', color: 'var(--text-main)' }}>
                {locale === 'id'
                  ? `Akun kasir "${formData.displayName}" telah berhasil didaftarkan dan aktif di sistem.`
                  : `Cashier account "${formData.displayName}" has been successfully created and activated.`}
              </p>
              <div
                style={{
                  padding: '12px 14px',
                  background: 'var(--bg-canvas)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '12.5px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div><strong>Email (Login ID):</strong> {formData.email}</div>
                <div><strong>Peran (Role):</strong> {assignedRoleNames || 'Kasir'}</div>
                <div><strong>Penugasan Cabang:</strong> {assignedOutletNames || 'Outlet Terpilih'}</div>
                {formData.pin && (
                  <div>
                    <strong>PIN Otorisasi Kasir:</strong> •••••• ({formData.pin.length} Digit - Aktif)
                  </div>
                )}
                <div>
                  <strong>Status Akun:</strong> <span className="badge badge-success">🟢 AKTIF</span>
                </div>
              </div>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                {locale === 'id'
                  ? 'Saat staf kasir login, operasional kasir dan transaksi POS hanya dapat diakses pada cabang outlet yang ditugaskan.'
                  : 'Staff access is strictly scoped to the assigned outlet during login and POS checkout sessions.'}
              </p>
            </div>
          ),
        });
      }
      setModalOpen(false);
      loadData();
    } catch (err: any) {
      const rawMsg = err.message || '';
      let errMsg = rawMsg || (locale === 'id' ? 'Gagal menyimpan data pengguna' : 'Failed to save user data');
      if (rawMsg.toLowerCase().includes('already exists') || rawMsg.toLowerCase().includes('sudah digunakan') || rawMsg.toLowerCase().includes('already in use')) {
        errMsg = locale === 'id'
          ? `Email "${formData.email}" sudah terdaftar pada sistem, gunakan email lain.`
          : `Email "${formData.email}" is already registered, please use another email.`;
      }
      setFormError(errMsg);
      showNotification('error', errMsg);
    } finally {
      setIsSaving(false);
    }
  };

  // Toggle User Status / Deactivate with Standard Confirmation Modal
  const handleToggleStatus = (u: UserItem) => {
    const nextStatus = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const isDeactivating = u.status === 'ACTIVE';

    setConfirmModal({
      isOpen: true,
      variant: isDeactivating ? 'warning' : 'primary',
      title: isDeactivating
        ? (locale === 'id' ? 'Konfirmasi Nonaktifkan Pengguna' : 'Confirm Deactivate User')
        : (locale === 'id' ? 'Konfirmasi Aktifkan Pengguna' : 'Confirm Activate User'),
      confirmLabel: isDeactivating
        ? (locale === 'id' ? 'Ya, Nonaktifkan' : 'Yes, Deactivate')
        : (locale === 'id' ? 'Ya, Aktifkan' : 'Yes, Activate'),
      cancelLabel: locale === 'id' ? 'Batal' : 'Cancel',
      message: (
        <div>
          <p style={{ margin: '0 0 8px 0', fontSize: '14px', color: 'var(--text-main)' }}>
            {locale === 'id'
              ? `Apakah Anda yakin ingin ${isDeactivating ? 'menonaktifkan' : 'mengaktifkan kembali'} akses akun "${u.displayName}" (${u.email})?`
              : `Are you sure you want to ${isDeactivating ? 'deactivate' : 'reactivate'} user account "${u.displayName}" (${u.email})?`}
          </p>
          {isDeactivating && (
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
              {locale === 'id'
                ? 'Pengguna tidak akan dapat login atau melakukan transaksi POS selama status nonaktif.'
                : 'User will not be able to log in or transact in POS while inactive.'}
            </p>
          )}
        </div>
      ),
      onConfirm: async () => {
        setIsConfirmLoading(true);
        try {
          await api.put(`/access/users/${u.id}`, { status: nextStatus });
          showNotification(
            'success',
            locale === 'id'
              ? `Status akun pengguna "${u.displayName}" berhasil diubah menjadi ${nextStatus === 'ACTIVE' ? 'Aktif' : 'Non-Aktif'}.`
              : `Account status for "${u.displayName}" changed to ${nextStatus}.`,
          );
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
          loadData();
        } catch (err: any) {
          showNotification('error', err.message || (locale === 'id' ? 'Gagal mengubah status pengguna' : 'Failed to change user status'));
        } finally {
          setIsConfirmLoading(false);
        }
      },
    });
  };

  // Delete User with Standard Confirmation Modal
  const handleDeleteUser = (u: UserItem) => {
    setConfirmModal({
      isOpen: true,
      variant: 'danger',
      title: locale === 'id' ? 'Hapus Akun Pengguna' : 'Delete User Account',
      confirmLabel: locale === 'id' ? 'Ya, Hapus Pengguna' : 'Yes, Delete User',
      cancelLabel: locale === 'id' ? 'Batal' : 'Cancel',
      message: (
        <div>
          <p style={{ margin: '0 0 8px 0', fontSize: '14px', color: 'var(--text-main)' }}>
            {locale === 'id'
              ? `Apakah Anda yakin ingin menghapus akun pengguna "${u.displayName}" (${u.email})?`
              : `Are you sure you want to delete user account "${u.displayName}" (${u.email})?`}
          </p>
          <p style={{ margin: 0, fontSize: '12px', color: 'var(--color-danger)' }}>
            {locale === 'id'
              ? 'Syarat: Pengguna hanya dapat dihapus jika belum pernah melakukan transaksi apa pun. Jika sudah ada transaksi/aktivitas operasional, akun hanya dapat dinonaktifkan.'
              : 'Requirement: User can only be deleted if they have never performed any transactions. If transaction history exists, the account must be deactivated instead.'}
          </p>
        </div>
      ),
      onConfirm: async () => {
        setIsConfirmLoading(true);
        try {
          const res = await api.delete<any>(`/access/users/${u.id}`);
          showNotification(
            'success',
            res?.message || (locale === 'id'
              ? `Pengguna "${u.displayName}" berhasil dihapus permanen dari sistem.`
              : `User "${u.displayName}" deleted successfully.`),
          );
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
          loadData();
        } catch (err: any) {
          showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus pengguna' : 'Failed to delete user'));
        } finally {
          setIsConfirmLoading(false);
        }
      },
    });
  };

  // Filtered Users
  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.displayName.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase());
    const matchesRole =
      !selectedRoleFilter || u.roles.some((r) => r.id === selectedRoleFilter || r.code === selectedRoleFilter);
    const matchesStatus = !selectedStatusFilter || u.status === selectedStatusFilter;
    return matchesSearch && matchesRole && matchesStatus;
  });

  const getRoleBadgeStyle = (code: string) => {
    switch (code) {
      case 'ADMIN':
        return { backgroundColor: '#EDE9FE', color: '#6D28D9', border: '1px solid #C4B5FD' };
      case 'ADMIN_HEAD':
        return { backgroundColor: '#E0E7FF', color: '#3730A3', border: '1px solid #A5B4FC' };
      case 'ADMIN_OUTLET':
        return { backgroundColor: '#DBEAFE', color: '#1E40AF', border: '1px solid #93C5FD' };
      case 'CASHIER':
        return { backgroundColor: '#DCFCE7', color: '#166534', border: '1px solid #86EFAC' };
      case 'WAREHOUSE':
        return { backgroundColor: '#FEF3C7', color: '#92400E', border: '1px solid #FCD34D' };
      case 'PROCUREMENT':
        return { backgroundColor: '#FFEDD5', color: '#9A3412', border: '1px solid #FDBA74' };
      case 'FINANCE':
        return { backgroundColor: '#ECFCCB', color: '#3F6212', border: '1px solid #BEF264' };
      case 'ACCOUNTING':
        return { backgroundColor: '#CCFBF1', color: '#115E59', border: '1px solid #5EEAD4' };
      case 'SUPERVISOR':
        return { backgroundColor: '#FCE7F3', color: '#9D174D', border: '1px solid #F472B6' };
      default:
        return { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)', border: '1px solid var(--border-subtle)' };
    }
  };

  return (
    <div className="page-container">
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span>👥</span> {t('user.title')}
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
            {t('user.subtitle')}
          </p>
        </div>
        <div className="page-header-actions">
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            <span>➕</span> {t('user.create')}
          </button>
        </div>
      </div>

      {/* Metrics Summary Cards */}
      <div className="grid-4">
        <div className="card" style={{ padding: '16px' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>{locale === 'id' ? 'TOTAL PENGGUNA' : 'TOTAL USERS'}</span>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
            {users.length}
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Akun terdaftar' : 'Registered accounts'}</span>
        </div>

        <div className="card" style={{ padding: '16px' }}>
          <span style={{ fontSize: '12px', color: '#166534', fontWeight: 600 }}>{locale === 'id' ? 'PENGGUNA AKTIF' : 'ACTIVE USERS'}</span>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#166534', marginTop: '4px' }}>
            {users.filter((u) => u.status === 'ACTIVE').length}
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Dapat login & bertransaksi' : 'Can login & transact'}</span>
        </div>

        <div className="card" style={{ padding: '16px' }}>
          <span style={{ fontSize: '12px', color: '#991B1B', fontWeight: 600 }}>{locale === 'id' ? 'NON-AKTIF / DIBEKUKAN' : 'INACTIVE / FROZEN'}</span>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#991B1B', marginTop: '4px' }}>
            {users.filter((u) => u.status === 'INACTIVE').length}
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Akses dibekukan' : 'Access frozen'}</span>
        </div>

        <div className="card" style={{ padding: '16px' }}>
          <span style={{ fontSize: '12px', color: 'var(--color-primary)', fontWeight: 600 }}>{locale === 'id' ? 'ROLE SISTEM TERSEDIA' : 'AVAILABLE ROLES'}</span>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-primary)', marginTop: '4px' }}>
            {roles.length}
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Dapat diatur di menu RBAC' : 'Configurable in RBAC'}</span>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="card" style={{ padding: '14px 18px', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: '1 1 240px', minWidth: '200px' }}>
          <input
            type="text"
            className="form-input"
            placeholder={`🔍 ${t('user.searchPlaceholder')}`}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
          />
        </div>

        <div style={{ width: '180px' }}>
          <select
            className="form-select"
            value={selectedRoleFilter}
            onChange={(e) => {
              setSelectedRoleFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="">{locale === 'id' ? 'Semua Role' : 'All Roles'}</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div style={{ width: '160px' }}>
          <select
            className="form-select"
            value={selectedStatusFilter}
            onChange={(e) => {
              setSelectedStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="">{locale === 'id' ? 'Semua Status' : 'All Statuses'}</option>
            <option value="ACTIVE">{locale === 'id' ? '🟢 Aktif' : '🟢 Active'}</option>
            <option value="INACTIVE">{locale === 'id' ? '🔴 Non-Aktif' : '🔴 Inactive'}</option>
          </select>
        </div>

        {(search || selectedRoleFilter || selectedStatusFilter) && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setSearch('');
              setSelectedRoleFilter('');
              setSelectedStatusFilter('');
              setCurrentPage(1);
            }}
          >
            {locale === 'id' ? 'Reset Filter' : 'Reset Filters'}
          </button>
        )}
      </div>

      {/* Users Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>{locale === 'id' ? 'Nama & Email' : 'Name & Email'}</th>
              <th style={{ textAlign: 'left' }}>{locale === 'id' ? 'Role / Hak Akses' : 'Role & Access'}</th>
              <th style={{ textAlign: 'left' }}>{locale === 'id' ? 'Cakupan Outlet' : 'Outlet Scope'}</th>
              <th style={{ textAlign: 'center', width: '110px' }}>{locale === 'id' ? '2FA / OTP' : '2FA / OTP'}</th>
              <th style={{ textAlign: 'center', width: '100px' }}>{t('common.status')}</th>
              <th style={{ textAlign: 'right', width: '90px' }}>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {t('user.noUsers')}
                </td>
              </tr>
            ) : (
              filteredUsers
                .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                .map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong style={{ fontSize: '14px', color: 'var(--text-main)', display: 'block' }}>
                      {u.displayName}
                    </strong>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {u.email}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {u.roles.map((r) => (
                        <span
                          key={r.id}
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            ...getRoleBadgeStyle(r.code),
                          }}
                        >
                          {r.name || r.code}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    {(() => {
                      const defaultOutletName =
                        u.defaultOutlet?.name ||
                        outlets.find((o) => o.id === u.defaultOutletId)?.name ||
                        u.outlets.find((o) => o.id === u.defaultOutletId || o.isDefault)?.name;

                      const isAllOutlets = u.outlets.length === outlets.length || u.outlets.length === 0;

                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {isAllOutlets ? (
                            <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '6px', backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)', fontWeight: 600, display: 'inline-block', width: 'fit-content' }}>
                              🌐 {locale === 'id' ? `Seluruh Outlet (${outlets.length})` : `All Outlets (${outlets.length})`}
                            </span>
                          ) : (
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              {u.outlets.map((ot) => {
                                const isUserDefault = ot.id === u.defaultOutletId || ot.isDefault;
                                return (
                                  <span
                                    key={ot.id}
                                    style={{
                                      fontSize: '10px',
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                      backgroundColor: isUserDefault ? 'rgba(37, 99, 235, 0.12)' : 'var(--bg-subtle)',
                                      color: isUserDefault ? 'var(--color-primary)' : 'var(--text-muted)',
                                      border: isUserDefault ? '1px solid var(--color-primary)' : '1px solid var(--border-subtle)',
                                      fontWeight: isUserDefault ? 700 : 500,
                                    }}
                                  >
                                    {isUserDefault ? '⭐' : '🏬'} {ot.name || ot.code}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {defaultOutletName && (
                            <span style={{ fontSize: '10.5px', color: 'var(--color-primary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <span>⭐ {locale === 'id' ? 'Default:' : 'Default:'}</span>
                              <span style={{ textDecoration: 'underline' }}>{defaultOutletName}</span>
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {u.twoFactorEnabled ? (
                      <span className="badge badge-primary" style={{ fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        🔒 {locale === 'id' ? '2FA Aktif' : '2FA Active'}
                      </span>
                    ) : (
                      <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Nonaktif' : 'Disabled'}
                      </span>
                    )}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {u.status === 'ACTIVE' ? (
                      <span className="badge badge-success" style={{ fontSize: '11px' }}>
                        {locale === 'id' ? 'Aktif' : 'Active'}
                      </span>
                    ) : (
                      <span className="badge badge-danger" style={{ fontSize: '11px' }}>
                        {locale === 'id' ? 'Non-Aktif' : 'Inactive'}
                      </span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <ActionMenu
                      actions={[
                        {
                          label: t('user.edit'),
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          ),
                          onClick: () => openEditModal(u),
                        },
                        {
                          label: u.status === 'ACTIVE' ? (locale === 'id' ? 'Nonaktifkan Akun' : 'Deactivate User') : (locale === 'id' ? 'Aktifkan Akun' : 'Activate User'),
                          variant: u.status === 'ACTIVE' ? 'warning' : 'default',
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <circle cx="12" cy="12" r="10" />
                              <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                            </svg>
                          ),
                          onClick: () => handleToggleStatus(u),
                        },
                        {
                          label: locale === 'id' ? 'Hapus Pengguna' : 'Delete User',
                          variant: 'danger',
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            </svg>
                          ),
                          onClick: () => handleDeleteUser(u),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Standard Pagination */}
      <Pagination
        currentPage={currentPage}
        totalItems={filteredUsers.length}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        itemLabel={locale === 'id' ? 'pengguna' : 'users'}
      />

      {/* Modal: Create / Edit User */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '600px', margin: 'auto' }}>
          <div className="card-header">
              <div>
                <h2 style={{ fontSize: '18px', margin: 0 }}>
                  {editingId ? `${locale === 'id' ? 'Ubah Pengguna' : 'Edit User'}: ${formData.displayName}` : (locale === 'id' ? 'Tambah Pengguna Baru' : 'Add New User')}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                  {locale === 'id' ? 'Atur informasi akun staf, penugasan role, dan cakupan akses cabang outlet.' : 'Configure staff credentials, role assignments, and accessible outlets.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn btn-ghost btn-sm"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: '#FEE2E2',
                  border: '1px solid #F87171',
                  color: '#991B1B',
                  fontSize: '13px',
                  marginBottom: '16px',
                }}
              >
                ⚠️ {formError}
              </div>
            )}

            <form onSubmit={handleSaveUser}>
              {/* Name & Email */}
              <div className="grid-2" style={{ marginBottom: '14px' }}>
                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    {t('user.displayName')} *
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. John Doe"
                    value={formData.displayName}
                    onChange={(e) => setFormData((prev) => ({ ...prev, displayName: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    {t('user.email')} (Login ID) *
                  </label>
                  <input
                    type="email"
                    className="form-input"
                    placeholder="name@rjpos.local"
                    value={formData.email}
                    onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                    required
                  />
                </div>
              </div>

              {/* Password */}
              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label" style={{ fontWeight: 600 }}>
                  {editingId ? (locale === 'id' ? 'Password Baru (Opsional)' : 'New Password (Optional)') : (locale === 'id' ? 'Password Awal (Min. 6 Karakter) *' : 'Initial Password (Min. 6 Characters) *')}
                </label>
                <input
                  type="password"
                  className="form-input"
                  placeholder={editingId ? (locale === 'id' ? 'Kosongkan jika tidak ingin mengubah password' : 'Leave empty to keep current password') : '••••••••'}
                  value={formData.password}
                  onChange={(e) => setFormData((prev) => ({ ...prev, password: e.target.value }))}
                  required={!editingId}
                />
              </div>

              {/* Security PIN for Cashier / Supervisor */}
              <div className="form-group" style={{ marginBottom: '16px', background: 'var(--bg-canvas)', padding: '12px 14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>🔒 {locale === 'id' ? 'PIN Kasir / Supervisor (4-6 Digit Angka)' : 'Cashier / Supervisor PIN (4-6 Digits)'}</span>
                  <span style={{ fontSize: '11px', color: 'var(--color-primary)', fontWeight: 'normal' }}>{locale === 'id' ? 'Untuk Kasir & Supervisor' : 'For Cashiers & Supervisors'}</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className="form-input"
                  placeholder={editingId ? (locale === 'id' ? 'Kosongkan jika tidak ingin mengubah PIN' : 'Leave blank to keep unchanged') : 'e.g. 123456'}
                  value={formData.pin}
                  onChange={(e) => setFormData((prev) => ({ ...prev, pin: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                  {locale === 'id' ? 'PIN ini digunakan saat login kasir POS, otorisasi transaksi kasir, diskon khusus, dan approval supervisor.' : 'This PIN is required for POS cashier login, supervisor approvals, voids, and discounts.'}
                </span>
              </div>

              {/* Status */}
              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label" style={{ fontWeight: 600 }}>
                  {locale === 'id' ? 'Status Akun' : 'Account Status'}
                </label>
                <select
                  className="form-select"
                  value={formData.status}
                  onChange={(e) => setFormData((prev) => ({ ...prev, status: e.target.value as any }))}
                >
                  <option value="ACTIVE">{locale === 'id' ? '🟢 Aktif (Dapat Login & Melakukan Transaksi)' : '🟢 Active (Can Login & Transact)'}</option>
                  <option value="INACTIVE">{locale === 'id' ? '🔴 Non-Aktif (Akses Login Dibekukan)' : '🔴 Inactive (Login Access Frozen)'}</option>
                </select>
              </div>

              {/* 2FA / OTP Toggle */}
              <div className="form-group" style={{ marginBottom: '16px', background: 'var(--bg-canvas)', padding: '12px 14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '13px', color: 'var(--text-main)' }}>
                  <input
                    type="checkbox"
                    checked={formData.twoFactorEnabled}
                    onChange={(e) => setFormData((prev) => ({ ...prev, twoFactorEnabled: e.target.checked }))}
                    style={{ width: '16px', height: '16px' }}
                  />
                  <span>🔒 {locale === 'id' ? 'Wajibkan Verifikasi 2FA (OTP Email) untuk Pengguna Ini' : 'Enforce 2FA (Email OTP) for this User'}</span>
                </label>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block', marginLeft: '24px' }}>
                  {locale === 'id' ? 'Jika dicentang, pengguna wajib memasukkan 6-digit kode OTP email saat login.' : 'When enabled, the user must provide a 6-digit email OTP code upon login.'}
                </span>
              </div>

              {/* Role Selection */}
              <div className="form-group" style={{ marginBottom: '18px' }}>
                <label className="form-label" style={{ fontWeight: 600, display: 'flex', justifyContent: 'space-between' }}>
                  <span>{locale === 'id' ? 'Penugasan Role / Hak Akses *' : 'Role & Permission Assignment *'}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Pilih satu atau lebih role' : 'Select one or more roles'}</span>
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '8px', maxHeight: '160px', overflowY: 'auto', padding: '4px 0' }}>
                  {roles.map((r) => {
                    const isChecked = formData.roleIds.includes(r.id);
                    return (
                      <label
                        key={r.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '8px 10px',
                          borderRadius: 'var(--radius-md)',
                          border: isChecked ? '1px solid var(--color-primary)' : '1px solid var(--border-subtle)',
                          backgroundColor: isChecked ? 'rgba(37, 99, 235, 0.08)' : 'var(--bg-subtle)',
                          cursor: 'pointer',
                          fontSize: '12px',
                          fontWeight: isChecked ? 700 : 500,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setFormData((prev) => ({ ...prev, roleIds: [...prev.roleIds, r.id] }));
                            } else {
                              setFormData((prev) => ({ ...prev, roleIds: prev.roleIds.filter((id) => id !== r.id) }));
                            }
                          }}
                        />
                        <span>{r.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Outlet Access Scope: Allowed Outlets & Default Outlet */}
              <div className="form-group" style={{ marginBottom: '20px', background: 'var(--bg-canvas)', padding: '14px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div>
                    <label className="form-label" style={{ fontWeight: 700, margin: 0, fontSize: '13px', color: 'var(--text-main)' }}>
                      🏬 {locale === 'id' ? 'Hak Akses Outlet (Allowed Outlets & Default Outlet)' : 'Outlet Access (Allowed Outlets & Default Outlet)'}
                    </label>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>
                      {locale === 'id' ? 'Pilih outlet yang boleh diakses (Allowed) dan tentukan 1 outlet default untuk transaksi baru.' : 'Select accessible branches and designate 1 default outlet for new transactions.'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => {
                        const allIds = outlets.map((o) => o.id);
                        setFormData((prev) => ({
                          ...prev,
                          outletIds: allIds,
                          defaultOutletId: prev.defaultOutletId || allIds[0] || '',
                        }));
                      }}
                    >
                      {locale === 'id' ? 'Pilih Semua' : 'Select All'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => setFormData((prev) => ({ ...prev, outletIds: [], defaultOutletId: '' }))}
                    >
                      {locale === 'id' ? 'Kosongkan' : 'Clear'}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '200px', overflowY: 'auto', paddingRight: '4px' }}>
                  {outlets.map((ot) => {
                    const isAllowed = formData.outletIds.includes(ot.id);
                    const isDefault = formData.defaultOutletId === ot.id;

                    return (
                      <div
                        key={ot.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          borderRadius: 'var(--radius-md)',
                          border: isDefault
                            ? '1.5px solid var(--color-primary)'
                            : isAllowed
                            ? '1px solid var(--border-subtle)'
                            : '1px dashed var(--border-subtle)',
                          backgroundColor: isDefault
                            ? 'rgba(37, 99, 235, 0.09)'
                            : isAllowed
                            ? 'var(--bg-subtle)'
                            : 'transparent',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {/* Checkbox: Allowed Outlet */}
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            cursor: 'pointer',
                            fontSize: '12.5px',
                            fontWeight: isAllowed ? 600 : 400,
                            color: isAllowed ? 'var(--text-main)' : 'var(--text-muted)',
                            flex: 1,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isAllowed}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setFormData((prev) => {
                                  const nextIds = [...prev.outletIds, ot.id];
                                  return {
                                    ...prev,
                                    outletIds: nextIds,
                                    defaultOutletId: prev.defaultOutletId || ot.id,
                                  };
                                });
                              } else {
                                setFormData((prev) => {
                                  const nextIds = prev.outletIds.filter((id) => id !== ot.id);
                                  return {
                                    ...prev,
                                    outletIds: nextIds,
                                    defaultOutletId: prev.defaultOutletId === ot.id ? (nextIds[0] || '') : prev.defaultOutletId,
                                  };
                                });
                              }
                            }}
                            style={{ width: '16px', height: '16px' }}
                          />
                          <div>
                            <span>🏬 {ot.name}</span>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '6px' }}>
                              ({ot.code})
                            </span>
                          </div>
                        </label>

                        {/* Radio: Default Outlet */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <label
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              cursor: isAllowed ? 'pointer' : 'not-allowed',
                              opacity: isAllowed ? 1 : 0.4,
                              fontSize: '11.5px',
                              fontWeight: isDefault ? 700 : 500,
                              color: isDefault ? 'var(--color-primary)' : 'var(--text-muted)',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              backgroundColor: isDefault ? 'rgba(37, 99, 235, 0.12)' : 'transparent',
                            }}
                            title={isAllowed ? (locale === 'id' ? 'Jadikan outlet default untuk transaksi baru' : 'Set as default outlet for new transactions') : (locale === 'id' ? 'Centang outlet terlebih dahulu' : 'Check outlet first')}
                          >
                            <input
                              type="radio"
                              name="defaultOutletRadio"
                              checked={isDefault}
                              disabled={!isAllowed}
                              onChange={() => {
                                if (isAllowed) {
                                  setFormData((prev) => ({ ...prev, defaultOutletId: ot.id }));
                                }
                              }}
                              style={{ cursor: isAllowed ? 'pointer' : 'not-allowed' }}
                            />
                            <span>{isDefault ? (locale === 'id' ? '● Default Aktif' : '● Default Active') : (locale === 'id' ? 'Jadikan Default' : 'Set as Default')}</span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', gap: '16px', marginTop: '10px', fontSize: '11px', color: 'var(--text-muted)' }}>
                  <span>☑ <strong>{locale === 'id' ? 'Allowed Outlet:' : 'Allowed Outlet:'}</strong> {locale === 'id' ? 'Pengguna berhak mengakses & melihat laporan.' : 'User can access and view reports.'}</span>
                  <span>● <strong>{locale === 'id' ? 'Default Outlet:' : 'Default Outlet:'}</strong> {locale === 'id' ? 'Konteks aktif otomatis saat membuat transaksi baru.' : 'Active branch auto-selected when creating transactions.'}</span>
                </div>
              </div>

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px' }}>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn btn-secondary"
                  disabled={isSaving}
                >
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? t('common.processing') : (editingId ? t('common.save') : (locale === 'id' ? 'Buat Pengguna' : 'Create User'))}
                </button>
              </div>
            </form>
          </div>
      </ModalPortal>

      {/* Standardized Notification Modal (UAT-MD-011) */}
      <ConfirmationModal
        isOpen={notificationModal.isOpen}
        title={notificationModal.title}
        message={notificationModal.message}
        description={notificationModal.description}
        confirmLabel={notificationModal.confirmLabel || (locale === 'id' ? 'Tutup' : 'Close')}
        hideCancel={true}
        variant={notificationModal.variant}
        onConfirm={() => setNotificationModal((prev) => ({ ...prev, isOpen: false }))}
        onCancel={() => setNotificationModal((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Standardized Confirmation Modal (Status Toggle / Delete User) */}
      <ConfirmationModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmLabel={confirmModal.confirmLabel}
        cancelLabel={confirmModal.cancelLabel || (locale === 'id' ? 'Batal' : 'Cancel')}
        hideCancel={false}
        variant={confirmModal.variant}
        isLoading={isConfirmLoading}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
