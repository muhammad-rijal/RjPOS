'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { hardwareManager } from '@/lib/hardware/hardware-manager';

async function apiFetch<T = any>(path: string, options?: RequestInit): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const body = options?.body ? JSON.parse(String(options.body)) : undefined;
  if (method === 'POST') return api.post<T>(path, body);
  if (method === 'PUT') return api.put<T>(path, body);
  if (method === 'DELETE') return api.delete<T>(path);
  return api.get<T>(path);
}

interface OutletOption {
  id: string;
  code: string;
  name: string;
  outletType: 'RETAIL' | 'RESTAURANT';
}

interface KitchenStation {
  id: string;
  code: string;
  name: string;
  stationType: string;
  deductTrigger: 'ON_START_COOKING' | 'ON_SEND_ORDER' | 'ON_PAYMENT';
  isChecker?: boolean;
  effectiveWarehouse?: { id: string; code: string; name: string } | null;
}

interface KdsTicketItem {
  id: string;
  ticketId: string;
  salesOrderLineId: string;
  productId: string;
  productName: string;
  productSku: string;
  variantName: string | null;
  uomName: string;
  isAddon: boolean;
  parentLineId: string | null;
  quantity: number;
  notes: string | null;
  status: 'NEW' | 'COOKING' | 'DONE' | 'CHECKED' | 'VOIDED';
  cookingStartedAt: string | null;
  doneAt: string | null;
  checkedAt: string | null;
  hasKitBom: boolean;
  isCheckerScreen?: boolean;
  stationName?: string;
  stationCode?: string;
  kitBom?: {
    id: string;
    code: string;
    name: string;
    yieldQuantity: number;
    items: Array<{
      id: string;
      quantity: number;
      product: { id: string; name: string; sku: string };
      uom: { id: string; code: string; name: string };
    }>;
  } | null;
}

interface KdsTicket {
  id: string;
  ticketNumber: string;
  roundNumber: number;
  isAdditional: boolean;
  isCheckerScreen?: boolean;
  createdAt: string;
  elapsedMinutes: number;
  isOverdue: boolean;
  isWarning: boolean;
  ticketStatus: 'NEW' | 'COOKING' | 'DONE' | 'COMPLETED';
  station: {
    id: string;
    code: string;
    name: string;
    stationType: string;
    deductTrigger: string;
    warehouse?: { id: string; code: string; name: string } | null;
  };
  order: {
    id: string;
    orderNumber: string;
    diningType: 'DINE_IN' | 'TAKE_AWAY' | 'DELIVERY';
    tableCode: string | null;
    tableName: string | null;
    sectionName: string | null;
    guestCount: number;
    customerName: string;
    waiterName: string;
  };
  items: KdsTicketItem[];
}

interface MenuAvailabilityItem {
  productId: string;
  sku: string;
  name: string;
  type: string;
  isAddon: boolean;
  categoryName: string;
  sellingPrice: number;
  takeawayPackagingFee: number;
  isSoldOut: boolean;
  isActiveInOutlet: boolean;
}

interface FoodWasteRecord {
  id: string;
  salesOrderId: string | null;
  quantity: number;
  unitCost: number;
  totalCost: number;
  reason: string;
  createdAt: string;
  product: {
    id: string;
    sku: string;
    name: string;
    baseUom?: { code: string; name: string } | null;
  };
  outlet?: { id: string; code: string; name: string } | null;
  warehouse?: { id: string; code: string; name: string } | null;
  loggedBy?: { id: string; displayName: string; email: string } | null;
}

export default function KitchenDisplaySystemPage() {
  const { locale } = useI18n();
  const isId = locale === 'id';
  const { showToast } = useToast();

  // Outlets & Active Outlet state
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [stations, setStations] = useState<KitchenStation[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string>('ALL');

  // Main Page Tabs: 'KDS' | 'MENU_86' | 'FOOD_WASTE'
  const [activeTab, setActiveTab] = useState<'KDS' | 'MENU_86' | 'FOOD_WASTE'>('KDS');

  // KDS Board state
  const [viewMode, setViewMode] = useState<'ACTIVE' | 'COMPLETED'>('ACTIVE');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [tickets, setTickets] = useState<KdsTicket[]>([]);
  const [kdsSummary, setKdsSummary] = useState({
    totalTickets: 0,
    newTickets: 0,
    cookingTickets: 0,
    doneTickets: 0,
    overdueTickets: 0,
    additionalRoundTickets: 0,
  });
  const [loadingKds, setLoadingKds] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);

  // Menu "86" Availability state
  const [menuItems, setMenuItems] = useState<MenuAvailabilityItem[]>([]);
  const [menuSummary, setMenuSummary] = useState({ totalItems: 0, soldOutCount: 0, availableCount: 0 });
  const [menuSearch, setMenuSearch] = useState<string>('');
  const [menuFilter, setMenuFilter] = useState<'ALL' | 'SOLD_OUT' | 'AVAILABLE'>('ALL');
  const [loadingMenu, setLoadingMenu] = useState<boolean>(false);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [menuPage, setMenuPage] = useState<number>(1);
  const [menuLimit, setMenuLimit] = useState<number>(15);

  // Food Waste Log state
  const [wasteLogs, setWasteLogs] = useState<FoodWasteRecord[]>([]);
  const [wasteSummary, setWasteSummary] = useState({ totalRecords: 0, totalWasteQty: 0, totalWasteCost: 0 });
  const [wasteSearch, setWasteSearch] = useState<string>('');
  const [loadingWaste, setLoadingWaste] = useState<boolean>(false);
  const [wastePage, setWastePage] = useState<number>(1);
  const [wasteLimit, setWasteLimit] = useState<number>(15);

  // Void KDS Item Modal state
  const [voidModalOpen, setVoidModalOpen] = useState<boolean>(false);
  const [voidTarget, setVoidTarget] = useState<{
    item: KdsTicketItem;
    ticket: KdsTicket;
  } | null>(null);
  const [voidReason, setVoidReason] = useState<string>('');
  const [submittingVoid, setSubmittingVoid] = useState<boolean>(false);

  // Recipe BoM Detail / Print Slip Modal state
  const [recipeModalItem, setRecipeModalItem] = useState<KdsTicketItem | null>(null);
  const [printTicketModal, setPrintTicketModal] = useState<KdsTicket | null>(null);

  // Bump Ticket Confirmation Modal state
  const [bumpConfirm, setBumpConfirm] = useState<{
    ticket: KdsTicket;
    targetStatus: 'COOKING' | 'DONE' | 'CHECKED';
  } | null>(null);

  const selectedOutlet = useMemo(
    () => outlets.find((o) => o.id === selectedOutletId) ?? null,
    [outlets, selectedOutletId],
  );

  // Load Outlets on mount
  useEffect(() => {
    let mounted = true;
    async function initOutlets() {
      try {
        const res = await apiFetch<any>('/company/outlets');
        const list: OutletOption[] = (Array.isArray(res) ? res : res?.items || []).map((o: any) => ({
          id: o.id,
          code: o.code,
          name: o.name,
          outletType: o.outletType === 'RESTAURANT' ? 'RESTAURANT' : 'RETAIL',
        }));
        if (!mounted) return;
        setOutlets(list);

        const storedOutletId =
          typeof window !== 'undefined' ? localStorage.getItem('rjpos_active_outlet_id') : null;
        const firstResto = list.find((o) => o.outletType === 'RESTAURANT');
        const matchedStored = list.find((o) => o.id === storedOutletId);

        if (matchedStored && matchedStored.outletType === 'RESTAURANT') {
          setSelectedOutletId(matchedStored.id);
        } else if (firstResto) {
          setSelectedOutletId(firstResto.id);
        } else if (list[0]) {
          setSelectedOutletId(list[0].id);
        }
      } catch (err: any) {
        showToast(err?.message || (isId ? 'Gagal memuat daftar cabang' : 'Failed to load outlets'), 'error');
      }
    }
    initOutlets();
    return () => {
      mounted = false;
    };
  }, [isId, showToast]);

  // Load Stations when Outlet changes
  const fetchStations = useCallback(async () => {
    if (!selectedOutletId) return;
    try {
      const data = await apiFetch<KitchenStation[]>(
        `/restaurant/stations?outletId=${encodeURIComponent(selectedOutletId)}`,
      );
      setStations(Array.isArray(data) ? data : []);
    } catch {
      setStations([]);
    }
  }, [selectedOutletId]);

  // Load KDS Tickets
  const fetchKdsTickets = useCallback(
    async (silent = false) => {
      if (!selectedOutletId) return;
      if (!silent) setLoadingKds(true);
      try {
        const params = new URLSearchParams({
          outletId: selectedOutletId,
          viewMode,
        });
        if (selectedStationId && selectedStationId !== 'ALL') {
          params.set('stationId', selectedStationId);
        }
        if (searchQuery.trim()) {
          params.set('search', searchQuery.trim());
        }
        const res = await apiFetch<{
          summary: typeof kdsSummary;
          tickets: KdsTicket[];
        }>(`/restaurant/kds/tickets?${params.toString()}`);

        setTickets(res?.tickets || []);
        if (res?.summary) {
          setKdsSummary(res.summary);
        }
      } catch (err: any) {
        if (!silent) {
          showToast(
            err?.message || (isId ? 'Gagal memuat tiket KDS dapur' : 'Failed to load KDS tickets'),
            'error',
          );
        }
      } finally {
        if (!silent) setLoadingKds(false);
      }
    },
    [selectedOutletId, selectedStationId, viewMode, searchQuery, isId, showToast],
  );

  // Load Menu "86" Availability
  const fetchMenuAvailability = useCallback(async () => {
    if (!selectedOutletId) return;
    setLoadingMenu(true);
    try {
      const params = new URLSearchParams({ outletId: selectedOutletId });
      if (menuSearch.trim()) params.set('search', menuSearch.trim());
      const res = await apiFetch<{
        totalItems: number;
        soldOutCount: number;
        availableCount: number;
        items: MenuAvailabilityItem[];
      }>(`/restaurant/kds/menu-availability?${params.toString()}`);
      setMenuItems(res?.items || []);
      setMenuSummary({
        totalItems: res?.totalItems || 0,
        soldOutCount: res?.soldOutCount || 0,
        availableCount: res?.availableCount || 0,
      });
    } catch (err: any) {
      showToast(
        err?.message || (isId ? 'Gagal memuat status ketersediaan menu' : 'Failed to load menu availability'),
        'error',
      );
    } finally {
      setLoadingMenu(false);
    }
  }, [selectedOutletId, menuSearch, isId, showToast]);

  // Load Food Waste Logs
  const fetchFoodWasteLogs = useCallback(async () => {
    if (!selectedOutletId) return;
    setLoadingWaste(true);
    try {
      const params = new URLSearchParams({ outletId: selectedOutletId });
      if (wasteSearch.trim()) params.set('search', wasteSearch.trim());
      const res = await apiFetch<{
        summary: { totalRecords: number; totalWasteQty: number; totalWasteCost: number };
        items: FoodWasteRecord[];
      }>(`/restaurant/food-waste?${params.toString()}`);
      setWasteLogs(res?.items || []);
      if (res?.summary) setWasteSummary(res.summary);
    } catch (err: any) {
      showToast(
        err?.message || (isId ? 'Gagal memuat log food waste' : 'Failed to load food waste logs'),
        'error',
      );
    } finally {
      setLoadingWaste(false);
    }
  }, [selectedOutletId, wasteSearch, isId, showToast]);

  useEffect(() => {
    fetchStations();
  }, [fetchStations]);

  useEffect(() => {
    if (activeTab === 'KDS') {
      fetchKdsTickets();
    } else if (activeTab === 'MENU_86') {
      fetchMenuAvailability();
    } else if (activeTab === 'FOOD_WASTE') {
      fetchFoodWasteLogs();
    }
  }, [activeTab, fetchKdsTickets, fetchMenuAvailability, fetchFoodWasteLogs]);

  // Live Auto-Refresh every 10 seconds when on KDS tab
  useEffect(() => {
    if (!autoRefresh || activeTab !== 'KDS' || !selectedOutletId) return;
    const timer = setInterval(() => {
      fetchKdsTickets(true);
    }, 10000);
    return () => clearInterval(timer);
  }, [autoRefresh, activeTab, selectedOutletId, fetchKdsTickets]);

  // Handle Single Item Status Transition
  const handleItemStatusChange = async (
    item: KdsTicketItem,
    nextStatus: 'COOKING' | 'DONE' | 'CHECKED',
  ) => {
    setBusyItemId(item.id);
    try {
      const res = await apiFetch<{
        item: any;
        bomDeducted: boolean;
        componentsDeducted: number;
      }>(`/restaurant/kds/items/${item.id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });

      if (nextStatus === 'COOKING') {
        showToast(
          res.bomDeducted
            ? isId
              ? `Mulai memasak "${item.productName}" — ${res.componentsDeducted} bahan baku BoM KiT otomatis dipotong.`
              : `Started cooking "${item.productName}" — ${res.componentsDeducted} KiT BoM ingredients deducted.`
            : isId
            ? `Status "${item.productName}" diubah ke SEDANG DIMASAK.`
            : `"${item.productName}" marked as COOKING.`,
          'success',
        );
      } else if (nextStatus === 'DONE') {
        showToast(
          isId
            ? `Menu "${item.productName}" selesai dimasak (SIAP SAJI).`
            : `"${item.productName}" is ready to serve (DONE).`,
          'success',
        );
      } else if (nextStatus === 'CHECKED') {
        showToast(
          isId
            ? `Menu "${item.productName}" telah disajikan ke meja (CHECKED).`
            : `"${item.productName}" marked as served (CHECKED).`,
          'success',
        );
      }

      await fetchKdsTickets(true);
    } catch (err: any) {
      showToast(
        err?.message || (isId ? 'Gagal memperbarui status item KDS' : 'Failed to update KDS item status'),
        'error',
      );
    } finally {
      setBusyItemId(null);
    }
  };

  // Handle Bump Entire Ticket
  const handleConfirmBumpTicket = async () => {
    if (!bumpConfirm) return;
    const { ticket, targetStatus } = bumpConfirm;
    setBusyTicketId(ticket.id);
    try {
      const res = await apiFetch<{
        updatedCount: number;
        totalComponentsDeducted: number;
      }>(`/restaurant/kds/tickets/${ticket.id}/bump`, {
        method: 'PUT',
        body: JSON.stringify({ targetStatus }),
      });

      showToast(
        isId
          ? `Tiket ${ticket.ticketNumber} (${res.updatedCount} item) diperbarui ke ${targetStatus}${
              res.totalComponentsDeducted > 0
                ? ` • ${res.totalComponentsDeducted} bahan BoM KiT dipotong`
                : ''
            }`
          : `Ticket ${ticket.ticketNumber} (${res.updatedCount} items) bumped to ${targetStatus}`,
        'success',
      );
      setBumpConfirm(null);
      await fetchKdsTickets(true);
    } catch (err: any) {
      showToast(
        err?.message || (isId ? 'Gagal memperbarui tiket dapur' : 'Failed to bump kitchen ticket'),
        'error',
      );
    } finally {
      setBusyTicketId(null);
    }
  };

  // Handle Void Item Submit
  const handleVoidSubmit = async () => {
    if (!voidTarget) return;
    if (!voidReason.trim()) {
      showToast(
        isId ? 'Alasan pembatalan (void) wajib diisi!' : 'Void reason is required!',
        'warning',
      );
      return;
    }

    setSubmittingVoid(true);
    try {
      const res = await apiFetch<{
        noAutoRestockApplied: boolean;
        message: string;
      }>(`/restaurant/kds/items/${voidTarget.item.id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: voidReason.trim() }),
      });

      showToast(
        res?.message ||
          (isId ? 'Item pesanan dapur berhasil dibatalkan (VOID).' : 'Kitchen item voided.'),
        res?.noAutoRestockApplied ? 'warning' : 'success',
      );
      setVoidModalOpen(false);
      setVoidTarget(null);
      setVoidReason('');
      await fetchKdsTickets(true);
    } catch (err: any) {
      showToast(
        err?.message || (isId ? 'Gagal membatalkan item KDS' : 'Failed to void KDS item'),
        'error',
      );
    } finally {
      setSubmittingVoid(false);
    }
  };

  // Handle Quick Toggle Menu "86" Sold Out
  const handleToggleSoldOut = async (item: MenuAvailabilityItem) => {
    if (!selectedOutletId) return;
    setBusyProductId(item.productId);
    try {
      const nextSoldOut = !item.isSoldOut;
      await apiFetch(`/restaurant/kds/menu-availability/${item.productId}`, {
        method: 'PUT',
        body: JSON.stringify({
          outletId: selectedOutletId,
          isSoldOut: nextSoldOut,
        }),
      });

      showToast(
        nextSoldOut
          ? isId
            ? `🚫 Menu "${item.name}" ditandai HABIS HARI INI ("86") dan otomatis dikunci di layar POS!`
            : `🚫 "${item.name}" marked as SOLD OUT ("86") on POS!`
          : isId
          ? `✅ Menu "${item.name}" kembali TERSEDIA untuk dipesan di POS.`
          : `✅ "${item.name}" is now AVAILABLE on POS.`,
        nextSoldOut ? 'warning' : 'success',
      );
      await fetchMenuAvailability();
    } catch (err: any) {
      showToast(
        err?.message || (isId ? 'Gagal mengubah status menu 86' : 'Failed to toggle Sold Out status'),
        'error',
      );
    } finally {
      setBusyProductId(null);
    }
  };

  // Filtered & Paginated Menu 86 items
  const filteredMenuItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (menuFilter === 'SOLD_OUT' && !item.isSoldOut) return false;
      if (menuFilter === 'AVAILABLE' && item.isSoldOut) return false;
      return true;
    });
  }, [menuItems, menuFilter]);

  const paginatedMenuItems = useMemo(() => {
    const start = (menuPage - 1) * menuLimit;
    return filteredMenuItems.slice(start, start + menuLimit);
  }, [filteredMenuItems, menuPage, menuLimit]);

  const paginatedWasteLogs = useMemo(() => {
    const start = (wastePage - 1) * wasteLimit;
    return wasteLogs.slice(start, start + wasteLimit);
  }, [wasteLogs, wastePage, wasteLimit]);

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(val || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* STANDARD PAGE HEADER */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '24px', margin: 0 }}>
              👨‍🍳 {isId ? 'Layar Dapur (Kitchen Display System)' : 'Kitchen Display System (KDS)'}
            </h1>
            <span className={`badge ${autoRefresh ? 'badge-success' : 'badge-neutral'}`}>
              {autoRefresh ? (isId ? '● LIVE 10dtk' : '● LIVE 10s') : isId ? '○ DIJEDA' : '○ PAUSED'}
            </span>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
            {isId
              ? 'Pantau tiket pesanan per stasiun dapur, picu pemotongan bahan baku resep (BoM KiT), saklar cepat Menu Habis ("86"), dan audit Food Waste.'
              : 'Monitor kitchen tickets per station, trigger BoM KiT raw ingredient deduction, toggle Menu Sold Out ("86"), and audit Food Waste.'}
          </p>
        </div>

        {/* Outlet Selector & Live Controls */}
        <div className="page-header-actions">
          <div style={{ minWidth: '240px' }}>
            <select
              className="form-select"
              value={selectedOutletId}
              onChange={(e) => {
                setSelectedOutletId(e.target.value);
                setSelectedStationId('ALL');
              }}
            >
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  [{o.outletType === 'RESTAURANT' ? '🍽️ RESTO' : '🛒 RETAIL'}] {o.code} - {o.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setAutoRefresh((prev) => !prev)}
            title={isId ? 'Aktifkan/Nonaktifkan pembaruan otomatis 10 detik' : 'Toggle 10s auto-refresh'}
          >
            {autoRefresh
              ? isId
                ? '⏸️ Jeda Live'
                : '⏸️ Pause Live'
              : isId
              ? '▶️ Aktifkan Live'
              : '▶️ Resume Live'}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={!selectedOutletId}
            onClick={() => {
              const qs = new URLSearchParams({ outletId: selectedOutletId });
              if (selectedStationId !== 'ALL') qs.set('stationId', selectedStationId);
              window.open(
                `/restaurant/kds/kiosk?${qs.toString()}`,
                'rjpos_kds_kiosk',
                'width=1280,height=800',
              );
            }}
            title={isId ? 'Buka layar KDS penuh untuk monitor dapur' : 'Open full-screen KDS for kitchen monitor'}
          >
            🖥️ {isId ? 'Mode Kios' : 'Kiosk Mode'}
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (activeTab === 'KDS') fetchKdsTickets();
              else if (activeTab === 'MENU_86') fetchMenuAvailability();
              else fetchFoodWasteLogs();
            }}
          >
            🔄 {isId ? 'Muat Ulang' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* OUTLET TYPE GUARD BANNER IF RETAIL OUTLET IS SELECTED */}
      {selectedOutlet && selectedOutlet.outletType === 'RETAIL' && (
        <div
          className="card"
          style={{
            padding: '16px 20px',
            background: 'var(--color-warning-bg)',
            border: '1px solid var(--color-warning)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontSize: '22px' }}>ℹ️</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)' }}>
                {isId
                  ? `Cabang "${selectedOutlet.name}" bertipe RETAIL (Kasir Langsung Tanpa Dapur)`
                  : `Outlet "${selectedOutlet.name}" is in RETAIL Mode (Direct Cashier Without Kitchen)`}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {isId
                  ? 'Tiket KDS hanya dihasilkan dari cabang bertipe RESTAURANT. Pilih cabang Restoran untuk memantau antrean masakan.'
                  : 'KDS tickets are generated on RESTAURANT outlets. Switch to a Restaurant outlet to monitor active kitchen orders.'}
              </div>
            </div>
          </div>
          {outlets.some((o) => o.outletType === 'RESTAURANT') && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                const resto = outlets.find((o) => o.outletType === 'RESTAURANT');
                if (resto) setSelectedOutletId(resto.id);
              }}
            >
              🍽️ {isId ? 'Beralih ke Cabang Restoran' : 'Switch to Restaurant Outlet'}
            </button>
          )}
        </div>
      )}

      {/* MAIN NAVIGATION TABS */}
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
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'KDS' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveTab('KDS')}
          >
            <span>🔥 {isId ? 'Antrean Tiket Dapur (KDS)' : 'Kitchen Tickets (KDS)'}</span>
            <span className="badge badge-neutral" style={{ marginLeft: '4px' }}>
              {kdsSummary.totalTickets}
            </span>
          </button>

          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'MENU_86' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setActiveTab('MENU_86');
              setMenuPage(1);
            }}
          >
            <span>🚫 {isId ? 'Kontrol Menu Habis ("86")' : 'Menu Sold-Out ("86")'}</span>
            {menuSummary.soldOutCount > 0 && (
              <span className="badge badge-danger" style={{ marginLeft: '4px' }}>
                {menuSummary.soldOutCount} {isId ? 'Habis' : 'Sold Out'}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'FOOD_WASTE' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setActiveTab('FOOD_WASTE');
              setWastePage(1);
            }}
          >
            <span>🗑️ {isId ? 'Log Food Waste & Void (No Auto-Restock)' : 'Food Waste & Void Log'}</span>
          </button>
        </div>

        {activeTab === 'KDS' && (
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'ACTIVE' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setViewMode('ACTIVE')}
            >
              🔥 {isId ? 'Antrean Aktif' : 'Active Queue'}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'COMPLETED' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setViewMode('COMPLETED')}
            >
              ✅ {isId ? 'Riwayat Selesai' : 'Completed'}
            </button>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: LIVE KDS BOARD                                                 */}
      {/* ===================================================================== */}
      {activeTab === 'KDS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* KPI SUMMARY STRIP */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '12px',
            }}
          >
            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isId ? 'ANTRIAN BARU (NEW)' : 'NEW ORDERS'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                {kdsSummary.newTickets}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {isId ? 'Menunggu mulai dimasak' : 'Waiting to start cooking'}
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isId ? 'SEDANG DIMASAK (COOKING)' : 'COOKING NOW'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-warning)', marginTop: '4px' }}>
                {kdsSummary.cookingTickets}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {isId ? 'Bahan baku BoM KiT terpotong' : 'KiT BoM ingredients deducted'}
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isId ? 'SIAP SAJI (DONE / PASS)' : 'READY TO SERVE'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                {kdsSummary.doneTickets}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {isId ? 'Siap diantar oleh Waiter' : 'Ready for waiter pickup'}
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isId ? 'PESANAN TAMBAHAN (ROUND #2+)' : 'ADDITIONAL ROUNDS (#2+)'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                {kdsSummary.additionalRoundTickets}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {isId ? 'Tambahan dari meja aktif' : 'Delta orders from occupied tables'}
              </div>
            </div>

            <div
              className="card"
              style={{
                padding: '16px',
                borderColor: kdsSummary.overdueTickets > 0 ? 'var(--color-danger)' : 'var(--border-subtle)',
                background: kdsSummary.overdueTickets > 0 ? 'var(--color-danger-bg)' : 'var(--bg-surface)',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-danger)' }}>
                {isId ? 'MELEWATI TARGET (>15 MNT)' : 'OVERDUE (>15 MINS)'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                {kdsSummary.overdueTickets}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {isId ? 'Prioritaskan penyelesaian' : 'Prioritize completion'}
              </div>
            </div>
          </div>

          {/* FILTER BAR: STATION SELECTOR + SEARCH */}
          <div
            className="card"
            style={{
              padding: '14px 16px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            {/* Station Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                className={`btn btn-sm ${selectedStationId === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSelectedStationId('ALL')}
              >
                🍳 {isId ? 'Semua Stasiun Dapur' : 'All Kitchen Stations'}
              </button>
              {stations.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className={`btn btn-sm ${selectedStationId === st.id ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSelectedStationId(st.id)}
                >
                  {st.stationType === 'BAR'
                    ? '🍹'
                    : st.stationType === 'PASTRY'
                    ? '🥐'
                    : st.stationType === 'CHECKER_PRINT'
                    ? '📋'
                    : '🔥'}{' '}
                  {st.name} ({st.code})
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div style={{ minWidth: '260px', flex: '0 1 320px' }}>
              <input
                type="text"
                className="form-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isId
                    ? '🔍 Cari meja, nomor tiket, atau menu...'
                    : '🔍 Search table, ticket #, or dish...'
                }
              />
            </div>
          </div>

          {/* KDS TICKETS GRID */}
          {loadingKds ? (
            <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
              ⏳ {isId ? 'Memuat antrean tiket dapur...' : 'Loading kitchen tickets...'}
            </div>
          ) : tickets.length === 0 ? (
            <div
              className="card"
              style={{
                padding: '48px 24px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <div style={{ fontSize: '40px' }}>🍽️</div>
              <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>
                {viewMode === 'ACTIVE'
                  ? isId
                    ? 'Tidak Ada Antrean Masakan Aktif Saat Ini'
                    : 'No Active Kitchen Tickets Right Now'
                  : isId
                  ? 'Belum Ada Riwayat Tiket Selesai'
                  : 'No Completed Tickets Found'}
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)', maxWidth: '520px' }}>
                {isId
                  ? 'Saat kasir atau waiter menekan tombol "Kirim ke Dapur" di layar POS Restoran, tiket pesanan akan otomatis dipecah per stasiun dan tampil di sini secara real-time.'
                  : 'When a cashier or waiter clicks "Send to Kitchen" on the Restaurant POS, tickets are automatically split by station and appear here in real time.'}
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))',
                gap: '16px',
                alignItems: 'start',
              }}
            >
              {tickets.map((ticket) => {
                // Separate main dishes and child add-ons so child add-ons render indented under their parent dish
                const mainItems = ticket.items.filter((i) => !i.parentLineId);
                const childByParent = new Map<string, KdsTicketItem[]>();
                for (const item of ticket.items) {
                  if (item.parentLineId) {
                    const list = childByParent.get(item.parentLineId) || [];
                    list.push(item);
                    childByParent.set(item.parentLineId, list);
                  }
                }

                const borderColor = ticket.isOverdue
                  ? 'var(--color-danger)'
                  : ticket.isWarning
                  ? 'var(--color-warning)'
                  : ticket.ticketStatus === 'DONE'
                  ? 'var(--color-success)'
                  : 'var(--border-strong)';

                const cardGlow = ticket.isOverdue
                  ? '0 0 16px rgba(239, 68, 68, 0.22)'
                  : ticket.isWarning
                  ? '0 0 12px rgba(245, 158, 11, 0.18)'
                  : ticket.ticketStatus === 'DONE'
                  ? '0 0 12px rgba(16, 185, 129, 0.16)'
                  : '0 2px 8px rgba(0,0,0,0.04)';

                const activeStation = stations.find((s) => s.id === selectedStationId);
                const isCheckerTicket = Boolean(ticket.isCheckerScreen || activeStation?.isChecker);

                return (
                  <div
                    key={ticket.id}
                    className="card"
                    style={{
                      padding: 0,
                      overflow: 'hidden',
                      borderRadius: '14px',
                      border: `2px solid ${borderColor}`,
                      boxShadow: cardGlow,
                      display: 'flex',
                      flexDirection: 'column',
                      transition: 'box-shadow 0.25s ease, border-color 0.25s ease',
                    }}
                  >
                    {/* TICKET HEADER */}
                    <div
                      style={{
                        padding: '14px 16px',
                        background: 'var(--bg-subtle)',
                        borderBottom: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      {/* Top Row: Table / Dining Type + Timer Badge */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span
                            className={`badge ${
                              ticket.order.diningType === 'DINE_IN'
                                ? 'badge-primary'
                                : ticket.order.diningType === 'TAKE_AWAY'
                                ? 'badge-warning'
                                : 'badge-sand'
                            }`}
                            style={{ fontWeight: 800, fontSize: '12px' }}
                          >
                            {ticket.order.diningType === 'DINE_IN'
                              ? `🍽️ ${ticket.order.tableName || 'DINE-IN'}`
                              : ticket.order.diningType === 'TAKE_AWAY'
                              ? '🛍️ TAKE-AWAY'
                              : '🛵 DELIVERY'}
                          </span>

                          {/* Checker Badge */}
                          {isCheckerTicket && (
                            <span
                              className="badge"
                              style={{
                                fontWeight: 800,
                                fontSize: '11px',
                                background: 'rgba(139, 92, 246, 0.15)',
                                color: '#7c3aed',
                              }}
                            >
                              ✅ CHECKER
                            </span>
                          )}

                          {/* Prominent Additional Order Badge [TAMBAHAN / ROUND #2] */}
                          {ticket.isAdditional && (
                            <span
                              className="badge badge-danger"
                              style={{ fontWeight: 800, fontSize: '11px' }}
                            >
                              🔥 {isId ? `[TAMBAHAN / ROUND #${ticket.roundNumber}]` : `[ADD-ON / ROUND #${ticket.roundNumber}]`}
                            </span>
                          )}
                        </div>

                        {/* Modern Adaptive Timer Pill */}
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontWeight: 800,
                            fontSize: '12px',
                            padding: '3px 10px',
                            borderRadius: '999px',
                            background: ticket.isOverdue
                              ? 'rgba(239, 68, 68, 0.15)'
                              : ticket.isWarning
                              ? 'rgba(245, 158, 11, 0.15)'
                              : 'rgba(16, 185, 129, 0.15)',
                            color: ticket.isOverdue
                              ? '#dc2626'
                              : ticket.isWarning
                              ? '#d97706'
                              : '#059669',
                            border: ticket.isOverdue
                              ? '1px solid rgba(239, 68, 68, 0.4)'
                              : ticket.isWarning
                              ? '1px solid rgba(245, 158, 11, 0.4)'
                              : '1px solid rgba(16, 185, 129, 0.4)',
                          }}
                        >
                          ⏱️ {ticket.elapsedMinutes} {isId ? 'mnt' : 'min'}
                        </span>
                      </div>

                      {/* Second Row: Ticket #, Order #, Station, Guest & Waiter */}
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '12px',
                          color: 'var(--text-muted)',
                          gap: '6px',
                        }}
                      >
                        <div>
                          <strong style={{ color: 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
                            {ticket.ticketNumber}
                          </strong>{' '}
                          • {ticket.order.orderNumber}
                          {ticket.order.sectionName ? ` • ${ticket.order.sectionName}` : ''}
                        </div>
                        <div>
                          👤 {ticket.order.customerName} ({ticket.order.guestCount} pax) • 🧑‍🍳{' '}
                          {ticket.station.name}
                        </div>
                      </div>
                    </div>

                    {/* TICKET ITEMS LIST */}
                    <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {mainItems.map((item) => {
                        const childAddons = childByParent.get(item.salesOrderLineId) || [];
                        const isVoided = item.status === 'VOIDED';
                        const isChecked = item.status === 'CHECKED';

                        return (
                          <div
                            key={item.id}
                            style={{
                              padding: '12px',
                              borderRadius: '10px',
                              background: isVoided
                                ? 'var(--color-danger-bg)'
                                : isChecked
                                ? 'var(--color-success-bg)'
                                : 'var(--bg-card-subtle)',
                              border: '1px solid var(--border-subtle)',
                              opacity: isVoided ? 0.65 : 1,
                            }}
                          >
                            {/* Main Item Row */}
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                justifyContent: 'space-between',
                                gap: '8px',
                              }}
                            >
                              <div style={{ flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  <span
                                    style={{
                                      fontSize: '15px',
                                      fontWeight: 800,
                                      color: 'var(--brand-ocean)',
                                    }}
                                  >
                                    {item.quantity}x
                                  </span>
                                  <span
                                    style={{
                                      fontSize: '14px',
                                      fontWeight: 700,
                                      color: 'var(--text-main)',
                                      textDecoration: isVoided ? 'line-through' : 'none',
                                    }}
                                  >
                                    {item.productName}
                                  </span>
                                  {item.variantName && (
                                    <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                                      {item.variantName}
                                    </span>
                                  )}
                                  {item.hasKitBom && (
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => setRecipeModalItem(item)}
                                      style={{ padding: '2px 8px', fontSize: '11px' }}
                                      title={isId ? 'Lihat takaran resep BoM KiT' : 'View KiT BoM recipe'}
                                    >
                                      🧪 BoM KiT
                                    </button>
                                  )}
                                </div>

                                {/* Child Add-ons / Toppings indented underneath */}
                                {childAddons.length > 0 && (
                                  <div
                                    style={{
                                      marginTop: '6px',
                                      paddingLeft: '12px',
                                      borderLeft: '2px solid var(--brand-ocean)',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '3px',
                                    }}
                                  >
                                    {childAddons.map((addon) => (
                                      <div
                                        key={addon.id}
                                        style={{
                                          fontSize: '12px',
                                          fontWeight: 600,
                                          color: 'var(--text-main)',
                                        }}
                                      >
                                        ↳ + {addon.quantity}x {addon.productName}
                                        {addon.notes ? ` (${addon.notes})` : ''}
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {/* Kitchen Notes */}
                                {item.notes && (
                                  <div
                                    style={{
                                      marginTop: '6px',
                                      padding: '5px 8px',
                                      borderRadius: '6px',
                                      background: 'var(--color-warning-bg)',
                                      color: 'var(--color-warning-text)',
                                      fontSize: '12px',
                                      fontWeight: 700,
                                    }}
                                  >
                                    📝 {item.notes}
                                  </div>
                                )}
                              </div>

                              {/* Status Badge */}
                              <span
                                className={`badge ${
                                  item.status === 'NEW'
                                    ? 'badge-primary'
                                    : item.status === 'COOKING'
                                    ? 'badge-warning'
                                    : item.status === 'DONE'
                                    ? 'badge-success'
                                    : item.status === 'CHECKED'
                                    ? 'badge-neutral'
                                    : 'badge-danger'
                                }`}
                              >
                                {item.status}
                              </span>
                            </div>

                            {/* Item Action Buttons */}
                            {!isVoided && !isChecked && (
                              <div
                                style={{
                                  marginTop: '10px',
                                  paddingTop: '8px',
                                  borderTop: '1px dashed var(--border-subtle)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '8px',
                                }}
                              >
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                                  {isCheckerTicket ? (
                                    <>
                                      {item.status === 'NEW' && (
                                        <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 600 }}>
                                          ⏳ {isId ? 'Menunggu Koki' : 'Waiting for Cook'}{' '}
                                          {item.stationName ? `(${item.stationName})` : ''}
                                        </span>
                                      )}
                                      {item.status === 'COOKING' && (
                                        <span style={{ fontSize: '11.5px', color: '#ea580c', fontWeight: 700 }}>
                                          🔥 {isId ? 'Sedang Dimasak' : 'Cooking in Progress'}{' '}
                                          {item.stationName ? `(${item.stationName})` : ''}
                                        </span>
                                      )}
                                      {item.status === 'DONE' && (
                                        <button
                                          type="button"
                                          className="btn btn-primary btn-sm"
                                          disabled={busyItemId === item.id}
                                          onClick={() => handleItemStatusChange(item, 'CHECKED')}
                                        >
                                          🛎️ {isId ? 'Check / Sajikan' : 'Check / Serve'}
                                        </button>
                                      )}
                                    </>
                                  ) : (
                                    <>
                                      {item.status === 'NEW' && (
                                        <button
                                          type="button"
                                          className="btn btn-primary"
                                          style={{ padding: '6px 14px', fontSize: '12px', fontWeight: 800, borderRadius: '8px' }}
                                          disabled={busyItemId === item.id}
                                          onClick={() => handleItemStatusChange(item, 'COOKING')}
                                        >
                                          🔥 {isId ? 'Mulai Masak' : 'Start Cooking'}
                                        </button>
                                      )}
                                      {(item.status === 'NEW' || item.status === 'COOKING') && (
                                        <button
                                          type="button"
                                          className="btn btn-secondary"
                                          style={{ padding: '6px 14px', fontSize: '12px', fontWeight: 800, borderRadius: '8px' }}
                                          disabled={busyItemId === item.id}
                                          onClick={() => handleItemStatusChange(item, 'DONE')}
                                        >
                                          🔔 {isId ? 'Matang (Done)' : 'Mark Done'}
                                        </button>
                                      )}
                                      {item.status === 'DONE' && (
                                        <button
                                          type="button"
                                          className="btn btn-primary"
                                          style={{ padding: '6px 14px', fontSize: '12px', fontWeight: 800, borderRadius: '8px', background: '#10b981', borderColor: '#10b981' }}
                                          disabled={busyItemId === item.id}
                                          onClick={() => handleItemStatusChange(item, 'CHECKED')}
                                        >
                                          ✅ {isId ? 'Sajikan (Check)' : 'Serve (Check)'}
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>

                                <ActionMenu
                                  size="sm"
                                  align="right"
                                  forceDropdown={true}
                                  actions={[
                                    ...(item.hasKitBom
                                      ? [
                                          {
                                            label: isId ? 'Lihat Takaran Resep (BoM KiT)' : 'View KiT BoM Recipe',
                                            icon: '🧪',
                                            onClick: () => setRecipeModalItem(item),
                                          },
                                        ]
                                      : []),
                                    {
                                      label: isId ? 'Batalkan / Void Item Dapur' : 'Void Kitchen Item',
                                      icon: '🗑️',
                                      variant: 'danger',
                                      danger: true,
                                      disabled: busyItemId === item.id,
                                      onClick: () => {
                                        setVoidTarget({ item, ticket });
                                        setVoidReason('');
                                        setVoidModalOpen(true);
                                      },
                                    },
                                  ]}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* TICKET FOOTER ACTIONS (BUMP ALL & PRINT SLIP) */}
                    <div
                      style={{
                        marginTop: 'auto',
                        padding: '12px 16px',
                        background: 'var(--bg-subtle)',
                        borderTop: '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setPrintTicketModal(ticket)}
                      >
                        🖨️ {isId ? 'Slip Dapur' : 'Kitchen Slip'}
                      </button>

                      {ticket.ticketStatus !== 'COMPLETED' && (
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          {isCheckerTicket ? (
                            (() => {
                              const activeItems = ticket.items.filter((i) => i.status !== 'VOIDED');
                              const allDoneOrChecked =
                                activeItems.length > 0 &&
                                activeItems.every((i) => i.status === 'DONE' || i.status === 'CHECKED');
                              const hasDoneItems = activeItems.some((i) => i.status === 'DONE');

                              return (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={busyTicketId === ticket.id || !allDoneOrChecked || !hasDoneItems}
                                  onClick={() =>
                                    setBumpConfirm({ ticket, targetStatus: 'CHECKED' })
                                  }
                                  title={
                                    !allDoneOrChecked
                                      ? isId
                                        ? 'Semua item harus matang dari koki sebelum disajikan'
                                        : 'All items must be cooked before serving'
                                      : undefined
                                  }
                                >
                                  🛎️ {isId ? 'Check & Sajikan Semua' : 'Check & Serve All'}
                                </button>
                              );
                            })()
                          ) : (
                            <>
                              {ticket.ticketStatus === 'NEW' && (
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '8px 14px', fontSize: '12px', fontWeight: 800, borderRadius: '8px' }}
                                  disabled={busyTicketId === ticket.id}
                                  onClick={() =>
                                    setBumpConfirm({ ticket, targetStatus: 'COOKING' })
                                  }
                                >
                                  🔥 {isId ? 'Masak Semua' : 'Cook All'}
                                </button>
                              )}
                              {(ticket.ticketStatus === 'NEW' || ticket.ticketStatus === 'COOKING') && (
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '8px 14px', fontSize: '12px', fontWeight: 800, borderRadius: '8px' }}
                                  disabled={busyTicketId === ticket.id}
                                  onClick={() =>
                                    setBumpConfirm({ ticket, targetStatus: 'DONE' })
                                  }
                                >
                                  🔔 {isId ? 'Matang Semua' : 'Done All'}
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: '8px 16px', fontSize: '12px', fontWeight: 800, borderRadius: '8px', background: '#10b981', borderColor: '#10b981' }}
                                disabled={busyTicketId === ticket.id}
                                onClick={() =>
                                  setBumpConfirm({ ticket, targetStatus: 'CHECKED' })
                                }
                              >
                                ✅ {isId ? 'Bump / Sajikan' : 'Bump Ticket'}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: QUICK MENU SOLD-OUT ("86") CONTROL                             */}
      {/* ===================================================================== */}
      {activeTab === 'MENU_86' && (
        <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                🚫 {isId ? 'Saklar Cepat Menu Habis Hari Ini ("86")' : 'Quick Menu Sold-Out ("86") Switch'}
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
                {isId
                  ? 'Menu yang ditandai "86 / Habis" oleh Dapur otomatis terkunci di layar POS Kasir & Waiter agar tidak dipesan pelanggan.'
                  : 'Items marked "86 / Sold Out" by the Kitchen are immediately locked on the Cashier & Waiter POS screen.'}
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                className={`btn btn-sm ${menuFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setMenuFilter('ALL');
                  setMenuPage(1);
                }}
              >
                {isId ? 'Semua' : 'All'} ({menuSummary.totalItems})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${menuFilter === 'SOLD_OUT' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setMenuFilter('SOLD_OUT');
                  setMenuPage(1);
                }}
              >
                🚫 {isId ? 'Habis / 86' : 'Sold Out'} ({menuSummary.soldOutCount})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${menuFilter === 'AVAILABLE' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setMenuFilter('AVAILABLE');
                  setMenuPage(1);
                }}
              >
                ✅ {isId ? 'Tersedia' : 'Available'} ({menuSummary.availableCount})
              </button>

              <div style={{ minWidth: '220px' }}>
                <input
                  type="text"
                  className="form-input"
                  value={menuSearch}
                  onChange={(e) => {
                    setMenuSearch(e.target.value);
                    setMenuPage(1);
                  }}
                  placeholder={isId ? '🔍 Cari nama menu atau SKU...' : '🔍 Search menu name or SKU...'}
                />
              </div>
            </div>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>{isId ? 'Nama Menu / Produk' : 'Menu / Product Name'}</th>
                  <th>{isId ? 'Kategori' : 'Category'}</th>
                  <th style={{ textAlign: 'right' }}>{isId ? 'Harga Jual' : 'Selling Price'}</th>
                  <th style={{ textAlign: 'center' }}>{isId ? 'Status di POS' : 'POS Status'}</th>
                  <th style={{ textAlign: 'right' }}>{isId ? 'Aksi Cepat ("86")' : 'Quick Action ("86")'}</th>
                </tr>
              </thead>
              <tbody>
                {loadingMenu ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      ⏳ {isId ? 'Memuat daftar menu...' : 'Loading menu items...'}
                    </td>
                  </tr>
                ) : paginatedMenuItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      {isId ? 'Tidak ada menu yang sesuai filter.' : 'No menu items match the filter.'}
                    </td>
                  </tr>
                ) : (
                  paginatedMenuItems.map((item) => (
                    <tr key={item.productId}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{item.sku}</td>
                      <td>
                        <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                          {item.name}
                          {item.isAddon && (
                            <span className="badge badge-primary" style={{ marginLeft: '6px', fontSize: '10px' }}>
                              Add-on
                            </span>
                          )}
                        </div>
                      </td>
                      <td>{item.categoryName}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>
                        {formatCurrency(item.sellingPrice)}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {item.isSoldOut ? (
                          <span className="badge badge-danger">
                            🚫 {isId ? 'HABIS ("86")' : 'SOLD OUT ("86")'}
                          </span>
                        ) : (
                          <span className="badge badge-success">
                            ✅ {isId ? 'TERSEDIA' : 'AVAILABLE'}
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${item.isSoldOut ? 'btn-primary' : 'btn-danger'}`}
                          disabled={busyProductId === item.productId}
                          onClick={() => handleToggleSoldOut(item)}
                        >
                          {item.isSoldOut
                            ? isId
                              ? '✅ Aktifkan Kembali'
                              : '✅ Restore Available'
                            : isId
                            ? '🚫 Tandai Habis ("86")'
                            : '🚫 Mark Sold Out ("86")'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={menuPage}
            totalItems={filteredMenuItems.length}
            pageSize={menuLimit}
            onPageChange={setMenuPage}
            onPageSizeChange={(newLimit: number) => {
              setMenuLimit(newLimit);
              setMenuPage(1);
            }}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: FOOD WASTE LOG (NO AUTO-RESTOCK AUDIT)                         */}
      {/* ===================================================================== */}
      {activeTab === 'FOOD_WASTE' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Policy Explanation Banner */}
          <div
            className="card"
            style={{
              padding: '16px 20px',
              background: 'var(--color-danger-bg)',
              border: '1px solid var(--color-danger)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
              <span style={{ fontSize: '22px' }}>🛡️</span>
              <div>
                <div style={{ fontWeight: 800, fontSize: '14px', color: 'var(--text-main)' }}>
                  {isId
                    ? 'Kebijakan Baku Restoran: Void & Retur Tanpa Auto-Restock (FoodWasteLog)'
                    : 'Restaurant Invariant: Void & Return Without Auto-Restock (FoodWasteLog)'}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {isId
                    ? 'Pesanan yang dibatalkan setelah mulai dimasak (COOKING/DONE) atau setelah lunas TIDAK mengembalikan stok bahan baku secara otomatis. Seluruhnya dicatat sebagai kerugian bahan (Food Waste). Jika ada barang fisik utuh (misal minuman kaleng belum dibuka) yang masih layak masuk gudang, lakukan penambahan manual melalui menu Penyesuaian Stok (Stock Adjustment).'
                    : 'Orders voided after cooking starts (COOKING/DONE) or returned after settlement DO NOT automatically restore stock. They are audited here as Food Waste. Any salvageable physical items (e.g. unopened canned drinks) must be restored manually via Stock Adjustment.'}
                </div>
              </div>
            </div>
          </div>

          {/* Summary KPIs */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '12px',
            }}
          >
            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isId ? 'TOTAL KEJADIAN VOID / WASTE' : 'TOTAL WASTE INCIDENTS'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                {wasteSummary.totalRecords}
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isId ? 'TOTAL PORSI / QTY TERBUANG' : 'TOTAL WASTED QUANTITY'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-warning)', marginTop: '4px' }}>
                {wasteSummary.totalWasteQty}
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isId ? 'ESTIMASI KERUGIAN HPP (COGS WASTE)' : 'ESTIMATED COGS WASTE VALUE'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                {formatCurrency(wasteSummary.totalWasteCost)}
              </div>
            </div>
          </div>

          {/* Food Waste Table */}
          <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>
                📋 {isId ? 'Riwayat Pencatatan Food Waste & Void Dapur' : 'Food Waste & Kitchen Void Audit Trail'}
              </h3>
              <div style={{ minWidth: '260px' }}>
                <input
                  type="text"
                  className="form-input"
                  value={wasteSearch}
                  onChange={(e) => {
                    setWasteSearch(e.target.value);
                    setWastePage(1);
                  }}
                  placeholder={isId ? '🔍 Cari nomor order, menu, atau alasan...' : '🔍 Search order #, item, or reason...'}
                />
              </div>
            </div>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{isId ? 'Waktu' : 'Timestamp'}</th>
                    <th>{isId ? 'No. Order' : 'Order #'}</th>
                    <th>{isId ? 'Menu / Produk' : 'Menu / Product'}</th>
                    <th style={{ textAlign: 'right' }}>Qty</th>
                    <th style={{ textAlign: 'right' }}>{isId ? 'HPP / Unit' : 'Unit Cost'}</th>
                    <th style={{ textAlign: 'right' }}>{isId ? 'Total Nilai Waste' : 'Total Waste Cost'}</th>
                    <th>{isId ? 'Alasan Void / Waste' : 'Reason'}</th>
                    <th>{isId ? 'Dicatat Oleh' : 'Logged By'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingWaste ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        ⏳ {isId ? 'Memuat log food waste...' : 'Loading food waste logs...'}
                      </td>
                    </tr>
                  ) : paginatedWasteLogs.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {isId
                          ? 'Belum ada catatan Food Waste pada cabang ini.'
                          : 'No Food Waste records found for this outlet.'}
                      </td>
                    </tr>
                  ) : (
                    paginatedWasteLogs.map((log) => (
                      <tr key={log.id}>
                        <td style={{ fontSize: '12px', whiteSpace: 'nowrap' }}>
                          {new Date(log.createdAt).toLocaleString('id-ID')}
                        </td>
                        <td style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                          {log.salesOrderId || '-'}
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                            {log.product?.name || '-'}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {log.product?.sku} • {log.warehouse?.name || '-'}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>
                          {log.quantity} {log.product?.baseUom?.code || ''}
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatCurrency(log.unitCost)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-danger)' }}>
                          {formatCurrency(log.totalCost)}
                        </td>
                        <td style={{ maxWidth: '280px', fontSize: '13px' }}>{log.reason}</td>
                        <td style={{ fontSize: '13px' }}>
                          {log.loggedBy?.displayName || log.loggedBy?.email || '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={wastePage}
              totalItems={wasteLogs.length}
              pageSize={wasteLimit}
              onPageChange={setWastePage}
              onPageSizeChange={(newLimit: number) => {
                setWasteLimit(newLimit);
                setWastePage(1);
              }}
            />
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: VOID KDS ITEM (MANDATORY REASON + NO AUTO-RESTOCK WARNING)   */}
      {/* ===================================================================== */}
      <ModalPortal
        isOpen={voidModalOpen && Boolean(voidTarget)}
        onClose={() => !submittingVoid && setVoidModalOpen(false)}
      >
        {voidTarget && (
          <div className="modal-card modal-card-md">
            <div className="card-header">
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--color-danger)' }}>
                🗑️ {isId ? 'Batalkan (Void) Item Pesanan Dapur' : 'Void Kitchen Ticket Item'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => !submittingVoid && setVoidModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                marginBottom: '16px',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--text-main)' }}>
                {voidTarget.item.quantity}x {voidTarget.item.productName}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                {voidTarget.ticket.ticketNumber} • {voidTarget.ticket.order.orderNumber} •{' '}
                {voidTarget.ticket.order.tableName || voidTarget.ticket.order.diningType} • Status:{' '}
                <strong>{voidTarget.item.status}</strong>
              </div>
            </div>

            {/* Warning Banner if already COOKING or DONE */}
            {(voidTarget.item.status === 'COOKING' ||
              voidTarget.item.status === 'DONE' ||
              voidTarget.ticket.station.deductTrigger === 'ON_SEND_ORDER') && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'var(--color-danger-bg)',
                  border: '1px solid var(--color-danger)',
                  marginBottom: '16px',
                  fontSize: '12px',
                  color: 'var(--text-main)',
                }}
              >
                <strong style={{ color: 'var(--color-danger)' }}>
                  ⚠️ {isId ? 'Aturan Tanpa Auto-Restock (FoodWasteLog):' : 'No Auto-Restock Rule:'}
                </strong>{' '}
                {isId
                  ? 'Karena pesanan ini sudah masuk tahap produksi/pemotongan bahan baku, pembatalan TIDAK akan mengembalikan stok otomatis dan akan dicatat ke Log Food Waste.'
                  : 'Because this item has already entered production/stock deduction, voiding it WILL NOT auto-restock inventory and will be recorded in the Food Waste Log.'}
              </div>
            )}

            <div className="form-group">
              <label className="form-label">
                {isId ? 'Alasan Pembatalan / Void (Wajib) *' : 'Void Reason (Required) *'}
              </label>
              <textarea
                rows={3}
                className="form-textarea"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder={
                  isId
                    ? 'Contoh: Pelanggan batal pesan / Salah input waiter / Masakan gosong...'
                    : 'e.g. Guest cancelled / Waiter input error / Overcooked...'
                }
              />
              {/* Quick Reason Chips */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                {(isId
                  ? [
                      'Pelanggan minta ganti/batal menu',
                      'Salah input pesanan oleh Waiter',
                      'Bahan baku habis mendadak (86)',
                      'Kualitas masakan tidak layak saji',
                    ]
                  : [
                      'Customer changed/cancelled order',
                      'Waiter order entry mistake',
                      'Ingredient out of stock (86)',
                      'Kitchen quality issue / remade',
                    ]
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setVoidReason(preset)}
                    style={{ fontSize: '11px', padding: '4px 8px' }}
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submittingVoid}
                onClick={() => setVoidModalOpen(false)}
              >
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={submittingVoid || !voidReason.trim()}
                onClick={handleVoidSubmit}
              >
                {submittingVoid
                  ? isId
                    ? 'Memproses...'
                    : 'Processing...'
                  : isId
                  ? '🗑️ Konfirmasi Void Item'
                  : '🗑️ Confirm Void Item'}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* ===================================================================== */}
      {/* MODAL 2: BoM KiT RECIPE VIEWER                                        */}
      {/* ===================================================================== */}
      <ModalPortal isOpen={Boolean(recipeModalItem)} onClose={() => setRecipeModalItem(null)}>
        {recipeModalItem && (
          <div className="modal-card modal-card-md">
            <div className="card-header">
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-main)' }}>
                🧪 {isId ? 'Takaran Resep BoM KiT' : 'KiT BoM Recipe Breakdown'}
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRecipeModalItem(null)}>
                ✕
              </button>
            </div>

            <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '14px' }}>
              <strong style={{ color: 'var(--text-main)' }}>{recipeModalItem.productName}</strong> •{' '}
              {isId ? 'Jumlah Pesanan:' : 'Order Qty:'} <strong>{recipeModalItem.quantity}x</strong>
            </div>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{isId ? 'Bahan Baku / Setengah Jadi' : 'Ingredient'}</th>
                    <th style={{ textAlign: 'right' }}>{isId ? 'Per Porsi' : 'Per Portion'}</th>
                    <th style={{ textAlign: 'right' }}>
                      {isId ? `Total (${recipeModalItem.quantity}x)` : `Total (${recipeModalItem.quantity}x)`}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(recipeModalItem.kitBom?.items || []).map((bi) => {
                    const yieldQty = Math.max(0.0001, Number(recipeModalItem.kitBom?.yieldQuantity || 1));
                    const perUnit = Number(bi.quantity || 0) / yieldQty;
                    const totalNeeded = perUnit * recipeModalItem.quantity;
                    return (
                      <tr key={bi.id}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{bi.product?.name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {bi.product?.sku}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {Number(perUnit.toFixed(3))} {bi.uom?.code}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                          {Number(totalNeeded.toFixed(3))} {bi.uom?.code}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setRecipeModalItem(null)}>
                {isId ? 'Tutup' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* ===================================================================== */}
      {/* MODAL 3: KITCHEN SLIP PRINT PREVIEW                                   */}
      {/* ===================================================================== */}
      <ModalPortal isOpen={Boolean(printTicketModal)} onClose={() => setPrintTicketModal(null)}>
        {printTicketModal && (
          <div className="modal-card modal-card-sm" style={{ maxWidth: '380px' }}>
            <div className="card-header no-print">
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                🖨️ {isId ? 'Pratinjau Slip Tiket Dapur' : 'Kitchen Ticket Slip Preview'}
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPrintTicketModal(null)}>
                ✕
              </button>
            </div>

            <div
              className="printable-thermal"
              style={{
                fontFamily: 'var(--font-mono)',
                padding: '16px',
                borderRadius: '8px',
                background: '#ffffff', /* printable kitchen ticket */
                color: '#000000',
                border: '1px dashed #cbd5e1',
                fontSize: '12px',
                lineHeight: 1.5,
              }}
            >
              <div style={{ textAlign: 'center', fontWeight: 800, fontSize: '14px', borderBottom: '2px solid #000', paddingBottom: '4px' }}>
                *** {printTicketModal.station.name.toUpperCase()} ***
              </div>
              {printTicketModal.isAdditional && (
                <div
                  style={{
                    textAlign: 'center',
                    fontWeight: 800,
                    color: '#dc2626',
                    marginTop: '4px',
                  }}
                >
                  [TAMBAHAN / ROUND #{printTicketModal.roundNumber}]
                </div>
              )}
              <div style={{ borderBottom: '1px dashed #000', margin: '8px 0' }} />
              <div>
                <strong>LAYANAN:</strong>{' '}
                [{printTicketModal.order.diningType === 'TAKE_AWAY' ? 'TAKEAWAY' : printTicketModal.order.diningType === 'DELIVERY' ? 'DELIVERY' : 'DINE IN'}]
              </div>
              <div>
                <strong>MEJA / AREA:</strong>{' '}
                {printTicketModal.order.tableName || '-'}
              </div>
              <div>
                <strong>CHANNEL:</strong>{' '}
                {(printTicketModal.order as any).salesChannel?.name || (printTicketModal.order as any).channelName || 'POS KASIR'}
              </div>
              <div>
                <strong>TIKET:</strong> {printTicketModal.ticketNumber}
              </div>
              <div>
                <strong>ORDER:</strong> {printTicketModal.order.orderNumber}
              </div>
              <div>
                <strong>TAMU:</strong> {printTicketModal.order.customerName} (
                {printTicketModal.order.guestCount} Pax)
              </div>
              <div>
                <strong>WAITER:</strong> {printTicketModal.order.waiterName || '-'}
              </div>
              <div>
                <strong>WAKTU:</strong> {new Date(printTicketModal.createdAt).toLocaleTimeString('id-ID')}
              </div>
              <div style={{ borderBottom: '1px dashed #000', margin: '8px 0' }} />
              {printTicketModal.items.map((it) => (
                <div
                  key={it.id}
                  style={{
                    marginBottom: '6px',
                    paddingLeft: it.parentLineId ? '14px' : 0,
                    textDecoration: it.status === 'VOIDED' ? 'line-through' : 'none',
                  }}
                >
                  <div style={{ fontWeight: 800 }}>
                    {it.parentLineId ? `↳ + ${it.quantity}x ${it.productName}` : `${it.quantity}x ${it.productName}`}
                  </div>
                  {it.notes && <div style={{ fontSize: '11px', fontWeight: 600 }}>   * Catatan: {it.notes}</div>}
                </div>
              ))}
            </div>

            <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPrintTicketModal(null)}
              >
                {isId ? 'Tutup' : 'Close'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  try {
                    const ticketData = {
                      stationName: printTicketModal.station.name,
                      stationCode: printTicketModal.station.code,
                      orderNumber: printTicketModal.order.orderNumber,
                      tableName: printTicketModal.order.tableName || undefined,
                      diningType: printTicketModal.order.diningType,
                      customerName: printTicketModal.order.customerName,
                      waiterName: printTicketModal.order.waiterName,
                      orderTime: new Date(printTicketModal.createdAt).toLocaleTimeString('id-ID'),
                      roundNumber: printTicketModal.roundNumber,
                      isAdditional: printTicketModal.isAdditional,
                      items: printTicketModal.items.map((it) => ({
                        name: it.productName,
                        qty: it.quantity,
                        notes: it.notes,
                      })),
                    };
                    const res = await hardwareManager.printKitchenStationTicket(printTicketModal.station, ticketData);
                    if (!res.usedFallback && res.success) {
                      showToast(isId ? 'Tiket berhasil dicetak ke printer stasiun!' : 'Ticket printed to station printer!', 'success');
                    }
                  } catch {
                    window.print();
                  }
                }}
              >
                🖨️ {isId ? 'Cetak Tiket Stasiun' : 'Print Station Ticket'}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* ===================================================================== */}
      {/* MODAL 4: CONFIRMATION MODAL FOR BUMPING ENTIRE TICKET                 */}
      {/* ===================================================================== */}
      <ConfirmationModal
        isOpen={Boolean(bumpConfirm)}
        title={
          isId
            ? `Konfirmasi Perbarui Semua Item Tiket ${bumpConfirm?.ticket.ticketNumber || ''}`
            : `Confirm Bump All Items on Ticket ${bumpConfirm?.ticket.ticketNumber || ''}`
        }
        message={
          isId
            ? `Apakah Anda yakin ingin mengubah status seluruh item aktif pada tiket ${
                bumpConfirm?.ticket.ticketNumber || ''
              } (${bumpConfirm?.ticket.order.tableName || bumpConfirm?.ticket.order.diningType || ''}) menjadi "${
                bumpConfirm?.targetStatus || ''
              }"?`
            : `Are you sure you want to bump all active items on ticket ${
                bumpConfirm?.ticket.ticketNumber || ''
              } to "${bumpConfirm?.targetStatus || ''}"?`
        }
        confirmLabel={isId ? 'Ya, Lanjutkan' : 'Yes, Proceed'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        variant={bumpConfirm?.targetStatus === 'CHECKED' ? 'success' : 'warning'}
        isLoading={Boolean(busyTicketId)}
        onConfirm={handleConfirmBumpTicket}
        onCancel={() => setBumpConfirm(null)}
      />
    </div>
  );
}
