'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/lib/toast-context';

interface PermissionItem {
  id: string;
  code: string;
  resource: string;
  action: string;
}

interface RoleItem {
  id: string;
  code: string;
  name: string;
  userCount?: number;
  permissions?: Array<{
    id?: string;
    permission?: PermissionItem;
    code?: string;
    resource?: string;
    action?: string;
  }>;
}

// Module Definition for Grouping
interface ModuleGroup {
  id: string;
  nameId: string;
  nameEn: string;
  icon: string;
  resources: string[];
}

const MODULE_GROUPS: ModuleGroup[] = [
  {
    id: 'pos',
    nameId: 'Operasional Kasir & POS',
    nameEn: 'POS & Cashier Operations',
    icon: '🛒',
    resources: ['pos'],
  },
  {
    id: 'restaurant',
    nameId: 'Operasional Restoran, Meja & KDS Dapur',
    nameEn: 'Restaurant, Tables & Kitchen KDS',
    icon: '🍽️',
    resources: ['restaurant'],
  },
  {
    id: 'catalog',
    nameId: 'Master Produk & Katalog',
    nameEn: 'Product Catalog & Master',
    icon: '📦',
    resources: ['product', 'category', 'brand', 'uom'],
  },
  {
    id: 'organization',
    nameId: 'Outlet, Gudang & Register',
    nameEn: 'Outlets, Warehouses & Registers',
    icon: '🏬',
    resources: ['company', 'outlet', 'warehouse', 'register', 'numbering'],
  },
  {
    id: 'inventory',
    nameId: 'Inventori & Saldo Stok',
    nameEn: 'Inventory & Stock Management',
    icon: '📊',
    resources: ['inventory'],
  },
  {
    id: 'procurement',
    nameId: 'Pengadaan & Pembelian (PO/GRN)',
    nameEn: 'Procurement & Purchasing',
    icon: '🚚',
    resources: ['purchase'],
  },
  {
    id: 'contacts',
    nameId: 'Pelanggan, Member & Supplier',
    nameEn: 'Customers, Members & Suppliers',
    icon: '👥',
    resources: ['customer', 'supplier', 'member-level', 'sensitive_data'],
  },
  {
    id: 'finance',
    nameId: 'Keuangan, Pajak & Pembayaran',
    nameEn: 'Finance, Taxes & Payment Methods',
    icon: '💰',
    resources: ['finance', 'tax', 'payment-method', 'payment-term', 'sales-channel'],
  },
  {
    id: 'promotions',
    nameId: 'Promosi & Program Loyalty',
    nameEn: 'Promotions & Loyalty Program',
    icon: '🎁',
    resources: ['promotion', 'loyalty'],
  },
  {
    id: 'reports',
    nameId: 'Laporan & Jejak Audit',
    nameEn: 'Reports & Audit Logs',
    icon: '📈',
    resources: ['report', 'reports', 'audit'],
  },
  {
    id: 'security',
    nameId: 'Manajemen Pengguna & Role RBAC',
    nameEn: 'User Management & Security RBAC',
    icon: '🔐',
    resources: ['user', 'role'],
  },
];

// Helper to get friendly description for permission code
const PERMISSION_LABELS: Record<string, { id: string; en: string }> = {
  'user.view': { id: 'Melihat daftar pengguna sistem', en: 'View system users list' },
  'user.manage': { id: 'Membuat, mengubah, dan menonaktifkan pengguna', en: 'Create, update, and manage users' },
  'role.manage': { id: 'Mengatur peran (role) dan matriks hak akses RBAC', en: 'Manage roles and RBAC permission matrices' },
  'audit.view': { id: 'Melihat log aktivitas dan jejak audit sistem', en: 'View system activity audit trail logs' },
  'audit.purge': { id: 'Membersihkan log audit lama sesuai retensi', en: 'Purge old audit logs per retention policy' },
  'company.view': { id: 'Melihat profil perusahaan dan parameter sistem', en: 'View company profile and system settings' },
  'company.manage': { id: 'Mengubah konfigurasi perusahaan dan umum', en: 'Update company and general configurations' },
  'outlet.manage': { id: 'Mengelola cabang outlet perusahaan', en: 'Manage company outlet branches' },
  'warehouse.manage': { id: 'Mengelola lokasi gudang penyimpanan fisik', en: 'Manage physical storage warehouses' },
  'register.manage': { id: 'Mengelola mesin kasir / register POS', en: 'Manage POS register terminals' },
  'numbering.manage': { id: 'Mengatur penomoran dokumen otomatis', en: 'Configure automatic document sequences' },
  'product.view': { id: 'Melihat katalog produk dan harga', en: 'View product catalog and pricing' },
  'product.manage': { id: 'Membuat, mengubah, dan menghapus master produk', en: 'Create, update, and manage products' },
  'category.manage': { id: 'Mengatur hierarki kategori produk', en: 'Manage product category hierarchy' },
  'brand.manage': { id: 'Mengelola merek / brand produk', en: 'Manage product brands' },
  'uom.manage': { id: 'Mengelola satuan ukuran (UOM) produk', en: 'Manage units of measure (UOM)' },
  'customer.view': { id: 'Melihat daftar pelanggan dan member', en: 'View customers and loyalty members' },
  'customer.manage': { id: 'Mengelola data pelanggan dan tier member', en: 'Manage customers and member tiers' },
  'customer.view_sensitive': { id: 'Melihat data sensitif & kontak pelanggan', en: 'View sensitive customer contact info' },
  'supplier.view': { id: 'Melihat daftar vendor / supplier pengadaan', en: 'View supplier and vendor list' },
  'supplier.manage': { id: 'Mengelola profil vendor dan syarat bayar', en: 'Manage supplier profiles and terms' },
  'supplier.view_sensitive': { id: 'Melihat data rekening & kontak sensitif supplier', en: 'View sensitive supplier financial info' },
  'sensitive_data.export': { id: 'Mengekspor data pelanggan/supplier ke file', en: 'Export sensitive contact data' },
  'member-level.manage': { id: 'Mengatur level membership dan aturan poin', en: 'Manage membership tiers and point rules' },
  'payment-method.manage': { id: 'Mengatur metode pembayaran kasir', en: 'Manage cashier payment methods' },
  'payment-term.manage': { id: 'Mengatur syarat pembayaran tempo (TOP)', en: 'Manage payment terms of credit' },
  'tax.manage': { id: 'Mengatur tarif pajak PPN dan komponen pajak', en: 'Manage VAT and sales taxes' },
  'sales-channel.manage': { id: 'Mengatur channel penjualan dan markup harga', en: 'Manage sales channels and markups' },
  'inventory.view': { id: 'Melihat saldo stok, kartu stok, dan valuasi', en: 'View stock balances, cards, and valuation' },
  'inventory.manage': { id: 'Membuat mutasi stok, opname, dan transfer gudang', en: 'Create stock movements, opname, and transfers' },
  'inventory.bom.view': { id: 'Melihat daftar Resep (BoM) & Manufacturing Order', en: 'View Bill of Materials (BoM) & Manufacturing Orders' },
  'inventory.bom.manage': { id: 'Mengelola Resep (BoM) & memproses Manufacturing Order', en: 'Manage Bill of Materials (BoM) & process Manufacturing Orders' },
  'purchase.view': { id: 'Melihat Purchase Order (PO) dan Penerimaan (GRN)', en: 'View purchase orders and goods receipts' },
  'purchase.manage': { id: 'Membuat dan memproses PO serta GRN penerimaan', en: 'Create and process POs and GRN receipts' },
  'pos.view': { id: 'Mengakses modul kasir POS', en: 'Access POS cashier module' },
  'pos.manage': { id: 'Pengaturan operasional kasir & periferal', en: 'Manage cashier operations & peripherals' },
  'pos.session.open': { id: 'Membuka sesi kasir baru dengan modal awal', en: 'Open new cashier shift with opening float' },
  'pos.session.view': { id: 'Melihat rekap sesi kasir dan mutasi kas', en: 'View shift sessions and cash movement' },
  'pos.session.close': { id: 'Menutup sesi kasir dan rekonsiliasi kas', en: 'Close shift session and reconcile cash' },
  'pos.cash.adjust': { id: 'Melakukan Cash In / Cash Out pada sesi', en: 'Perform Cash In / Cash Out on shift' },
  'pos.cart.manage': { id: 'Mengatur keranjang kasir (tambah, diskon item)', en: 'Manage POS cart and line discounts' },
  'pos.checkout': { id: 'Memproses pembayaran checkout multi-tender', en: 'Process checkout and multi-tender payment' },
  'pos.void': { id: 'Membatalkan item atau transaksi kasir (Void)', en: 'Void order items or sales transactions' },
  'pos.return': { id: 'Memproses retur belanja pelanggan di kasir', en: 'Process customer sales returns at POS' },
  'pos.reprint': { id: 'Mencetak ulang struk transaksi sebelumnya', en: 'Reprint previous transaction receipts' },
  'pos.supervisor_override': { id: 'Otorisasi PIN supervisor untuk tindakan khusus', en: 'Authorize supervisor PIN overrides' },
  'pos.waiter.order': { id: 'Input pesanan meja & kirim ke dapur (Waiter Mode tanpa laci kas)', en: 'Take table orders & send to kitchen (Waiter Mode without cash drawer)' },
  'restaurant.tables.view': { id: 'Melihat denah meja restoran & status okupansi meja', en: 'View restaurant floor plan & table occupancy status' },
  'restaurant.tables.manage': { id: 'Mengelola denah area (section), meja, pindah & gabung meja', en: 'Manage restaurant sections, tables, move & merge tables' },
  'restaurant.stations.manage': { id: 'Mengonfigurasi stasiun dapur/bar & routing kategori menu', en: 'Configure kitchen/bar stations & menu category routing' },
  'restaurant.kds.view': { id: 'Mengakses layar Kitchen Display System (KDS) & update status masak', en: 'Access Kitchen Display System (KDS) & update cooking status' },
  'promotion.view': { id: 'Melihat daftar promo, voucher, dan diskon', en: 'View promotions, vouchers, and discounts' },
  'promotion.manage': { id: 'Membuat dan mengonfigurasi aturan promosi', en: 'Create and configure promotion rules' },
  'loyalty.view': { id: 'Melihat riwayat poin dan transaksi loyalty', en: 'View member loyalty point balances' },
  'loyalty.manage': { id: 'Mengatur perolehan & penukaran poin loyalty', en: 'Configure loyalty earning and redemption' },
  'report.view': { id: 'Melihat laporan penjualan dan ringkasan', en: 'View sales reports and business summary' },
  'reports.view': { id: 'Melihat laporan laba rugi dan keuangan lengkap', en: 'View comprehensive P&L and financial reports' },
  'reports.export': { id: 'Mengekspor laporan keuangan ke format file', en: 'Export financial reports to CSV/Excel' },
  'finance.view': { id: 'Melihat data keuangan, piutang, dan kas', en: 'View financial ledgers, AR, and cash' },
  'finance.manage': { id: 'Mengelola transaksi keuangan dan penyesuaian', en: 'Manage financial transactions and adjustments' },
};

export default function RolesPage() {
  const { locale, t } = useI18n();
  const { showToast } = useToast();

  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Search & Filters
  const [search, setSearch] = useState('');

  // Modal State: Create / Edit Role & Matrix
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<{
    code: string;
    name: string;
    permissionIds: string[];
  }>({
    code: '',
    name: '',
    permissionIds: [],
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [permissionSearch, setPermissionSearch] = useState('');

  const showNotification = (type: 'success' | 'error', message: string) => {
    showToast(type, message);
  };

  // Load Data
  const loadData = async () => {
    setLoading(true);
    try {
      const [rolesRes, permsRes] = await Promise.all([
        api.get<RoleItem[]>('/access/roles'),
        api.get<PermissionItem[]>('/access/permissions'),
      ]);
      setRoles(rolesRes || []);
      setPermissions(permsRes || []);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat data peran dan hak akses' : 'Failed to load roles and permissions'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Map permissions to modules
  const groupedPermissions = useMemo(() => {
    const map = new Map<string, PermissionItem[]>();
    
    // Initialize groups
    MODULE_GROUPS.forEach(g => {
      map.set(g.id, []);
    });
    // Fallback unassigned group
    map.set('other', []);

    permissions.forEach(p => {
      let assigned = false;
      for (const group of MODULE_GROUPS) {
        if (group.resources.includes(p.resource)) {
          map.get(group.id)?.push(p);
          assigned = true;
          break;
        }
      }
      if (!assigned) {
        map.get('other')?.push(p);
      }
    });

    return map;
  }, [permissions]);

  // Open Create Modal
  const openCreateModal = () => {
    setEditingId(null);
    setFormData({
      code: '',
      name: '',
      permissionIds: [],
    });
    setPermissionSearch('');
    setFormError(null);
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (role: RoleItem) => {
    setEditingId(role.id);
    
    // Extract assigned permission IDs
    const assignedIds: string[] = [];
    if (role.permissions) {
      role.permissions.forEach((p: any) => {
        if (p.permission?.id) assignedIds.push(p.permission.id);
        else if (p.id) assignedIds.push(p.id);
      });
    }

    setFormData({
      code: role.code,
      name: role.name,
      permissionIds: assignedIds,
    });
    setPermissionSearch('');
    setFormError(null);
    setModalOpen(true);
  };

  // Toggle single permission
  const togglePermission = (permId: string) => {
    setFormData(prev => {
      const exists = prev.permissionIds.includes(permId);
      return {
        ...prev,
        permissionIds: exists
          ? prev.permissionIds.filter(id => id !== permId)
          : [...prev.permissionIds, permId],
      };
    });
  };

  // Select / Deselect all permissions in a specific module
  const toggleModulePermissions = (modulePermIds: string[]) => {
    setFormData(prev => {
      const allSelected = modulePermIds.every(id => prev.permissionIds.includes(id));
      let newSelected: string[];
      if (allSelected) {
        // Deselect all in module
        newSelected = prev.permissionIds.filter(id => !modulePermIds.includes(id));
      } else {
        // Add missing from module
        const toAdd = modulePermIds.filter(id => !prev.permissionIds.includes(id));
        newSelected = [...prev.permissionIds, ...toAdd];
      }
      return { ...prev, permissionIds: newSelected };
    });
  };

  // Select all permissions in entire system
  const selectAllPermissions = () => {
    setFormData(prev => ({
      ...prev,
      permissionIds: permissions.map(p => p.id),
    }));
  };

  // Deselect all permissions
  const deselectAllPermissions = () => {
    setFormData(prev => ({
      ...prev,
      permissionIds: [],
    }));
  };

  // Handle Save (Create or Update)
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.name.trim()) {
      setFormError('Nama Role wajib diisi.');
      return;
    }
    if (!editingId && !formData.code.trim()) {
      setFormError(locale === 'id' ? 'Kode Role wajib diisi.' : 'Role Code is required.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingId) {
        // Update existing role
        await api.put(`/access/roles/${editingId}`, {
          name: formData.name.trim(),
          permissionIds: formData.permissionIds,
        });
        showNotification('success', locale === 'id' ? `Role "${formData.name}" & hak akses berhasil diperbarui.` : `Role "${formData.name}" and permissions updated successfully.`);
      } else {
        // Create new role
        await api.post('/access/roles', {
          code: formData.code.trim().toUpperCase().replace(/\s+/g, '_'),
          name: formData.name.trim(),
          permissionIds: formData.permissionIds,
        });
        showNotification('success', locale === 'id' ? `Role "${formData.name}" berhasil dibuat.` : `Role "${formData.name}" created successfully.`);
      }

      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan role' : 'Failed to save role'));
    } finally {
      setIsSaving(false);
    }
  };

  // Handle Delete Role
  const handleDeleteRole = async (role: RoleItem) => {
    if (role.code === 'ADMIN') {
      showNotification('error', locale === 'id' ? 'Role Administrator adalah role sistem utama dan tidak dapat dihapus.' : 'Administrator is a core system role and cannot be deleted.');
      return;
    }

    if ((role.userCount || 0) > 0) {
      showNotification('error', locale === 'id' ? `Role "${role.name}" masih digunakan oleh ${role.userCount} staf. Hapus penugasan pengguna terlebih dahulu.` : `Role "${role.name}" is assigned to ${role.userCount} users. Remove user assignments first.`);
      return;
    }

    setRoleToDelete(role);
  };

  const [roleToDelete, setRoleToDelete] = useState<RoleItem | null>(null);
  const [isDeletingRole, setIsDeletingRole] = useState(false);

  const confirmDeleteRole = async () => {
    if (!roleToDelete) return;
    setIsDeletingRole(true);
    try {
      await api.delete(`/access/roles/${roleToDelete.id}`);
      showNotification('success', locale === 'id' ? `Role "${roleToDelete.name}" berhasil dihapus.` : `Role "${roleToDelete.name}" deleted successfully.`);
      setRoleToDelete(null);
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus role' : 'Failed to delete role'));
    } finally {
      setIsDeletingRole(false);
    }
  };

  // Filtered Roles
  const filteredRoles = useMemo(() => {
    return roles.filter(role => {
      const matchSearch =
        !search ||
        role.name.toLowerCase().includes(search.toLowerCase()) ||
        role.code.toLowerCase().includes(search.toLowerCase());
      return matchSearch;
    });
  }, [roles, search]);

  // Quick stats
  const totalUsersCount = roles.reduce((sum, r) => sum + (r.userCount || 0), 0);
  const totalPermissionsCount = permissions.length;

  return (
    <div className="page-container" style={{ padding: '24px', maxWidth: '1440px', margin: '0 auto' }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '28px' }}>🔐</span>
            <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              {t('role.title')}
            </h1>
          </div>
          <p style={{ margin: '6px 0 0', color: 'var(--text-muted)', fontSize: '14px' }}>
            {t('role.subtitle')}
          </p>
        </div>

        <button
          onClick={openCreateModal}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px',
            background: 'var(--brand-gradient)',
            color: '#FFFFFF',
            border: 'none',
            borderRadius: '8px',
            fontWeight: 700,
            fontSize: '14px',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(37, 141, 203, 0.3)',
            transition: 'all 0.15s ease',
          }}
        >
          <span style={{ fontSize: '18px', lineHeight: 1 }}>+</span>
          <span>{t('role.create')}</span>
        </button>
      </div>

      {/* Metric Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '12px',
            padding: '18px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            <span>{locale === 'id' ? 'Total Role Terdaftar' : 'Total Roles'}</span>
            <span style={{ fontSize: '18px' }}>🛡️</span>
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: 'var(--brand-ocean)' }}>
            {roles.length}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {locale === 'id' ? 'Role bawaan standar & kustom' : 'Built-in standard & custom roles'}
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '12px',
            padding: '18px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            <span>{locale === 'id' ? 'Total Hak Akses Sistem' : 'Total Permissions'}</span>
            <span style={{ fontSize: '18px' }}>🔑</span>
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: 'var(--color-success)' }}>
            {totalPermissionsCount}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {locale === 'id' ? `Tersebar di ${MODULE_GROUPS.length} modul operasional` : `Across ${MODULE_GROUPS.length} business modules`}
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '12px',
            padding: '18px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            <span>{locale === 'id' ? 'Total Staf Terdistribusi' : 'Total Assigned Staff'}</span>
            <span style={{ fontSize: '18px' }}>👥</span>
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: 'var(--color-warning)' }}>
            {totalUsersCount}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {locale === 'id' ? 'Staf dengan peran aktif di sistem' : 'Staff with active system roles'}
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '12px',
          padding: '16px',
          marginBottom: '24px',
          display: 'flex',
          gap: '12px',
          alignItems: 'center',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ position: 'relative', flex: 1 }}>
          <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)' }}>
            🔍
          </span>
          <input
            type="text"
            placeholder={t('role.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '10px 12px 10px 38px',
              borderRadius: '8px',
              border: '1px solid var(--border-strong)',
              fontSize: '14px',
              outline: 'none',
              background: 'var(--bg-subtle)',
              color: 'var(--text-main)',
            }}
          />
        </div>
      </div>

      {/* Role Grid Cards */}
      {loading ? (
        <div style={{ padding: '60px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '24px', marginBottom: '8px' }}>⏳</div>
          <div>{t('common.loading')}</div>
        </div>
      ) : filteredRoles.length === 0 ? (
        <div
          style={{
            padding: '60px',
            textAlign: 'center',
            background: 'var(--bg-surface)',
            borderRadius: '12px',
            border: '1px dashed var(--border-strong)',
            color: 'var(--text-muted)',
          }}
        >
          <div style={{ fontSize: '36px', marginBottom: '12px' }}>🔍</div>
          <div style={{ fontSize: '16px', fontWeight: 600 }}>{t('role.noRoles')}</div>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
            gap: '20px',
          }}
        >
          {filteredRoles.map((role) => {
            const isSystemAdmin = role.code === 'ADMIN';
            const permCount = role.permissions ? role.permissions.length : 0;
            const pct = Math.round((permCount / (totalPermissionsCount || 1)) * 100);

            return (
              <div
                key={role.id}
                style={{
                  background: 'var(--bg-surface)',
                  border: isSystemAdmin ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                  borderRadius: '14px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: isSystemAdmin
                    ? '0 4px 14px rgba(37, 141, 203, 0.2)'
                    : 'var(--shadow-sm)',
                  position: 'relative',
                  transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                }}
              >
                {/* Header */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                          {role.name}
                        </h3>
                        {isSystemAdmin && (
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              padding: '2px 6px',
                              borderRadius: '4px',
                              background: 'rgba(37, 141, 203, 0.18)',
                              color: 'var(--brand-ocean)',
                              border: '1px solid rgba(37, 141, 203, 0.3)',
                            }}
                          >
                            SYSTEM ROOT
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          display: 'inline-block',
                          fontFamily: 'monospace',
                          fontSize: '12px',
                          color: 'var(--text-muted)',
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border-subtle)',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          marginTop: '6px',
                          fontWeight: 600,
                        }}
                      >
                        {role.code}
                      </div>
                    </div>

                    <div
                      style={{
                        textAlign: 'right',
                        fontSize: '12px',
                        fontWeight: 700,
                        color: role.userCount && role.userCount > 0 ? 'var(--brand-ocean)' : 'var(--text-muted)',
                        background: role.userCount && role.userCount > 0 ? 'rgba(37, 141, 203, 0.12)' : 'var(--bg-subtle)',
                        border: '1px solid var(--border-subtle)',
                        padding: '4px 10px',
                        borderRadius: '20px',
                      }}
                    >
                      👥 {role.userCount || 0} {locale === 'id' ? 'Pengguna' : 'Users'}
                    </div>
                  </div>

                  {/* Permissions Progress / Count */}
                  <div style={{ marginTop: '18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{locale === 'id' ? 'Cakupan Hak Akses:' : 'Permission Scope:'}</span>
                      <span style={{ fontWeight: 800, color: isSystemAdmin ? 'var(--brand-ocean)' : 'var(--text-main)' }}>
                        {permCount} / {totalPermissionsCount} ({pct}%)
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div
                      style={{
                        width: '100%',
                        height: '6px',
                        background: 'var(--border-subtle)',
                        borderRadius: '3px',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: isSystemAdmin
                            ? 'var(--brand-gradient)'
                            : pct > 70
                            ? 'var(--color-success)'
                            : pct > 30
                            ? 'var(--brand-ocean)'
                            : 'var(--color-warning)',
                          borderRadius: '3px',
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: '24px',
                    paddingTop: '16px',
                    borderTop: '1px solid var(--border-subtle)',
                    gap: '8px',
                  }}
                >
                  <button
                    onClick={() => openEditModal(role)}
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      background: 'rgba(37, 141, 203, 0.12)',
                      color: 'var(--brand-ocean)',
                      border: '1px solid rgba(37, 141, 203, 0.3)',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <span>✏️</span>
                    <span>{locale === 'id' ? 'Atur Hak Akses & Ubah' : 'Edit Permissions'}</span>
                  </button>

                  {!isSystemAdmin && (
                    <button
                      onClick={() => handleDeleteRole(role)}
                      title={role.userCount && role.userCount > 0 ? (locale === 'id' ? 'Role masih dipakai oleh pengguna' : 'Role is assigned to users') : (locale === 'id' ? 'Hapus role ini' : 'Delete role')}
                      style={{
                        padding: '8px 12px',
                        background: 'var(--color-danger-bg)',
                        color: 'var(--color-danger)',
                        border: '1px solid var(--color-danger)',
                        borderRadius: '8px',
                        fontSize: '13px',
                        fontWeight: 700,
                        cursor: (role.userCount || 0) > 0 ? 'not-allowed' : 'pointer',
                        opacity: (role.userCount || 0) > 0 ? 0.5 : 1,
                      }}
                      disabled={(role.userCount || 0) > 0}
                    >
                      🗑️
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT ROLE & RBAC PERMISSION MATRIX MODAL (Centered on Screen) */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            width: '100%',
            maxWidth: '960px',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
            overflow: 'hidden',
            margin: 'auto',
          }}
        >
            {/* Modal Header */}
            <div
              style={{
                padding: '20px 24px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--bg-subtle)',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--text-main)' }}>
                  {editingId ? `${locale === 'id' ? 'Atur Hak Akses' : 'Configure Permissions'}: ${formData.name}` : (locale === 'id' ? 'Buat Role Baru & Konfigurasi RBAC' : 'Create New Role & RBAC')}
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? 'Tentukan otoritas fitur dan aksi yang dapat dilakukan oleh staf dengan role ini.' : 'Define permissions and operations allowed for staff assigned with this role.'}
                </p>
              </div>

              <button
                onClick={() => setModalOpen(false)}
                className="btn btn-ghost btn-sm"
                style={{
                  borderRadius: '50%',
                  width: '32px',
                  height: '32px',
                  padding: 0,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                ✕
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div
                style={{
                  padding: '24px',
                  overflowY: 'auto',
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '20px',
                }}
              >
                {/* Form Error */}
                {formError && (
                  <div
                    style={{
                      padding: '12px 16px',
                      background: 'var(--color-danger-bg)',
                      border: '1px solid var(--color-danger)',
                      color: 'var(--color-danger)',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: 600,
                    }}
                  >
                    ⚠️ {formError}
                  </div>
                )}

                {/* Role Code & Name */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                      {locale === 'id' ? 'Kode Role' : 'Role Code'} <span style={{ color: 'var(--color-danger)' }}>*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. CASHIER_SENIOR, WAREHOUSE_LEAD"
                      value={formData.code}
                      onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase().replace(/\s+/g, '_') })}
                      disabled={!!editingId}
                      required
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-strong)',
                        fontSize: '14px',
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        background: editingId ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                        color: 'var(--text-main)',
                        cursor: editingId ? 'not-allowed' : 'text',
                      }}
                    />
                    {editingId && (
                      <span style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '4px', display: 'block' }}>
                        {locale === 'id' ? 'Kode unik sistem tidak dapat diubah setelah dibuat.' : 'System role code cannot be edited after creation.'}
                      </span>
                    )}
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                      {t('role.name')} <span style={{ color: 'var(--color-danger)' }}>*</span>
                    </label>
                    <input
                      type="text"
                      placeholder={locale === 'id' ? 'Contoh: Kasir Senior Outlet, Supervisor Logistik' : 'e.g. Senior Cashier, Logistics Supervisor'}
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-strong)',
                        fontSize: '14px',
                        fontWeight: 600,
                        background: 'var(--bg-surface)',
                        color: 'var(--text-main)',
                      }}
                    />
                  </div>
                </div>

                {/* PERMISSION MATRIX SECTION */}
                <div style={{ marginTop: '10px' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '14px',
                      flexWrap: 'wrap',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-main)' }}>
                        {t('role.permissions')}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Dipilih: ' : 'Selected: '} <strong style={{ color: 'var(--brand-ocean)' }}>{formData.permissionIds.length}</strong> {locale === 'id' ? `dari ${totalPermissionsCount} hak akses.` : `of ${totalPermissionsCount} permissions.`}
                      </div>
                    </div>

                    {/* Quick Selection Buttons */}
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={selectAllPermissions}
                        style={{
                          padding: '6px 12px',
                          background: 'rgba(37, 141, 203, 0.12)',
                          color: 'var(--brand-ocean)',
                          border: '1px solid rgba(37, 141, 203, 0.3)',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        ✓ {locale === 'id' ? 'Pilih Semua' : 'Select All'}
                      </button>
                      <button
                        type="button"
                        onClick={deselectAllPermissions}
                        style={{
                          padding: '6px 12px',
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-muted)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        ✕ {locale === 'id' ? 'Kosongkan' : 'Clear All'}
                      </button>
                    </div>
                  </div>

                  {/* Filter / Search Permission in Matrix */}
                  <div style={{ marginBottom: '16px' }}>
                    <input
                      type="text"
                      placeholder={locale === 'id' ? 'Filter hak akses dalam matriks (contoh: pos, stock, delete, user)...' : 'Filter permissions in matrix (e.g. pos, stock, delete, user)...'}
                      value={permissionSearch}
                      onChange={(e) => setPermissionSearch(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-strong)',
                        fontSize: '13px',
                        background: 'var(--bg-subtle)',
                        color: 'var(--text-main)',
                      }}
                    />
                  </div>

                  {/* Module Accordions / Sections */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {MODULE_GROUPS.map((group) => {
                      const groupPerms = groupedPermissions.get(group.id) || [];
                      if (groupPerms.length === 0) return null;

                      // Filter perms if searching
                      const filteredGroupPerms = permissionSearch
                        ? groupPerms.filter(
                            p =>
                              p.code.toLowerCase().includes(permissionSearch.toLowerCase()) ||
                              p.resource.toLowerCase().includes(permissionSearch.toLowerCase()) ||
                              (PERMISSION_LABELS[p.code]?.id || '').toLowerCase().includes(permissionSearch.toLowerCase()) ||
                              (PERMISSION_LABELS[p.code]?.en || '').toLowerCase().includes(permissionSearch.toLowerCase())
                          )
                        : groupPerms;

                      if (filteredGroupPerms.length === 0) return null;

                      const groupPermIds = groupPerms.map(p => p.id);
                      const selectedCount = groupPerms.filter(p => formData.permissionIds.includes(p.id)).length;
                      const allGroupSelected = selectedCount === groupPerms.length;

                      return (
                        <div
                          key={group.id}
                          style={{
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            background: 'var(--bg-surface)',
                            overflow: 'hidden',
                          }}
                        >
                          {/* Module Header Bar */}
                          <div
                            style={{
                              padding: '12px 16px',
                              background: 'var(--bg-subtle)',
                              borderBottom: '1px solid var(--border-subtle)',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <span style={{ fontSize: '18px' }}>{group.icon}</span>
                              <div>
                                <span style={{ fontWeight: 800, fontSize: '14px', color: 'var(--text-main)' }}>
                                  {locale === 'id' ? group.nameId : group.nameEn}
                                </span>
                                <span
                                  style={{
                                    marginLeft: '10px',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '10px',
                                    background: selectedCount > 0 ? 'rgba(37, 141, 203, 0.15)' : 'var(--bg-subtle)',
                                    color: selectedCount > 0 ? 'var(--brand-ocean)' : 'var(--text-muted)',
                                    border: '1px solid var(--border-subtle)',
                                  }}
                                >
                                  {selectedCount} / {groupPerms.length} {locale === 'id' ? 'dipilih' : 'selected'}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => toggleModulePermissions(groupPermIds)}
                              style={{
                                fontSize: '12px',
                                fontWeight: 700,
                                color: allGroupSelected ? 'var(--color-danger)' : 'var(--brand-ocean)',
                                background: 'transparent',
                                border: 'none',
                                cursor: 'pointer',
                                textDecoration: 'underline',
                              }}
                            >
                              {allGroupSelected ? (locale === 'id' ? 'Batalkan Semua' : 'Deselect Module') : (locale === 'id' ? 'Pilih Semua Modul' : 'Select All Module')}
                            </button>
                          </div>

                          {/* Permission Grid for this Module */}
                          <div
                            style={{
                              padding: '14px 16px',
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                              gap: '10px',
                            }}
                          >
                            {filteredGroupPerms.map((perm) => {
                              const isChecked = formData.permissionIds.includes(perm.id);
                              const labelInfo = PERMISSION_LABELS[perm.code] || {
                                id: perm.code,
                                en: perm.code,
                              };

                              return (
                                <label
                                  key={perm.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: '10px',
                                    padding: '10px 12px',
                                    borderRadius: '8px',
                                    background: isChecked ? 'rgba(37, 141, 203, 0.1)' : 'var(--bg-subtle)',
                                    border: isChecked ? '1px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                                    cursor: 'pointer',
                                    transition: 'all 0.12s ease',
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => togglePermission(perm.id)}
                                    style={{
                                      marginTop: '3px',
                                      width: '16px',
                                      height: '16px',
                                      accentColor: 'var(--brand-ocean)',
                                      cursor: 'pointer',
                                    }}
                                  />
                                  <div style={{ flex: 1 }}>
                                    <div style={{ fontSize: '13px', fontWeight: 700, color: isChecked ? 'var(--brand-ocean)' : 'var(--text-main)' }}>
                                      {locale === 'id' ? labelInfo.id : labelInfo.en}
                                    </div>
                                    <div
                                      style={{
                                        display: 'inline-block',
                                        fontSize: '11px',
                                        fontFamily: 'monospace',
                                        color: isChecked ? 'var(--brand-ocean)' : 'var(--text-muted)',
                                        marginTop: '2px',
                                      }}
                                    >
                                      {perm.code}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div
                style={{
                  padding: '16px 24px',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '12px',
                  background: 'var(--bg-subtle)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn btn-secondary"
                >
                  {t('common.cancel')}
                </button>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="btn btn-primary"
                  style={{ opacity: isSaving ? 0.7 : 1 }}
                >
                  {isSaving ? t('common.processing') : editingId ? t('common.save') : (locale === 'id' ? 'Buat Role Sekarang' : 'Create Role Now')}
                </button>
              </div>
            </form>
          </div>
      </ModalPortal>

      {/* Standardized Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!roleToDelete}
        title={locale === 'id' ? 'Hapus Role Akses' : 'Delete Access Role'}
        message={
          roleToDelete
            ? (locale === 'id'
                ? `Apakah Anda yakin ingin menghapus role "${roleToDelete.name}" (${roleToDelete.code})? Pengguna dengan role ini harus dipindahkan ke role lain.`
                : `Are you sure you want to delete role "${roleToDelete.name}" (${roleToDelete.code})? Users with this role must be reassigned.`)
            : ''
        }
        confirmLabel={locale === 'id' ? 'Ya, Hapus Role' : 'Yes, Delete Role'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="danger"
        isLoading={isDeletingRole}
        onConfirm={confirmDeleteRole}
        onCancel={() => setRoleToDelete(null)}
      />
    </div>
  );
}
