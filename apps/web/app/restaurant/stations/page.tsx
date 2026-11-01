'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/lib/toast-context';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';

type KitchenStationType = 'KITCHEN' | 'PRINT' | 'CHECKER_PRINT';
type StockDeductTrigger = 'ON_START_COOKING' | 'ON_SEND_ORDER' | 'ON_PAYMENT';

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
  outletId?: string;
  isDefault?: boolean;
}

interface OutletOption {
  id: string;
  code: string;
  name: string;
  outletType?: 'RETAIL' | 'RESTAURANT';
  warehouses?: WarehouseOption[];
}

interface CategoryOption {
  id: string;
  name: string;
  parentId?: string | null;
}

interface ProductOption {
  id: string;
  sku: string;
  name: string;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
}

interface KitchenStation {
  id: string;
  outletId: string;
  warehouseId?: string | null;
  code: string;
  name: string;
  stationType: KitchenStationType;
  deductTrigger: StockDeductTrigger;
  printerIp?: string | null;
  printerPort?: number | null;
  includedCategoryIds: string[];
  excludedCategoryIds: string[];
  includedProductIds: string[];
  excludedProductIds: string[];
  isActive: boolean;
  usesDefaultOutletWarehouse?: boolean;
  isCatchAll?: boolean;
  effectiveWarehouse?: {
    id: string;
    code: string;
    name: string;
  } | null;
  _count?: {
    tickets: number;
  };
}

interface RoutingPreviewItem {
  productId: string;
  sku: string;
  name: string;
  itemType: string;
  isAddon: boolean;
  categoryName: string;
  matchedStations: Array<{
    stationId: string;
    code: string;
    name: string;
    stationType: KitchenStationType;
    deductTrigger: StockDeductTrigger;
    effectiveWarehouseName: string;
    reason: string;
  }>;
}

const STATION_TYPE_META: Record<
  KitchenStationType,
  { label: string; badgeBg: string; badgeText: string; desc: string }
> = {
  KITCHEN: {
    label: '🖥️ Layar KDS Interaktif (Kitchen)',
    badgeBg: 'rgba(16, 185, 129, 0.14)',
    badgeText: '#059669',
    desc: 'Tampil di layar KDS koki. Default potong stok saat koki menekan tombol "Mulai Masak".',
  },
  PRINT: {
    label: '🖨️ Thermal Printer Dapur (Print Only)',
    badgeBg: 'rgba(59, 130, 246, 0.14)',
    badgeText: '#2563eb',
    desc: 'Langsung mencetak tiket kertas ke printer dapur/bar saat pesanan dikirim.',
  },
  CHECKER_PRINT: {
    label: '✅ Expediter / Checker + Printer',
    badgeBg: 'rgba(139, 92, 246, 0.14)',
    badgeText: '#7c3aed',
    desc: 'Layar verifikasi kelengkapan hidangan (Checker) sebelum diantar pelayan ke meja.',
  },
};

const DEDUCT_TRIGGER_META: Record<
  StockDeductTrigger,
  { label: string; shortLabel: string; color: string }
> = {
  ON_START_COOKING: {
    label: '🔥 Saat Koki Klik "Mulai Masak" di KDS',
    shortLabel: '🔥 Saat Mulai Masak',
    color: '#ea580c',
  },
  ON_SEND_ORDER: {
    label: '📤 Saat Pesanan Dikirim ke Dapur (Send Order)',
    shortLabel: '📤 Saat Kirim Order',
    color: '#2563eb',
  },
  ON_PAYMENT: {
    label: '💳 Saat Pembayaran Lunas di Kasir',
    shortLabel: '💳 Saat Bayar Lunas',
    color: '#059669',
  },
};

export default function KitchenStationsPage() {
  const { activeOutlet, hasPermission } = useAuth();
  const { showToast } = useToast();
  const { locale } = useI18n();
  const canManage = hasPermission('restaurant.stations.manage');

  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);

  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'STATIONS' | 'PREVIEW'>('STATIONS');

  const [stations, setStations] = useState<KitchenStation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Routing Simulator State
  const [previewItems, setPreviewItems] = useState<RoutingPreviewItem[]>([]);
  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
  const [previewSearch, setPreviewSearch] = useState<string>('');
  const [previewFilter, setPreviewFilter] = useState<'ALL' | 'ROUTED' | 'UNROUTED'>('ALL');
  const [previewPage, setPreviewPage] = useState<number>(1);
  const [previewPageSize, setPreviewPageSize] = useState<number>(15);

  // Station Create / Edit Modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingStation, setEditingStation] = useState<KitchenStation | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [productSearchInModal, setProductSearchInModal] = useState<string>('');

  const [form, setForm] = useState<{
    code: string;
    name: string;
    warehouseId: string;
    stationType: KitchenStationType;
    deductTrigger: StockDeductTrigger;
    printerIp: string;
    printerPort: number;
    includedCategoryIds: string[];
    excludedCategoryIds: string[];
    includedProductIds: string[];
    excludedProductIds: string[];
    isActive: boolean;
  }>({
    code: '',
    name: '',
    warehouseId: '',
    stationType: 'KITCHEN',
    deductTrigger: 'ON_START_COOKING',
    printerIp: '',
    printerPort: 9100,
    includedCategoryIds: [],
    excludedCategoryIds: [],
    includedProductIds: [],
    excludedProductIds: [],
    isActive: true,
  });

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<KitchenStation | null>(null);

  // Load Master Data
  useEffect(() => {
    async function loadMasters() {
      try {
        const [outletRes, whRes, catRes, prodRes] = await Promise.all([
          api.get<OutletOption[]>('/company/outlets'),
          api.get<WarehouseOption[]>('/company/warehouses'),
          api.get<CategoryOption[]>('/catalog/categories'),
          api.get<any>('/catalog/products?limit=500'),
        ]);
        const outletList = Array.isArray(outletRes) ? outletRes : [];
        setOutlets(outletList);
        setWarehouses(Array.isArray(whRes) ? whRes : []);
        setCategories(Array.isArray(catRes) ? catRes : []);

        const prodArray = Array.isArray(prodRes)
          ? prodRes
          : Array.isArray(prodRes?.data)
            ? prodRes.data
            : Array.isArray(prodRes?.items)
              ? prodRes.items
              : [];
        setProducts(prodArray);

        if (activeOutlet?.id) {
          setSelectedOutletId(activeOutlet.id);
        } else if (outletList.length > 0) {
          const restOutlet = outletList.find((o) => o.outletType === 'RESTAURANT') || outletList[0];
          if (restOutlet) setSelectedOutletId(restOutlet.id);
        }
      } catch (err: any) {
        showToast(err?.message || 'Gagal memuat data master', 'error');
      }
    }
    loadMasters();
  }, [activeOutlet?.id]);

  const fetchStations = async (outletId: string) => {
    if (!outletId) return;
    setLoading(true);
    try {
      const res = await api.get<KitchenStation[]>(
        `/restaurant/stations?outletId=${outletId}&includeInactive=true`,
      );
      setStations(Array.isArray(res) ? res : []);
    } catch (err: any) {
      showToast(err?.message || 'Gagal memuat daftar stasiun dapur', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchRoutingPreview = async (outletId: string) => {
    if (!outletId) return;
    setLoadingPreview(true);
    try {
      const res = await api.get<{ products: RoutingPreviewItem[] }>(
        `/restaurant/stations/preview-routing?outletId=${outletId}`,
      );
      setPreviewItems(Array.isArray(res?.products) ? res.products : []);
    } catch (err: any) {
      showToast(err?.message || 'Gagal memuat simulasi routing menu', 'error');
    } finally {
      setLoadingPreview(false);
    }
  };

  useEffect(() => {
    if (selectedOutletId) {
      fetchStations(selectedOutletId);
      if (activeTab === 'PREVIEW') {
        fetchRoutingPreview(selectedOutletId);
      }
    }
  }, [selectedOutletId, activeTab]);

  const outletWarehouses = useMemo(
    () => warehouses.filter((w) => !w.outletId || w.outletId === selectedOutletId),
    [warehouses, selectedOutletId],
  );

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const productNameMap = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => map.set(p.id, `${p.sku} - ${p.name}`));
    return map;
  }, [products]);

  const filteredModalProducts = useMemo(() => {
    if (!productSearchInModal.trim()) return products.slice(0, 60);
    const q = productSearchInModal.toLowerCase();
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.category?.name || '').toLowerCase().includes(q),
      )
      .slice(0, 60);
  }, [products, productSearchInModal]);

  const filteredPreviewItems = useMemo(() => {
    return previewItems.filter((item) => {
      if (previewFilter === 'ROUTED' && item.matchedStations.length === 0) return false;
      if (previewFilter === 'UNROUTED' && item.matchedStations.length > 0) return false;
      if (previewSearch.trim()) {
        const q = previewSearch.toLowerCase();
        const matchName = item.name.toLowerCase().includes(q);
        const matchSku = item.sku.toLowerCase().includes(q);
        const matchCat = item.categoryName.toLowerCase().includes(q);
        if (!matchName && !matchSku && !matchCat) return false;
      }
      return true;
    });
  }, [previewItems, previewFilter, previewSearch]);

  const paginatedPreviewItems = useMemo(() => {
    const start = (previewPage - 1) * previewPageSize;
    return filteredPreviewItems.slice(start, start + previewPageSize);
  }, [filteredPreviewItems, previewPage, previewPageSize]);

  // =========================================================================
  // HANDLERS
  // =========================================================================

  const handleSeedStarterStations = async () => {
    if (!selectedOutletId) return;
    try {
      const res = await api.post<{ stationsCreated: number }>(
        '/restaurant/stations/seed-starter',
        { outletId: selectedOutletId },
      );
      showToast(
        `Berhasil membuat ${res.stationsCreated} stasiun dapur standar (Hot Kitchen, Bar, Checker)!`,
        'success',
      );
      await fetchStations(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal membuat stasiun standar', 'error');
    }
  };

  const openCreateModal = () => {
    const nextNum = String(stations.length + 1).padStart(2, '0');
    setEditingStation(null);
    setProductSearchInModal('');
    setForm({
      code: `ST-${nextNum}`,
      name: '',
      warehouseId: '',
      stationType: 'KITCHEN',
      deductTrigger: 'ON_START_COOKING',
      printerIp: '',
      printerPort: 9100,
      includedCategoryIds: [],
      excludedCategoryIds: [],
      includedProductIds: [],
      excludedProductIds: [],
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (st: KitchenStation) => {
    setEditingStation(st);
    setProductSearchInModal('');
    setForm({
      code: st.code,
      name: st.name,
      warehouseId: st.warehouseId || '',
      stationType: st.stationType,
      deductTrigger: st.deductTrigger,
      printerIp: st.printerIp || '',
      printerPort: st.printerPort || 9100,
      includedCategoryIds: st.includedCategoryIds || [],
      excludedCategoryIds: st.excludedCategoryIds || [],
      includedProductIds: st.includedProductIds || [],
      excludedProductIds: st.excludedProductIds || [],
      isActive: st.isActive,
    });
    setModalOpen(true);
  };

  const toggleIdInArray = (arr: string[], id: string): string[] => {
    return arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
  };

  const handleSaveStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.code.trim() || !form.name.trim()) {
      showToast('Kode dan Nama Stasiun wajib diisi', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        warehouseId: form.warehouseId || null,
        printerIp: form.printerIp.trim() || null,
      };

      if (editingStation) {
        await api.put(`/restaurant/stations/${editingStation.id}`, payload);
        showToast(`Stasiun "${form.name}" berhasil diperbarui`, 'success');
      } else {
        await api.post('/restaurant/stations', {
          outletId: selectedOutletId,
          ...payload,
        });
        showToast(`Stasiun "${form.name}" berhasil ditambahkan`, 'success');
      }
      setModalOpen(false);
      await fetchStations(selectedOutletId);
      if (activeTab === 'PREVIEW') {
        await fetchRoutingPreview(selectedOutletId);
      }
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan stasiun dapur', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await api.delete<{ deleted: boolean; message?: string }>(
        `/restaurant/stations/${deleteTarget.id}`,
      );
      showToast(res.message || `Stasiun "${deleteTarget.name}" berhasil dihapus`, 'success');
      setDeleteTarget(null);
      await fetchStations(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menghapus stasiun dapur', 'error');
    }
  };

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
            🍳 {locale === 'id' ? 'Master Stasiun Dapur, Gudang Potong & Routing Menu' : 'Kitchen Stations, Deduction Warehouses & Menu Routing'}
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id'
              ? 'Atur pembagian stasiun kerja (Hot Kitchen, Bar, Pastry, Checker), gudang pemotongan bahan baku BoM, waktu potong stok, serta aturan routing otomatis kategori/menu.'
              : 'Configure work stations (Hot Kitchen, Bar, Pastry, Checker), BoM raw ingredients deduction warehouse, stock deduction triggers, and automatic category/menu routing rules.'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <select
            className="form-input"
            style={{ minWidth: '210px', fontWeight: 600 }}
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

          {canManage && stations.length === 0 && !loading && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSeedStarterStations}
              style={{ fontWeight: 700 }}
            >
              ⚡ {locale === 'id' ? 'Buat 3 Stasiun Standar' : 'Create 3 Starter Stations'}
            </button>
          )}

          {canManage && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal}>
              + {locale === 'id' ? 'Tambah Stasiun Dapur / Bar' : 'Add Kitchen / Bar Station'}
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '10px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '10px' }}>
        <button
          type="button"
          onClick={() => setActiveTab('STATIONS')}
          style={{
            padding: '9px 16px',
            borderRadius: '8px',
            border: 'none',
            fontWeight: 800,
            fontSize: '13px',
            cursor: 'pointer',
            background: activeTab === 'STATIONS' ? 'var(--brand-ocean)' : 'var(--bg-surface)',
            color: activeTab === 'STATIONS' ? '#fff' : 'var(--text-main)',
          }}
        >
          🍳 {locale === 'id' ? `Daftar Stasiun Dapur (${stations.length})` : `Kitchen Stations (${stations.length})`}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('PREVIEW')}
          style={{
            padding: '9px 16px',
            borderRadius: '8px',
            border: 'none',
            fontWeight: 800,
            fontSize: '13px',
            cursor: 'pointer',
            background: activeTab === 'PREVIEW' ? 'var(--brand-ocean)' : 'var(--bg-surface)',
            color: activeTab === 'PREVIEW' ? '#fff' : 'var(--text-main)',
          }}
        >
          🧭 {locale === 'id' ? 'Simulator & Preview Routing Menu' : 'Menu Routing Simulator & Preview'}
        </button>
      </div>

      {/* TAB 1: STATIONS LIST */}
      {activeTab === 'STATIONS' ? (
        loading ? (
          <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
            {locale === 'id' ? 'Memuat konfigurasi stasiun dapur...' : 'Loading kitchen station configuration...'}
          </div>
        ) : stations.length === 0 ? (
          <div className="card" style={{ padding: '48px 24px', textAlign: 'center' }}>
            <div style={{ fontSize: '42px', marginBottom: '12px' }}>👨‍🍳</div>
            <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800, color: 'var(--text-main)' }}>
              {locale === 'id' ? 'Belum Ada Stasiun Dapur / Bar di Cabang Ini' : 'No Kitchen / Bar Stations in This Branch'}
            </h3>
            <p style={{ margin: '0 auto 20px', maxWidth: '540px', fontSize: '13px', color: 'var(--text-muted)' }}>
              {locale === 'id'
                ? 'Tambahkan stasiun kerja seperti Dapur Utama (Hot Kitchen), Bar & Minuman, atau Meja Checker agar pesanan meja dapat dipecah otomatis (Split Ticket) ke masing-masing stasiun.'
                : 'Add work stations such as Hot Kitchen, Bar & Beverages, or Checker Station so that order tickets can be automatically split across stations.'}
            </p>
            {canManage && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={handleSeedStarterStations}>
                  ⚡ {locale === 'id' ? 'Buat 3 Stasiun Standar (Hot Kitchen, Bar, Checker)' : 'Create 3 Starter Stations (Hot Kitchen, Bar, Checker)'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={openCreateModal}>
                  + {locale === 'id' ? 'Buat Stasiun Manual' : 'Create Station Manually'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
              gap: '16px',
            }}
          >
            {stations.map((st) => {
              const typeMeta = STATION_TYPE_META[st.stationType] || STATION_TYPE_META.KITCHEN;
              const triggerMeta =
                DEDUCT_TRIGGER_META[st.deductTrigger] || DEDUCT_TRIGGER_META.ON_START_COOKING;

              return (
                <div
                  key={st.id}
                  className="card"
                  style={{
                    padding: '18px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '14px',
                    opacity: st.isActive ? 1 : 0.55,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <div>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: typeMeta.badgeBg,
                            color: typeMeta.badgeText,
                          }}
                        >
                          {typeMeta.label}
                        </span>
                        <h3 style={{ margin: '8px 0 2px', fontSize: '17px', fontWeight: 800 }}>
                          [{st.code}] {st.name}
                        </h3>
                      </div>
                      {!st.isActive && (
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: 'rgba(239, 68, 68, 0.12)',
                            color: '#dc2626',
                          }}
                        >
                          NONAKTIF
                        </span>
                      )}
                    </div>

                    {/* Warehouse & Trigger */}
                    <div
                      style={{
                        marginTop: '12px',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: 'var(--bg-subtle, rgba(148, 163, 184, 0.08))',
                        fontSize: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                      }}
                    >
                      <div>
                        📦 <strong>Gudang Potong Stok:</strong>{' '}
                        {st.effectiveWarehouse ? (
                          <span>
                            {st.effectiveWarehouse.code} - {st.effectiveWarehouse.name}{' '}
                            {st.usesDefaultOutletWarehouse && (
                              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                                (Default Outlet)
                              </span>
                            )}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>Gudang Default Outlet</span>
                        )}
                      </div>
                      <div>
                        ⏱️ <strong>Waktu Potong Bahan:</strong>{' '}
                        <span style={{ fontWeight: 700, color: triggerMeta.color }}>
                          {triggerMeta.shortLabel}
                        </span>
                      </div>
                      {(st.stationType === 'PRINT' || st.stationType === 'CHECKER_PRINT') && (
                        <div>
                          🖨️ <strong>Printer IP/Port:</strong>{' '}
                          {st.printerIp ? `${st.printerIp}:${st.printerPort || 9100}` : 'Browser / WebUSB ESC-POS'}
                        </div>
                      )}
                    </div>

                    {/* Routing Rules Summary */}
                    <div style={{ marginTop: '12px' }}>
                      <div
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          color: 'var(--text-muted)',
                          marginBottom: '6px',
                        }}
                      >
                        ATURAN ROUTING MENU
                      </div>

                      {st.isCatchAll ? (
                        <div
                          style={{
                            padding: '8px 10px',
                            borderRadius: '8px',
                            background: 'rgba(16, 185, 129, 0.1)',
                            color: '#059669',
                            fontSize: '12px',
                            fontWeight: 700,
                          }}
                        >
                          🌐 Semua Kategori & Menu Masuk ke Stasiun Ini (Catch-All)
                          {st.excludedCategoryIds.length > 0 || st.excludedProductIds.length > 0
                            ? ` — kecuali ${st.excludedCategoryIds.length} kategori & ${st.excludedProductIds.length} produk dikecualikan`
                            : ''}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                          {st.includedCategoryIds.length > 0 && (
                            <div>
                              <span style={{ fontWeight: 700, color: '#059669' }}>✅ Kategori Masuk: </span>
                              {st.includedCategoryIds
                                .map((id) => categoryNameMap.get(id) || id)
                                .join(', ')}
                            </div>
                          )}
                          {st.includedProductIds.length > 0 && (
                            <div>
                              <span style={{ fontWeight: 700, color: '#2563eb' }}>🎯 Produk Spesifik: </span>
                              {st.includedProductIds
                                .map((id) => productNameMap.get(id) || id)
                                .join(', ')}
                            </div>
                          )}
                          {st.excludedCategoryIds.length > 0 && (
                            <div>
                              <span style={{ fontWeight: 700, color: '#d97706' }}>🚫 Kecuali Kategori: </span>
                              {st.excludedCategoryIds
                                .map((id) => categoryNameMap.get(id) || id)
                                .join(', ')}
                            </div>
                          )}
                          {st.excludedProductIds.length > 0 && (
                            <div>
                              <span style={{ fontWeight: 700, color: '#dc2626' }}>⛔ Kecuali Produk: </span>
                              {st.excludedProductIds
                                .map((id) => productNameMap.get(id) || id)
                                .join(', ')}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {canManage && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        paddingTop: '10px',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      <ActionMenu
                        items={[
                          {
                            label: locale === 'id' ? '✏️ Edit Konfigurasi & Routing' : '✏️ Edit Configuration & Routing',
                            onClick: () => openEditModal(st),
                          },
                          {
                            label: locale === 'id' ? '🗑️ Hapus Stasiun' : '🗑️ Delete Station',
                            danger: true,
                            onClick: () => setDeleteTarget(st),
                          },
                        ]}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* TAB 2: ROUTING SIMULATOR & PREVIEW */
        <div className="card" style={{ padding: '16px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
              marginBottom: '14px',
            }}
          >
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Cari nama menu, SKU, atau kategori...' : 'Search menu name, SKU, or category...'}
                style={{ minWidth: '280px' }}
                value={previewSearch}
                onChange={(e) => {
                  setPreviewSearch(e.target.value);
                  setPreviewPage(1);
                }}
              />
              <select
                className="form-input"
                style={{ width: '220px' }}
                value={previewFilter}
                onChange={(e) => {
                  setPreviewFilter(e.target.value as any);
                  setPreviewPage(1);
                }}
              >
                <option value="ALL">
                  {locale === 'id' ? `Semua Menu (${previewItems.length})` : `All Menus (${previewItems.length})`}
                </option>
                <option value="ROUTED">
                  {locale === 'id'
                    ? `✅ Sudah Ter-routing (${previewItems.filter((i) => i.matchedStations.length > 0).length})`
                    : `✅ Routed (${previewItems.filter((i) => i.matchedStations.length > 0).length})`}
                </option>
                <option value="UNROUTED">
                  {locale === 'id'
                    ? `⚠️ Belum Masuk Stasiun Mana Pun (${previewItems.filter((i) => i.matchedStations.length === 0).length})`
                    : `⚠️ Unrouted (${previewItems.filter((i) => i.matchedStations.length === 0).length})`}
                </option>
              </select>
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => fetchRoutingPreview(selectedOutletId)}
            >
              🔄 {locale === 'id' ? 'Segarkan Simulasi' : 'Refresh Simulation'}
            </button>
          </div>

          {loadingPreview ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
              {locale === 'id' ? 'Menghitung simulasi routing menu ke stasiun dapur...' : 'Calculating menu routing simulation...'}
            </div>
          ) : (
            <>
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>{locale === 'id' ? 'Nama Menu / Produk' : 'Menu / Product Name'}</th>
                      <th>{locale === 'id' ? 'Kategori' : 'Category'}</th>
                      <th>{locale === 'id' ? 'Stasiun Tujuan (Automatic Split Ticket)' : 'Target Station (Auto Split Ticket)'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedPreviewItems.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Tidak ada produk yang cocok dengan filter.' : 'No products match the filter.'}
                        </td>
                      </tr>
                    ) : (
                      paginatedPreviewItems.map((item) => (
                        <tr key={item.productId}>
                          <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{item.sku}</td>
                          <td>
                            <div style={{ fontWeight: 700 }}>
                              {item.name}{' '}
                              {item.isAddon && (
                                <span
                                  style={{
                                    fontSize: '10px',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    background: 'rgba(139, 92, 246, 0.14)',
                                    color: '#7c3aed',
                                    marginLeft: '4px',
                                  }}
                                >
                                  ➕ Add-on
                                </span>
                              )}
                            </div>
                          </td>
                          <td>{item.categoryName}</td>
                          <td>
                            {item.matchedStations.length === 0 ? (
                              <span
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  padding: '4px 8px',
                                  borderRadius: '6px',
                                  background: 'rgba(245, 158, 11, 0.15)',
                                  color: '#d97706',
                                }}
                              >
                                ⚠️ Tidak Masuk ke Stasiun Dapur Mana Pun
                              </span>
                            ) : (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                {item.matchedStations.map((ms) => (
                                  <div
                                    key={ms.stationId}
                                    style={{
                                      padding: '4px 10px',
                                      borderRadius: '8px',
                                      background: 'rgba(16, 185, 129, 0.12)',
                                      border: '1px solid rgba(16, 185, 129, 0.3)',
                                      fontSize: '11px',
                                    }}
                                  >
                                    <strong style={{ color: '#059669' }}>
                                      [{ms.code}] {ms.name}
                                    </strong>{' '}
                                    <span style={{ color: 'var(--text-muted)' }}>
                                      ({ms.reason} • Gudang: {ms.effectiveWarehouseName})
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={previewPage}
                totalItems={filteredPreviewItems.length}
                pageSize={previewPageSize}
                onPageChange={setPreviewPage}
                onPageSizeChange={(s: number) => {
                  setPreviewPageSize(s);
                  setPreviewPage(1);
                }}
              />
            </>
          )}
        </div>
      )}

      {/* MODAL CREATE / EDIT KITCHEN STATION */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div
          className="modal-content"
          style={{ maxWidth: '760px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
              {editingStation
                ? `✏️ Edit Stasiun Dapur [${editingStation.code}]`
                : '🍳 Tambah Stasiun Dapur / Bar Baru'}
            </h3>
            <button type="button" className="modal-close" onClick={() => setModalOpen(false)}>
              ✕
            </button>
          </div>

          <form onSubmit={handleSaveStation}>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Basic Identity */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Kode Stasiun *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="ST-HOT"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">Nama Stasiun Kerja *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Contoh: Dapur Utama (Hot Kitchen), Bar & Beverage"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
              </div>

              {/* Station Type, Warehouse & Stock Deduction Trigger */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Tipe Stasiun *</label>
                  <select
                    className="form-input"
                    value={form.stationType}
                    onChange={(e) => {
                      const stationType = e.target.value as KitchenStationType;
                      setForm({
                        ...form,
                        stationType,
                        deductTrigger:
                          stationType === 'KITCHEN' ? 'ON_START_COOKING' : 'ON_SEND_ORDER',
                      });
                    }}
                  >
                    <option value="KITCHEN">🖥️ KITCHEN (Layar KDS Interaktif)</option>
                    <option value="PRINT">🖨️ PRINT (Printer Thermal Dapur)</option>
                    <option value="CHECKER_PRINT">✅ CHECKER_PRINT (Layar Checker + Print)</option>
                  </select>
                </div>

                <div>
                  <label className="form-label">Waktu Pemotongan Stok Bahan (BoM KiT) *</label>
                  <select
                    className="form-input"
                    value={form.deductTrigger}
                    onChange={(e) =>
                      setForm({ ...form, deductTrigger: e.target.value as StockDeductTrigger })
                    }
                  >
                    <option value="ON_START_COOKING">
                      🔥 Saat Koki Klik "Mulai Masak" (ON_START_COOKING)
                    </option>
                    <option value="ON_SEND_ORDER">
                      📤 Saat Pesanan Dikirim ke Dapur (ON_SEND_ORDER)
                    </option>
                    <option value="ON_PAYMENT">
                      💳 Saat Pembayaran Lunas di Kasir (ON_PAYMENT)
                    </option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Gudang Pemotongan Bahan Baku</label>
                  <select
                    className="form-input"
                    value={form.warehouseId}
                    onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
                  >
                    <option value="">
                      🔄 Otomatis Ikut Gudang Utama (Default) Outlet Aktif
                    </option>
                    {outletWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        📦 {w.code} - {w.name} {w.isDefault ? '(Default)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                  <div>
                    <label className="form-label">IP Printer Thermal (Opsional)</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="192.168.1.201"
                      value={form.printerIp}
                      onChange={(e) => setForm({ ...form, printerIp: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label">Port</label>
                    <input
                      type="number"
                      className="form-input"
                      value={form.printerPort}
                      onChange={(e) =>
                        setForm({ ...form, printerPort: Number(e.target.value) || 9100 })
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Routing Rules Section */}
              <div
                style={{
                  padding: '14px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-subtle, rgba(148, 163, 184, 0.05))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 800 }}>
                    🧭 Aturan Routing Menu ke Stasiun Ini
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {locale === 'id'
                      ? 'Kosongkan kategori & produk yang diikutkan apabila stasiun ini menerima Semua Menu (Catch-All / Checker Central).'
                      : 'Leave categories & products blank if this station receives All Menus (Catch-All / Central Checker).'}
                  </div>
                </div>

                {/* Included & Excluded Categories */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label className="form-label" style={{ color: '#059669' }}>
                      ✅ {locale === 'id' ? `Kategori Menu yang Masuk (${form.includedCategoryIds.length})` : `Included Categories (${form.includedCategoryIds.length})`}
                    </label>
                    <div
                      style={{
                        maxHeight: '150px',
                        overflowY: 'auto',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        padding: '8px',
                        background: 'var(--bg-surface)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '6px',
                      }}
                    >
                      {categories.map((cat) => {
                        const selected = form.includedCategoryIds.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() =>
                              setForm({
                                ...form,
                                includedCategoryIds: toggleIdInArray(
                                  form.includedCategoryIds,
                                  cat.id,
                                ),
                              })
                            }
                            style={{
                              padding: '4px 10px',
                              borderRadius: '999px',
                              fontSize: '11px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: selected
                                ? '1px solid #10b981'
                                : '1px solid var(--border-subtle)',
                              background: selected
                                ? 'rgba(16, 185, 129, 0.16)'
                                : 'transparent',
                              color: selected ? '#059669' : 'var(--text-main)',
                            }}
                          >
                            {selected ? '✓ ' : '+ '}
                            {cat.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="form-label" style={{ color: '#d97706' }}>
                      🚫 {locale === 'id' ? `Pengecualian Kategori (${form.excludedCategoryIds.length})` : `Excluded Categories (${form.excludedCategoryIds.length})`}
                    </label>
                    <div
                      style={{
                        maxHeight: '150px',
                        overflowY: 'auto',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        padding: '8px',
                        background: 'var(--bg-surface)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '6px',
                      }}
                    >
                      {categories.map((cat) => {
                        const selected = form.excludedCategoryIds.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() =>
                              setForm({
                                ...form,
                                excludedCategoryIds: toggleIdInArray(
                                  form.excludedCategoryIds,
                                  cat.id,
                                ),
                              })
                            }
                            style={{
                              padding: '4px 10px',
                              borderRadius: '999px',
                              fontSize: '11px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: selected
                                ? '1px solid #f59e0b'
                                : '1px solid var(--border-subtle)',
                              background: selected
                                ? 'rgba(245, 158, 11, 0.16)'
                                : 'transparent',
                              color: selected ? '#d97706' : 'var(--text-main)',
                            }}
                          >
                            {selected ? '✕ ' : '+ '}
                            {cat.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Specific Products Search & Pick */}
                <div>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="🔍 Cari produk spesifik untuk diikutkan atau dikecualikan (contoh: Air Mineral Botol)..."
                    value={productSearchInModal}
                    onChange={(e) => setProductSearchInModal(e.target.value)}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label className="form-label" style={{ color: '#2563eb' }}>
                      🎯 Produk Spesifik Masuk ({form.includedProductIds.length})
                    </label>
                    <div
                      style={{
                        maxHeight: '150px',
                        overflowY: 'auto',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        padding: '8px',
                        background: 'var(--bg-surface)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '6px',
                      }}
                    >
                      {filteredModalProducts.map((prod) => {
                        const selected = form.includedProductIds.includes(prod.id);
                        return (
                          <button
                            key={prod.id}
                            type="button"
                            onClick={() =>
                              setForm({
                                ...form,
                                includedProductIds: toggleIdInArray(
                                  form.includedProductIds,
                                  prod.id,
                                ),
                              })
                            }
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              border: selected
                                ? '1px solid #3b82f6'
                                : '1px solid var(--border-subtle)',
                              background: selected
                                ? 'rgba(59, 130, 246, 0.16)'
                                : 'transparent',
                              color: selected ? '#2563eb' : 'var(--text-main)',
                            }}
                          >
                            {selected ? '✓ ' : '+ '}
                            {prod.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="form-label" style={{ color: '#dc2626' }}>
                      ⛔ {locale === 'id' ? `Pengecualian Produk Spesifik (${form.excludedProductIds.length})` : `Excluded Specific Products (${form.excludedProductIds.length})`}
                    </label>
                    <div
                      style={{
                        maxHeight: '150px',
                        overflowY: 'auto',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        padding: '8px',
                        background: 'var(--bg-surface)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '6px',
                      }}
                    >
                      {filteredModalProducts.map((prod) => {
                        const selected = form.excludedProductIds.includes(prod.id);
                        return (
                          <button
                            key={prod.id}
                            type="button"
                            onClick={() =>
                              setForm({
                                ...form,
                                excludedProductIds: toggleIdInArray(
                                  form.excludedProductIds,
                                  prod.id,
                                ),
                              })
                            }
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              border: selected
                                ? '1px solid #ef4444'
                                : '1px solid var(--border-subtle)',
                              background: selected
                                ? 'rgba(239, 68, 68, 0.16)'
                                : 'transparent',
                              color: selected ? '#dc2626' : 'var(--text-main)',
                            }}
                          >
                            {selected ? '⛔ ' : '+ '}
                            {prod.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                {locale === 'id' ? 'Stasiun Dapur Aktif Menerima Tiket Pesanan' : 'Active Kitchen Station (Receives Orders)'}
              </label>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setModalOpen(false)}
              >
                {locale === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving
                  ? (locale === 'id' ? 'Menyimpan...' : 'Saving...')
                  : (locale === 'id' ? 'Simpan Stasiun' : 'Save Station')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* CONFIRM DELETE MODAL */}
      <ConfirmationModal
        isOpen={Boolean(deleteTarget)}
        title={locale === 'id' ? `Hapus Stasiun "${deleteTarget?.name || ''}"?` : `Delete Station "${deleteTarget?.name || ''}"?`}
        message={locale === 'id'
          ? 'Stasiun dapur ini akan dihapus permanen (atau dinonaktifkan apabila sudah memiliki riwayat tiket dapur).'
          : 'This kitchen station will be permanently deleted (or deactivated if it already has kitchen ticket history).'}
        confirmLabel={locale === 'id' ? 'Ya, Hapus' : 'Yes, Delete'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

