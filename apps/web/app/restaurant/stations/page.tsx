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
import { hardwareManager, PrinterConnectionType } from '@/lib/hardware';

type KitchenStationType = 'KITCHEN' | 'PRINT' | 'KITCHEN_PRINT';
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
  unroutedStockDeductTrigger?: StockDeductTrigger;
  unroutedStockWarehouseId?: string | null;
  printTableRunnerSlip?: boolean;
  tableRunnerPrinterInterface?: string;
  tableRunnerPrinterDeviceName?: string | null;
  tableRunnerPrinterIp?: string | null;
  tableRunnerPrinterPort?: number | null;
  tableRunnerPaperWidth?: number;
  tableRunnerAutoCut?: boolean;
  tableRunnerFeedLines?: number;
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
  isChecker?: boolean;
  printerInterface?: PrinterConnectionType;
  printerDeviceName?: string | null;
  printerIp?: string | null;
  printerPort?: number | null;
  printerPaperWidth?: number;
  printerAutoCut?: boolean;
  printerBeep?: boolean;
  printerFeedLines?: number;
  printKitchenNotes?: boolean;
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

function getStationTypeMeta(type: KitchenStationType, locale: string) {
  const isEn = locale === 'en';
  switch (type) {
    case 'PRINT':
      return {
        label: isEn ? 'PRINT (Kitchen Thermal Printer)' : (locale === 'id' ? 'PRINT (Thermal Printer Dapur)' : 'PRINT (Kitchen Thermal Printer)'),
        badgeBg: 'var(--color-info-bg)',
        badgeText: 'var(--brand-ocean)',
        desc: isEn ? 'Only prints order slips to physical printer. Stock deducted upon order sent or payment.' : (locale === 'id' ? 'Hanya mencetak slip order ke printer fisik. Pemotongan stok saat kirim order atau saat bayar.' : 'Only prints order slips to the physical printer. Stock is deducted when the order is sent or paid.'),
      };
    case 'KITCHEN_PRINT':
      return {
        label: isEn ? 'KITCHEN + PRINT (KDS + Auto Print)' : 'KITCHEN + PRINT (Layar KDS + Auto Print)',
        badgeBg: 'rgba(139, 92, 246, 0.14)',
        badgeText: '#7c3aed',
        desc: isEn ? 'Cook KDS display + auto print slip. Items immediately marked DONE for expeditors.' : (locale === 'id' ? 'Layar KDS + print slip. Item langsung berstatus DONE (Siap Saji) untuk dicek dan diverifikasi oleh checker.' : 'KDS screen + print slip. Items go straight to DONE (Ready to Serve) for the checker to verify.'),
      };
    case 'KITCHEN':
    default:
      return {
        label: isEn ? 'KITCHEN (Kitchen KDS Display)' : (locale === 'id' ? 'KITCHEN (Layar KDS Dapur)' : 'KITCHEN (Kitchen KDS Screen)'),
        badgeBg: 'var(--color-success-bg)',
        badgeText: 'var(--color-success-text)',
        desc: isEn ? 'Cook KDS screen. Raw ingredient deduction locked to Cook start.' : 'Layar KDS koki memasak. Waktu potong stok bahan baku (BoM) terkunci saat koki menekan "Mulai Masak".',
      };
  }
}

function getDeductTriggerMeta(trigger: StockDeductTrigger, locale: string) {
  const isEn = locale === 'en';
  switch (trigger) {
    case 'ON_SEND_ORDER':
      return {
        label: isEn ? 'On Order Sent to Kitchen' : (locale === 'id' ? 'Saat Pesanan Dikirim ke Dapur (Send Order)' : 'When Order Is Sent to Kitchen (Send Order)'),
        shortLabel: isEn ? 'On Order Sent' : (locale === 'id' ? 'Saat Kirim Order' : 'On Send Order'),
        color: 'var(--brand-ocean)',
      };
    case 'ON_PAYMENT':
      return {
        label: isEn ? 'On Full Payment at Cashier' : (locale === 'id' ? 'Saat Pembayaran Lunas di Kasir' : 'When Payment Is Settled at Cashier'),
        shortLabel: isEn ? 'On Payment' : (locale === 'id' ? 'Saat Bayar Lunas' : 'On Payment'),
        color: 'var(--color-success-text)',
      };
    case 'ON_START_COOKING':
    default:
      return {
        label: isEn ? 'When Cook Starts Cooking on KDS' : (locale === 'id' ? 'Saat Koki Klik "Mulai Masak" di KDS' : 'When Cook Clicks "Start Cooking" in KDS'),
        shortLabel: isEn ? 'On Start Cooking' : 'Saat Mulai Masak',
        color: 'var(--color-warning-text)',
      };
  }
}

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
    isChecker: boolean;
    printerInterface: PrinterConnectionType;
    printerDeviceName: string;
    printerIp: string;
    printerPort: number;
    printerPaperWidth: number;
    printerAutoCut: boolean;
    printerBeep: boolean;
    printerFeedLines: number;
    printKitchenNotes: boolean;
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
    isChecker: false,
    printerInterface: 'NETWORK_WIFI',
    printerDeviceName: '',
    printerIp: '',
    printerPort: 9100,
    printerPaperWidth: 80,
    printerAutoCut: true,
    printerBeep: true,
    printerFeedLines: 3,
    printKitchenNotes: true,
    includedCategoryIds: [],
    excludedCategoryIds: [],
    includedProductIds: [],
    excludedProductIds: [],
    isActive: true,
  });

  // Hardware Connection / Testing State
  const [connectingHardware, setConnectingHardware] = useState<string | null>(null);
  const isUsbSupported = typeof window !== 'undefined' && hardwareManager.isWebUsbSupported();
  const isBtSupported = typeof window !== 'undefined' && hardwareManager.isWebBluetoothSupported();
  const isSerialSupported = typeof window !== 'undefined' && hardwareManager.isWebSerialSupported();

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<KitchenStation | null>(null);

  // Network Printer Test State
  const [testingPrintStationId, setTestingPrintStationId] = useState<string | null>(null);
  const [testingConnectionStationId, setTestingConnectionStationId] = useState<string | null>(null);

  // Sample Station Ticket Modal State (to eliminate white screen on test print)
  const [sampleStationTicketModal, setSampleStationTicketModal] = useState<{
    isOpen: boolean;
    station: any | null;
  }>({ isOpen: false, station: null });

  // Outlet Unrouted Menu Deduction Settings State
  const [savingOutletSettings, setSavingOutletSettings] = useState<boolean>(false);
  const [outletUnroutedTrigger, setOutletUnroutedTrigger] = useState<StockDeductTrigger>('ON_SEND_ORDER');
  const [outletUnroutedWhId, setOutletUnroutedWhId] = useState<string>('');

  // Outlet Table Runner Slip Printer Settings State
  const [printTableRunnerSlip, setPrintTableRunnerSlip] = useState<boolean>(true);
  const [tableRunnerInterface, setTableRunnerInterface] = useState<string>('CASHIER_ACTIVE');
  const [tableRunnerDeviceName, setTableRunnerDeviceName] = useState<string>('');
  const [tableRunnerIp, setTableRunnerIp] = useState<string>('');
  const [tableRunnerPort, setTableRunnerPort] = useState<number>(9100);
  const [tableRunnerPaperWidth, setTableRunnerPaperWidth] = useState<number>(80);
  const [tableRunnerAutoCut, setTableRunnerAutoCut] = useState<boolean>(true);
  const [tableRunnerFeedLines, setTableRunnerFeedLines] = useState<number>(3);
  const [testingTableSlip, setTestingTableSlip] = useState<boolean>(false);
  const [testingConnectionTableSlip, setTestingConnectionTableSlip] = useState<boolean>(false);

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
        showToast(err?.message || (locale === 'id' ? 'Gagal memuat data master' : 'Failed to load master data'), 'error');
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
      showToast(err?.message || (locale === 'id' ? 'Gagal memuat daftar stasiun dapur' : 'Failed to load kitchen stations'), 'error');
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
      showToast(err?.message || (locale === 'id' ? 'Gagal memuat simulasi routing menu' : 'Failed to load menu routing simulation'), 'error');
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
      const cur = outlets.find((o) => o.id === selectedOutletId);
      if (cur) {
        setOutletUnroutedTrigger(cur.unroutedStockDeductTrigger || 'ON_SEND_ORDER');
        setOutletUnroutedWhId(cur.unroutedStockWarehouseId || '');
        setPrintTableRunnerSlip(cur.printTableRunnerSlip ?? true);
        setTableRunnerInterface(cur.tableRunnerPrinterInterface || 'CASHIER_ACTIVE');
        setTableRunnerDeviceName(cur.tableRunnerPrinterDeviceName || '');
        setTableRunnerIp(cur.tableRunnerPrinterIp || '');
        setTableRunnerPort(cur.tableRunnerPrinterPort ?? 9100);
        setTableRunnerPaperWidth(cur.tableRunnerPaperWidth ?? 80);
        setTableRunnerAutoCut(cur.tableRunnerAutoCut ?? true);
        setTableRunnerFeedLines(cur.tableRunnerFeedLines ?? 3);
      }
    }
  }, [selectedOutletId, activeTab, outlets]);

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
      showToast(err?.message || (locale === 'id' ? 'Gagal membuat stasiun standar' : 'Failed to create standard stations'), 'error');
    }
  };

  const handleConnectUsb = async () => {
    setConnectingHardware('usb');
    try {
      const res = await hardwareManager.connectWebUsb();
      if (res.success) {
        setForm((prev) => ({
          ...prev,
          printerInterface: 'WEB_USB',
          printerDeviceName: res.deviceName || 'USB Thermal Printer',
        }));
        showToast(
          locale === 'id'
            ? `Printer USB terhubung: ${res.deviceName}`
            : `USB Printer connected: ${res.deviceName}`,
          'success',
        );
      } else if (!res.cancelled) {
        showToast(res.error || (locale === 'id' ? 'Gagal menghubungkan USB printer' : 'Failed to connect USB printer'), 'error');
      }
    } catch (e: any) {
      showToast(e.message || 'Error koneksi USB', 'error');
    } finally {
      setConnectingHardware(null);
    }
  };

  const handleConnectBluetooth = async (showAll = false) => {
    setConnectingHardware(showAll ? 'bt_all' : 'bt');
    try {
      const res = await hardwareManager.connectWebBluetooth(showAll);
      if (res.success) {
        setForm((prev) => ({
          ...prev,
          printerInterface: 'WEB_BLUETOOTH',
          printerDeviceName: res.deviceName || 'Bluetooth Thermal Printer',
        }));
        showToast(
          locale === 'id'
            ? `Printer Bluetooth terhubung: ${res.deviceName}`
            : `Bluetooth Printer connected: ${res.deviceName}`,
          'success',
        );
      } else if (!res.cancelled) {
        showToast(res.error || (locale === 'id' ? 'Gagal menghubungkan Bluetooth printer' : 'Failed to connect Bluetooth printer'), 'error');
      }
    } catch (e: any) {
      showToast(e.message || 'Error koneksi Bluetooth', 'error');
    } finally {
      setConnectingHardware(null);
    }
  };

  const handleConnectSerial = async () => {
    setConnectingHardware('serial');
    try {
      const res = await hardwareManager.connectWebSerial();
      if (res.success) {
        setForm((prev) => ({
          ...prev,
          printerInterface: 'WEB_SERIAL',
          printerDeviceName: res.deviceName || 'Serial COM Printer',
        }));
        showToast(
          locale === 'id'
            ? `Printer Serial COM terhubung: ${res.deviceName}`
            : `Serial COM Printer connected: ${res.deviceName}`,
          'success',
        );
      } else if (!res.cancelled) {
        showToast(res.error || (locale === 'id' ? 'Gagal menghubungkan Serial COM printer' : 'Failed to connect Serial COM printer'), 'error');
      }
    } catch (e: any) {
      showToast(e.message || 'Error koneksi Serial COM', 'error');
    } finally {
      setConnectingHardware(null);
    }
  };

  const handleResetToSystem = () => {
    setForm((prev) => ({
      ...prev,
      printerInterface: 'SYSTEM_DIALOG',
      printerDeviceName: '',
    }));
    showToast(
      locale === 'id'
        ? 'Mode cetak diubah ke Dialog Browser Standar'
        : 'Print mode changed to Standard Browser Dialog',
      'info',
    );
  };

  const handleTestConnectionStation = async (st: KitchenStation | typeof form) => {
    const stId = 'id' in st && st.id ? st.id : 'form';
    setTestingConnectionStationId(stId);
    try {
      const res = await hardwareManager.testStationConnection({
        id: 'id' in st && st.id ? st.id : undefined,
        name: st.name,
        printerIp: st.printerIp,
        printerPort: st.printerPort,
        printerInterface: st.printerInterface,
      });
      if (res.success) {
        showToast(
          res.message || (locale === 'id' ? 'Printer stasiun terhubung!' : 'Station printer connected!'),
          'success',
        );
      } else {
        showToast(
          res.error || (locale === 'id' ? 'Koneksi ke printer stasiun gagal.' : 'Failed to connect to station printer.'),
          'error',
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Error uji koneksi printer stasiun', 'error');
    } finally {
      setTestingConnectionStationId(null);
    }
  };

  const handleTestPrintStation = async (st: KitchenStation | typeof form) => {
    // Open sample kitchen ticket preview modal immediately (prevents white screen)
    setSampleStationTicketModal({ isOpen: true, station: st });

    const printerIf: PrinterConnectionType =
      st.printerInterface || (st.printerIp ? 'NETWORK_WIFI' : 'NETWORK_WIFI');

    if (printerIf === 'NETWORK_WIFI') {
      if (!st.printerIp) {
        showToast(
          locale === 'id' ? 'IP Printer LAN/WiFi belum diisi.' : 'WiFi/LAN Printer IP not filled.',
          'info',
        );
        return;
      }
      const stId = 'id' in st && st.id ? st.id : 'form';
      setTestingPrintStationId(stId);
      try {
        if ('id' in st && st.id) {
          const res = await api.post<{ success: boolean; message: string }>(
            `/restaurant/stations/${st.id}/test-print`,
          );
          showToast(res.message || 'Uji cetak WiFi berhasil dikirim!', 'success');
        } else {
          const res = await api.post<{ success: boolean; message: string }>(
            '/pos/hardware/network-print',
            {
              ip: st.printerIp,
              port: st.printerPort || 9100,
              paperWidth: st.printerPaperWidth || 80,
              lines: [
                locale === 'id' ? '=== UJI COBA PRINTER DAPUR ===' : '=== KITCHEN PRINTER TEST ===',
                `${locale === 'id' ? 'Stasiun' : 'Station'}: ${st.name || st.code || 'Test Station'}`,
                'Tipe    : [ DINE IN ]',
                'Channel : POS KASIR',
                `${locale === 'id' ? 'Waktu' : 'Time'}: ${new Date().toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US')}`,
                '--------------------------------',
                '1x Product Sample A (Goreng)',
                '   * Catatan: Sample Pedas Level XX',
                '2x Kit Sample B (Rebus)',
                '   * Catatan: Sample Tanpa Bawang',
                '--------------------------------',
                locale === 'id' ? '*** TIKET DAPUR SAMPLE BERHASIL ***' : '*** KITCHEN TEST SUCCEEDED ***',
                '================================',
              ],
              beep: st.printerBeep ?? true,
              cut: st.printerAutoCut ?? true,
            },
          );
          showToast(res.message || 'Uji cetak WiFi berhasil dikirim!', 'success');
        }
      } catch (err: any) {
        showToast(err?.message || (locale === 'id' ? 'Gagal mengirim uji cetak ke IP printer' : 'Failed to send test print to IP printer'), 'error');
      } finally {
        setTestingPrintStationId(null);
      }
    } else if (printerIf !== 'SYSTEM_DIALOG') {
      // WEB_USB, WEB_BLUETOOTH, WEB_SERIAL
      try {
        const res = await hardwareManager.testPrint();
        if (res.success) {
          showToast(
            locale === 'id'
              ? 'Uji cetak ESC/POS lokal berhasil!'
              : 'Local ESC/POS test print sent!',
            'success',
          );
        } else {
          showToast(
            res.error || (locale === 'id' ? 'Gagal mengirim uji cetak ke printer lokal. Pastikan perangkat terhubung.' : 'Failed to send test print to local printer.'),
            'error',
          );
        }
      } catch (err: any) {
        showToast(err?.message || 'Error uji cetak printer lokal', 'error');
      }
    }
  };

  const handleConnectRunnerUsb = async () => {
    setConnectingHardware('runner_usb');
    try {
      const res = await hardwareManager.connectWebUsb();
      if (res.success) {
        setTableRunnerInterface('WEB_USB');
        setTableRunnerDeviceName(res.deviceName || 'USB Thermal Printer');
        showToast(
          locale === 'id'
            ? `Printer USB Slip Meja terhubung: ${res.deviceName}`
            : `Table Runner USB Printer connected: ${res.deviceName}`,
          'success',
        );
      } else if (!res.cancelled) {
        showToast(res.error || (locale === 'id' ? 'Gagal menghubungkan USB printer' : 'Failed to connect USB printer'), 'error');
      }
    } catch (e: any) {
      showToast(e.message || 'Error koneksi USB', 'error');
    } finally {
      setConnectingHardware(null);
    }
  };

  const handleConnectRunnerBt = async (showAll = false) => {
    setConnectingHardware(showAll ? 'runner_bt_all' : 'runner_bt');
    try {
      const res = await hardwareManager.connectWebBluetooth(showAll);
      if (res.success) {
        setTableRunnerInterface('WEB_BLUETOOTH');
        setTableRunnerDeviceName(res.deviceName || 'Bluetooth Thermal Printer');
        showToast(
          locale === 'id'
            ? `Printer Bluetooth Slip Meja terhubung: ${res.deviceName}`
            : `Table Runner Bluetooth Printer connected: ${res.deviceName}`,
          'success',
        );
      } else if (!res.cancelled) {
        showToast(res.error || (locale === 'id' ? 'Gagal menghubungkan Bluetooth printer' : 'Failed to connect Bluetooth printer'), 'error');
      }
    } catch (e: any) {
      showToast(e.message || 'Error koneksi Bluetooth', 'error');
    } finally {
      setConnectingHardware(null);
    }
  };

  const handleConnectRunnerSerial = async () => {
    setConnectingHardware('runner_serial');
    try {
      const res = await hardwareManager.connectWebSerial();
      if (res.success) {
        setTableRunnerInterface('WEB_SERIAL');
        setTableRunnerDeviceName(res.deviceName || 'Serial COM Printer');
        showToast(
          locale === 'id'
            ? `Printer Serial Slip Meja terhubung: ${res.deviceName}`
            : `Table Runner Serial COM Printer connected: ${res.deviceName}`,
          'success',
        );
      } else if (!res.cancelled) {
        showToast(res.error || (locale === 'id' ? 'Gagal menghubungkan Serial COM printer' : 'Failed to connect Serial COM printer'), 'error');
      }
    } catch (e: any) {
      showToast(e.message || 'Error koneksi Serial COM', 'error');
    } finally {
      setConnectingHardware(null);
    }
  };

  const handleTestConnectionTableRunnerSlip = async () => {
    setTestingConnectionTableSlip(true);
    try {
      const res = await hardwareManager.testStationConnection({
        name: 'Table Runner',
        printerIp: tableRunnerIp,
        printerPort: Number(tableRunnerPort) || 9100,
        printerInterface: tableRunnerInterface,
      });
      if (res.success) {
        showToast(
          res.message || (locale === 'id' ? 'Printer Slip Meja terhubung!' : 'Table runner printer connected!'),
          'success',
        );
      } else {
        showToast(
          res.error || (locale === 'id' ? 'Koneksi ke printer slip meja gagal' : 'Failed to connect to table runner printer'),
          'error',
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Error uji koneksi slip meja', 'error');
    } finally {
      setTestingConnectionTableSlip(false);
    }
  };

  const handleTestPrintTableRunnerSlip = async () => {
    setTestingTableSlip(true);
    // Open sample ticket preview modal immediately to display sample data & prevent blank screen
    setSampleStationTicketModal({
      isOpen: true,
      station: {
        name: 'RUNNER MEJA SAMPLE',
        code: 'RUNNER',
        printerPaperWidth: Number(tableRunnerPaperWidth) || 80,
      },
    });

    const mockData = {
      orderNumber: 'ORDER-SAMPLE-#001',
      tableName: 'MEJA SAMPLE #XX',
      diningType: 'Dine In',
      roundNumber: 1,
      isAdditional: false,
      guestCount: 2,
      customerName: 'Pelanggan Sample',
      waiterName: 'Waiter Sample',
      orderTime: new Date().toLocaleTimeString('id-ID'),
      printerInterface: tableRunnerInterface,
      printerDeviceName: tableRunnerDeviceName,
      printerIp: tableRunnerIp,
      printerPort: Number(tableRunnerPort) || 9100,
      paperWidth: (Number(tableRunnerPaperWidth) === 58 ? 58 : 80) as 58 | 80,
      autoCut: tableRunnerAutoCut,
      feedLines: Number(tableRunnerFeedLines) || 3,
      items: [
        { name: '1x Product Sample A', notes: 'Sample Pedas Level XX' },
        { name: '2x Kit Sample B', notes: 'Sample Tanpa Bawang' },
        { name: '1x Product Sample C', notes: 'Sample Dingin' },
      ],
    };

    try {
      if (tableRunnerInterface === 'NETWORK_WIFI') {
        if (!tableRunnerIp) {
          showToast(
            locale === 'id'
              ? 'Silakan isi Alamat IP Printer WiFi/LAN terlebih dahulu.'
              : 'Please enter WiFi/LAN Printer IP.',
            'info',
          );
          return;
        }
        const res = await api.post<{ success: boolean; message: string }>(
          '/pos/hardware/network-print',
          {
            ip: tableRunnerIp,
            port: Number(tableRunnerPort) || 9100,
            paperWidth: Number(tableRunnerPaperWidth) || 80,
            lines: [
              '================================',
              '  SLIP REKAP MEJA (SAMPLE DATA) ',
              '================================',
              `Meja     : ${mockData.tableName}`,
              'Tipe     : [ DINE IN ]',
              'Channel  : POS KASIR',
              'Waiter   : Waiter Sample',
              `No Order : ${mockData.orderNumber}`,
              `Waktu    : ${mockData.orderTime}`,
              '--------------------------------',
              '[ ] 1x Product Sample A',
              '    Catatan: Sample Pedas Level XX',
              '[ ] 2x Kit Sample B',
              '    Catatan: Sample Tanpa Bawang',
              '[ ] 1x Product Sample C',
              '--------------------------------',
              locale === 'id' ? 'Total: 3 Item Sample' : 'Total: 3 Sample Items',
              locale === 'id' ? 'Tandai [v] saat disajikan ke meja' : 'Check [v] when served to table',
              '================================',
            ],
            cut: tableRunnerAutoCut,
          },
        );
        showToast(res.message || (locale === 'id' ? 'Uji cetak Slip Meja ke printer WiFi berhasil!' : 'WiFi printer test print successful!'), 'success');
      } else if (tableRunnerInterface !== 'SYSTEM_DIALOG') {
        const res = await hardwareManager.printTableRunnerSlip(mockData);
        if (res.success) {
          showToast(
            locale === 'id'
              ? 'Uji coba cetak Slip Rekap Meja berhasil!'
              : 'Table Runner Slip test print sent!',
            'success',
          );
        } else {
          showToast(res.error || (locale === 'id' ? 'Gagal mengirim uji cetak slip meja.' : 'Failed to send table slip test print.'), 'error');
        }
      }
    } catch (err: any) {
      showToast(err?.message || (locale === 'id' ? 'Error saat uji cetak slip meja' : 'Error during table slip test print'), 'error');
    } finally {
      setTestingTableSlip(false);
    }
  };

  const handleSaveOutletUnroutedSettings = async () => {
    if (!selectedOutletId) return;
    setSavingOutletSettings(true);
    try {
      await api.put(`/company/outlets/${selectedOutletId}`, {
        unroutedStockDeductTrigger: outletUnroutedTrigger,
        unroutedStockWarehouseId: outletUnroutedWhId || null,
        printTableRunnerSlip,
        tableRunnerPrinterInterface: tableRunnerInterface,
        tableRunnerPrinterDeviceName: tableRunnerDeviceName || null,
        tableRunnerPrinterIp: tableRunnerIp || null,
        tableRunnerPrinterPort: Number(tableRunnerPort) || 9100,
        tableRunnerPaperWidth: Number(tableRunnerPaperWidth) || 80,
        tableRunnerAutoCut,
        tableRunnerFeedLines: Number(tableRunnerFeedLines) || 3,
      });
      showToast(
        locale === 'id'
          ? 'Pengaturan cabang (Slip Rekap Meja & Pemotongan Stok) berhasil disimpan'
          : 'Outlet settings saved successfully',
        'success',
      );
      setOutlets((prev) =>
        prev.map((o) =>
          o.id === selectedOutletId
            ? {
                ...o,
                unroutedStockDeductTrigger: outletUnroutedTrigger,
                unroutedStockWarehouseId: outletUnroutedWhId || null,
                printTableRunnerSlip,
                tableRunnerPrinterInterface: tableRunnerInterface,
                tableRunnerPrinterDeviceName: tableRunnerDeviceName || null,
                tableRunnerPrinterIp: tableRunnerIp || null,
                tableRunnerPrinterPort: Number(tableRunnerPort) || 9100,
                tableRunnerPaperWidth: Number(tableRunnerPaperWidth) || 80,
                tableRunnerAutoCut,
                tableRunnerFeedLines: Number(tableRunnerFeedLines) || 3,
              }
            : o,
        ),
      );
    } catch (err: any) {
      showToast(err?.message || (locale === 'id' ? 'Gagal menyimpan pengaturan cabang' : 'Failed to save branch settings'), 'error');
    } finally {
      setSavingOutletSettings(false);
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
      isChecker: false,
      printerInterface: 'NETWORK_WIFI',
      printerDeviceName: '',
      printerIp: '',
      printerPort: 9100,
      printerPaperWidth: 80,
      printerAutoCut: true,
      printerBeep: true,
      printerFeedLines: 3,
      printKitchenNotes: true,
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
      deductTrigger: st.stationType === 'KITCHEN' ? 'ON_START_COOKING' : st.deductTrigger,
      isChecker: st.isChecker ?? false,
      printerInterface: (st.printerInterface as PrinterConnectionType) || (st.printerIp ? 'NETWORK_WIFI' : 'NETWORK_WIFI'),
      printerDeviceName: st.printerDeviceName || '',
      printerIp: st.printerIp || '',
      printerPort: st.printerPort || 9100,
      printerPaperWidth: st.printerPaperWidth || 80,
      printerAutoCut: st.printerAutoCut ?? true,
      printerBeep: st.printerBeep ?? true,
      printerFeedLines: st.printerFeedLines ?? 3,
      printKitchenNotes: st.printKitchenNotes ?? true,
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
      showToast((locale === 'id' ? 'Kode dan Nama Stasiun wajib diisi' : 'Station code and name are required'), 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        warehouseId: form.warehouseId || null,
        printerIp: form.printerIp.trim() || null,
        printerDeviceName: form.printerDeviceName.trim() || null,
      };

      if (editingStation) {
        await api.put(`/restaurant/stations/${editingStation.id}`, payload);
        showToast((locale === 'id' ? `Stasiun "${form.name}" berhasil diperbarui` : `Station "${form.name}" updated successfully`), 'success');
      } else {
        await api.post('/restaurant/stations', {
          outletId: selectedOutletId,
          ...payload,
        });
        showToast((locale === 'id' ? `Stasiun "${form.name}" berhasil ditambahkan` : `Station "${form.name}" added successfully`), 'success');
      }
      setModalOpen(false);
      await fetchStations(selectedOutletId);
      if (activeTab === 'PREVIEW') {
        await fetchRoutingPreview(selectedOutletId);
      }
    } catch (err: any) {
      showToast(err?.message || (locale === 'id' ? 'Gagal menyimpan stasiun dapur' : 'Failed to save kitchen station'), 'error');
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
      showToast(res.message || (locale === 'id' ? `Stasiun "${deleteTarget.name}" berhasil dihapus` : `Station "${deleteTarget.name}" deleted successfully`), 'success');
      setDeleteTarget(null);
      await fetchStations(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || (locale === 'id' ? 'Gagal menghapus stasiun dapur' : 'Failed to delete kitchen station'), 'error');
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
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
            {locale === 'id' ? 'Master Stasiun Dapur, Gudang Potong & Routing Menu' : 'Kitchen Stations, Deduction Warehouses & Menu Routing'}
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
                {o.outletType === 'RESTAURANT' ? '' : ''}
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
              {locale === 'id' ? 'Buat 3 Stasiun Standar' : 'Create 3 Starter Stations'}
            </button>
          )}

          {canManage && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal}>
              + {locale === 'id' ? 'Tambah Stasiun Dapur / Bar' : 'Add Kitchen / Bar Station'}
            </button>
          )}
        </div>
      </div>

      {/* Default Unrouted Menu Stock Deduction Setting Bar */}
      <div
        style={{
          padding: '14px 18px',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
          background: 'var(--bg-surface)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div>
            <strong style={{ fontSize: '13.5px', color: 'var(--text-main)' }}>
              {locale === 'id'
                ? 'Default Pemotongan Stok Menu Tanpa Stasiun (Unrouted Items)'
                : 'Default Deduction for Unrouted Menu Items'}
            </strong>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {locale === 'id'
                ? 'Menu yang tidak masuk ke stasiun dapur mana pun (misal: air mineral kemasan, snack, rokok) akan memotong stok bahan/produk sesuai aturan ini.'
                : 'Items not routed to any station will deduct raw/product stock according to this trigger and warehouse.'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <span style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)' }}>
              {locale === 'id' ? 'WAKTU POTONG STOK' : 'DEDUCTION TIMING'}
            </span>
            <select
              className="form-input"
              style={{ width: 'auto', fontSize: '12px', padding: '6px 10px', height: '34px' }}
              value={outletUnroutedTrigger}
              onChange={(e) => setOutletUnroutedTrigger(e.target.value as StockDeductTrigger)}
            >
              <option value="ON_SEND_ORDER">{locale === 'id' ? 'Saat Kirim Order (ON_SEND_ORDER)' : 'On Order Sent (ON_SEND_ORDER)'}</option>
              <option value="ON_PAYMENT">{locale === 'id' ? 'Saat Bayar Lunas di Kasir (ON_PAYMENT)' : 'On Cashier Payment (ON_PAYMENT)'}</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <span style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)' }}>
              {locale === 'id' ? 'GUDANG PEMOTONGAN' : 'DEDUCTION WAREHOUSE'}
            </span>
            <select
              className="form-input"
              style={{ width: 'auto', fontSize: '12px', padding: '6px 10px', height: '34px' }}
              value={outletUnroutedWhId}
              onChange={(e) => setOutletUnroutedWhId(e.target.value)}
            >
              <option value="">{locale === 'id' ? 'Gudang Utama Outlet (Default)' : 'Main Outlet Warehouse (Default)'}</option>
              {outletWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} - {w.name}
                </option>
              ))}
            </select>
          </div>

          {canManage && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ height: '34px', marginTop: '16px', fontWeight: 700 }}
              disabled={savingOutletSettings}
              onClick={handleSaveOutletUnroutedSettings}
            >
              {savingOutletSettings
                ? (locale === 'id' ? 'Menyimpan...' : 'Saving...')
                : (locale === 'id' ? 'Simpan Setting Outlet' : 'Save Outlet Settings')}
            </button>
          )}
        </div>
      </div>

      {/* Table Runner Slip (Waiter Order Slip) Setting Card */}
      <div
        style={{
          padding: '16px 20px',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
          background: 'var(--bg-surface)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '14px', color: 'var(--text-main)' }}>
                  {locale === 'id' ? 'Slip Rekap Meja (Table Runner Slip)' : 'Table Runner Slip (Waiter Checklist)'}
                </strong>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '6px',
                    background: printTableRunnerSlip ? 'var(--color-success-bg)' : 'rgba(100, 116, 139, 0.12)',
                    color: printTableRunnerSlip ? 'var(--color-success-text)' : 'var(--text-muted)',
                  }}
                >
                  {printTableRunnerSlip
                    ? locale === 'id'
                      ? '✓ AKTIF AUTO-PRINT'
                      : '✓ AUTO-PRINT ACTIVE'
                    : locale === 'id'
                    ? 'NONAKTIF'
                    : 'DISABLED'}
                </span>
              </div>
              <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-muted)', maxWidth: '640px' }}>
                {locale === 'id'
                  ? 'Slip fisik yang diletakkan di meja makan tamu berisi daftar pesanan dengan kotak checklist [ ] untuk waiter menandai makanan yang sudah diantar ke meja.'
                  : 'Physical slip placed at the guest table with [ ] check boxes for waiters to verify and mark served dishes.'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                color: 'var(--text-main)',
                padding: '6px 12px',
                borderRadius: '8px',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <input
                type="checkbox"
                checked={printTableRunnerSlip}
                onChange={(e) => setPrintTableRunnerSlip(e.target.checked)}
                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              />
              {locale === 'id' ? 'Aktifkan Cetak Slip Meja' : 'Enable Table Runner Slip'}
            </label>
            {canManage && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ height: '34px', fontWeight: 700 }}
                disabled={savingOutletSettings}
                onClick={handleSaveOutletUnroutedSettings}
              >
                {savingOutletSettings
                  ? (locale === 'id' ? 'Menyimpan...' : 'Saving...')
                  : (locale === 'id' ? 'Simpan Setting Outlet' : 'Save Outlet Settings')}
              </button>
            )}
          </div>
        </div>

        {/* Printer Configuration Panel (Only visible when printTableRunnerSlip is TRUE) */}
        {printTableRunnerSlip && (
          <div
            style={{
              padding: '14px',
              borderRadius: '10px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div>
              <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                {locale === 'id' ? 'Tipe Koneksi Printer Slip Meja' : 'Table Runner Printer Connection Interface'}
              </span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                {[
                  { id: 'CASHIER_ACTIVE', label: locale === 'id' ? 'Ikuti Printer Kasir Aktif' : 'Follow Active Cashier Printer', desc: locale === 'id' ? 'Gunakan printer receipt kasir yang sedang terhubung di POS (Paling Praktis)' : 'Use the active POS receipt printer (Recommended)' },
                  { id: 'NETWORK_WIFI', label: locale === 'id' ? 'WiFi / LAN ESC/POS' : 'WiFi / LAN ESC/POS', desc: locale === 'id' ? 'Printer jaringan via alamat IP' : 'Network printer via IP address' },
                  { id: 'WEB_BLUETOOTH', label: locale === 'id' ? 'Bluetooth Thermal' : 'Bluetooth Thermal', desc: locale === 'id' ? 'Direct Bluetooth SPP/LE' : 'Direct Bluetooth SPP/LE' },
                  { id: 'WEB_USB', label: locale === 'id' ? 'WebUSB Thermal' : 'WebUSB Thermal', desc: locale === 'id' ? 'Direct USB Thermal' : 'Direct USB Thermal' },
                  { id: 'WEB_SERIAL', label: locale === 'id' ? 'Serial COM Port' : 'Serial COM Port', desc: locale === 'id' ? 'Virtual COM / RS232' : 'Virtual COM / RS232' },
                  { id: 'SYSTEM_DIALOG', label: locale === 'id' ? 'Dialog Browser Standar' : 'Standard Browser Dialog', desc: locale === 'id' ? 'Dialog cetak bawaan browser' : 'Native browser print dialog' },
                ].map((iface) => {
                  const isSelected = tableRunnerInterface === iface.id;
                  return (
                    <button
                      key={iface.id}
                      type="button"
                      onClick={() => setTableRunnerInterface(iface.id)}
                      style={{
                        padding: '7px 12px',
                        borderRadius: '8px',
                        border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                        background: isSelected ? 'var(--bg-surface)' : 'transparent',
                        color: isSelected ? 'var(--brand-ocean)' : 'var(--text-main)',
                        fontWeight: isSelected ? 800 : 600,
                        fontSize: '12px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                      title={iface.desc}
                    >
                      {iface.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hardware Interface Detail Settings */}
            <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'flex-end', paddingTop: '4px' }}>
              {tableRunnerInterface === 'NETWORK_WIFI' && (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 200px' }}>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                      IP PRINTER WIFI / LAN
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      style={{ height: '34px', fontSize: '12.5px', fontFamily: 'monospace' }}
                      placeholder={locale === 'id' ? "Contoh: 192.168.1.200" : "Example: 192.168.1.200"}
                      value={tableRunnerIp}
                      onChange={(e) => setTableRunnerIp(e.target.value)}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', width: '90px' }}>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>PORT</label>
                    <input
                      type="number"
                      className="form-input"
                      style={{ height: '34px', fontSize: '12.5px', fontFamily: 'monospace' }}
                      value={tableRunnerPort}
                      onChange={(e) => setTableRunnerPort(Number(e.target.value) || 9100)}
                    />
                  </div>
                </>
              )}

              {tableRunnerInterface === 'WEB_USB' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 280px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ height: '34px', fontWeight: 700 }}
                    disabled={!isUsbSupported || connectingHardware === 'runner_usb'}
                    onClick={handleConnectRunnerUsb}
                  >
                    {connectingHardware === 'runner_usb'
                      ? (locale === 'id' ? 'Menghubungkan...' : 'Connecting...')
                      : (locale === 'id' ? 'Pilih Printer USB' : 'Select USB Printer')}
                  </button>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    {tableRunnerDeviceName
                      ? (locale === 'id' ? `Terpilih: ${tableRunnerDeviceName}` : `Selected: ${tableRunnerDeviceName}`)
                      : (locale === 'id' ? 'Belum ada printer USB terpilih' : 'No USB printer selected')}
                  </span>
                </div>
              )}

              {tableRunnerInterface === 'WEB_BLUETOOTH' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 280px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ height: '34px', fontWeight: 700 }}
                    disabled={!isBtSupported || connectingHardware === 'runner_bt'}
                    onClick={() => handleConnectRunnerBt(false)}
                  >
                    {connectingHardware === 'runner_bt'
                      ? (locale === 'id' ? 'Menghubungkan...' : 'Connecting...')
                      : (locale === 'id' ? 'Pasangkan Bluetooth' : 'Pair Bluetooth')}
                  </button>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    {tableRunnerDeviceName
                      ? (locale === 'id' ? `Terpilih: ${tableRunnerDeviceName}` : `Selected: ${tableRunnerDeviceName}`)
                      : (locale === 'id' ? 'Belum ada printer Bluetooth' : 'No Bluetooth printer paired')}
                  </span>
                </div>
              )}

              {tableRunnerInterface === 'WEB_SERIAL' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 280px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ height: '34px', fontWeight: 700 }}
                    disabled={!isSerialSupported || connectingHardware === 'runner_serial'}
                    onClick={handleConnectRunnerSerial}
                  >
                    {connectingHardware === 'runner_serial'
                      ? (locale === 'id' ? 'Menghubungkan...' : 'Connecting...')
                      : (locale === 'id' ? 'Pilih Port COM Serial' : 'Select Serial COM Port')}
                  </button>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    {tableRunnerDeviceName
                      ? (locale === 'id' ? `Terpilih: ${tableRunnerDeviceName}` : `Selected: ${tableRunnerDeviceName}`)
                      : (locale === 'id' ? 'Belum ada COM port terpilih' : 'No COM port selected')}
                  </span>
                </div>
              )}

              {tableRunnerInterface === 'CASHIER_ACTIVE' && (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', flex: '1 1 300px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>ℹ️</span>
                  <span>
                    {locale === 'id'
                      ? 'Slip meja otomatis dicetak ke printer thermal aktif yang digunakan oleh kasir di halaman POS.'
                      : 'Table runner slip will automatically print to the cashier thermal printer connected in POS.'}
                  </span>
                </div>
              )}

              {/* Paper Width & Cutter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginLeft: 'auto', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'LEBAR KERTAS' : 'PAPER WIDTH'}
                  </label>
                  <select
                    className="form-input"
                    style={{ height: '34px', fontSize: '12px', padding: '4px 10px' }}
                    value={tableRunnerPaperWidth}
                    onChange={(e) => setTableRunnerPaperWidth(Number(e.target.value) || 80)}
                  >
                    <option value={80}>80 mm (Standar Resto)</option>
                    <option value={58}>58 mm (Mini)</option>
                  </select>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>FEED LINES</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    className="form-input"
                    style={{ height: '34px', width: '65px', fontSize: '12px', textAlign: 'center' }}
                    value={tableRunnerFeedLines}
                    onChange={(e) => setTableRunnerFeedLines(Number(e.target.value) || 0)}
                  />
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    marginTop: '18px',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={tableRunnerAutoCut}
                    onChange={(e) => setTableRunnerAutoCut(e.target.checked)}
                  />
                  Auto Cut
                </label>

                <div style={{ display: 'flex', gap: '6px', marginTop: '18px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ height: '34px', fontWeight: 700 }}
                    disabled={testingConnectionTableSlip}
                    onClick={handleTestConnectionTableRunnerSlip}
                  >
                    {testingConnectionTableSlip
                      ? (locale === 'id' ? 'Menguji...' : 'Testing...')
                      : (locale === 'id' ? 'Uji Koneksi' : 'Test Connection')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ height: '34px', fontWeight: 700 }}
                    disabled={testingTableSlip}
                    onClick={handleTestPrintTableRunnerSlip}
                  >
                    {testingTableSlip
                      ? (locale === 'id' ? 'Mencetak...' : 'Printing...')
                      : (locale === 'id' ? 'Uji Cetak' : 'Test Print')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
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
            fontWeight: 700,
            fontSize: '13px',
            cursor: 'pointer',
            background: activeTab === 'STATIONS' ? 'var(--brand-ocean)' : 'var(--bg-surface)',
            color: activeTab === 'STATIONS' ? '#fff' : 'var(--text-main)',
          }}
        >
          {locale === 'id' ? `Daftar Stasiun Dapur (${stations.length})` : `Kitchen Stations (${stations.length})`}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('PREVIEW')}
          style={{
            padding: '9px 16px',
            borderRadius: '8px',
            border: 'none',
            fontWeight: 700,
            fontSize: '13px',
            cursor: 'pointer',
            background: activeTab === 'PREVIEW' ? 'var(--brand-ocean)' : 'var(--bg-surface)',
            color: activeTab === 'PREVIEW' ? '#fff' : 'var(--text-main)',
          }}
        >
          {locale === 'id' ? 'Simulator & Preview Routing Menu' : 'Menu Routing Simulator & Preview'}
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
            <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700, color: 'var(--text-main)' }}>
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
                  {locale === 'id' ? 'Buat 3 Stasiun Standar (Hot Kitchen, Bar, Checker)' : 'Create 3 Starter Stations (Hot Kitchen, Bar, Checker)'}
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
              const typeMeta = getStationTypeMeta(st.stationType, locale);
              const triggerMeta = getDeductTriggerMeta(st.deductTrigger, locale);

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
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: '6px',
                              background: typeMeta.badgeBg,
                              color: typeMeta.badgeText,
                            }}
                          >
                            {typeMeta.label}
                          </span>
                          {st.isChecker && (
                            <span
                              style={{
                                fontSize: '10.5px',
                                fontWeight: 700,
                                padding: '3px 8px',
                                borderRadius: '6px',
                                background: 'rgba(139, 92, 246, 0.15)',
                                color: '#7c3aed',
                              }}
                            >
                              {st.includedCategoryIds?.length || st.includedProductIds?.length ? 'CHECKER (SELEKTIF)' : 'CHECKER (GLOBAL)'}
                            </span>
                          )}
                        </div>
                        <h3 style={{ margin: '8px 0 2px', fontSize: '17px', fontWeight: 700 }}>
                          [{st.code}] {st.name}
                        </h3>
                      </div>
                      {!st.isActive && (
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: 'var(--color-danger-bg)',
                            color: 'var(--color-danger-text)',
                          }}
                        >
                          {locale === 'id' ? "NONAKTIF" : "INACTIVE"}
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
                        <strong>{locale === 'id' ? 'Gudang Potong Stok:' : 'Deduction Warehouse:'}</strong>{' '}
                        {st.effectiveWarehouse ? (
                          <span>
                            {st.effectiveWarehouse.code} - {st.effectiveWarehouse.name}{' '}
                            {st.usesDefaultOutletWarehouse && (
                              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                                ({locale === 'id' ? 'Default Outlet' : 'Default Outlet'})
                              </span>
                            )}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Gudang Default Outlet' : 'Default Outlet Warehouse'}</span>
                        )}
                      </div>
                      <div>
                        <strong>{locale === 'id' ? 'Waktu Potong Bahan:' : 'Deduction Timing:'}</strong>{' '}
                        <span style={{ fontWeight: 700, color: triggerMeta.color }}>
                          {triggerMeta.shortLabel}
                        </span>
                      </div>
                      <div>
                        <strong>{locale === 'id' ? 'Koneksi Printer:' : 'Printer Connection:'}</strong>{' '}
                        {st.printerInterface === 'WEB_USB' ? (
                          <span style={{ fontWeight: 600, color: 'var(--brand-ocean)' }}>
                            WebUSB: {st.printerDeviceName || 'USB Thermal'}
                          </span>
                        ) : st.printerInterface === 'WEB_BLUETOOTH' ? (
                          <span style={{ fontWeight: 600, color: '#7c3aed' }}>
                            Bluetooth: {st.printerDeviceName || 'Bluetooth Thermal'}
                          </span>
                        ) : st.printerInterface === 'WEB_SERIAL' ? (
                          <span style={{ fontWeight: 600, color: '#0d9488' }}>
                            Serial COM: {st.printerDeviceName || 'COM Port'}
                          </span>
                        ) : st.printerInterface === 'SYSTEM_DIALOG' ? (
                          <span style={{ color: 'var(--text-muted)' }}>
                            {locale === 'id' ? 'Dialog Cetak Browser Standar' : 'Native Browser Print Dialog'}
                          </span>
                        ) : st.printerIp ? (
                          <span>
                            <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{st.printerIp}:{st.printerPort || 9100}</span>{' '}
                            <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                              ({st.printerPaperWidth || 80}mm{st.printerAutoCut !== false ? ', AutoCut' : ''})
                            </span>
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Belum disetting' : 'Not configured'}</span>
                        )}
                      </div>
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
                        {locale === 'id' ? 'ATURAN ROUTING MENU' : 'MENU ROUTING RULES'}
                      </div>

                      {st.isCatchAll ? (
                        <div
                          style={{
                            padding: '8px 10px',
                            borderRadius: '8px',
                            background: 'var(--color-success-bg)',
                            color: 'var(--color-success-text)',
                            fontSize: '12px',
                            fontWeight: 700,
                          }}
                        >
                          {locale === 'id' ? 'Semua Kategori & Menu Masuk ke Stasiun Ini (Catch-All)' : 'All Categories & Menu Items Routed to This Station (Catch-All)'}
                          {st.excludedCategoryIds.length > 0 || st.excludedProductIds.length > 0
                            ? (locale === 'id'
                              ? ` — kecuali ${st.excludedCategoryIds.length} kategori & ${st.excludedProductIds.length} produk dikecualikan`
                              : ` — except ${st.excludedCategoryIds.length} categories & ${st.excludedProductIds.length} excluded products`)
                            : ''}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                          {st.includedCategoryIds.length > 0 && (
                            <div>
                              <span style={{ fontWeight: 700, color: 'var(--color-success-text)' }}>{locale === 'id' ? 'Kategori Masuk: ' : 'Included Categories: '}</span>
                              {st.includedCategoryIds
                                .map((id) => categoryNameMap.get(id) || id)
                                .join(', ')}
                            </div>
                          )}
                          {st.includedProductIds.length > 0 && (
                            <div>
                              <span style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>{locale === 'id' ? 'Produk Spesifik: ' : 'Specific Products: '}</span>
                              {st.includedProductIds
                                .map((id) => productNameMap.get(id) || id)
                                .join(', ')}
                            </div>
                          )}
                          {st.excludedCategoryIds.length > 0 && (
                            <div>
                              <span style={{ fontWeight: 700, color: 'var(--color-warning-text)' }}>{locale === 'id' ? 'Kecuali Kategori: ' : 'Excluded Categories: '}</span>
                              {st.excludedCategoryIds
                                .map((id) => categoryNameMap.get(id) || id)
                                .join(', ')}
                            </div>
                          )}
                          {st.excludedProductIds.length > 0 && (
                            <div>
                              <span style={{ fontWeight: 700, color: 'var(--color-danger-text)' }}>{locale === 'id' ? 'Kecuali Produk: ' : 'Excluded Products: '}</span>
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
                            label: testingConnectionStationId === st.id
                              ? (locale === 'id' ? 'Menguji Koneksi...' : 'Testing Connection...')
                              : (locale === 'id' ? 'Uji Koneksi Printer (Test Connection)' : 'Test Connection'),
                            onClick: () => handleTestConnectionStation(st),
                          },
                          {
                            label: testingPrintStationId === st.id
                              ? (locale === 'id' ? 'Menguji Cetak...' : 'Testing Print...')
                              : (locale === 'id' ? 'Uji Cetak Printer (Test Print)' : 'Test Print (ESC/POS)'),
                            onClick: () => handleTestPrintStation(st),
                          },
                          {
                            label: locale === 'id' ? 'Edit Konfigurasi & Routing' : 'Edit Configuration & Routing',
                            onClick: () => openEditModal(st),
                          },
                          {
                            label: locale === 'id' ? 'Hapus Stasiun' : 'Delete Station',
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
                    ? `Sudah Ter-routing (${previewItems.filter((i) => i.matchedStations.length > 0).length})`
                    : `Routed (${previewItems.filter((i) => i.matchedStations.length > 0).length})`}
                </option>
                <option value="UNROUTED">
                  {locale === 'id'
                    ? `Belum Masuk Stasiun Mana Pun (${previewItems.filter((i) => i.matchedStations.length === 0).length})`
                    : `Unrouted (${previewItems.filter((i) => i.matchedStations.length === 0).length})`}
                </option>
              </select>
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => fetchRoutingPreview(selectedOutletId)}
            >
              {locale === 'id' ? 'Segarkan Simulasi' : 'Refresh Simulation'}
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
                                  Add-on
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
                                  background: 'var(--color-warning-bg)',
                                  color: 'var(--color-warning-text)',
                                }}
                              >
                                {locale === 'id' ? "Tidak Masuk ke Stasiun Dapur Mana Pun" : "Not Routed to Any Kitchen Station"}
                              </span>
                            ) : (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                {item.matchedStations.map((ms) => (
                                  <div
                                    key={ms.stationId}
                                    style={{
                                      padding: '4px 10px',
                                      borderRadius: '8px',
                                      background: 'var(--color-success-bg)',
                                      border: '1px solid rgba(16, 185, 129, 0.3)',
                                      fontSize: '11px',
                                    }}
                                  >
                                    <strong style={{ color: 'var(--color-success-text)' }}>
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
          className="modal-card modal-card-xl"
          style={{
            maxWidth: '820px',
            width: '100%',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="modal-header"
            style={{
              flexShrink: 0,
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-main)' }}>
              {editingStation
                ? (locale === 'id' ? `Edit Stasiun Dapur [${editingStation.code}]` : `Edit Kitchen Station [${editingStation.code}]`)
                : (locale === 'id' ? 'Tambah Stasiun Dapur / Bar Baru' : 'Add New Kitchen / Bar Station')}
            </h3>
            <button
              type="button"
              className="modal-close"
              onClick={() => setModalOpen(false)}
              style={{
                background: 'transparent',
                border: 'none',
                fontSize: '18px',
                cursor: 'pointer',
                color: 'var(--text-muted)',
              }}
            >
              ✕
            </button>
          </div>

          <form
            onSubmit={handleSaveStation}
            style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}
          >
            <div
              className="modal-body"
              style={{
                overflowY: 'auto',
                flex: 1,
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              {/* Basic Identity */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px' }}>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Kode Stasiun *' : 'Station Code *'}</label>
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
                  <label className="form-label">{locale === 'id' ? 'Nama Stasiun Kerja *' : 'Station Name *'}</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={locale === 'id' ? 'Contoh: Dapur Utama (Hot Kitchen), Bar & Beverage' : 'e.g. Hot Kitchen, Bar & Beverages'}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
              </div>

              {/* Station Type & Stock Deduction Trigger */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Tipe Stasiun *' : 'Station Type *'}</label>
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
                    <option value="KITCHEN">{locale === 'id' ? 'KITCHEN (Layar KDS Dapur)' : 'KITCHEN (KDS Display Screen)'}</option>
                    <option value="PRINT">{locale === 'id' ? 'PRINT (Printer Thermal Dapur Saja)' : 'PRINT (Kitchen Thermal Printer Only)'}</option>
                    <option value="KITCHEN_PRINT">{locale === 'id' ? 'KITCHEN + PRINT (Layar KDS + Auto Print)' : 'KITCHEN + PRINT (KDS + Auto Print)'}</option>
                  </select>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {form.stationType === 'KITCHEN' && (locale === 'id' ? 'KDS koki memasak. Waktu potong stok bahan terkunci saat klik Masak.' : 'Cook KDS. Stock deduction is locked to Cook start.')}
                    {form.stationType === 'PRINT' && (locale === 'id' ? 'Printer fisik tanpa layar KDS. Pemotongan stok saat kirim order / bayar.' : 'Thermal printer without KDS. Stock deduction on order sent / paid.')}
                    {form.stationType === 'KITCHEN_PRINT' && (locale === 'id' ? 'Layar KDS + print slip. Item langsung status DONE (Siap Saji) untuk checklist checker.' : 'KDS + print slip. Items immediately marked DONE for expeditors.')}
                  </div>
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Waktu Pemotongan Stok Bahan (BoM KiT) *' : 'Ingredient Deduction Trigger (KiT BoM) *'}</label>
                  {form.stationType === 'KITCHEN' ? (
                    <div>
                      <select className="form-input" value="ON_START_COOKING" disabled style={{ opacity: 0.85, background: 'var(--bg-subtle)' }}>
                        <option value="ON_START_COOKING">{locale === 'id' ? 'Saat Mulai Memasak di KDS (ON_START_COOKING)' : 'On Start Cooking in KDS (ON_START_COOKING)'}</option>
                      </select>
                      <div style={{ fontSize: '11px', color: 'var(--color-warning-text)', fontWeight: 600, marginTop: '4px' }}>
                        {locale === 'id' ? 'Terkunci: Stasiun KITCHEN selalu memotong stok bahan saat koki klik "Mulai Masak".' : 'Locked: KITCHEN station always deducts ingredients when cook clicks "Start Cooking".'}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <select
                        className="form-input"
                        value={form.deductTrigger}
                        onChange={(e) =>
                          setForm({ ...form, deductTrigger: e.target.value as StockDeductTrigger })
                        }
                      >
                        <option value="ON_SEND_ORDER">{locale === 'id' ? 'Saat Pesanan Dikirim ke Dapur (ON_SEND_ORDER)' : 'On Order Sent to Kitchen (ON_SEND_ORDER)'}</option>
                        <option value="ON_PAYMENT">{locale === 'id' ? 'Saat Pembayaran Lunas di Kasir (ON_PAYMENT)' : 'On Full Payment at Cashier (ON_PAYMENT)'}</option>
                      </select>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                        {locale === 'id' ? 'Pilih pemotongan saat order dikirim atau saat pembayaran lunas di kasir.' : 'Select deduction upon sending order or upon settlement.'}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Warehouse Selection */}
              <div>
                <label className="form-label">{locale === 'id' ? 'Gudang Pemotongan Bahan Baku' : 'Raw Ingredient Deduction Warehouse'}</label>
                <select
                  className="form-input"
                  value={form.warehouseId}
                  onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
                >
                  <option value="">
                    {locale === 'id' ? 'Otomatis Ikut Gudang Utama (Default) Outlet Aktif' : 'Automatically Use Main (Default) Outlet Warehouse'}
                  </option>
                  {outletWarehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} - {w.name} {w.isDefault ? '(Default)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Checker / Global Route Checkbox */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: form.isChecker ? '2px solid #8b5cf6' : '1px solid var(--border-subtle)',
                  background: form.isChecker ? 'rgba(139, 92, 246, 0.08)' : 'var(--bg-surface)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  cursor: 'pointer',
                }}
                onClick={() => setForm({ ...form, isChecker: !form.isChecker })}
              >
                <input
                  type="checkbox"
                  id="checkerStationCheckbox"
                  checked={form.isChecker}
                  onChange={(e) => setForm({ ...form, isChecker: e.target.checked })}
                  style={{ marginTop: '3px', cursor: 'pointer', width: '18px', height: '18px' }}
                />
                <div style={{ flex: 1 }}>
                  <label htmlFor="checkerStationCheckbox" style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-main)', cursor: 'pointer', display: 'block' }}>
                    {locale === 'id' ? 'Mode Stasiun Checker (Food Checker / Expeditor)' : 'Checker Station Mode (Food Checker / Expeditor)'}
                  </label>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {locale === 'id'
                      ? 'Stasiun ini bertugas memeriksa pesanan meja. Tidak ada tombol memasak (Start Cook / Done). Item yang selesai dimasak koki langsung siap di-Check & Disajikan. Anda tetap dapat memilih kategori/menu khusus yang diawasi di bawah (kosongkan jika mengawasi semua menu).'
                      : 'This station verifies cooked dishes. No cooking buttons (Start Cook / Done). Cooked items can directly be Checked & Served. You can still customize which categories/items are monitored below.'}
                  </div>
                </div>
              </div>

              {/* Thermal Printer Settings Card */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: '12px',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>{locale === 'id' ? 'Pengaturan Thermal Printer Stasiun (ESC/POS)' : 'Station Thermal Printer Configuration (ESC/POS)'}</span>
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {locale === 'id'
                        ? 'Pilih jalur koneksi printer untuk tiket stasiun ini: WiFi/LAN IP, Bluetooth BLE, USB Kabel, Serial COM, atau Dialog Browser.'
                        : 'Select connection interface for this station: WiFi/LAN IP, Bluetooth BLE, USB Cable, Serial COM, or Browser Dialog.'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      disabled={testingConnectionStationId === (editingStation?.id || 'form')}
                      onClick={(e) => {
                        e.preventDefault();
                        handleTestConnectionStation(form);
                      }}
                      style={{ fontWeight: 700 }}
                    >
                      {testingConnectionStationId === (editingStation?.id || 'form')
                        ? (locale === 'id' ? 'Menguji...' : 'Testing...')
                        : (locale === 'id' ? 'Uji Koneksi' : 'Test Connection')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      disabled={testingPrintStationId === (editingStation?.id || 'form')}
                      onClick={(e) => {
                        e.preventDefault();
                        handleTestPrintStation(form);
                      }}
                      style={{ fontWeight: 700 }}
                    >
                      {testingPrintStationId === (editingStation?.id || 'form')
                        ? (locale === 'id' ? 'Mengirim...' : 'Sending...')
                        : (locale === 'id' ? 'Uji Cetak' : 'Test Print')}
                    </button>
                  </div>
                </div>

                {/* Connection Interface Buttons */}
                <div>
                  <label className="form-label" style={{ fontSize: '12px', marginBottom: '8px' }}>
                    {locale === 'id' ? 'Pilih Jalur Koneksi Printer:' : 'Select Printer Interface:'}
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, printerInterface: 'NETWORK_WIFI' })}
                      className={`btn ${form.printerInterface === 'NETWORK_WIFI' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '10px 8px', fontSize: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
                    >
                      <span style={{ fontWeight: 700 }}>WiFi / LAN IP</span>
                      <span style={{ fontSize: '10px', opacity: 0.85 }}>Socket TCP Raw</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...form, printerInterface: 'WEB_BLUETOOTH' });
                        if (!form.printerDeviceName) handleConnectBluetooth(false);
                      }}
                      disabled={connectingHardware === 'bt' || connectingHardware === 'bt_all'}
                      className={`btn ${form.printerInterface === 'WEB_BLUETOOTH' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '10px 8px', fontSize: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
                    >
                      <span style={{ fontWeight: 700 }}>Bluetooth (BLE)</span>
                      <span style={{ fontSize: '10px', opacity: 0.85 }}>{isBtSupported ? 'Panda/Iware/PT210' : (locale === 'id' ? 'Tidak Didukung' : 'Unsupported')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...form, printerInterface: 'WEB_USB' });
                        if (!form.printerDeviceName) handleConnectUsb();
                      }}
                      disabled={connectingHardware === 'usb'}
                      className={`btn ${form.printerInterface === 'WEB_USB' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '10px 8px', fontSize: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
                    >
                      <span style={{ fontWeight: 700 }}>{locale === 'id' ? 'WebUSB (Kabel)' : 'WebUSB (Cable)'}</span>
                      <span style={{ fontSize: '10px', opacity: 0.85 }}>{isUsbSupported ? 'Chrome / Edge' : (locale === 'id' ? 'Tidak Didukung' : 'Unsupported')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...form, printerInterface: 'WEB_SERIAL' });
                        if (!form.printerDeviceName) handleConnectSerial();
                      }}
                      disabled={connectingHardware === 'serial'}
                      className={`btn ${form.printerInterface === 'WEB_SERIAL' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '10px 8px', fontSize: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
                    >
                      <span style={{ fontWeight: 700 }}>Serial COM</span>
                      <span style={{ fontSize: '10px', opacity: 0.85 }}>{isSerialSupported ? 'RS232 / COM' : (locale === 'id' ? 'Tidak Didukung' : 'Unsupported')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleResetToSystem}
                      className={`btn ${form.printerInterface === 'SYSTEM_DIALOG' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '10px 8px', fontSize: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
                    >
                      <span style={{ fontWeight: 700 }}>{locale === 'id' ? 'Dialog Standar' : 'Browser Dialog'}</span>
                      <span style={{ fontSize: '10px', opacity: 0.85 }}>window.print</span>
                    </button>
                  </div>
                </div>

                {/* Specific Interface Configuration Panels */}
                {form.printerInterface === 'NETWORK_WIFI' && (
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      background: 'var(--color-info-bg)',
                      border: '1px solid rgba(59, 130, 246, 0.2)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                      {locale === 'id' ? 'Konfigurasi IP Printer Thermal LAN / WiFi' : 'LAN / WiFi Thermal Printer IP Configuration'}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                      <div>
                        <label className="form-label" style={{ fontSize: '11px' }}>{locale === 'id' ? 'IP Address Thermal Printer *' : 'Thermal Printer IP Address *'}</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder={locale === 'id' ? "Contoh: 192.168.1.200" : "Example: 192.168.1.200"}
                          value={form.printerIp}
                          onChange={(e) => setForm({ ...form, printerIp: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="form-label" style={{ fontSize: '11px' }}>Port Socket RAW</label>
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
                )}

                {form.printerInterface === 'WEB_BLUETOOTH' && (
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      background: 'rgba(139, 92, 246, 0.06)',
                      border: '1px solid rgba(139, 92, 246, 0.2)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: '#7c3aed' }}>
                        {locale === 'id' ? 'Koneksi Bluetooth BLE (Direct ESC/POS)' : 'Bluetooth BLE Connection (Direct ESC/POS)'}
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() => handleConnectBluetooth(false)}
                          disabled={connectingHardware === 'bt'}
                        >
                          {connectingHardware === 'bt' ? (locale === 'id' ? 'Mencari...' : 'Scanning...') : (locale === 'id' ? 'Scan Bluetooth' : 'Scan Bluetooth')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() => handleConnectBluetooth(true)}
                          disabled={connectingHardware === 'bt_all'}
                          title={locale === 'id' ? 'Tampilkan semua perangkat bluetooth jika printer belum terdaftar di filter baku' : 'Show all bluetooth devices without standard filter'}
                        >
                          {connectingHardware === 'bt_all' ? '⏳...' : (locale === 'id' ? 'Semua Device' : 'All Devices')}
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <label className="form-label" style={{ fontSize: '11px', margin: 0, minWidth: '90px' }}>
                        {locale === 'id' ? 'Perangkat Terpasang:' : 'Paired Device:'}
                      </label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder={locale === 'id' ? 'Nama printer bluetooth (misal: PT-210, RPP02N, dll.)' : 'Bluetooth printer name (e.g. PT-210, RPP02N)'}
                        value={form.printerDeviceName}
                        onChange={(e) => setForm({ ...form, printerDeviceName: e.target.value })}
                        style={{ flex: 1 }}
                      />
                    </div>
                  </div>
                )}

                {form.printerInterface === 'WEB_USB' && (
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      background: 'var(--color-info-bg)',
                      border: '1px solid rgba(59, 130, 246, 0.2)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                        {locale === 'id' ? 'Koneksi WebUSB Langsung (Kabel USB)' : 'Direct WebUSB Connection (USB Cable)'}
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={handleConnectUsb}
                        disabled={connectingHardware === 'usb'}
                      >
                        {connectingHardware === 'usb' ? (locale === 'id' ? 'Membuka...' : 'Opening...') : (locale === 'id' ? 'Pilih Printer USB' : 'Select USB Printer')}
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <label className="form-label" style={{ fontSize: '11px', margin: 0, minWidth: '90px' }}>
                        {locale === 'id' ? 'Perangkat Terpasang:' : 'Attached Device:'}
                      </label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder={locale === 'id' ? 'Nama printer USB (misal: POS-80, Epson TM-T82, dll.)' : 'USB printer name (e.g. POS-80, Epson TM-T82)'}
                        value={form.printerDeviceName}
                        onChange={(e) => setForm({ ...form, printerDeviceName: e.target.value })}
                        style={{ flex: 1 }}
                      />
                    </div>
                  </div>
                )}

                {form.printerInterface === 'WEB_SERIAL' && (
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      background: 'rgba(13, 148, 136, 0.06)',
                      border: '1px solid rgba(13, 148, 136, 0.2)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: '#0d9488' }}>
                        {locale === 'id' ? 'Koneksi Serial COM (RS232 / Virtual COM)' : 'Serial COM Connection (RS232 / Virtual COM)'}
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={handleConnectSerial}
                        disabled={connectingHardware === 'serial'}
                      >
                        {connectingHardware === 'serial' ? (locale === 'id' ? 'Membuka...' : 'Opening...') : (locale === 'id' ? 'Hubungkan Port COM' : 'Connect COM Port')}
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <label className="form-label" style={{ fontSize: '11px', margin: 0, minWidth: '90px' }}>
                        {locale === 'id' ? 'Perangkat Terpasang:' : 'Attached Device:'}
                      </label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder={locale === 'id' ? 'Nama port serial (misal: COM3, Serial Printer, dll.)' : 'Serial port name (e.g. COM3)'}
                        value={form.printerDeviceName}
                        onChange={(e) => setForm({ ...form, printerDeviceName: e.target.value })}
                        style={{ flex: 1 }}
                      />
                    </div>
                  </div>
                )}

                {form.printerInterface === 'SYSTEM_DIALOG' && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: '8px',
                      background: 'rgba(100, 116, 139, 0.08)',
                      border: '1px solid rgba(100, 116, 139, 0.2)',
                      fontSize: '12px',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <strong>{locale === 'id' ? 'Mode Standar Browser:' : 'Standard Browser Mode:'}</strong>{' '}
                    {locale === 'id'
                      ? 'Tiket akan dicetak melalui pop-up dialog cetak bawaan browser (window.print).'
                      : 'Tickets will print via native browser print popup dialog (window.print).'}
                  </div>
                )}

                {/* Common Printer Preferences: Width, Cut, Beep, Feed Lines, Notes */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', paddingTop: '6px' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '11px' }}>{locale === 'id' ? 'Lebar Kertas Thermal' : 'Thermal Paper Width'}</label>
                    <select
                      className="form-input"
                      value={form.printerPaperWidth}
                      onChange={(e) =>
                        setForm({ ...form, printerPaperWidth: Number(e.target.value) || 80 })
                      }
                    >
                      <option value={80}>{locale === 'id' ? '80 mm (Standar Dapur)' : '80 mm (Kitchen Standard)'}</option>
                      <option value={58}>{locale === 'id' ? '58 mm (Struk Mini)' : '58 mm (Mini Receipt)'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '11px' }}>{locale === 'id' ? 'Feed Lines Sebelum Cut' : 'Feed Lines Before Cut'}</label>
                    <input
                      type="number"
                      className="form-input"
                      min={0}
                      max={10}
                      value={form.printerFeedLines}
                      onChange={(e) =>
                        setForm({ ...form, printerFeedLines: Number(e.target.value) || 3 })
                      }
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '12px', marginTop: '2px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.printerAutoCut}
                      onChange={(e) => setForm({ ...form, printerAutoCut: e.target.checked })}
                    />
                    <span>{locale === 'id' ? 'Auto-Cut Kertas' : 'Auto-Cut Paper'}</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.printerBeep}
                      onChange={(e) => setForm({ ...form, printerBeep: e.target.checked })}
                    />
                    <span>{locale === 'id' ? 'Buzzer Beep saat Cetak' : 'Buzzer Beep on Print'}</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.printKitchenNotes}
                      onChange={(e) => setForm({ ...form, printKitchenNotes: e.target.checked })}
                    />
                    <span>{locale === 'id' ? 'Cetak Catatan Menu (Notes)' : 'Print Kitchen Item Notes'}</span>
                  </label>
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
                  <div style={{ fontSize: '13px', fontWeight: 700 }}>
                    {locale === 'id' ? 'Aturan Routing Menu ke Stasiun Ini' : 'Menu Routing Rules for This Station'}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {form.isChecker
                      ? (locale === 'id'
                        ? 'Stasiun Checker: Tentukan kategori & produk yang diawasi oleh stasiun checker ini (misal: Checker Makanan atau Checker Minuman). Jika tidak ada yang dipilih, stasiun ini otomatis mengawasi seluruh menu (Global Checker).'
                        : 'Checker Station: Select categories & products monitored by this checker. If left empty, it will monitor all menu items globally.')
                      : (locale === 'id'
                        ? 'Tentukan kategori & menu yang masuk atau dikecualikan dari stasiun ini.'
                        : 'Select categories & menu items routed to or excluded from this station.')}
                  </div>
                </div>

                {form.isChecker && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: '8px',
                      background: 'rgba(139, 92, 246, 0.08)',
                      border: '1px solid rgba(139, 92, 246, 0.25)',
                      fontSize: '12px',
                      color: '#7c3aed',
                      fontWeight: 600,
                    }}
                  >
                    <strong>{locale === 'id' ? 'Status Checker:' : 'Checker Status:'}</strong>{' '}
                    {form.includedCategoryIds.length === 0 && form.includedProductIds.length === 0
                      ? (locale === 'id'
                        ? 'Belum ada filter kategori/menu dipilih Stasiun checker ini mengawasi SEMUA menu pesanan (Global Checker).'
                        : 'No category/menu filter selected This checker station monitors ALL ordered items (Global Checker).')
                      : (locale === 'id'
                        ? `Checker ini difilter khusus untuk ${form.includedCategoryIds.length} kategori dan ${form.includedProductIds.length} produk pilihan (Selektif).`
                        : `This checker is selectively filtered for ${form.includedCategoryIds.length} categories and ${form.includedProductIds.length} chosen items.`)}
                  </div>
                )}

                {/* Included & Excluded Categories */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label className="form-label" style={{ color: 'var(--color-success-text)' }}>
                      {locale === 'id' ? `Kategori Menu yang Masuk (${form.includedCategoryIds.length})` : `Included Categories (${form.includedCategoryIds.length})`}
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
                                ? 'var(--color-success-bg)'
                                : 'transparent',
                              color: selected ? 'var(--color-success-text)' : 'var(--text-main)',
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
                    <label className="form-label" style={{ color: 'var(--color-warning-text)' }}>
                      {locale === 'id' ? `Pengecualian Kategori (${form.excludedCategoryIds.length})` : `Excluded Categories (${form.excludedCategoryIds.length})`}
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
                                ? 'var(--color-warning-bg)'
                                : 'transparent',
                              color: selected ? 'var(--color-warning-text)' : 'var(--text-main)',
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
                    placeholder={locale === 'id' ? 'Cari produk spesifik untuk diikutkan atau dikecualikan (contoh: Air Mineral Botol)...' : 'Search specific product to include or exclude (e.g. Bottled Water)...'}
                    value={productSearchInModal}
                    onChange={(e) => setProductSearchInModal(e.target.value)}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label className="form-label" style={{ color: 'var(--brand-ocean)' }}>
                      {locale === 'id' ? `Produk Spesifik Masuk (${form.includedProductIds.length})` : `Specific Included Products (${form.includedProductIds.length})`}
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
                                ? 'var(--color-info-bg)'
                                : 'transparent',
                              color: selected ? 'var(--brand-ocean)' : 'var(--text-main)',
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
                    <label className="form-label" style={{ color: 'var(--color-danger-text)' }}>
                      {locale === 'id' ? `Pengecualian Produk Spesifik (${form.excludedProductIds.length})` : `Excluded Specific Products (${form.excludedProductIds.length})`}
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
                                ? 'var(--color-danger-bg)'
                                : 'transparent',
                              color: selected ? 'var(--color-danger-text)' : 'var(--text-main)',
                            }}
                          >
                            {selected ? '' : '+ '}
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

            <div
              className="modal-footer"
              style={{
                flexShrink: 0,
                padding: '14px 20px',
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
                background: 'var(--bg-surface)',
              }}
            >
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

      {/* =====================================================================
          MODAL PREVIEW TIKET DAPUR SAMPLE TEST PRINT (ELIMINATES BLANK SCREEN)
         ===================================================================== */}
      <ModalPortal
        isOpen={sampleStationTicketModal.isOpen && Boolean(sampleStationTicketModal.station)}
        onClose={() => setSampleStationTicketModal({ isOpen: false, station: null })}
      >
        {sampleStationTicketModal.station && (
          <div
            className="modal-card"
            style={{
              maxWidth: '440px',
              width: '100%',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              background: 'var(--bg-surface)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header (No-Print) */}
            <div
              className="card-header no-print"
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700 }}>
                    {locale === 'id' ? 'Uji Cetak Tiket Dapur (Data Sample)' : 'Kitchen Test Ticket (Sample Data)'}
                  </h4>
                  <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-muted)' }}>
                    {sampleStationTicketModal.station.name || (locale === 'id' ? 'Stasiun Dapur' : 'Kitchen Station')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSampleStationTicketModal({ isOpen: false, station: null })}
                className="btn btn-ghost btn-sm"
                style={{ width: '28px', height: '28px', padding: 0 }}
              >
                ✕
              </button>
            </div>

            {/* Body: Thermal Printable Kitchen Ticket */}
            <div style={{ padding: '16px', overflowY: 'auto', flex: 1, background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'center' }}>
              <div
                className="printable-thermal"
                style={{
                  width: sampleStationTicketModal.station.printerPaperWidth === 58 ? '220px' : '290px',
                  background: '#ffffff', /* printable kitchen ticket */
                  color: '#000000',
                  padding: '16px 14px',
                  borderRadius: '6px',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                  fontFamily: 'monospace, "Courier New", Courier',
                  fontSize: '11px',
                  lineHeight: 1.4,
                }}
              >
                {/* Station Badge Header */}
                <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                  <div style={{ fontWeight: 700, fontSize: '15px', letterSpacing: '0.5px' }}>
                    [ STASIUN: {(sampleStationTicketModal.station.name || 'SAMPLE').toUpperCase()} ]
                  </div>
                  <div style={{ fontSize: '9px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    *** UJI COBA TIKET DAPUR ***
                  </div>
                </div>

                <div style={{ borderBottom: '2px solid #000', margin: '6px 0' }} />

                {/* Metadata */}
                <div style={{ fontSize: '10px', marginBottom: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Order:</span>
                    <span style={{ fontWeight: 700 }}>ORDER #SAMPLE - ROUND #1</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Tipe Layanan:</span>
                    <span style={{ fontWeight: 700 }}>[ DINE IN ]</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Channel:</span>
                    <span style={{ fontWeight: 700 }}>POS KASIR</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Meja / Area:</span>
                    <span style={{ fontWeight: 700 }}>MEJA SAMPLE #XX</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Waktu Order:</span>
                    <span>{new Date().toLocaleTimeString('id-ID')}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Pramusaji:</span>
                    <span>Waiter Sample</span>
                  </div>
                </div>

                <div style={{ borderBottom: '2px solid #000', margin: '6px 0' }} />

                {/* Sample Items (No real product names, sample items only) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '8px 0' }}>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700 }}>
                      1x Product Sample A (Goreng)
                    </div>
                    <div style={{ fontSize: '9.5px', color: 'var(--text-main)', paddingLeft: '8px' }}>
                      * Catatan: Sample Pedas Level XX
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700 }}>
                      2x Kit Sample B (Rebus)
                    </div>
                    <div style={{ fontSize: '9.5px', color: 'var(--text-main)', paddingLeft: '8px' }}>
                      * Catatan: Sample Tanpa Bawang
                    </div>
                  </div>
                </div>

                <div style={{ borderBottom: '2px solid #000', margin: '6px 0' }} />

                {/* Footer */}
                <div style={{ textAlign: 'center', marginTop: '6px', fontSize: '9px' }}>
                  <div style={{ fontWeight: 700 }}>*** TIKET DAPUR SAMPLE BERHASIL ***</div>
                  <div style={{ color: 'var(--text-muted)' }}>KDS & Printer Stasiun Terintegrasi Normal</div>
                </div>
              </div>
            </div>

            {/* Footer (No-Print) */}
            <div
              className="card-footer no-print"
              style={{
                padding: '12px 18px',
                borderTop: '1px solid var(--border-subtle)',
                background: 'var(--bg-surface)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <button
                type="button"
                onClick={() => setSampleStationTicketModal({ isOpen: false, station: null })}
                className="btn btn-secondary btn-sm"
              >
                {locale === 'id' ? 'Tutup' : 'Close'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="btn btn-primary btn-sm"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
              >
                {locale === 'id' ? 'Cetak Fisik Sekarang' : 'Print Physical Now'}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}

