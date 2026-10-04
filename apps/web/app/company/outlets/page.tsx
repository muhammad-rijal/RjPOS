'use client';

import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/lib/toast-context';

export type OutletStatusType = 'ACTIVE' | 'RENOVATION' | 'TEMPORARILY_CLOSED' | 'COMING_SOON' | 'INACTIVE';

interface WarehouseItem {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
  isSalesWarehouse?: boolean;
  status?: 'ACTIVE' | 'INACTIVE' | string;
}

interface RegisterItem {
  id: string;
  code: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE' | string;
}

interface OutletItem {
  id: string;
  code: string;
  name: string;
  status?: OutletStatusType;
  address?: string;
  phone?: string;
  email?: string;
  logoUrl?: string;
  promoMediaUrl?: string;
  promoMediaType?: string;
  promoBannerText?: string;
  timezone: string;
  isDefault?: boolean;
  isHeadquarters?: boolean;
  allowNegativeStockMode?: 'INHERIT' | 'ALLOW' | 'BLOCK';
  allocationPolicy?: 'FIFO' | 'FEFO' | 'LIFO';
  warehouses?: WarehouseItem[];
  registers?: RegisterItem[];
}

export type SocialPlatform = 'INSTAGRAM' | 'TIKTOK' | 'WHATSAPP' | 'FACEBOOK' | 'WEBSITE' | 'YOUTUBE' | 'TWITTER' | 'OTHER';

export interface SocialMediaItem {
  platform: SocialPlatform;
  value: string;
}

export const parseSocialMediaList = (raw?: string | null): SocialMediaItem[] => {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => ({
        platform: (item.platform || 'OTHER') as SocialPlatform,
        value: item.value || item.handle || item.url || '',
      })).filter((i) => i.value.trim() !== '');
    }
  } catch {
    return [{ platform: 'OTHER', value: raw.trim() }];
  }
  return [];
};

export default function OutletsPage() {
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [outlets, setOutlets] = useState<OutletItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OutletStatusType>('ALL');

  // Status toggle confirmation modal
  const [statusConfirmState, setStatusConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    variant: 'danger' | 'warning' | 'primary' | 'success';
    onConfirm: () => Promise<void>;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: '',
    variant: 'warning',
    onConfirm: async () => {},
  });
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Modal State: Create / Edit Outlet
  const [outletModalOpen, setOutletModalOpen] = useState(false);
  const [editingOutletId, setEditingOutletId] = useState<string | null>(null);
  const [outletForm, setOutletForm] = useState<{
    code: string;
    name: string;
    status: OutletStatusType;
    address: string;
    phone: string;
    email: string;
    logoUrl: string;
    promoMediaUrl: string;
    promoMediaType: 'IMAGE' | 'VIDEO';
    promoBannerText: string;
    timezone: string;
    allowNegativeStockMode: 'INHERIT' | 'ALLOW' | 'BLOCK';
    allocationPolicy: 'FIFO' | 'FEFO' | 'LIFO';
    isDefault: boolean;
    isHeadquarters: boolean;
    socialMediaList: SocialMediaItem[];
  }>({
    code: '',
    name: '',
    status: 'ACTIVE',
    address: '',
    phone: '',
    email: '',
    logoUrl: '',
    promoMediaUrl: '',
    promoMediaType: 'IMAGE',
    promoBannerText: '',
    timezone: 'Asia/Jakarta',
    allowNegativeStockMode: 'INHERIT',
    allocationPolicy: 'FIFO',
    isDefault: false,
    isHeadquarters: false,
    socialMediaList: [],
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const logoFileRef = useRef<HTMLInputElement>(null);
  const promoMediaFileRef = useRef<HTMLInputElement>(null);

  // Handle Promo Media File Upload (Image / Video)
  const handlePromoMediaFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 15 * 1024 * 1024) {
        setFormError(locale === 'id' ? 'Ukuran media promosi maksimal 15MB' : 'Promo media size must be under 15MB');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setOutletForm((prev) => ({
          ...prev,
          promoMediaUrl: reader.result as string,
          promoMediaType: file.type.startsWith('video') ? 'VIDEO' : 'IMAGE',
        }));
      };
      reader.readAsDataURL(file);
    }
  };

  // Handle Logo File Upload
  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setFormError(locale === 'id' ? 'Ukuran logo maksimal 5MB' : 'Logo image size must be under 5MB');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setOutletForm((prev) => ({ ...prev, logoUrl: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  // Modal State: Add Warehouse to Outlet
  const [warehouseModalOpen, setWarehouseModalOpen] = useState(false);
  const [targetOutletId, setTargetOutletId] = useState<string | null>(null);
  const [warehouseForm, setWarehouseForm] = useState({
    code: '',
    name: '',
    isDefault: false,
    isSalesWarehouse: true,
  });

  // Modal State: Edit Warehouse
  const [editWarehouseModalOpen, setEditWarehouseModalOpen] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState<{
    id: string;
    code: string;
    name: string;
    isDefault: boolean;
    isSalesWarehouse: boolean;
    status: 'ACTIVE' | 'INACTIVE';
  } | null>(null);

  // Modal State: Add Register to Outlet
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [registerForm, setRegisterForm] = useState({
    code: '',
    name: '',
  });

  // Modal State: Edit Register
  const [editRegisterModalOpen, setEditRegisterModalOpen] = useState(false);
  const [editingRegister, setEditingRegister] = useState<{
    id: string;
    code: string;
    name: string;
    status: 'ACTIVE' | 'INACTIVE';
  } | null>(null);

  const showNotification = (type: 'success' | 'error', message: string) => {
    showToast(type, message);
  };

  // Load Outlets with Warehouses & Registers
  const loadOutlets = async () => {
    setLoading(true);
    try {
      const res = await api.get<OutletItem[]>('/company/outlets');
      setOutlets(res || []);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat daftar outlet' : 'Failed to load outlets'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOutlets();
  }, []);

  // Filtered outlets based on status and search query
  const filteredOutlets = useMemo(() => {
    return outlets.filter((o) => {
      const currentStatus = o.status || 'ACTIVE';
      const matchesStatus = statusFilter === 'ALL' || currentStatus === statusFilter;
      const matchesSearch =
        !searchQuery.trim() ||
        o.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        o.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (o.address && o.address.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesStatus && matchesSearch;
    });
  }, [outlets, statusFilter, searchQuery]);

  // Status Badge Helper
  const getOutletStatusBadge = (status?: OutletStatusType) => {
    switch (status) {
      case 'RENOVATION':
        return {
          label: locale === 'id' ? '🚧 Renovasi' : '🚧 Renovation',
          style: { background: 'rgba(245, 158, 11, 0.15)', color: '#d97706', border: '1px solid rgba(245, 158, 11, 0.35)', fontWeight: 700, fontSize: '10px' },
        };
      case 'TEMPORARILY_CLOSED':
        return {
          label: locale === 'id' ? '⛔ Tutup Sementara' : '⛔ Temp. Closed',
          style: { background: 'rgba(239, 68, 68, 0.12)', color: '#dc2626', border: '1px solid rgba(239, 68, 68, 0.3)', fontWeight: 700, fontSize: '10px' },
        };
      case 'COMING_SOON':
        return {
          label: locale === 'id' ? '✨ Segera Hadir' : '✨ Coming Soon',
          style: { background: 'rgba(139, 92, 246, 0.15)', color: '#7c3aed', border: '1px solid rgba(139, 92, 246, 0.35)', fontWeight: 700, fontSize: '10px' },
        };
      case 'INACTIVE':
        return {
          label: locale === 'id' ? '📦 Diarsipkan' : '📦 Archived',
          style: { background: 'rgba(107, 114, 128, 0.15)', color: '#6b7280', border: '1px solid rgba(107, 114, 128, 0.3)', fontWeight: 700, fontSize: '10px' },
        };
      case 'ACTIVE':
      default:
        return {
          label: locale === 'id' ? '🟢 Aktif' : '🟢 Active',
          style: { background: 'rgba(16, 185, 129, 0.15)', color: '#059669', border: '1px solid rgba(16, 185, 129, 0.35)', fontWeight: 700, fontSize: '10px' },
        };
    }
  };

  // Open Create Outlet Modal
  const openCreateOutlet = () => {
    setEditingOutletId(null);
    setOutletForm({
      code: `OUT-${Date.now().toString().slice(-4)}`,
      name: '',
      status: 'ACTIVE',
      address: '',
      phone: '',
      email: '',
      logoUrl: '',
      promoMediaUrl: '',
      promoMediaType: 'IMAGE',
      promoBannerText: '',
      timezone: 'Asia/Jakarta',
      allowNegativeStockMode: 'INHERIT',
      allocationPolicy: 'FIFO',
      isDefault: false,
      isHeadquarters: false,
      socialMediaList: [],
    });
    setFormError(null);
    setOutletModalOpen(true);
  };

  // Open Edit Outlet Modal
  const openEditOutlet = (outlet: OutletItem) => {
    setEditingOutletId(outlet.id);
    setOutletForm({
      code: outlet.code,
      name: outlet.name,
      status: (outlet.status as OutletStatusType) || 'ACTIVE',
      address: outlet.address || '',
      phone: outlet.phone || '',
      email: outlet.email || '',
      logoUrl: outlet.logoUrl || '',
      promoMediaUrl: (outlet as any).promoMediaUrl || '',
      promoMediaType: (outlet as any).promoMediaType || 'IMAGE',
      promoBannerText: (outlet as any).promoBannerText || '',
      timezone: outlet.timezone || 'Asia/Jakarta',
      allowNegativeStockMode: (outlet as any).allowNegativeStockMode || 'INHERIT',
      allocationPolicy: outlet.allocationPolicy || 'FIFO',
      isDefault: !!outlet.isDefault,
      isHeadquarters: !!(outlet as any).isHeadquarters,
      socialMediaList: parseSocialMediaList((outlet as any).socialMedia),
    });
    setFormError(null);
    setOutletModalOpen(true);
  };

  // Save Outlet
  const handleSaveOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outletForm.name || !outletForm.code) {
      setFormError(locale === 'id' ? 'Kode dan Nama Outlet wajib diisi' : 'Outlet code and name are required');
      return;
    }

    if (editingOutletId && outletForm.status !== 'ACTIVE') {
      try {
        const activeSessions = await api.get<any[]>(`/pos/sessions/active?outletId=${editingOutletId}`);
        const list = Array.isArray(activeSessions) ? activeSessions : (activeSessions as any)?.data || [];
        if (list.length > 0) {
          const errMsg = locale === 'id'
            ? `Tidak dapat mengubah status outlet ke non-aktif karena masih terdapat ${list.length} sesi kasir aktif. Tutup semua sesi kasir terlebih dahulu di menu Kasir POS.`
            : `Cannot set outlet to non-active because there are still ${list.length} active POS cashier sessions. Close all cashier sessions first.`;
          setFormError(errMsg);
          showNotification('error', errMsg);
          return;
        }
      } catch {
        // Fallback to backend validation
      }
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const payload = {
        ...outletForm,
        socialMedia:
          outletForm.socialMediaList.filter((s) => s.value.trim()).length > 0
            ? JSON.stringify(outletForm.socialMediaList.filter((s) => s.value.trim()))
            : null,
      };

      if (editingOutletId) {
        await api.put(`/company/outlets/${editingOutletId}`, payload);
        showNotification('success', locale === 'id' ? 'Data outlet berhasil diperbarui' : 'Outlet data updated successfully');
      } else {
        await api.post('/company/outlets', payload);
        showNotification('success', locale === 'id' ? 'Outlet baru berhasil ditambahkan' : 'New outlet added successfully');
      }
      setOutletModalOpen(false);
      loadOutlets();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan outlet' : 'Failed to save outlet'));
    } finally {
      setIsSaving(false);
    }
  };

  // Save New Warehouse
  const handleSaveWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetOutletId || !warehouseForm.code || !warehouseForm.name) return;

    try {
      await api.post('/company/warehouses', {
        outletId: targetOutletId,
        code: warehouseForm.code,
        name: warehouseForm.name,
        isDefault: warehouseForm.isDefault,
        isSalesWarehouse: warehouseForm.isSalesWarehouse,
      });
      showNotification('success', locale === 'id' ? 'Gudang baru berhasil ditambahkan' : 'New warehouse added successfully');
      setWarehouseModalOpen(false);
      loadOutlets();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menambahkan gudang' : 'Failed to add warehouse'));
    }
  };

  // Open Edit Warehouse
  const openEditWarehouse = (w: WarehouseItem) => {
    setEditingWarehouse({
      id: w.id,
      code: w.code,
      name: w.name,
      isDefault: !!w.isDefault,
      isSalesWarehouse: w.isSalesWarehouse !== false,
      status: (w.status as any) === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    });
    setEditWarehouseModalOpen(true);
  };

  // Update Existing Warehouse (With Archiving Stock Guard)
  const handleUpdateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWarehouse) return;

    // Guard: Prevent archiving warehouse if stock > 0
    if (editingWarehouse.status === 'INACTIVE') {
      try {
        const stockData = await api.get<any[]>(`/inventory/stock?warehouseId=${editingWarehouse.id}`);
        const totalStock = Array.isArray(stockData)
          ? stockData.reduce((sum: number, item: any) => sum + Number(item.qtyOnHand || item.quantityOnHand || 0), 0)
          : 0;
        if (totalStock > 0) {
          showNotification(
            'error',
            locale === 'id'
              ? `Gudang "${editingWarehouse.name}" tidak dapat diarsipkan karena masih memiliki total stok tersimpan ${totalStock} unit. Harap kosongkan atau transfer stok terlebih dahulu.`
              : `Warehouse "${editingWarehouse.name}" cannot be archived because it still contains ${totalStock} units of inventory stock.`
          );
          return;
        }
      } catch (checkErr: any) {
        // Proceed and let backend API validate
      }
    }

    try {
      await api.put(`/company/warehouses/${editingWarehouse.id}`, {
        name: editingWarehouse.name,
        isDefault: editingWarehouse.isDefault,
        isSalesWarehouse: editingWarehouse.isSalesWarehouse,
        status: editingWarehouse.status,
      });
      showNotification('success', locale === 'id' ? 'Gudang berhasil diperbarui' : 'Warehouse updated successfully');
      setEditWarehouseModalOpen(false);
      setEditingWarehouse(null);
      loadOutlets();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memperbarui gudang' : 'Failed to update warehouse'));
    }
  };

  // Toggle Warehouse Status (Archive / Unarchive With Stock Guard)
  const handleToggleWarehouseStatus = async (w: WarehouseItem) => {
    const nextStatus = w.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE';
    const actionLabel = nextStatus === 'ACTIVE'
      ? (locale === 'id' ? 'mengaktifkan kembali' : 'activate')
      : (locale === 'id' ? 'mengarsipkan / menonaktifkan' : 'archive');

    // Guard: Prevent archiving warehouse if stock > 0
    if (nextStatus === 'INACTIVE') {
      try {
        const stockData = await api.get<any[]>(`/inventory/stock?warehouseId=${w.id}`);
        const totalStock = Array.isArray(stockData)
          ? stockData.reduce((sum: number, item: any) => sum + Number(item.qtyOnHand || item.quantityOnHand || 0), 0)
          : 0;
        if (totalStock > 0) {
          showNotification(
            'error',
            locale === 'id'
              ? `Gudang "${w.name}" tidak dapat diarsipkan karena masih memiliki total stok tersimpan ${totalStock} unit. Harap kosongkan atau transfer stok terlebih dahulu.`
              : `Warehouse "${w.name}" cannot be archived because it still contains ${totalStock} units of inventory stock.`
          );
          return;
        }
      } catch (checkErr: any) {
        // Proceed and let backend enforce
      }
    }

    setStatusConfirmState({
      isOpen: true,
      title: nextStatus === 'ACTIVE'
        ? (locale === 'id' ? 'Aktifkan Gudang' : 'Activate Warehouse')
        : (locale === 'id' ? 'Arsipkan Gudang' : 'Archive Warehouse'),
      message: locale === 'id'
        ? `Apakah Anda yakin ingin ${actionLabel} gudang "${w.name}"?`
        : `Are you sure you want to ${actionLabel} warehouse "${w.name}"?`,
      confirmLabel: nextStatus === 'ACTIVE'
        ? (locale === 'id' ? 'Ya, Aktifkan' : 'Yes, Activate')
        : (locale === 'id' ? 'Ya, Arsipkan' : 'Yes, Archive'),
      variant: nextStatus === 'ACTIVE' ? 'primary' : 'warning',
      onConfirm: async () => {
        setIsUpdatingStatus(true);
        try {
          await api.put(`/company/warehouses/${w.id}`, {
            status: nextStatus,
          });
          showNotification(
            'success',
            locale === 'id'
              ? `Gudang berhasil ${nextStatus === 'ACTIVE' ? 'diaktifkan' : 'diarsipkan'}`
              : `Warehouse successfully ${nextStatus === 'ACTIVE' ? 'activated' : 'archived'}`
          );
          setStatusConfirmState((prev) => ({ ...prev, isOpen: false }));
          loadOutlets();
        } catch (err: any) {
          showNotification('error', err.message || (locale === 'id' ? 'Gagal mengubah status gudang' : 'Failed to update warehouse status'));
        } finally {
          setIsUpdatingStatus(false);
        }
      },
    });
  };

  // Save New Register
  const handleSaveRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetOutletId || !registerForm.code || !registerForm.name) return;

    try {
      await api.post('/company/registers', {
        outletId: targetOutletId,
        code: registerForm.code,
        name: registerForm.name,
      });
      showNotification('success', locale === 'id' ? 'Register kasir baru berhasil ditambahkan' : 'New POS register added successfully');
      setRegisterModalOpen(false);
      loadOutlets();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menambahkan register' : 'Failed to add register'));
    }
  };

  // Open Edit Register
  const openEditRegister = (r: RegisterItem) => {
    setEditingRegister({
      id: r.id,
      code: r.code,
      name: r.name,
      status: (r.status as any) === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    });
    setEditRegisterModalOpen(true);
  };

  // Update Existing Register (With Active Session Guard)
  const handleUpdateRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRegister) return;

    // Guard: Prevent archiving register if active POS session exists
    if (editingRegister.status === 'INACTIVE') {
      try {
        const sessionsData = await api.get<any[]>(`/pos/sessions?registerId=${editingRegister.id}`);
        const openSessions = Array.isArray(sessionsData)
          ? sessionsData.filter((s: any) => s.status === 'OPEN' || s.status === 'ACTIVE')
          : [];
        if (openSessions.length > 0) {
          showNotification(
            'error',
            locale === 'id'
              ? `Register "${editingRegister.name}" tidak dapat diarsipkan/dinonaktifkan karena sedang memiliki sesi kasir aktif (${openSessions[0].sessionNumber || 'OPEN'}). Harap tutup sesi kasir (Close Shift) terlebih dahulu.`
              : `Register "${editingRegister.name}" cannot be archived because it currently has an active cashier session (${openSessions[0].sessionNumber || 'OPEN'}). Please close the session first.`
          );
          return;
        }
      } catch (checkErr: any) {
        // Proceed and let API enforce
      }
    }

    try {
      await api.put(`/company/registers/${editingRegister.id}`, {
        name: editingRegister.name,
        status: editingRegister.status,
      });
      showNotification('success', locale === 'id' ? 'Register kasir berhasil diperbarui' : 'POS register updated successfully');
      setEditRegisterModalOpen(false);
      setEditingRegister(null);
      loadOutlets();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memperbarui register kasir' : 'Failed to update register'));
    }
  };

  // Toggle Register Status (Activate / Deactivate With Active Session Guard)
  const handleToggleRegisterStatus = async (r: RegisterItem) => {
    const nextStatus = r.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE';
    const actionLabel = nextStatus === 'ACTIVE'
      ? (locale === 'id' ? 'mengaktifkan kembali' : 'activate')
      : (locale === 'id' ? 'mengarsipkan / menonaktifkan' : 'archive');

    // Guard: Prevent archiving register if active POS session exists
    if (nextStatus === 'INACTIVE') {
      try {
        const sessionsData = await api.get<any[]>(`/pos/sessions?registerId=${r.id}`);
        const openSessions = Array.isArray(sessionsData)
          ? sessionsData.filter((s: any) => s.status === 'OPEN' || s.status === 'ACTIVE')
          : [];
        if (openSessions.length > 0) {
          showNotification(
            'error',
            locale === 'id'
              ? `Register "${r.name}" tidak dapat diarsipkan/dinonaktifkan karena sedang memiliki sesi kasir aktif (${openSessions[0].sessionNumber || 'OPEN'}). Harap tutup sesi kasir (Close Shift) terlebih dahulu.`
              : `Register "${r.name}" cannot be archived because it currently has an active cashier session (${openSessions[0].sessionNumber || 'OPEN'}). Please close the session first.`
          );
          return;
        }
      } catch (checkErr: any) {
        // Proceed and let backend enforce
      }
    }

    setStatusConfirmState({
      isOpen: true,
      title: nextStatus === 'ACTIVE'
        ? (locale === 'id' ? 'Aktifkan Register Kasir' : 'Activate Register')
        : (locale === 'id' ? 'Arsipkan Register Kasir' : 'Archive Register'),
      message: locale === 'id'
        ? `Apakah Anda yakin ingin ${actionLabel} register "${r.name}"?`
        : `Are you sure you want to ${actionLabel} register "${r.name}"?`,
      confirmLabel: nextStatus === 'ACTIVE'
        ? (locale === 'id' ? 'Ya, Aktifkan' : 'Yes, Activate')
        : (locale === 'id' ? 'Ya, Arsipkan' : 'Yes, Archive'),
      variant: nextStatus === 'ACTIVE' ? 'primary' : 'warning',
      onConfirm: async () => {
        setIsUpdatingStatus(true);
        try {
          await api.put(`/company/registers/${r.id}`, {
            status: nextStatus,
          });
          showNotification(
            'success',
            locale === 'id'
              ? `Register berhasil ${nextStatus === 'ACTIVE' ? 'diaktifkan' : 'dinonaktifkan'}`
              : `Register successfully ${nextStatus === 'ACTIVE' ? 'activated' : 'archived'}`
          );
          setStatusConfirmState((prev) => ({ ...prev, isOpen: false }));
          loadOutlets();
        } catch (err: any) {
          showNotification('error', err.message || (locale === 'id' ? 'Gagal mengubah status register' : 'Failed to update register status'));
        } finally {
          setIsUpdatingStatus(false);
        }
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>{t('outlet.title')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t('outlet.subtitle')}</p>
        </div>

        <div className="page-header-actions">
          <button type="button" onClick={openCreateOutlet} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{t('outlet.create')}</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card" style={{ padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginRight: '4px' }}>
            {locale === 'id' ? 'Filter Status Outlet:' : 'Filter Status:'}
          </span>
          {(
            [
              { key: 'ALL', label: locale === 'id' ? 'Semua Outlet' : 'All Outlets' },
              { key: 'ACTIVE', label: locale === 'id' ? '🟢 Aktif' : '🟢 Active' },
              { key: 'RENOVATION', label: locale === 'id' ? '🚧 Renovasi' : '🚧 Renovation' },
              { key: 'TEMPORARILY_CLOSED', label: locale === 'id' ? '⛔ Tutup Sementara' : '⛔ Temp. Closed' },
              { key: 'COMING_SOON', label: locale === 'id' ? '✨ Segera Hadir' : '✨ Coming Soon' },
              { key: 'INACTIVE', label: locale === 'id' ? '📦 Diarsipkan' : '📦 Archived' },
            ] as const
          ).map((filter) => {
            const isSelected = statusFilter === filter.key;
            return (
              <button
                key={filter.key}
                type="button"
                onClick={() => setStatusFilter(filter.key)}
                className={`btn btn-xs ${isSelected ? 'btn-primary' : 'btn-ghost'}`}
                style={{
                  fontSize: '11px',
                  padding: '4px 10px',
                  borderRadius: 'var(--radius-sm)',
                  fontWeight: isSelected ? 700 : 500,
                }}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        <div style={{ minWidth: '220px', flex: '1 1 240px', maxWidth: '360px' }}>
          <input
            type="text"
            className="form-input form-input-sm"
            placeholder={locale === 'id' ? '🔍 Cari nama, kode, alamat outlet...' : '🔍 Search outlet name, code, address...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Outlets Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
          {t('common.loading')}
        </div>
      ) : filteredOutlets.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
          {outlets.length === 0
            ? (locale === 'id' ? "Belum ada outlet terdaftar. Klik 'Tambah Outlet' untuk memulai." : "No registered outlets found. Click 'Add Outlet' to get started.")
            : (locale === 'id' ? 'Tidak ada outlet yang cocok dengan kriteria pencarian/filter.' : 'No outlets matching the selected filter/search.')}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))', gap: '20px' }}>
          {filteredOutlets.map((o) => {
            const statusBadge = getOutletStatusBadge(o.status);
            const isInactiveOutlet = o.status === 'INACTIVE';
            return (
              <div
                key={o.id}
                className="card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  overflow: 'hidden',
                  minWidth: 0,
                  opacity: isInactiveOutlet ? 0.75 : 1,
                  border: isInactiveOutlet ? '1px dashed var(--border-subtle)' : '1px solid var(--border-base)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  {/* Outlet Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px', gap: '10px' }}>
                    <div style={{ display: 'flex', gap: '14px', alignItems: 'center', minWidth: 0, flex: 1 }}>
                      {o.logoUrl ? (
                        <img
                          src={o.logoUrl}
                          alt={o.name}
                          style={{ width: '48px', height: '48px', borderRadius: 'var(--radius-md)', objectFit: 'contain', border: '1px solid var(--border-subtle)', flexShrink: 0, background: 'var(--bg-subtle)' }}
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = '/logo-rjpos.png';
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '48px',
                            height: '48px',
                            borderRadius: 'var(--radius-md)',
                            background: 'var(--bg-subtle)',
                            display: 'grid',
                            placeItems: 'center',
                            fontSize: '22px',
                            flexShrink: 0,
                          }}
                        >
                          🏬
                        </div>
                      )}

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '15px', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={o.name}>
                            {o.name}
                          </strong>
                          {o.isDefault && (
                            <span className="badge badge-warning" style={{ fontSize: '9px', padding: '1px 5px' }}>
                              ⭐ {locale === 'id' ? 'Default' : 'Default'}
                            </span>
                          )}
                          {o.isHeadquarters && (
                            <span className="badge" style={{ fontSize: '9px', padding: '1px 5px', background: 'rgba(99, 102, 241, 0.15)', color: '#6366f1', border: '1px solid rgba(99, 102, 241, 0.3)', fontWeight: 700 }}>
                              🏢 HQ
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '4px', flexWrap: 'wrap' }}>
                          <span className="badge badge-primary" style={{ fontSize: '10px' }}>{o.code}</span>
                          <span className="badge" style={statusBadge.style}>
                            {statusBadge.label}
                          </span>
                          <span className="badge" style={{ backgroundColor: 'rgba(37, 141, 203, 0.1)', color: 'var(--brand-ocean)', fontSize: '10px', fontWeight: 700 }}>
                            🔄 {o.allocationPolicy || 'FIFO'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openEditOutlet(o)}
                      className="btn btn-ghost btn-sm"
                      style={{ flexShrink: 0 }}
                    >
                      ✏️ {t('common.edit')}
                    </button>
                  </div>

                  {/* Outlet Contact Details */}
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px', lineHeight: 1.6, overflow: 'hidden' }}>
                    {o.address && <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={o.address}>📍 {o.address}</div>}
                    {o.phone && <div>📞 {o.phone}</div>}
                    {o.email && <div>✉️ {o.email}</div>}

                    {/* Social Media Badges */}
                    {(() => {
                      const smList = parseSocialMediaList((o as any).socialMedia);
                      if (smList.length === 0) return null;
                      return (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                          {smList.map((sm, smIdx) => {
                            const icon =
                              sm.platform === 'INSTAGRAM' ? '📸' :
                              sm.platform === 'TIKTOK' ? '🎵' :
                              sm.platform === 'WHATSAPP' ? '💬' :
                              sm.platform === 'FACEBOOK' ? '👥' :
                              sm.platform === 'WEBSITE' ? '🌐' :
                              sm.platform === 'YOUTUBE' ? '🎥' :
                              sm.platform === 'TWITTER' ? '🐦' : '🔗';
                            return (
                              <span
                                key={smIdx}
                                className="badge"
                                style={{
                                  fontSize: '10px',
                                  padding: '1px 6px',
                                  background: 'rgba(56, 189, 248, 0.12)',
                                  color: 'var(--brand-ocean)',
                                  border: '1px solid rgba(56, 189, 248, 0.25)',
                                }}
                              >
                                {icon} {sm.value}
                              </span>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Storage Warehouses Section */}
                  <div style={{ marginTop: '14px', borderTop: '1px solid var(--border-subtle)', paddingTop: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                        📦 {t('outlet.warehouses')} ({o.warehouses?.length || 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetOutletId(o.id);
                          setWarehouseForm({ code: `WH-${Date.now().toString().slice(-4)}`, name: '', isDefault: false, isSalesWarehouse: true });
                          setWarehouseModalOpen(true);
                        }}
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 8px', fontSize: '11px' }}
                      >
                        {locale === 'id' ? '+ Tambah Gudang' : '+ Add Warehouse'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
                      {o.warehouses && o.warehouses.length > 0 ? (
                        o.warehouses.map((w) => {
                          const isInactive = w.status === 'INACTIVE';
                          return (
                            <div
                              key={w.id}
                              style={{
                                padding: '8px 10px',
                                borderRadius: 'var(--radius-sm)',
                                background: isInactive ? 'var(--bg-canvas)' : 'var(--bg-subtle)',
                                border: `1px solid ${isInactive ? 'var(--border-subtle)' : 'var(--border-base)'}`,
                                opacity: isInactive ? 0.65 : 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                minWidth: 0,
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  <span style={{ fontWeight: 600, fontSize: '12px', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={w.name}>
                                    {w.name}
                                  </span>
                                  <span className="badge" style={{ fontSize: '9px', padding: '1px 5px', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)' }}>
                                    {w.code}
                                  </span>
                                  {w.isDefault && (
                                    <span className="badge badge-warning" style={{ fontSize: '9px', padding: '1px 5px' }}>
                                      {locale === 'id' ? '⭐ Utama' : '⭐ Primary'}
                                    </span>
                                  )}
                                  {w.isSalesWarehouse ? (
                                    <span className="badge" style={{ fontSize: '9px', padding: '1px 5px', background: 'rgba(37, 141, 203, 0.12)', color: 'var(--brand-ocean)', border: '1px solid rgba(37, 141, 203, 0.3)' }} title={locale === 'id' ? 'Bisa dipilih di Kasir POS' : 'Selectable in POS cashier'}>
                                      ✓ POS Sales
                                    </span>
                                  ) : (
                                    <span className="badge" style={{ fontSize: '9px', padding: '1px 5px', background: 'var(--bg-canvas)', color: 'var(--text-subtle)' }} title={locale === 'id' ? 'Gudang penyimpanan / transit' : 'Storage warehouse'}>
                                      📦 {locale === 'id' ? 'Simpan' : 'Storage'}
                                    </span>
                                  )}
                                  {isInactive && (
                                    <span className="badge badge-danger" style={{ fontSize: '9px', padding: '1px 5px' }}>
                                      {locale === 'id' ? 'Diarsipkan' : 'Archived'}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  onClick={() => openEditWarehouse(w)}
                                  className="btn btn-ghost btn-xs"
                                  style={{ padding: '2px 6px', fontSize: '11px', height: '24px' }}
                                  title={locale === 'id' ? 'Edit Gudang' : 'Edit Warehouse'}
                                >
                                  ✏️
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleWarehouseStatus(w)}
                                  className="btn btn-ghost btn-xs"
                                  style={{ padding: '2px 6px', fontSize: '11px', height: '24px', color: isInactive ? 'var(--color-success)' : 'var(--color-danger)' }}
                                  title={isInactive ? (locale === 'id' ? 'Aktifkan Kembali Gudang' : 'Activate Warehouse') : (locale === 'id' ? 'Arsipkan Gudang (Hanya jika stok kosong)' : 'Archive Warehouse (Only if stock empty)')}
                                >
                                  {isInactive ? '🟢' : '📦'}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{locale === 'id' ? 'Belum ada gudang terhubung' : 'No warehouses linked'}</span>
                      )}
                    </div>
                  </div>

                  {/* POS Registers Section */}
                  <div style={{ marginTop: '12px', borderTop: '1px solid var(--border-subtle)', paddingTop: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                        💻 {t('outlet.registers')} ({o.registers?.length || 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetOutletId(o.id);
                          setRegisterForm({ code: `REG-${Date.now().toString().slice(-4)}`, name: '' });
                          setRegisterModalOpen(true);
                        }}
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 8px', fontSize: '11px' }}
                      >
                        {locale === 'id' ? '+ Tambah Register' : '+ Add Register'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
                      {o.registers && o.registers.length > 0 ? (
                        o.registers.map((r) => {
                          const isInactive = r.status === 'INACTIVE';
                          return (
                            <div
                              key={r.id}
                              style={{
                                padding: '8px 10px',
                                borderRadius: 'var(--radius-sm)',
                                background: isInactive ? 'var(--bg-canvas)' : 'var(--bg-subtle)',
                                border: `1px solid ${isInactive ? 'var(--border-subtle)' : 'var(--border-base)'}`,
                                opacity: isInactive ? 0.65 : 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                minWidth: 0,
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  <span style={{ fontWeight: 600, fontSize: '12px', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.name}>
                                    {r.name}
                                  </span>
                                  <span className="badge" style={{ fontSize: '9px', padding: '1px 5px', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)' }}>
                                    {r.code}
                                  </span>
                                  {isInactive ? (
                                    <span className="badge badge-danger" style={{ fontSize: '9px', padding: '1px 5px' }}>
                                      {locale === 'id' ? 'Nonaktif' : 'Inactive'}
                                    </span>
                                  ) : (
                                    <span className="badge badge-success" style={{ fontSize: '9px', padding: '1px 5px' }}>
                                      {locale === 'id' ? 'Aktif' : 'Active'}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  onClick={() => openEditRegister(r)}
                                  className="btn btn-ghost btn-xs"
                                  style={{ padding: '2px 6px', fontSize: '11px', height: '24px' }}
                                  title={locale === 'id' ? 'Edit Register' : 'Edit Register'}
                                >
                                  ✏️
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleRegisterStatus(r)}
                                  className="btn btn-ghost btn-xs"
                                  style={{ padding: '2px 6px', fontSize: '11px', height: '24px', color: isInactive ? 'var(--color-success)' : 'var(--color-danger)' }}
                                  title={isInactive ? (locale === 'id' ? 'Aktifkan Register' : 'Activate Register') : (locale === 'id' ? 'Nonaktifkan / Arsipkan (Hanya jika tidak ada sesi aktif)' : 'Archive Register (Only if no active sessions)')}
                                >
                                  {isInactive ? '🟢' : '🔒'}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{locale === 'id' ? 'Belum ada register kasir' : 'No registers linked'}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Outlet */}
      <ModalPortal isOpen={outletModalOpen} onClose={() => setOutletModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '580px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>
              {editingOutletId ? (locale === 'id' ? 'Ubah Data Outlet' : 'Edit Outlet') : t('outlet.create')}
            </h2>
            <button type="button" onClick={() => setOutletModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          {formError && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-danger-bg)',
                border: '1px solid var(--color-danger)',
                color: 'var(--color-danger)',
                fontSize: '13px',
                marginBottom: '16px',
              }}
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSaveOutlet}>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">{t('outlet.code')} *</label>
                <input
                  type="text"
                  className="form-input"
                  value={outletForm.code}
                  onChange={(e) => setOutletForm((prev) => ({ ...prev, code: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">{t('outlet.name')} *</label>
                <input
                  type="text"
                  className="form-input"
                  value={outletForm.name}
                  onChange={(e) => setOutletForm((prev) => ({ ...prev, name: e.target.value }))}
                  required
                />
              </div>
            </div>

            {/* Status Operasional Outlet */}
            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>
                {t('outlet.status')} *
              </label>
              <select
                className="form-select"
                value={outletForm.status}
                onChange={(e) => setOutletForm((prev) => ({ ...prev, status: e.target.value as OutletStatusType }))}
              >
                <option value="ACTIVE">{t('outlet.statusActive')}</option>
                <option value="RENOVATION">{t('outlet.statusRenovation')}</option>
                <option value="TEMPORARILY_CLOSED">{t('outlet.statusTemporarilyClosed')}</option>
                <option value="COMING_SOON">{t('outlet.statusComingSoon')}</option>
                <option value="INACTIVE">{t('outlet.statusInactive')}</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">{t('outlet.address')}</label>
              <textarea
                className="form-textarea"
                rows={2}
                value={outletForm.address}
                onChange={(e) => setOutletForm((prev) => ({ ...prev, address: e.target.value }))}
              />
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">{t('outlet.phone')}</label>
                <input
                  type="text"
                  className="form-input"
                  value={outletForm.phone}
                  onChange={(e) => setOutletForm((prev) => ({ ...prev, phone: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Email Outlet' : 'Outlet Email'}</label>
                <input
                  type="email"
                  className="form-input"
                  value={outletForm.email}
                  onChange={(e) => setOutletForm((prev) => ({ ...prev, email: e.target.value }))}
                />
              </div>
            </div>

            {/* Dynamic Social Media Section */}
            <div style={{ padding: '14px', borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--brand-ocean)', display: 'block' }}>
                    🌐 {locale === 'id' ? 'Akun Media Sosial & Kontak Publik' : 'Social Media & Public Links'}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Ditampilkan pada Layar Pelanggan (Customer Display) & Struk Kasir' : 'Displayed on Customer Display & POS Receipts'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setOutletForm((prev) => ({
                      ...prev,
                      socialMediaList: [...prev.socialMediaList, { platform: 'INSTAGRAM', value: '' }],
                    }))
                  }
                  className="btn btn-secondary btn-xs"
                  style={{ fontSize: '11px', padding: '3px 8px', fontWeight: 700 }}
                >
                  + {locale === 'id' ? 'Tambah Medsos' : 'Add Social'}
                </button>
              </div>

              {outletForm.socialMediaList.length === 0 ? (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic', padding: '6px 0' }}>
                  {locale === 'id' ? 'Belum ada media sosial ditambahkan. Klik "+ Tambah Medsos" untuk menambahkan akun Instagram, TikTok, WhatsApp, dll.' : 'No social media accounts added. Click "+ Add Social" to add Instagram, TikTok, WhatsApp, etc.'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {outletForm.socialMediaList.map((sm, smIdx) => (
                    <div key={smIdx} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <select
                        className="form-select form-select-sm"
                        style={{ width: '130px', flexShrink: 0, fontSize: '12px' }}
                        value={sm.platform}
                        onChange={(e) => {
                          const nextList = [...outletForm.socialMediaList];
                          nextList[smIdx] = {
                            platform: (e.target.value as SocialPlatform) || 'OTHER',
                            value: sm.value || '',
                          };
                          setOutletForm((prev) => ({ ...prev, socialMediaList: nextList }));
                        }}
                      >
                        <option value="INSTAGRAM">📸 Instagram</option>
                        <option value="TIKTOK">🎵 TikTok</option>
                        <option value="WHATSAPP">💬 WhatsApp</option>
                        <option value="FACEBOOK">👥 Facebook</option>
                        <option value="WEBSITE">🌐 Website</option>
                        <option value="YOUTUBE">🎥 YouTube</option>
                        <option value="TWITTER">🐦 X / Twitter</option>
                        <option value="OTHER">🔗 Lainnya</option>
                      </select>
                      <input
                        type="text"
                        className="form-input form-input-sm"
                        style={{ flex: 1, fontSize: '12px' }}
                        placeholder={
                          sm.platform === 'INSTAGRAM' ? '@nama_akun_instagram' :
                          sm.platform === 'TIKTOK' ? '@nama_akun_tiktok' :
                          sm.platform === 'WHATSAPP' ? '08123456789 / link' :
                          sm.platform === 'WEBSITE' ? 'https://tokokita.com' :
                          sm.platform === 'FACEBOOK' ? 'fb.com/tokokita' : 'Username / URL Akun'
                        }
                        value={sm.value}
                        onChange={(e) => {
                          const nextList = [...outletForm.socialMediaList];
                          nextList[smIdx] = {
                            platform: sm.platform || 'OTHER',
                            value: e.target.value,
                          };
                          setOutletForm((prev) => ({ ...prev, socialMediaList: nextList }));
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setOutletForm((prev) => ({
                            ...prev,
                            socialMediaList: prev.socialMediaList.filter((_, i) => i !== smIdx),
                          }));
                        }}
                        className="btn btn-ghost btn-xs"
                        style={{ color: 'var(--color-danger)', padding: '4px 6px' }}
                        title="Hapus baris medsos"
                      >
                        🗑️
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Logo Upload */}
            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label">{locale === 'id' ? 'Logo Outlet / Toko' : 'Outlet / Store Logo'}</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                {outletForm.logoUrl && (
                  <img
                    src={outletForm.logoUrl}
                    alt="Logo"
                    style={{ width: '48px', height: '48px', objectFit: 'contain', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)' }}
                  />
                )}
                <input
                  type="file"
                  ref={logoFileRef}
                  style={{ display: 'none' }}
                  accept="image/*"
                  onChange={handleLogoFileChange}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => logoFileRef.current?.click()}
                >
                  📁 {locale === 'id' ? 'Unggah Logo' : 'Upload Logo'}
                </button>
                {outletForm.logoUrl && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--color-danger)' }}
                    onClick={() => setOutletForm((prev) => ({ ...prev, logoUrl: '' }))}
                  >
                    {locale === 'id' ? 'Hapus Logo' : 'Remove Logo'}
                  </button>
                )}
              </div>
            </div>

            {/* Media Promosi Layar Pelanggan (Customer Display Promotion) */}
            <div style={{ padding: '14px', borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                  📺 {locale === 'id' ? 'Media Promosi Layar Pelanggan (Customer Display)' : 'Customer Display Promo Media'}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Tampil di Layar 2 POS' : 'Displays on POS 2nd Screen'}</span>
              </div>

              <div className="grid-2" style={{ marginBottom: '10px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>{locale === 'id' ? 'Tipe Media' : 'Media Type'}</label>
                  <select
                    className="form-select form-select-sm"
                    value={outletForm.promoMediaType}
                    onChange={(e) => setOutletForm((prev) => ({ ...prev, promoMediaType: e.target.value as any }))}
                  >
                    <option value="IMAGE">🖼️ {locale === 'id' ? 'Gambar / Banner Poster' : 'Image / Promo Banner'}</option>
                    <option value="VIDEO">🎥 {locale === 'id' ? 'Video Promosi (MP4 / WebM / Link)' : 'Promo Video (MP4 / WebM / Link)'}</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>{locale === 'id' ? 'Unggah File Media' : 'Upload Media File'}</label>
                  <input
                    type="file"
                    ref={promoMediaFileRef}
                    style={{ display: 'none' }}
                    accept={outletForm.promoMediaType === 'VIDEO' ? 'video/*' : 'image/*'}
                    onChange={handlePromoMediaFileChange}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%', height: '36px' }}
                    onClick={() => promoMediaFileRef.current?.click()}
                  >
                    📁 {locale === 'id' ? `Pilih File ${outletForm.promoMediaType === 'VIDEO' ? 'Video' : 'Gambar'}` : `Choose ${outletForm.promoMediaType === 'VIDEO' ? 'Video' : 'Image'} File`}
                  </button>
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: '10px' }}>
                <label className="form-label" style={{ fontSize: '12px' }}>{locale === 'id' ? 'Atau Masukkan URL Media Promosi' : 'Or Enter Promo Media URL'}</label>
                <input
                  type="text"
                  className="form-input form-input-sm"
                  placeholder={locale === 'id' ? 'https://example.com/banner-promo.jpg atau video.mp4' : 'https://example.com/banner-promo.jpg or video.mp4'}
                  value={outletForm.promoMediaUrl}
                  onChange={(e) => setOutletForm((prev) => ({ ...prev, promoMediaUrl: e.target.value }))}
                />
              </div>

              {outletForm.promoMediaUrl && (
                <div style={{ marginBottom: '10px', padding: '8px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>{locale === 'id' ? 'Pratinjau Media Promosi:' : 'Promo Media Preview:'}</span>
                  {outletForm.promoMediaType === 'VIDEO' ? (
                    <video
                      src={outletForm.promoMediaUrl}
                      controls
                      autoPlay
                      muted
                      loop
                      style={{ maxHeight: '140px', maxWidth: '100%', borderRadius: '4px', margin: 'auto' }}
                    />
                  ) : (
                    <img
                      src={outletForm.promoMediaUrl}
                      alt="Promo Preview"
                      style={{ maxHeight: '140px', maxWidth: '100%', objectFit: 'contain', borderRadius: '4px', margin: 'auto' }}
                    />
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ color: 'var(--color-danger)', marginTop: '6px' }}
                    onClick={() => setOutletForm((prev) => ({ ...prev, promoMediaUrl: '' }))}
                  >
                    {locale === 'id' ? 'Hapus Media Promosi' : 'Remove Promo Media'}
                  </button>
                </div>
              )}

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '12px' }}>{locale === 'id' ? 'Teks Running Banner / Slogan Promo' : 'Running Banner Text / Slogan'}</label>
                <input
                  type="text"
                  className="form-input form-input-sm"
                  placeholder={locale === 'id' ? 'Contoh: ✨ Diskon 20% khusus member baru hari ini! ✨' : 'Example: ✨ Special 20% discount for new members today! ✨'}
                  value={outletForm.promoBannerText}
                  onChange={(e) => setOutletForm((prev) => ({ ...prev, promoBannerText: e.target.value }))}
                />
              </div>
            </div>

            {/* Negative Stock Mode */}
            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>
                {locale === 'id' ? 'Kebijakan Stok Minus Outlet' : 'Outlet Negative Stock Policy'}
              </label>
              <select
                className="form-select"
                value={outletForm.allowNegativeStockMode}
                onChange={(e) => setOutletForm((prev) => ({ ...prev, allowNegativeStockMode: e.target.value as any }))}
              >
                <option value="INHERIT">{locale === 'id' ? 'Ikuti Kebijakan Global Perusahaan' : 'Inherit Global Company Policy'}</option>
                <option value="ALLOW">{locale === 'id' ? 'Izinkan Transaksi POS Saat Stok Minus' : 'Allow POS Transactions on Negative Stock'}</option>
                <option value="BLOCK">{locale === 'id' ? 'Blokir Transaksi POS Jika Stok Tidak Cukup' : 'Block POS Transactions on Insufficient Stock'}</option>
              </select>
            </div>

            {/* Default Stock Allocation Policy */}
            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>
                {locale === 'id' ? 'Kebijakan Alokasi Stok Outlet' : 'Default Stock Allocation Policy'}
              </label>
              <select
                className="form-select"
                value={outletForm.allocationPolicy}
                onChange={(e) => setOutletForm((prev) => ({ ...prev, allocationPolicy: e.target.value as any }))}
              >
                <option value="FIFO">FIFO (First In First Out)</option>
                <option value="FEFO">FEFO (First Expired First Out)</option>
                <option value="LIFO">LIFO (Last In First Out)</option>
              </select>
            </div>

            {/* Checkboxes */}
            <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={outletForm.isDefault}
                  onChange={(e) => setOutletForm((prev) => ({ ...prev, isDefault: e.target.checked }))}
                />
                <span style={{ fontSize: '13px' }}>{locale === 'id' ? 'Jadikan Outlet Default' : 'Set as Default Outlet'}</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={outletForm.isHeadquarters}
                  onChange={(e) => setOutletForm((prev) => ({ ...prev, isHeadquarters: e.target.checked }))}
                />
                <span style={{ fontSize: '13px' }}>{locale === 'id' ? 'Kantor Pusat / Headquarters (HQ)' : 'Headquarters / Main Office (HQ)'}</span>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px' }}>
              <button
                type="button"
                onClick={() => setOutletModalOpen(false)}
                className="btn btn-secondary"
                disabled={isSaving}
              >
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSaving}>
                {isSaving ? t('common.loading') : t('common.save')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Add Warehouse */}
      <ModalPortal isOpen={warehouseModalOpen} onClose={() => setWarehouseModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '440px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? 'Tambah Gudang Penyimpanan' : 'Add Storage Warehouse'}</h2>
            <button type="button" onClick={() => setWarehouseModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          <form onSubmit={handleSaveWarehouse}>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Kode Gudang *' : 'Warehouse Code *'}</label>
              <input
                type="text"
                className="form-input"
                value={warehouseForm.code}
                onChange={(e) => setWarehouseForm((prev) => ({ ...prev, code: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Nama Gudang *' : 'Warehouse Name *'}</label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Gudang Utama / Gudang Depan' : 'Main Warehouse / Front Storage'}
                value={warehouseForm.name}
                onChange={(e) => setWarehouseForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={warehouseForm.isDefault}
                  onChange={(e) => setWarehouseForm((prev) => ({ ...prev, isDefault: e.target.checked }))}
                />
                <span style={{ fontSize: '13px' }}>{locale === 'id' ? 'Jadikan Gudang Utama Default Outlet' : 'Set as Default Primary Warehouse for Outlet'}</span>
              </label>
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={warehouseForm.isSalesWarehouse}
                  onChange={(e) => setWarehouseForm((prev) => ({ ...prev, isSalesWarehouse: e.target.checked }))}
                />
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--brand-ocean)' }}>
                  ✓ {locale === 'id' ? 'Gudang Penjualan / Sales (Dipakai untuk cek & potong stok kasir POS)' : 'Sales Warehouse (Used for POS cashier stock checks & deductions)'}
                </span>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setWarehouseModalOpen(false)} className="btn btn-secondary">
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary">
                {t('common.save')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Add Register */}
      <ModalPortal isOpen={registerModalOpen} onClose={() => setRegisterModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '440px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? 'Tambah Register Kasir POS' : 'Add POS Cashier Register'}</h2>
            <button type="button" onClick={() => setRegisterModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          <form onSubmit={handleSaveRegister}>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Kode Register POS *' : 'POS Register Code *'}</label>
              <input
                type="text"
                className="form-input"
                value={registerForm.code}
                onChange={(e) => setRegisterForm((prev) => ({ ...prev, code: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Nama Register *' : 'Register Name *'}</label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Register 01 / Kasir Depan' : 'Register 01 / Front Register'}
                value={registerForm.name}
                onChange={(e) => setRegisterForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setRegisterModalOpen(false)} className="btn btn-secondary">
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary">
                {t('common.save')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Edit Warehouse */}
      {editWarehouseModalOpen && editingWarehouse && (
        <ModalPortal isOpen={editWarehouseModalOpen} onClose={() => setEditWarehouseModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '440px', margin: 'auto' }}>
            <div className="card-header">
              <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? 'Ubah Data Gudang' : 'Edit Warehouse Details'}</h2>
              <button type="button" onClick={() => setEditWarehouseModalOpen(false)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <form onSubmit={handleUpdateWarehouse}>
              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Kode Gudang' : 'Warehouse Code'}</label>
                <input
                  type="text"
                  className="form-input"
                  value={editingWarehouse.code}
                  disabled
                  style={{ opacity: 0.7, background: 'var(--bg-canvas)' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Nama Gudang *' : 'Warehouse Name *'}</label>
                <input
                  type="text"
                  className="form-input"
                  value={editingWarehouse.name}
                  onChange={(e) => setEditingWarehouse({ ...editingWarehouse, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Status Gudang' : 'Warehouse Status'}</label>
                <select
                  className="form-select"
                  value={editingWarehouse.status}
                  onChange={(e) => setEditingWarehouse({ ...editingWarehouse, status: e.target.value as any })}
                >
                  <option value="ACTIVE">{locale === 'id' ? '🟢 ACTIVE (Aktif Digunakan)' : '🟢 ACTIVE (Active)'}</option>
                  <option value="INACTIVE">{locale === 'id' ? '📦 INACTIVE (Diarsipkan / Nonaktif - Hanya jika stok 0)' : '📦 INACTIVE (Archived / Inactive - Stock must be 0)'}</option>
                </select>
              </div>

              <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={editingWarehouse.isDefault}
                    onChange={(e) => setEditingWarehouse({ ...editingWarehouse, isDefault: e.target.checked })}
                  />
                  <span style={{ fontSize: '13px' }}>{locale === 'id' ? 'Jadikan Gudang Utama Default Outlet' : 'Set as Primary Default Warehouse for Outlet'}</span>
                </label>
              </div>

              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={editingWarehouse.isSalesWarehouse}
                    onChange={(e) => setEditingWarehouse({ ...editingWarehouse, isSalesWarehouse: e.target.checked })}
                  />
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--brand-ocean)' }}>
                    ✓ {locale === 'id' ? 'Gudang Penjualan / Sales (Dipakai untuk cek & potong stok kasir POS)' : 'Sales Warehouse (Used for POS cashier stock checks & deductions)'}
                  </span>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setEditWarehouseModalOpen(false)} className="btn btn-secondary">
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Modal: Edit Register */}
      {editRegisterModalOpen && editingRegister && (
        <ModalPortal isOpen={editRegisterModalOpen} onClose={() => setEditRegisterModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '440px', margin: 'auto' }}>
            <div className="card-header">
              <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? 'Ubah Data Register Kasir' : 'Edit POS Register'}</h2>
              <button type="button" onClick={() => setEditRegisterModalOpen(false)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <form onSubmit={handleUpdateRegister}>
              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Kode Register' : 'Register Code'}</label>
                <input
                  type="text"
                  className="form-input"
                  value={editingRegister.code}
                  disabled
                  style={{ opacity: 0.7, background: 'var(--bg-canvas)' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Nama Register *' : 'Register Name *'}</label>
                <input
                  type="text"
                  className="form-input"
                  value={editingRegister.name}
                  onChange={(e) => setEditingRegister({ ...editingRegister, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Status Register' : 'Register Status'}</label>
                <select
                  className="form-select"
                  value={editingRegister.status}
                  onChange={(e) => setEditingRegister({ ...editingRegister, status: e.target.value as any })}
                >
                  <option value="ACTIVE">{locale === 'id' ? '🟢 ACTIVE (Aktif Digunakan)' : '🟢 ACTIVE (Active)'}</option>
                  <option value="INACTIVE">{locale === 'id' ? '🔒 INACTIVE (Nonaktif / Diarsipkan - Hanya jika shift tutup)' : '🔒 INACTIVE (Archived / Inactive - Shift must be closed)'}</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setEditRegisterModalOpen(false)} className="btn btn-secondary">
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Standardized Status Confirmation Modal */}
      <ConfirmationModal
        isOpen={statusConfirmState.isOpen}
        title={statusConfirmState.title}
        message={statusConfirmState.message}
        confirmLabel={statusConfirmState.confirmLabel}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant={statusConfirmState.variant}
        isLoading={isUpdatingStatus}
        onConfirm={statusConfirmState.onConfirm}
        onCancel={() => setStatusConfirmState((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
