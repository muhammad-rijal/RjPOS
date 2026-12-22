'use client';

import React, { useEffect, useState, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/lib/toast-context';
import { hardwareManager, useBarcodeScanner, soundSynthesizer } from '@/lib/hardware';
import { HardwareSettingsModal } from './hardware-settings-modal';

interface Register {
  id: string;
  name: string;
  code: string;
  warehouseId?: string;
  warehouse?: { id: string; name: string; code: string };
}

interface PosSession {
  id: string;
  sessionNumber: string;
  status: 'OPEN' | 'CLOSED';
  openingBalance: number;
  openedAt: string;
  registerId: string;
  warehouseId: string;
  outletId?: string;
  outlet?: { id: string; name: string; code: string; logoUrl?: string };
  warehouse?: { id: string; name: string; code: string };
  register?: Register;
  cashier?: { id: string; displayName?: string; email: string };
}

interface PosProduct {
  id: string;
  code: string;
  sku: string;
  name: string;
  barcode?: string;
  price: number;
  baseSellingPrice?: number;
  costPrice?: number;
  availableStock: number;
  quantityOnHand?: number;
  imageUrl?: string;
  isLotTracked?: boolean;
  blockNegativeStock?: boolean;
  categoryId?: string;
  category?: { id: string; name: string };
  baseUomId?: string;
  baseUom?: { id: string; name: string; code: string };
  uom?: { id: string; name: string; code: string };
  uomConversions?: Array<{
    id?: string;
    fromUomId: string;
    toUomId?: string;
    conversionRatio: number;
    fromUom?: { id: string; code: string; name: string };
    toUom?: { id: string; code: string; name: string };
  }>;
  type?: string;
  hasVariants?: boolean;
  variants?: any[];
  attributeLines?: any[];
  comboItems?: Array<{
    id: string;
    quantity: number;
    componentProductId: string;
    componentProduct?: {
      id: string;
      name: string;
      sku: string;
      code?: string;
      baseUom?: { id: string; name: string; symbol?: string; code: string };
    };
  }>;
  isAddon?: boolean;
  takeawayPackagingFee?: number;
  isSoldOut?: boolean;
  hasActiveKitBom?: boolean;
  estimatedKitPortions?: number | null;
}

interface Category {
  id: string;
  name: string;
  code: string;
}

interface CartLine {
  id: string;
  productId: string;
  variantId?: string | null;
  variant?: any;
  variantName?: string | null;
  lotId?: string | null;
  lot?: { id: string; lotNumber: string; expiryDate?: string } | null;
  product?: PosProduct;
  productName?: string;
  sku?: string;
  uomId?: string;
  uom?: { id: string; name: string; code: string };
  parentLineId?: string | null;
  isAddon?: boolean;
  isTakeAway?: boolean;
  packagingFee?: number;
  kitchenStatus?: 'UNSENT' | 'SENT' | 'COOKING' | 'SERVED' | 'VOIDED';
  kitchenNotes?: string | null;
  batchRound?: number;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  manualDiscount?: number;
  promoDiscount?: number;
  promoName?: string | null;
  promoCode?: string | null;
  totalDiscountAmount?: number;
  netSubtotal?: number;
  taxAmount: number;
  subtotal: number;
  notes?: string;
}

interface Customer {
  id: string;
  code: string;
  name: string;
  phone?: string;
  email?: string;
  status?: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  memberLevel?: { id: string; name: string; discountPct?: number };
  redeemablePoints?: number;
}

interface SalesChannel {
  id: string;
  code: string;
  name: string;
  markupPercentage?: number;
  markupAmount?: number;
  basePriceMode?: string;
}

interface PaymentMethod {
  id: string;
  code: string;
  name: string;
  type: string;
}

interface AppliedPromo {
  id: string;
  name: string;
  discountAmount: number;
  type: string;
  isVoucher?: boolean;
  voucherCode?: string | null;
}

/** Potongan level transaksi (promo otomatis maupun voucher) dari evaluasi promo backend. */
interface AppliedHeaderDiscount {
  promotionId: string;
  promotionCode: string;
  promotionName: string;
  discountAmount: number;
}

interface PosCart {
  id: string;
  cartNumber?: string;
  posSessionId: string;
  warehouseId?: string;
  outletId?: string;
  outletType?: 'RETAIL' | 'RESTAURANT';
  restaurantPaymentTiming?: 'PAY_LATER' | 'PAY_FIRST';
  diningType?: 'DINE_IN' | 'TAKE_AWAY' | 'DELIVERY';
  tableId?: string | null;
  queueNumber?: number | null;
  formattedQueueNumber?: string | null;
  table?: {
    id: string;
    name: string;
    tableNumber?: string;
    capacity: number;
    status: string;
    sectionName?: string | null;
    occupiedSince?: string | null;
  } | null;
  guestCount?: number | null;
  customerName?: string | null;
  notes?: string | null;
  waiterUserId?: string | null;
  waiter?: { id: string; displayName?: string; email?: string } | null;
  customerId?: string;
  customer?: Customer;
  salesChannelId?: string;
  salesChannel?: SalesChannel;
  voucherCode?: string;

  voucherDiscount?: number;
  redeemedPoints?: number;
  pointsDiscount?: number;
  manualDiscount?: number;
  manualDiscountReason?: string;
  appliedPromotions?: AppliedPromo[];
  headerDiscounts?: AppliedHeaderDiscount[];
  subtotal: number;
  discountTotal: number;
  packagingFeeTotal?: number;
  serviceChargeRate?: number;
  serviceChargeAmount?: number;
  taxCalculationBase?: 'AFTER_SERVICE_CHARGE' | 'BEFORE_SERVICE_CHARGE';
  taxTotal: number;
  grandTotal: number;
  unsentItemsCount?: number;
  sentItemsCount?: number;
  maxBatchRound?: number;
  currentRound?: number;
  lines: CartLine[];
  summary?: {
    lineCount: number;
    totalItemsCount: number;
    unsentItemsCount?: number;
    sentItemsCount?: number;
    subtotalGross?: number;
    subtotal: number;
    lineDiscountTotal?: number;
    voucherDiscountTotal?: number;
    manualDiscount: number;
    cartManualDiscount: number;
    manualDiscountReason?: string | null;
    promotionDiscount: number;
    loyaltyDiscount: number;
    totalDiscount: number;
    packagingFeeTotal?: number;
    serviceChargeRate?: number;
    serviceChargeAmount?: number;
    taxCalculationBase?: 'AFTER_SERVICE_CHARGE' | 'BEFORE_SERVICE_CHARGE';
    totalTax: number;
    grandTotal: number;
  };
}

interface ReceiptData {
  orderNumber: string;
  date: string;
  cashier: string;
  waiterName?: string;
  channelName?: string;
  customer?: string;
  register: string;
  outletName: string;
  diningType?: string;
  tableName?: string;
  guestCount?: number;
  queueNumber?: number;
  formattedQueueNumber?: string;
  items: {
    name: string;
    qty: number;
    uom?: string;
    price: number;
    originalPrice?: number;
    discountAmount?: number;
    total: number;
    isCombo?: boolean;
    lotNumber?: string;
    expiryDate?: string;
    comboItems?: Array<{ id?: string; name: string; quantity: number }>;
  }[];
  subtotal: number;
  discount: number;
  packagingFee?: number;
  serviceCharge?: number;
  rounding?: number;
  tax: number;
  grandTotal: number;
  payments: { method: string; amount: number }[];
  change: number;
  isReprint?: boolean;
  reprintCount?: number;
}


export default function PosPage() {
  const { user, activeOutlet, activeWarehouse, setActiveOutlet, warehouses } = useAuth();
  const { locale } = useI18n();
  const { showToast } = useToast();

  // Core State
  const [activeSession, setActiveSession] = useState<PosSession | null>(null);
  const [otherOutletActiveSession, setOtherOutletActiveSession] = useState<PosSession | null>(null);
  const [sessionBeingClosed, setSessionBeingClosed] = useState<PosSession | null>(null);
  const [clearCartConfirmOpen, setClearCartConfirmOpen] = useState(false);
  const [clearingCart, setClearingCart] = useState(false);
  const [outletsData, setOutletsData] = useState<any[]>([]);
  const [openOutletId, setOpenOutletId] = useState('');
  const [openWarehouseId, setOpenWarehouseId] = useState('');
  const [registers, setRegisters] = useState<Register[]>([]);
  const [openSessionModal, setOpenSessionModal] = useState(false);
  const [openFloatInput, setOpenFloatInput] = useState('100000');
  const [selectedRegisterId, setSelectedRegisterId] = useState('');
  const [openingInProgress, setOpeningInProgress] = useState(false);
  const [outletActiveSessions, setOutletActiveSessions] = useState<any[]>([]);
  const loadRequestIdRef = useRef<number>(0);

  // Product & Catalog State
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productPage, setProductPage] = useState<number>(1);
  const [hasMoreProducts, setHasMoreProducts] = useState<boolean>(true);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState<boolean>(false);
  const [totalProductsCount, setTotalProductsCount] = useState<number>(0);

  // Cart State
  const [cart, setCart] = useState<PosCart | null>(null);
  const [heldCarts, setHeldCarts] = useState<any[]>([]);
  const [heldCartsCount, setHeldCartsCount] = useState<number>(0);
  const [heldCartsModalOpen, setHeldCartsModalOpen] = useState(false);
  const [holdNote, setHoldNote] = useState('');
  const [holdModalOpen, setHoldModalOpen] = useState(false);

  // Line Item Edit Modal State
  const [editingLine, setEditingLine] = useState<CartLine | null>(null);
  const [editLineQty, setEditLineQty] = useState<number>(1);
  const [editLineLotId, setEditLineLotId] = useState<string>('');
  const [editLineLotAllocations, setEditLineLotAllocations] = useState<Record<string, number>>({});
  const [initialCartLotAllocations, setInitialCartLotAllocations] = useState<Record<string, number>>({});
  const [availableLots, setAvailableLots] = useState<any[]>([]);
  const [activeLotPolicy, setActiveLotPolicy] = useState<string>('FIFO');
  const [loadingLots, setLoadingLots] = useState<boolean>(false);
  const [editLineUomId, setEditLineUomId] = useState<string>('');
  const [editLineDiscountType, setEditLineDiscountType] = useState<'NOMINAL' | 'PERCENTAGE'>('NOMINAL');
  const [editLineDiscount, setEditLineDiscount] = useState<string>('0');
  const [editLineNotes, setEditLineNotes] = useState<string>('');
  const [editLineIsTakeAway, setEditLineIsTakeAway] = useState<boolean>(false);
  const [splitTakeawayLine, setSplitTakeawayLine] = useState<CartLine | null>(null);
  const [splitTakeawayQty, setSplitTakeawayQty] = useState<number>(1);
  const [splittingInProgress, setSplittingInProgress] = useState<boolean>(false);




  // Customer & Channel State
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [salesChannels, setSalesChannels] = useState<SalesChannel[]>([]);
  const [channelModalOpen, setChannelModalOpen] = useState(false);

  // Voucher & Loyalty State
  const [voucherInput, setVoucherInput] = useState('');
  const [pointsInput, setPointsInput] = useState('0');
  const [applyingVoucher, setApplyingVoucher] = useState(false);

  // Promo Selector & Manual Discount State
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [promoTab, setPromoTab] = useState<'ACTIVE' | 'MANUAL'>('ACTIVE');
  const [activePromotions, setActivePromotions] = useState<any[]>([]);
  const [manualDiscountType, setManualDiscountType] = useState<'PERCENTAGE' | 'NOMINAL'>('PERCENTAGE');
  const [manualDiscountValue, setManualDiscountValue] = useState('');
  const [manualDiscountReason, setManualDiscountReason] = useState('');
  const [isKioskMode, setIsKioskMode] = useState(false);

  // Checkout & Payment State
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('');
  const [amountPaidInput, setAmountPaidInput] = useState('');
  const [splitPayments, setSplitPayments] = useState<{ paymentMethodId: string; amount: number; referenceNumber?: string }[]>([]);
  const [isSplitMode, setIsSplitMode] = useState(false);
  const [splitAmountInput, setSplitAmountInput] = useState('');
  const [splitRefInput, setSplitRefInput] = useState('');
  const [processingCheckout, setProcessingCheckout] = useState(false);

  // Receipt Modal State
  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptPaperWidth, setReceiptPaperWidth] = useState<'58mm' | '80mm'>('80mm');
  const [ratingCountdown, setRatingCountdown] = useState<number | null>(null);
  const [hardwareModalOpen, setHardwareModalOpen] = useState(false);

  // Administrative / POS Dropdown Menu State
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const adminMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!adminMenuOpen) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (adminMenuRef.current && !adminMenuRef.current.contains(e.target as Node)) {
        setAdminMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAdminMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [adminMenuOpen]);

  // Countdown timer for Customer Rating wait at cashier screen
  useEffect(() => {
    if (ratingCountdown === null || ratingCountdown <= 0) {
      if (ratingCountdown === 0) {
        setRatingCountdown(null);
      }
      return;
    }
    const timer = setInterval(() => {
      setRatingCountdown((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(timer);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [ratingCountdown]);

  const handleDismissRatingWait = () => {
    setRatingCountdown(null);
    setReceiptModalOpen(false);
    syncToCustomerDisplay(null, 'IDLE');
  };

  // Cash In / Out State
  const [cashAdjustModalOpen, setCashAdjustModalOpen] = useState(false);
  const [cashAdjustType, setCashAdjustType] = useState<'IN' | 'OUT'>('IN');
  const [cashAdjustAmount, setCashAdjustAmount] = useState('');
  const [cashAdjustReason, setCashAdjustReason] = useState('');
  const [cashAdjustPin, setCashAdjustPin] = useState('');
  // Ringkasan total di panel keranjang: ringkas (hanya Grand Total) atau rinci. Preferensi kasir diingat di browser.
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  useEffect(() => {
    try {
      setSummaryExpanded(localStorage.getItem('rjpos_pos_summary_expanded') === '1');
    } catch {
      /* localStorage tidak tersedia */
    }
  }, []);
  const toggleSummaryExpanded = () => {
    setSummaryExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('rjpos_pos_summary_expanded', next ? '1' : '0');
      } catch {
        /* abaikan */
      }
      return next;
    });
  };

  // X-Report Real-time Modal State
  const [xReportModalOpen, setXReportModalOpen] = useState(false);
  const [xReportData, setXReportData] = useState<any>(null);
  const [loadingXReport, setLoadingXReport] = useState(false);

  // Z-Report Close Shift Modal State
  const [closeShiftModalOpen, setCloseShiftModalOpen] = useState(false);
  const [closeShiftSummary, setCloseShiftSummary] = useState<any>(null);
  const [actualCashCounted, setActualCashCounted] = useState('');
  const [shiftClosingNotes, setShiftClosingNotes] = useState('');
  const [closingShiftProgress, setClosingShiftProgress] = useState(false);
  const [supervisors, setSupervisors] = useState<any[]>([]);
  const [supervisorUserId, setSupervisorUserId] = useState('');
  const [supervisorPin, setSupervisorPin] = useState('');

  // Variant Selection Modal State
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [variantModalProduct, setVariantModalProduct] = useState<PosProduct | null>(null);
  const [selectedVariantAttributes, setSelectedVariantAttributes] = useState<Record<string, string>>({});
  const [variantQty, setVariantQty] = useState(1);
  const [addingVariantInProgress, setAddingVariantInProgress] = useState(false);

  // Restaurant Mode POS State (Only active when activeOutlet.outletType === 'RESTAURANT')
  const [tablePickerModalOpen, setTablePickerModalOpen] = useState(false);
  const [tableModalViewMode, setTableModalViewMode] = useState<'LAYOUT' | 'LIST'>('LAYOUT');
  const [restaurantSections, setRestaurantSections] = useState<any[]>([]);
  const [selectedRestSectionId, setSelectedRestSectionId] = useState<string>('ALL');
  const [loadingRestaurantTables, setLoadingRestaurantTables] = useState(false);
  const [sendingToKitchen, setSendingToKitchen] = useState(false);
  const [guestCheckModalOpen, setGuestCheckModalOpen] = useState(false);
  const [guestCheckData, setGuestCheckData] = useState<any>(null);
  const [addonPickerLine, setAddonPickerLine] = useState<CartLine | null>(null);
  const [kitchenNoteInput, setKitchenNoteInput] = useState<string>('');
  const [customerNameDraft, setCustomerNameDraft] = useState<string>('');

  const currentOutletObj = useMemo(() => {
    const targetId = activeSession?.outletId || (activeOutlet && activeOutlet.id !== 'ALL' ? activeOutlet.id : openOutletId);
    return outletsData.find((o: any) => o.id === targetId) || activeOutlet;
  }, [outletsData, activeSession?.outletId, activeOutlet, openOutletId]);

  const isRestaurantOutlet = useMemo(() => {
    return (
      (currentOutletObj as any)?.outletType === 'RESTAURANT' ||
      (activeOutlet as any)?.outletType === 'RESTAURANT' ||
      cart?.outletType === 'RESTAURANT'
    );
  }, [currentOutletObj, activeOutlet, cart?.outletType]);

  const occupiedTablesCount = useMemo(() => {
    return restaurantSections.reduce((total, sec) => {
      const occInSec = (sec.tables || []).filter((t: any) => Boolean(t.activeCart || t.status === 'OCCUPIED')).length;
      return total + occInSec;
    }, 0);
  }, [restaurantSections]);

  const isWaiterOnly = useMemo(() => {
    const roles: string[] = Array.isArray((user as any)?.roles)
      ? (user as any).roles.map((r: any) => (typeof r === 'string' ? r : r?.code || '').toUpperCase())
      : [];
    return roles.length > 0 && roles.every((c) => c === 'WAITER' || c === 'KITCHEN_STAFF');
  }, [user]);

  // Barcode Scanner Handler
  const handleBarcodeScanned = async (barcode: string) => {
    if (!activeSession || !cart) {
      showNotification('warning', locale === 'id' ? 'Buka sesi kasir terlebih dahulu untuk memindai barcode.' : 'Open cashier session first to scan barcode.');
      return;
    }

    const normalized = barcode.trim().toLowerCase();
    let found = products.find(
      (p) =>
        (p.barcode && p.barcode.trim().toLowerCase() === normalized) ||
        (p.sku && p.sku.trim().toLowerCase() === normalized) ||
        (p.code && p.code.trim().toLowerCase() === normalized) ||
        (p.variants?.some((v: any) =>
          (v.barcode && v.barcode.trim().toLowerCase() === normalized) ||
          (v.sku && v.sku.trim().toLowerCase() === normalized)
        ))
    );

    let resolvedVariantId: string | undefined = undefined;
    if (found && found.hasVariants && found.variants) {
      const matchV = found.variants.find(
        (v: any) =>
          (v.barcode && v.barcode.trim().toLowerCase() === normalized) ||
          (v.sku && v.sku.trim().toLowerCase() === normalized)
      );
      if (matchV) {
        resolvedVariantId = matchV.id;
      }
    }

    if (!found) {
      try {
        const targetOutletId = activeSession?.outletId || activeOutlet?.id || '';
        const targetWhId = activeSession?.warehouseId || activeWarehouse?.id || '';
        const res = await api.get<any>(`/catalog/products?search=${encodeURIComponent(barcode.trim())}&outletId=${targetOutletId}&warehouseId=${targetWhId}&canBeSold=true&limit=5`);
        const list = Array.isArray(res) ? res : (res as any)?.items || [];
        found = list.find(
          (p: any) =>
            (p.barcode && p.barcode.trim().toLowerCase() === normalized) ||
            (p.sku && p.sku.trim().toLowerCase() === normalized) ||
            (p.code && p.code.trim().toLowerCase() === normalized) ||
            (p.variants?.some((v: any) =>
              (v.barcode && v.barcode.trim().toLowerCase() === normalized) ||
              (v.sku && v.sku.trim().toLowerCase() === normalized)
            ))
        ) || list[0];

        if (found && found.hasVariants && found.variants) {
          const matchV = found.variants.find(
            (v: any) =>
              (v.barcode && v.barcode.trim().toLowerCase() === normalized) ||
              (v.sku && v.sku.trim().toLowerCase() === normalized)
          );
          if (matchV) {
            resolvedVariantId = matchV.id;
          }
        }
      } catch (e) {
        console.warn('Barcode query error:', e);
      }
    }

    if (found) {
      await handleAddToCart(found, resolvedVariantId);
      showNotification('success', `${found.name} (${found.sku || barcode}) ${locale === 'id' ? 'ditambahkan' : 'added'}`);
    } else {
      soundSynthesizer.playScanError();
      showNotification('error', locale === 'id' ? `Produk dengan barcode/SKU "${barcode}" tidak ditemukan.` : `Product with barcode/SKU "${barcode}" not found.`);
    }
  };

  // Global Barcode Scanner Listener Hook
  useBarcodeScanner({
    onScan: handleBarcodeScanned,
    enabled: !!activeSession && !checkoutModalOpen && !openSessionModal && !closeShiftModalOpen && !hardwareModalOpen,
  });

  // Manual Cash Drawer Kick Action
  const handleManualKickDrawer = async () => {
    try {
      const res = await hardwareManager.kickCashDrawer();
      if (res.success) {
        showNotification('success', locale === 'id' ? 'Sinyal buka laci kasir berhasil dikirim' : 'Cash drawer kick signal sent');
      } else {
        showNotification('info', res.error || (locale === 'id' ? 'Periksa sambungan printer' : 'Check printer connection'));
      }
    } catch (e: any) {
      showNotification('error', e.message || 'Gagal membuka laci');
    }
  };

  // Direct Hardware Receipt Print
  const handlePrintReceipt = async () => {
    if (!receiptData) {
      window.print();
      return;
    }
    const isCash = receiptData.payments.some((p) => p.method.toLowerCase().includes('tunai') || p.method.toLowerCase().includes('cash'));
    try {
      const res = await hardwareManager.printReceipt({
        storeName: receiptData.outletName || activeOutlet?.name || 'RjPOS Store',
        outletName: receiptData.outletName,
        address: (activeOutlet as any)?.address,
        phone: (activeOutlet as any)?.phone,
        taxId: (activeOutlet as any)?.taxId,
        orderNumber: receiptData.orderNumber,
        date: receiptData.date,
        cashierName: receiptData.cashier,
        waiterName: isRestaurantOutlet ? receiptData.waiterName : undefined,
        customerName: receiptData.customer,
        diningType: isRestaurantOutlet ? receiptData.diningType : undefined,
        channelName: receiptData.channelName,
        tableOrRef: isRestaurantOutlet ? receiptData.tableName : undefined,
        isReprint: receiptData.isReprint,
        copyLabel: receiptData.isReprint ? 'SALINAN STRUK' : undefined,
        items: receiptData.items.map((i) => ({
          name: i.name,
          qty: i.qty,
          unitPrice: i.price,
          originalPrice: i.originalPrice,
          subtotal: i.total,
          discount: i.discountAmount,
          isCombo: i.isCombo,
          comboItems: i.comboItems,
          note: i.lotNumber ? `Lot: ${i.lotNumber}` : undefined,
        })),
        subtotal: receiptData.subtotal,
        discountTotal: receiptData.discount,
        taxAmount: receiptData.tax,
        packagingFee: isRestaurantOutlet ? ((receiptData as any).packagingFee || 0) : 0,
        serviceCharge: isRestaurantOutlet ? ((receiptData as any).serviceCharge || 0) : 0,
        rounding: (receiptData as any).rounding || 0,
        grandTotal: receiptData.grandTotal,
        locale: locale as 'id' | 'en',
        payments: receiptData.payments.map((p) => ({ method: p.method, amount: p.amount })),
        tenderedAmount: receiptData.payments.reduce((s, p) => s + p.amount, 0),
        changeAmount: receiptData.change,
      }, isCash);

      if (!res.usedFallback && res.success) {
        showNotification('success', locale === 'id' ? 'Struk dicetak langsung ke Thermal Printer!' : 'Receipt sent to thermal printer!');
      }
    } catch (e: any) {
      window.print();
    }
  };

  // Notifications via unified global toast with automatic bilingual dictionary
  const searchInputRef = useRef<HTMLInputElement>(null);

  const POS_NOTIF_EN_DICT: Record<string, string> = {
    'Buka sesi kasir terlebih dahulu.': 'Please open a cashier session first.',
    'Pilih Nomor Meja terlebih dahulu untuk pesanan Makan di Tempat (Dine-in)!': 'Please select a Table Number first for Dine-in orders!',
    'Pilih Nomor Meja terlebih dahulu untuk pesanan Makan di Tempat (Dine-in) sebelum melakukan pembayaran!': 'Please select a Table Number first for Dine-in orders before proceeding to payment!',
    'Slip Rekap Meja berhasil dicetak otomatis!': 'Table Runner Slip printed automatically!',
    'Keranjang meja masih kosong': 'Table cart is still empty',
    'Catatan dapur berhasil disimpan': 'Kitchen notes saved successfully',
    'Sesi kasir aktif Anda ditemukan dan dimuat otomatis.': 'Active cashier session found and loaded automatically.',
    'Promo otomatis berhasil dilepas': 'Automatic promotion removed',
    'Promo berhasil dipasang kembali': 'Promotion successfully reapplied',
    'Promo berhasil diterapkan dan menggantikan promo bentrok': 'Promotion applied, replacing conflicting promotion',
    'Silakan buka sesi kasir terlebih dahulu untuk mulai bertransaksi.': 'Please open a cashier session first to begin transactions.',
    'Alokasi multi-lot fisik barang berhasil disimpan!': 'Physical lot allocations saved successfully!',
    'Rincian item keranjang berhasil diperbarui': 'Cart line details updated successfully',
    'Keranjang masih kosong untuk ditahan': 'Cart is empty, cannot put on hold',
    'Voucher berhasil dilepas': 'Voucher removed',
    'Diskon manual berhasil dilepas': 'Manual discount removed',
    'Masukkan nominal mutasi kas yang valid': 'Enter a valid cash movement amount',
    'Keranjang masih kosong': 'Cart is still empty',
    'Pilih metode pembayaran terlebih dahulu': 'Please select a payment method first',
    'Semua promo direset ke otomatis': 'All promotions reset to automatic',
    'Gagal membuka laci': 'Failed to open cash drawer',
    'Gagal memuat sesi kasir': 'Failed to load cashier session',
    'Gagal memuat keranjang': 'Failed to load cart',
    'Gagal memuat denah meja restoran': 'Failed to load restaurant floor plan',
    'Gagal memperbarui konteks pesanan restoran': 'Failed to update restaurant order context',
    'Gagal membuka meja': 'Failed to open table',
    'Gagal memperbarui status meja': 'Failed to update table status',
    'Gagal mengubah jumlah': 'Failed to update quantity',
  };

  const showNotification = (type: 'success' | 'error' | 'warning' | 'info', message: string) => {
    let finalMsg = message;
    if (locale === 'en' && typeof message === 'string') {
      if (POS_NOTIF_EN_DICT[message]) {
        finalMsg = POS_NOTIF_EN_DICT[message];
      } else if (message.startsWith('Gagal ')) {
        finalMsg = 'Failed to ' + message.slice(6);
      }
    }
    showToast(type, finalMsg);
  };

  // Safe Format Currency (Always displays Rp in both ID and EN)
  const formatCurrency = (val: number | any) => {
    const num = typeof val === 'number' && !isNaN(val) ? val : Number(val) || 0;
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    })
      .format(num)
      .replace(/\u00a0/g, ' ');
  };

  // Helper: Broadcast state to Customer Display second screen
  const syncToCustomerDisplay = (
    cartData: PosCart | null,
    status: 'IDLE' | 'SCANNING' | 'PAYMENT' | 'COMPLETED' = 'SCANNING',
    extra?: {
      paymentMethod?: string;
      amountPaid?: number;
      changeDue?: number;
      orderId?: string;
      enableCustomerRating?: boolean;
      customerRatingTimeoutSeconds?: number;
    }
  ) => {
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const channel = new BroadcastChannel('rjpos_customer_display');
        channel.postMessage({
          registerId: activeSession?.registerId,
          registerName: activeSession?.register?.name || 'Register POS',
          cashierName: activeSession?.cashier?.displayName || user?.displayName || 'Cashier',
          outletName: activeOutlet?.name || (activeSession as any)?.outlet?.name || 'RjPOS Store',
          outletLogoUrl: activeOutlet?.logoUrl || (activeSession as any)?.outlet?.logoUrl,
          outletAddress: (activeOutlet as any)?.address || (activeSession as any)?.outlet?.address,
          outletPhone: (activeOutlet as any)?.phone || (activeSession as any)?.outlet?.phone,
          outletEmail: (activeOutlet as any)?.email || (activeSession as any)?.outlet?.email,
          outletSocialMedia: (activeOutlet as any)?.socialMedia || (activeSession as any)?.outlet?.socialMedia,
          promoMediaUrl: (activeOutlet as any)?.promoMediaUrl || (activeSession as any)?.outlet?.promoMediaUrl,
          promoMediaType: (activeOutlet as any)?.promoMediaType || (activeSession as any)?.outlet?.promoMediaType || 'IMAGE',
          promoBannerText: (activeOutlet as any)?.promoBannerText || (activeSession as any)?.outlet?.promoBannerText,
          orderId: extra?.orderId,
          enableCustomerRating: extra?.enableCustomerRating !== undefined ? extra.enableCustomerRating : (activeOutlet?.enableCustomerRating !== false),
          customerRatingTimeoutSeconds: extra?.customerRatingTimeoutSeconds || activeOutlet?.customerRatingTimeoutSeconds || 10,
          customerName: cartData?.customer?.name,
          items: (cartData?.lines || []).map((l: any) => {
            const pObj = l.product || products.find((p) => p.id === l.productId);
            const isCombo = pObj?.type === 'COMBO';
            const comboItems =
              isCombo && pObj?.comboItems
                ? pObj.comboItems.map((ci: any) => ({
                    id: ci.id,
                    name: ci.componentProduct?.name || 'Item',
                    quantity: ci.quantity * l.quantity,
                    unitQty: ci.quantity,
                    uom: ci.componentProduct?.baseUom?.symbol || ci.componentProduct?.baseUom?.code || ci.componentProduct?.baseUom?.name || 'Pcs',
                  }))
                : [];
            return {
              id: l.id,
              name: l.product?.name || l.productName || 'Produk',
              qty: l.quantity,
              uom: l.product?.baseUom?.code || l.uom?.code || l.uomSymbol || '',
              price: l.unitPrice,
              discountAmount: l.discountAmount || l.promoDiscount || 0,
              promoName: l.promoName || null,
              subtotal: l.subtotal,
              isCombo,
              comboItems,
            };
          }),
          subtotalGross: cartData?.summary?.subtotalGross || cartData?.subtotal || 0,
          lineDiscountTotal: cartData?.summary?.lineDiscountTotal || 0,
          voucherDiscountTotal: cartData?.summary?.voucherDiscountTotal || cartData?.voucherDiscount || 0,
          subtotal: cartData?.subtotal || 0,
          discount: cartData?.discountTotal || 0,
          tax: cartData?.taxTotal || 0,
          grandTotal: cartData?.grandTotal || 0,
          status: status,
          paymentMethod: extra?.paymentMethod,
          amountPaid: extra?.amountPaid,
          changeDue: extra?.changeDue,
        });
        channel.close();
      }
    } catch (e) {
      console.warn('Customer display sync error:', e);
    }
  };

  // Keyboard Shortcuts (F2: Search, F4: Checkout, F8: Hold, Escape: Dismiss)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (cart && cart.lines && cart.lines.length > 0) {
          openCheckout();
        }
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (cart && cart.lines && cart.lines.length > 0) {
          setHoldModalOpen(true);
        }
      } else if (e.key === 'Escape') {
        if (isKioskMode) {
          setIsKioskMode(false);
          if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => {});
          }
        }
        setCheckoutModalOpen(false);
        setHoldModalOpen(false);
        setCustomerModalOpen(false);
        setChannelModalOpen(false);
        setHeldCartsModalOpen(false);
        setCashAdjustModalOpen(false);
        setXReportModalOpen(false);
        setCloseShiftModalOpen(false);
        setPromoModalOpen(false);
        setEditingLine(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart, isKioskMode]);

  // Initial Load: Check active session & load registers strictly for selected header outlet
  const loadActiveSession = async () => {
    try {
      const targetOutletId = (activeOutlet && activeOutlet.id !== 'ALL') ? activeOutlet.id : '';
      const params = targetOutletId ? `?outletId=${targetOutletId}` : '';

      const [currSessionRes, sessionsRes, regRes, catRes, pmRes, scRes, custRes, outletsRes] = await Promise.all([
        api.get<PosSession | null>('/pos/sessions/current').catch(() => null),
        api.get<PosSession[]>(`/pos/sessions/active${params}`).catch(() => []),
        api.get<Register[]>(`/company/registers${params}`).catch(() => []),
        api.get<Category[]>('/catalog/categories').catch(() => []),
        api.get<PaymentMethod[]>('/company/payment-methods').catch(() => []),
        api.get<SalesChannel[]>('/company/order-types').catch(() => []),
        api.get<Customer[]>('/contacts/customers').catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
      ]);

      const sessionsList = Array.isArray(sessionsRes) ? sessionsRes : (sessionsRes as any)?.data || [];
      const regList = Array.isArray(regRes) ? regRes : (regRes as any)?.data || [];
      const catList = Array.isArray(catRes) ? catRes : (catRes as any)?.data || [];
      const pmList = Array.isArray(pmRes) ? pmRes : (pmRes as any)?.data || [];
      const scList = Array.isArray(scRes) ? scRes : (scRes as any)?.data || [];
      const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || [];
      const outList = Array.isArray(outletsRes) ? outletsRes : (outletsRes as any)?.data || [];

      setRegisters(regList);
      setOutletActiveSessions(sessionsList);
      setCategories(catList);
      const validPMs = pmList.filter((p: any) => p.type);
      setPaymentMethods(validPMs);
      // Default to first payment method ID
      if (validPMs.length > 0) {
        setSelectedPaymentMethod(validPMs[0].id);
      }
      setSalesChannels(scList);
      setCustomers(custList);
      setOutletsData(outList);

      if (outList.length > 0) {
        const targetOutletObj = (targetOutletId ? outList.find((o: any) => o.id === targetOutletId) : null) || outList[0];
        setOpenOutletId(targetOutletObj.id);
        const outletWhs = (targetOutletObj.warehouses && targetOutletObj.warehouses.length > 0) ? targetOutletObj.warehouses : warehouses;
        const salesWh = outletWhs?.filter((w: any) => w.isSalesWarehouse);
        const chosenWh = (salesWh && salesWh.length > 0) ? salesWh[0] : outletWhs?.[0];
        setOpenWarehouseId(chosenWh?.id || '');
        const outletRegs = (targetOutletObj.registers && targetOutletObj.registers.length > 0) ? targetOutletObj.registers : regList;
        const activeRegs = outletRegs?.filter((r: any) => r.status === 'ACTIVE' || !r.status) || [];
        // Prioritize register that is NOT currently occupied by any cashier in sessionsList
        const availableReg = activeRegs.find((r: any) => !sessionsList.some((s: any) => s.registerId === r.id));
        setSelectedRegisterId(availableReg?.id || activeRegs[0]?.id || outletRegs?.[0]?.id || '');
      }

      // STRICT BR for Retail: A cashier's active session is strictly THEIR OWN session (currSessionRes).
      // In Restaurant Mode: if a Waiter opens POS at a restaurant outlet where a Cashier already opened a shift,
      // allow the Waiter to attach to the outlet's open session for table order entry!
      let matchingSession: PosSession | null = null;
      if (currSessionRes) {
        if (!targetOutletId || currSessionRes.outletId === targetOutletId) {
          matchingSession = currSessionRes;
        }
      } else {
        const targetOutletObj = (targetOutletId ? outList.find((o: any) => o.id === targetOutletId) : null) || outList[0];
        if (targetOutletObj?.outletType === 'RESTAURANT' && sessionsList.length > 0) {
          matchingSession = sessionsList[0];
        }
      }

      // Check if cashier has an open session in a DIFFERENT outlet:
      const otherSession = (currSessionRes && targetOutletId && currSessionRes.outletId !== targetOutletId) ? currSessionRes : null;
      setOtherOutletActiveSession(otherSession);

      if (matchingSession) {
        setActiveSession(matchingSession);
        setOpenSessionModal(false);
        loadCart(matchingSession.id);
      } else {
        setActiveSession(null);
        setCart(null);
        // Cashier MUST open a session! Auto-open modal unless they have an active shift in another outlet
        if (!otherSession) {
          setOpenSessionModal(true);
        } else {
          setOpenSessionModal(false);
        }
      }
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal memuat sesi kasir');
    }
  };

  useEffect(() => {
    loadActiveSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOutlet]);

  useEffect(() => {
    const handleOutletChanged = () => {
      loadActiveSession();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  // Auto-sync open session form fields whenever activeOutlet or outletsData updates
  useEffect(() => {
    const targetOutletId = (activeOutlet && activeOutlet.id !== 'ALL') ? activeOutlet.id : openOutletId;
    if (outletsData.length > 0) {
      const targetOutletObj = (targetOutletId ? outletsData.find((o: any) => o.id === targetOutletId) : null) || outletsData[0];
      if (targetOutletObj) {
        setOpenOutletId(targetOutletObj.id);
        const outletWhs = (targetOutletObj.warehouses && targetOutletObj.warehouses.length > 0) ? targetOutletObj.warehouses : warehouses;
        const salesWh = outletWhs?.find((w: any) => w.isSalesWarehouse) || outletWhs?.[0];
        setOpenWarehouseId(salesWh?.id || '');
        const outletRegs = (targetOutletObj.registers && targetOutletObj.registers.length > 0) ? targetOutletObj.registers : registers;
        const activeRegs = outletRegs?.filter((r: any) => r.status === 'ACTIVE' || !r.status) || [];
        const availableReg = activeRegs.find((r: any) => !outletActiveSessions.some((s: any) => s.registerId === r.id));
        setSelectedRegisterId(availableReg?.id || activeRegs[0]?.id || outletRegs?.[0]?.id || '');
      }
    }
  }, [activeOutlet?.id, openOutletId, outletsData, warehouses, registers, outletActiveSessions]);

  // Helper to resolve warehouse name from session or context
  const getSessionWarehouseName = (session: PosSession | null) => {
    if (!session) return '';
    if (session.warehouse?.name) return session.warehouse.name;
    if (session.warehouseId && outletsData.length > 0) {
      for (const out of outletsData) {
        const found = out.warehouses?.find((w: any) => w.id === session.warehouseId);
        if (found) return found.name;
      }
    }
    return activeWarehouse?.name || (locale === 'id' ? 'Gudang Kasir' : 'Sales Warehouse');
  };

  // Load / Create Active Cart for current session
  const loadCart = async (sessionId: string, skipSyncToDisplay: boolean = false) => {
    try {
      const res = await api.get<PosCart>(`/pos/carts/active?posSessionId=${sessionId}`);
      setCart(res);
      setCustomerNameDraft(res.customerName || '');
      if (!skipSyncToDisplay) {
        syncToCustomerDisplay(res, 'SCANNING');
      }
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal memuat keranjang');
    }
  };

  // Restaurant Mode: Load Floor Plan Sections & Tables with Live Open Bill Summary
  const loadRestaurantTablesForPos = async (openModal: boolean = false) => {
    const targetOutletId = activeSession?.outletId || (activeOutlet && activeOutlet.id !== 'ALL' ? activeOutlet.id : openOutletId) || '';
    if (!targetOutletId) return;
    setLoadingRestaurantTables(true);
    if (openModal) setTablePickerModalOpen(true);
    try {
      const res = await api.get<any[]>(`/pos/restaurant-tables?outletId=${targetOutletId}`);
      const list = Array.isArray(res) ? res : (res as any)?.data || [];
      setRestaurantSections(list);
      if (list.length > 0 && selectedRestSectionId === 'ALL') {
        // Keep ALL or first section
      }
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal memuat denah meja restoran');
    } finally {
      setLoadingRestaurantTables(false);
    }
  };

  useEffect(() => {
    if (isRestaurantOutlet && activeSession?.outletId) {
      loadRestaurantTablesForPos(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRestaurantOutlet, activeSession?.outletId]);

  const handleUpdateRestaurantContext = async (patch: {
    diningType?: 'DINE_IN' | 'TAKE_AWAY' | 'DELIVERY';
    tableId?: string | null;
    guestCount?: number;
    customerName?: string | null;
    notes?: string | null;
  }) => {
    if (!cart) return;
    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/restaurant-context`, patch);
      setCart(res);
      if (patch.customerName !== undefined) {
        setCustomerNameDraft(res.customerName || '');
      }
      syncToCustomerDisplay(res, 'SCANNING');
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal memperbarui konteks pesanan restoran');
    }
  };

  const handleSelectRestaurantTable = async (table: any) => {
    if (!activeSession) {
      showNotification('warning', 'Buka sesi kasir terlebih dahulu.');
      return;
    }
    try {
      // 1. Jika meja yang diklik adalah meja yang sedang aktif di keranjang kasir saat ini
      if (cart && cart.tableId === table.id) {
        setTablePickerModalOpen(false);
        showNotification('info', `Meja ${table.name} sudah aktif di keranjang saat ini.`);
        return;
      }

      // 2. Jika keranjang saat ini SUDAH terikat ke meja lain (misal Meja 01)
      //    ATAU meja tujuan sudah terisi (OCCUPIED / memiliki activeCart):
      //    -> BUKA / SWITCH ke meja tersebut melalui `open-table`.
      //    Pesanan meja sebelumnya TIDAK BOLEH berpindah ke meja baru, melainkan ditahan (HOLD) dengan aman di mejanya sendiri.
      if (cart?.tableId || table.activeCart || table.status === 'OCCUPIED') {
        const res = await api.post<PosCart>('/pos/carts/open-table', {
          posSessionId: activeSession.id,
          tableId: table.id,
          guestCount: table.activeCart?.guestCount || Math.min(2, table.capacity || 2),
        });
        setCart(res);
        setCustomerNameDraft(res.customerName || '');
        syncToCustomerDisplay(res, 'SCANNING');
        setTablePickerModalOpen(false);
        loadRestaurantTablesForPos(false);
        refreshHeldCartsCount(activeSession.id);
        showNotification(
          'success',
          table.activeCart || table.status === 'OCCUPIED'
            ? `Membuka pesanan Meja ${table.name}${table.activeCart ? ` (${table.activeCart.lineCount} item • ${formatCurrency(table.activeCart.grandTotal || 0)})` : ''}`
            : `Membuka pesanan baru untuk Meja ${table.name}`,
        );
        return;
      }

      // 3. Skenario hanya berlaku jika keranjang saat ini BELUM memiliki meja (walk-in baru tanpa meja)
      //    DAN meja yang diklik adalah meja KOSONG (Available)
      if (cart && !cart.tableId) {
        const res = await api.put<PosCart>(`/pos/carts/${cart.id}/restaurant-context`, {
          diningType: 'DINE_IN',
          tableId: table.id,
          guestCount: cart.guestCount || Math.min(2, table.capacity || 2),
        });
        setCart(res);
        setCustomerNameDraft(res.customerName || '');
        syncToCustomerDisplay(res, 'SCANNING');
        setTablePickerModalOpen(false);
        loadRestaurantTablesForPos(false);
        refreshHeldCartsCount(activeSession.id);
        showNotification('success', (locale === 'id' ? `Meja ${table.name} berhasil dipilih untuk pesanan ini!` : `Table ${table.name} selected for this order!`));
        return;
      }
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal membuka meja');
    }
  };

  const handleMarkTableAvailableFromPos = async (e: React.MouseEvent, table: any) => {
    e.stopPropagation();
    try {
      await api.put(`/restaurant/tables/${table.id}/status`, { status: 'AVAILABLE' });
      showNotification('success', `Meja ${table.name} ditandai Bersih & Tersedia (Available)`);
      await loadRestaurantTablesForPos(false);
      if (activeSession?.id) {
        refreshHeldCartsCount(activeSession.id);
        await loadCart(activeSession.id);
      }
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal memperbarui status meja');
    }
  };

  const handleSendToKitchen = async () => {
    if (!cart) return;
    if ((cart.diningType || 'DINE_IN') === 'DINE_IN' && !cart.tableId) {
      showNotification('warning', 'Pilih Nomor Meja terlebih dahulu untuk pesanan Makan di Tempat (Dine-in)!');
      loadRestaurantTablesForPos(true);
      return;
    }
    setSendingToKitchen(true);
    try {
      const res = await api.post<any>(`/pos/carts/${cart.id}/send-to-kitchen`, {});
      if (res?.cart) {
        setCart(res.cart);
        syncToCustomerDisplay(res.cart, 'SCANNING');
      } else if (activeSession?.id) {
        await loadCart(activeSession.id, false);
      }
      await loadRestaurantTablesForPos(false);
      const roundLabel = res.isAdditional ? `Round #${res.roundNumber} [TAMBAHAN]` : `Round #${res.roundNumber}`;
      const stationNames = (res.tickets || []).map((t: any) => t.station?.name).filter(Boolean).join(', ');
      showNotification(
        'success',
        `Pesanan ${roundLabel} (${res.sentItemsCount} item) berhasil di-order${stationNames ? ` (${stationNames})` : ''}!`,
      );

      // Auto-print station tickets to kitchen printers (Print Station Routing)
      if (res?.tickets && Array.isArray(res.tickets)) {
        for (const ticket of res.tickets) {
          const st = ticket.station;
          if (
            st &&
            (st.printerIp ||
              st.printerInterface === 'NETWORK_WIFI' ||
              st.stationType === 'PRINT' ||
              st.stationType === 'KITCHEN_PRINT')
          ) {
            try {
              const ticketData = {
                stationName: st.name || 'Dapur',
                stationCode: st.code,
                orderNumber: ticket.ticketNumber || res.openOrder?.orderNumber || 'ORDER',
                tableName: cart.table?.name || (cart.diningType === 'TAKE_AWAY' ? 'Take Away' : 'Makan di Tempat'),
                diningType: cart.diningType === 'DINE_IN' ? 'Dine In' : cart.diningType === 'TAKE_AWAY' ? 'Take Away' : 'Delivery',
                customerName: cart.customerName || undefined,
                waiterName: user?.displayName || (user as any)?.name || 'Kasir / Waiter',
                orderTime: new Date().toLocaleTimeString('id-ID'),
                roundNumber: ticket.roundNumber,
                isAdditional: ticket.isAdditional,
                items: (ticket.items || []).map((it: any) => ({
                  name: it.product?.name || 'Menu',
                  qty: it.quantity,
                  notes: it.notes,
                })),
                paperWidth: (st.printerPaperWidth === 58 ? 58 : 80) as (58 | 80),
                beep: st.printerBeep ?? true,
                autoCut: st.printerAutoCut ?? true,
              };
              await hardwareManager.printKitchenStationTicket(st, ticketData);
            } catch (ticketPrintErr: any) {
              console.warn(`Gagal cetak tiket ke printer stasiun ${st.name}:`, ticketPrintErr);
            }
          }
        }
      }

      // Auto-print Table Runner Slip if configured
      if (res?.tableRunnerSlip) {
        try {
          const printRes = await hardwareManager.printTableRunnerSlip(res.tableRunnerSlip);
          if (printRes.success && !printRes.usedFallback) {
            showNotification('info', 'Slip Rekap Meja berhasil dicetak otomatis!');
          }
        } catch (printErr: any) {
          console.warn('Gagal cetak otomatis Slip Rekap Meja:', printErr);
        }
      }
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengirim pesanan ke dapur' : 'Failed to send order to kitchen'));
    } finally {
      setSendingToKitchen(false);
    }
  };

  const handleOpenGuestCheck = async () => {
    if (!cart || !cart.lines || cart.lines.length === 0) {
      showNotification('warning', 'Keranjang meja masih kosong');
      return;
    }
    try {
      const res = await api.get<any>(`/pos/carts/${cart.id}/guest-check`);
      setGuestCheckData(res);
      setGuestCheckModalOpen(true);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat Tagihan Sementara (Guest Check)' : 'Failed to load Guest Check'));
    }
  };

  const handlePrintGuestBill = async () => {
    if (!guestCheckData) {
      window.print();
      return;
    }
    try {
      const res = await hardwareManager.printGuestBill({
        storeName: guestCheckData.outletName || activeOutlet?.name || 'RjPOS Resto',
        outletName: guestCheckData.outletName,
        address: guestCheckData.outletAddress,
        phone: (activeOutlet as any)?.phone,
        orderNumber: guestCheckData.orderInfo?.orderNumber || guestCheckData.orderNumber || 'BILL',
        date: new Date().toLocaleString(locale === 'id' ? 'id-ID' : 'en-US'),
        cashierName: guestCheckData.printedBy || user?.displayName || 'Kasir',
        customerName: guestCheckData.customerName,
        tableName: guestCheckData.table?.tableName || guestCheckData.table?.tableNumber,
        diningType: guestCheckData.diningType,
        guestCount: guestCheckData.guestCount,
        items: (guestCheckData.lines || []).map((ln: any) => ({
          name: ln.productName + (ln.variantName ? ` (${ln.variantName})` : ''),
          qty: ln.quantity,
          unitPrice: ln.unitPrice,
          subtotal: ln.netSubtotal || ln.subtotal,
          isAddon: Boolean(ln.parentLineId),
          note: ln.kitchenNotes,
        })),
        subtotal: guestCheckData.summary?.subtotal || 0,
        discountTotal: guestCheckData.summary?.discountTotal || 0,
        packagingFee: guestCheckData.summary?.packagingFeeTotal || 0,
        serviceCharge: guestCheckData.summary?.serviceChargeAmount || 0,
        taxAmount: guestCheckData.summary?.taxTotal || 0,
        grandTotal: guestCheckData.summary?.grandTotal || 0,
        locale: locale as 'id' | 'en',
      });
      if (!res.usedFallback && res.success) {
        showNotification(
          'success',
          locale === 'id'
            ? 'Tagihan Sementara dicetak ke Thermal Printer!'
            : 'Guest check bill sent to thermal printer!',
        );
      }
    } catch {
      window.print();
    }
  };

  const handleAddAddonToParentLine = async (addonProd: PosProduct, parentLine: CartLine) => {
    if (!cart) return;
    try {
      const res = await api.post<PosCart>(`/pos/carts/${cart.id}/items`, {
        productId: addonProd.id,
        quantity: 1,
        parentLineId: parentLine.id,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      showNotification('success', (locale === 'id' ? `Add-on "${addonProd.name}" ditambahkan ke ${parentLine.productName || parentLine.product?.name}` : `Add-on "${addonProd.name}" added to ${parentLine.productName || parentLine.product?.name}`));
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menambahkan Add-on' : 'Failed to add Add-on'));
    }
  };

  const handleSaveKitchenNotesForLine = async () => {
    if (!cart || !addonPickerLine) return;
    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/items/${addonPickerLine.id}`, {
        kitchenNotes: kitchenNoteInput.trim(),
      });
      setCart(res);
      setAddonPickerLine(null);
      showNotification('success', 'Catatan dapur berhasil disimpan');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyimpan catatan dapur' : 'Failed to save kitchen notes'));
    }
  };

  // Fullscreen & Kiosk Mode Listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFs = !!document.fullscreenElement;
      setIsKioskMode(isFs);
      if (isFs) {
        document.body.classList.add('kiosk-mode-active');
      } else {
        document.body.classList.remove('kiosk-mode-active');
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.body.classList.remove('kiosk-mode-active');
    };
  }, []);

  // Load Products Catalog with Pagination & Infinite Scroll
  const loadProducts = async (reset: boolean = true, overrideWhId?: string) => {
    const requestId = ++loadRequestIdRef.current;
    // POS transactions and stock checks MUST use the active session's outlet & warehouse
    const targetOutletId = activeSession?.outletId || activeOutlet?.id || '';
    const targetWhId =
      overrideWhId ||
      activeSession?.warehouseId ||
      openWarehouseId ||
      activeWarehouse?.id ||
      (targetOutletId ? warehouses?.find((w: any) => w.outletId === targetOutletId && w.isSalesWarehouse)?.id : '') ||
      '';

    const targetPage = reset ? 1 : productPage + 1;
    if (reset) {
      setLoadingProducts(true);
      setProductPage(1);
      setHasMoreProducts(true);
    } else {
      if (loadingMoreProducts || !hasMoreProducts) return;
      setLoadingMoreProducts(true);
    }

    try {
      const params = new URLSearchParams();
      if (targetOutletId) {
        params.append('outletId', targetOutletId);
      }
      if (targetWhId) {
        params.append('warehouseId', targetWhId);
      }
      params.append('page', targetPage.toString());
      params.append('limit', '24');
      if (selectedCategoryId !== 'all') {
        params.append('categoryId', selectedCategoryId);
      }
      if (searchQuery.trim()) {
        params.append('search', searchQuery.trim());
      }
      params.append('canBeSold', 'true');
      const res = await api.get<any>(`/catalog/products?${params.toString()}`);
      if (requestId !== loadRequestIdRef.current) return;

      const newItems = Array.isArray(res) ? res : (res as any)?.items || (res as any)?.data || [];
      const total = typeof (res as any)?.total === 'number' ? (res as any).total : newItems.length;
      setTotalProductsCount(total);

      if (reset) {
        setProducts(newItems);
        setProductPage(1);
      } else {
        setProducts((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const uniqueNew = newItems.filter((p: any) => !existingIds.has(p.id));
          return [...prev, ...uniqueNew];
        });
        setProductPage(targetPage);
      }

      if (newItems.length < 24 || (reset ? newItems.length : products.length + newItems.length) >= total) {
        setHasMoreProducts(false);
      } else {
        setHasMoreProducts(true);
      }
    } catch (err: any) {
      if (requestId === loadRequestIdRef.current) {
        console.warn('Could not load products:', err);
      }
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setLoadingProducts(false);
        setLoadingMoreProducts(false);
      }
    }
  };

  const handleProductGridScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const isNearBottom = target.scrollTop + target.clientHeight >= target.scrollHeight - 80;
    if (isNearBottom && hasMoreProducts && !loadingMoreProducts && !loadingProducts) {
      loadProducts(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts(true);
    }, 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOutlet?.id, activeSession?.id, activeSession?.warehouseId, activeWarehouse?.id, openWarehouseId, selectedCategoryId, searchQuery]);

  // Refresh Held Carts Count
  const refreshHeldCartsCount = async (sessionId?: string) => {
    const sId = sessionId || activeSession?.id;
    if (!sId) {
      setHeldCartsCount(0);
      return;
    }
    try {
      const res = await api.get<any[]>(`/pos/carts/held?posSessionId=${sId}`);
      setHeldCartsCount(Array.isArray(res) ? res.length : 0);
    } catch (err) {
      // silent catch
    }
  };

  useEffect(() => {
    if (activeSession?.id) {
      refreshHeldCartsCount(activeSession.id);
    }
  }, [activeSession?.id]);

  // Open Shift (Create Session)
  const handleOpenSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetOutletId = (activeOutlet && activeOutlet.id !== 'ALL') ? activeOutlet.id : (openOutletId || outletsData[0]?.id);
    const targetOutletObj = outletsData.find((o: any) => o.id === targetOutletId) || outletsData[0];
    if (!targetOutletObj) {
      showNotification('error', locale === 'id' ? 'Outlet tidak ditemukan' : 'Outlet not found');
      return;
    }

    if (targetOutletObj.status && targetOutletObj.status !== 'ACTIVE') {
      const statusNames: Record<string, string> = {
        RENOVATION: locale === 'id' ? 'Renovasi' : 'Renovation',
        TEMPORARILY_CLOSED: locale === 'id' ? 'Tutup Sementara' : 'Temporarily Closed',
        COMING_SOON: locale === 'id' ? 'Segera Hadir' : 'Coming Soon',
        INACTIVE: locale === 'id' ? 'Tidak Aktif / Diarsipkan' : 'Inactive / Archived',
      };
      const stText = statusNames[targetOutletObj.status] || targetOutletObj.status;
      showNotification(
        'error',
        locale === 'id'
          ? `Outlet "${targetOutletObj.name}" sedang berstatus "${stText}". Sesi kasir hanya dapat dibuka pada outlet yang berstatus Aktif.`
          : `Outlet "${targetOutletObj.name}" is currently "${stText}". Cashier sessions can only be opened on Active outlets.`
      );
      return;
    }

    // Strictly resolve register belonging to target outlet
    const activeRegs = (targetOutletObj.registers || []).filter((r: any) => r.status === 'ACTIVE' || !r.status);
    let regId = selectedRegisterId;
    if (!activeRegs.some((r: any) => r.id === regId)) {
      regId = activeRegs[0]?.id || targetOutletObj.registers?.[0]?.id || '';
    }
    if (!regId) {
      showNotification('error', `Outlet ${targetOutletObj.name} belum memiliki mesin register POS.`);
      return;
    }

    // Strictly resolve warehouse belonging to target outlet (must be sales warehouse)
    const outletWhs = (targetOutletObj.warehouses && targetOutletObj.warehouses.length > 0)
      ? targetOutletObj.warehouses
      : (warehouses || []).filter((w: any) => w.outletId === targetOutletObj.id);
    const salesWhs = outletWhs.filter((w: any) => w.isSalesWarehouse);
    let whId = openWarehouseId;
    if (!salesWhs.some((w: any) => w.id === whId)) {
      whId = salesWhs[0]?.id || '';
    }
    if (!whId) {
      showNotification('error', `Outlet ${targetOutletObj.name} belum memiliki gudang penjualan (Sales Warehouse) yang aktif.`);
      return;
    }

    setOpeningInProgress(true);
    try {
      const payload = {
        outletId: targetOutletObj.id,
        warehouseId: whId,
        registerId: regId,
        openingCashFloat: parseFloat(openFloatInput) || 0,
        openingBalance: parseFloat(openFloatInput) || 0,
      };
      const res = await api.post<PosSession>('/pos/sessions/open', payload);
      setActiveSession(res);
      setOpenSessionModal(false);
      showNotification('success', (locale === 'id' ? `Sesi kasir #${res.sessionNumber} berhasil dibuka` : `Cashier session #${res.sessionNumber} opened`));
      loadCart(res.id);
    } catch (err: any) {
      if (err.message && (err.message.includes('already has an active session') || err.message.includes('Cashier already has'))) {
        showNotification('info', 'Sesi kasir aktif Anda ditemukan dan dimuat otomatis.');
        setOpenSessionModal(false);
        await loadActiveSession();
      } else {
        showNotification('error', err.message || (locale === 'id' ? 'Gagal membuka sesi kasir' : 'Failed to open cashier session'));
      }
    } finally {
      setOpeningInProgress(false);
    }
  };

  // Available warehouses in active session's outlet (Strictly sales warehouses for POS)
  const availableSessionWarehouses = useMemo(() => {
    if (!activeSession) return [];
    const sessOutletId = activeSession.outletId || activeOutlet?.id;
    const outObj = outletsData.find((o) => o.id === sessOutletId);
    const whList = (outObj?.warehouses && outObj.warehouses.length > 0)
      ? outObj.warehouses
      : (warehouses || []).filter((w: any) => !sessOutletId || w.outletId === sessOutletId);
    return whList.filter((w: any) => w.isSalesWarehouse);
  }, [activeSession, activeOutlet?.id, outletsData, warehouses]);

  const [switchingWarehouse, setSwitchingWarehouse] = useState(false);
  const [switchWarehouseTarget, setSwitchWarehouseTarget] = useState<string | null>(null);

  const executeSwitchWarehouse = async (newWhId: string) => {
    setSwitchingWarehouse(true);
    try {
      const updatedSession = await api.put<any>(`/pos/sessions/${activeSession?.id}/warehouse`, { warehouseId: newWhId });
      setActiveSession((prev) => {
        if (!prev) return updatedSession;
        return {
          ...prev,
          warehouseId: updatedSession.warehouseId || newWhId,
          warehouse: updatedSession.warehouse || prev.warehouse,
        };
      });
      if (cart) {
        setCart({ ...cart, lines: [], subtotal: 0, taxTotal: 0, discountTotal: 0, grandTotal: 0 });
      }
      showNotification('success', locale === 'id' ? 'Gudang sesi kasir berhasil dialihkan' : 'Cashier warehouse switched successfully');
      loadProducts(true, newWhId);
      setSwitchWarehouseTarget(null);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengganti gudang sesi' : 'Failed to switch session warehouse'));
    } finally {
      setSwitchingWarehouse(false);
    }
  };

  const handleSwitchWarehouse = async (newWhId: string) => {
    if (!activeSession || !newWhId || newWhId === activeSession.warehouseId || switchingWarehouse) return;

    if (cart && cart.lines && cart.lines.length > 0) {
      setSwitchWarehouseTarget(newWhId);
      return;
    }

    await executeSwitchWarehouse(newWhId);
  };

  // Open X-Report Real-Time Modal
  const handleOpenXReport = async () => {
    if (!activeSession) return;
    setLoadingXReport(true);
    try {
      const summary = await api.get<any>(`/pos/sessions/${activeSession.id}/summary`);
      setXReportData(summary);
      setXReportModalOpen(true);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat Laporan Shift (X-Report)' : 'Failed to load Shift Report (X-Report)'));
    } finally {
      setLoadingXReport(false);
    }
  };

  // Open Z-Report / Close Shift Modal
  const handleOpenCloseShiftModal = async (targetSession?: any) => {
    const s = (targetSession && targetSession.id) ? targetSession : (activeSession || otherOutletActiveSession);
    if (!s) return;
    setSessionBeingClosed(s);
    try {
      const summary = await api.get<any>(`/pos/sessions/${s.id}/summary`);
      setCloseShiftSummary(summary);
      const expected = (summary?.openingBalance || 0) + (summary?.cashSales || 0) + (summary?.cashIn || 0) - (summary?.cashOut || 0);
      setActualCashCounted(String(expected));
      setShiftClosingNotes('');
      setSupervisorUserId('');
      setSupervisorPin('');
      try {
        const supList = await api.get<any[]>('/company/supervisors');
        setSupervisors(Array.isArray(supList) ? supList : []);
      } catch {
        // non-blocking if supervisors fail to fetch
      }
      setCloseShiftModalOpen(true);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyiapkan data rekap shift' : 'Failed to prepare shift recap data'));
    }
  };

  // Submit Close Shift & Print Z-Report
  const handleSubmitCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = sessionBeingClosed || activeSession;
    if (!s) return;
    setClosingShiftProgress(true);
    try {
      const payload: any = {
        actualEndingBalance: parseFloat(actualCashCounted) || 0,
        closingCashActual: parseFloat(actualCashCounted) || 0,
        closingNotes: shiftClosingNotes.trim(),
      };
      if (supervisorPin.trim()) {
        payload.supervisorPin = supervisorPin.trim();
      }
      if (supervisorUserId) {
        payload.supervisorUserId = supervisorUserId;
      }
      await api.post(`/pos/sessions/${s.id}/close`, payload);
      setCloseShiftModalOpen(false);
      showNotification('success', (locale === 'id' ? `Sesi #${s.sessionNumber} berhasil ditutup (Z-Report Diterbitkan).` : `Session #${s.sessionNumber} closed (Z-Report issued).`));
      setSessionBeingClosed(null);
      if (activeSession && activeSession.id === s.id) {
        setActiveSession(null);
        setCart(null);
      }
      await loadActiveSession();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menutup sesi shift kasir' : 'Failed to close cashier shift session'));
    } finally {
      setClosingShiftProgress(false);
    }
  };

  // Load Active Promotions for Current Cart
  const loadPromotions = async (overrideCartId?: string) => {
    try {
      const cId = overrideCartId || cart?.id;
      if (cId) {
        const res = await api.get<any[]>(`/pos/carts/${cId}/promotions`);
        setActivePromotions(Array.isArray(res) ? res : []);
      } else {
        const res = await api.get<any[]>('/promotions/active');
        setActivePromotions(Array.isArray(res) ? res : []);
      }
    } catch (err: any) {
      console.warn('Gagal memuat promo:', err);
    }
  };

  // Exclude / Lepas Promo Otomatis
  const handleExcludePromotion = async (promotionId: string) => {
    if (!cart) return;
    try {
      const res = await api.post<PosCart>(`/pos/carts/${cart.id}/promotions/exclude`, {
        promotionId,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      // Refresh promo list in modal immediately
      const updatedList = await api.get<any[]>(`/pos/carts/${res.id}/promotions`);
      setActivePromotions(Array.isArray(updatedList) ? updatedList : []);
      showNotification('success', 'Promo otomatis berhasil dilepas');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal melepas promo' : 'Failed to release promo'));
    }
  };

  // Restore / Pasang Kembali Promo yang Pernah Dilepas
  const handleRestorePromotion = async (promotionId: string) => {
    if (!cart) return;
    try {
      const res = await api.delete<PosCart>(`/pos/carts/${cart.id}/promotions/exclude/${promotionId}`);
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      // Refresh promo list in modal immediately
      const updatedList = await api.get<any[]>(`/pos/carts/${res.id}/promotions`);
      setActivePromotions(Array.isArray(updatedList) ? updatedList : []);
      showNotification('success', 'Promo berhasil dipasang kembali');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memasang promo' : 'Failed to apply promo'));
    }
  };

  // Apply Override / Gantikan Promo Bentrok pada Item
  const handleApplyPromoOverride = async (promotionId: string) => {
    if (!cart) return;
    try {
      const res = await api.post<PosCart>(`/pos/carts/${cart.id}/promotions/override`, {
        promotionId,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      // Refresh promo list in modal immediately
      const updatedList = await api.get<any[]>(`/pos/carts/${res.id}/promotions`);
      setActivePromotions(Array.isArray(updatedList) ? updatedList : []);
      showNotification('success', 'Promo berhasil diterapkan dan menggantikan promo bentrok');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menerapkan promo override' : 'Failed to apply promo override'));
    }
  };

  // Assign Customer
  const handleAssignCustomer = async (cust?: Customer, customName?: string) => {
    if (!cart) return;
    if (cust && cust.status === 'BLOCKED') {
      showNotification('error', (locale === 'id' ? `Pelanggan "${cust.name}" sedang DIBLOKIR (BLOCKED). Transaksi kasir tidak diizinkan.` : `Customer "${cust.name}" is BLOCKED. Cashier transactions are not allowed.`));
      return;
    }
    try {
      const finalName = cust ? cust.name : (customName !== undefined ? (customName.trim() || null) : (customerNameDraft.trim() || null));
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/customer`, {
        customerId: cust ? cust.id : null,
        customerName: finalName,
      });
      setCart(res);
      setCustomerNameDraft(res.customerName || '');
      syncToCustomerDisplay(res, 'SCANNING');
      setCustomerModalOpen(false);
      showNotification(
        'success',
        cust
          ? `Pelanggan: ${cust.name}`
          : finalName
          ? `Pelanggan Walk-in: ${finalName}`
          : (locale === 'id' ? 'Pelanggan Walk-in diatur' : 'Walk-in Guest set')
      );
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menetapkan pelanggan' : 'Failed to assign customer'));
    }
  };

  // Assign Sales Channel
  const handleAssignSalesChannel = async (channel: SalesChannel) => {
    if (!cart) return;
    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/sales-channel`, {
        salesChannelId: channel.id,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      setChannelModalOpen(false);
      showNotification('success', `Channel penjualan: ${channel.name}`);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengubah channel penjualan' : 'Failed to change sales channel'));
    }
  };

  // Add Item to Cart (with variantId support)
  const handleAddToCart = async (product: PosProduct, variantId?: string) => {
    if (!activeSession || !cart) {
      showNotification('error', 'Silakan buka sesi kasir terlebih dahulu untuk mulai bertransaksi.');
      setOpenSessionModal(true);
      return;
    }

    // If product has variants and no specific variant is selected, open VariantSelectionModal
    if (product.hasVariants && !variantId) {
      let prodDetail = product;
      const targetWhId = cart?.warehouseId || activeSession?.warehouseId || openWarehouseId || activeWarehouse?.id;
      try {
        const queryParam = targetWhId ? `?warehouseId=${targetWhId}` : '';
        const fetched = await api.get<any>(`/catalog/products/${product.id}${queryParam}`);
        if (fetched) prodDetail = fetched;
      } catch (e) {
        // ignore
      }

      // Filter only active variants: inactive variants must not appear or be selectable
      const activeVariants = (prodDetail.variants || []).filter((v: any) => v.isActive !== false);

      if (activeVariants.length === 0) {
        showNotification('warning', locale === 'id' ? 'Semua varian produk ini sedang dinonaktifkan.' : 'All variants of this product are currently inactive.');
        return;
      }

      // Intelligently find preferred variant: first active variant with available stock > 0
      const activeInStockVariant = activeVariants.find((v: any) => {
        if (targetWhId && Array.isArray(v.stockBalances)) {
          const sb = v.stockBalances.find((b: any) => b.warehouseId === targetWhId);
          if (sb && (Number(sb.qtyAvailable ?? sb.qtyOnHand ?? 0) > 0)) return true;
        }
        return Number(v.availableStock ?? v.quantityOnHand ?? 0) > 0;
      });

      const preferredVariant = activeInStockVariant || activeVariants[0];

      // Pre-select attribute combinations based on preferredVariant
      const initialAttrs: Record<string, string> = {};
      if (preferredVariant && preferredVariant.combinations && preferredVariant.combinations.length > 0) {
        for (const comb of preferredVariant.combinations) {
          const attrId = comb.attributeValue?.attributeId || comb.attributeValue?.attribute?.id;
          const valId = comb.attributeValueId || comb.attributeValue?.id;
          if (attrId && valId) {
            initialAttrs[attrId] = valId;
          }
        }
      }

      // Pre-select first active value for any remaining attribute lines
      if (prodDetail.attributeLines) {
        for (const line of prodDetail.attributeLines) {
          const attrId = line.attributeId || line.attribute?.id;
          if (attrId && !initialAttrs[attrId]) {
            const matchingActive = activeVariants.find((v: any) =>
              v.combinations?.some((c: any) =>
                (c.attributeValue?.attributeId === attrId || c.attributeValue?.attribute?.id === attrId)
              )
            );
            if (matchingActive) {
              const comb = matchingActive.combinations?.find((c: any) =>
                (c.attributeValue?.attributeId === attrId || c.attributeValue?.attribute?.id === attrId)
              );
              const valId = comb?.attributeValueId || comb?.attributeValue?.id;
              if (valId) initialAttrs[attrId] = valId;
            }
          }
        }
      }

      setSelectedVariantAttributes(initialAttrs);
      setVariantModalProduct(prodDetail);
      setVariantQty(1);
      setVariantModalOpen(true);
      return;
    }

    try {
      const res = await api.post<PosCart>(`/pos/carts/${cart.id}/items`, {
        productId: product.id,
        variantId: variantId || undefined,
        quantity: 1,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menambahkan produk ke keranjang' : 'Failed to add product to cart'));
    }
  };

  // Update Cart Line Quantity
  const handleUpdateLineQty = async (line: CartLine, newQty: number) => {
    if (!cart) return;
    if (newQty <= 0) {
      handleRemoveLine(line.id);
      return;
    }
    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/items/${line.id}`, {
        quantity: newQty,
        discountAmount: line.manualDiscount ?? line.discountAmount ?? 0,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal mengubah jumlah');
    }
  };

  // Open Edit Line Item Modal
  const handleOpenEditLine = async (line: CartLine) => {
    setEditingLine(line);
    setEditLineQty(line.quantity);
    setEditLineUomId(line.uomId || line.product?.baseUomId || '');
    setEditLineLotId(line.lotId || line.lot?.id || '');
    setEditLineDiscountType('NOMINAL');
    setEditLineDiscount(String(line.discountAmount || line.manualDiscount || 0));
    setEditLineNotes(line.notes || '');
    setEditLineIsTakeAway(Boolean(line.isTakeAway));
    setAvailableLots([]);
    setActiveLotPolicy('FIFO');
    setLoadingLots(true);

    const pId = line.productId || line.product?.id;
    const sameProductLines = cart?.lines?.filter((l: any) => (l.productId || l.product?.id) === pId) || [line];
    const initialAlloc: Record<string, number> = {};
    for (const l of sameProductLines) {
      const key = l.lotId || l.lot?.id || 'AUTO_ALLOC';
      initialAlloc[key] = (initialAlloc[key] || 0) + (l.quantity || 1);
    }
    setEditLineLotAllocations(initialAlloc);
    setInitialCartLotAllocations(initialAlloc);


    try {
      if (pId) {
        const stockRes = await api.get<any>(`/inventory/products/${pId}/warehouses-stock`);
        const currentWhId = cart?.warehouseId || activeSession?.warehouseId;
        const targetWh = stockRes?.warehouses?.find((w: any) => w.id === currentWhId) || stockRes?.warehouses?.[0];
        const lots = targetWh?.lots || [];
        setAvailableLots(lots);
        setActiveLotPolicy(targetWh?.allocationPolicy ?? 'FIFO');
      }
    } catch (err) {
      console.warn('Could not load lots for product:', err);
    } finally {
      setLoadingLots(false);
    }
  };

  // Save Edit Line Item
  const handleSaveEditLine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cart || !editingLine) return;
    const discVal = parseFloat(editLineDiscount) || 0;
    const grossSubtotal = (editingLine.unitPrice || 0) * editLineQty;
    const computedDiscount = editLineDiscountType === 'PERCENTAGE'
      ? (grossSubtotal * discVal) / 100
      : discVal;

    const lotEntries = Object.entries(editLineLotAllocations).filter(([_, qty]) => qty > 0);

    // If multi-lot breakdown allocations are present
    if (availableLots.length > 0 && lotEntries.length > 0) {
      try {
        const pId = editingLine.productId || editingLine.product?.id;
        const sameProductLines = cart.lines.filter((l: any) => (l.productId || l.product?.id) === pId);

        // 1. Update primary editing line with first lot entry
        const [firstLotKey, firstQty] = lotEntries[0]!;
        const firstLotId = firstLotKey === 'AUTO_ALLOC' ? undefined : firstLotKey;
        await api.put<PosCart>(`/pos/carts/${cart.id}/items/${editingLine.id}`, {
          quantity: firstQty,
          lotId: firstLotId,
          uomId: editLineUomId || undefined,
          discountAmount: Math.min((editingLine.unitPrice || 0) * firstQty, Math.max(0, computedDiscount)),
          notes: editLineNotes.trim(),
          isTakeAway: editLineIsTakeAway,
        });

        // 2. Synchronize remaining lot entries
        for (let i = 1; i < lotEntries.length; i++) {
          const [lotKey, qty] = lotEntries[i]!;
          const lotId = lotKey === 'AUTO_ALLOC' ? undefined : lotKey;
          const existingSibling = sameProductLines.find((l: any) => l.id !== editingLine.id && l.lotId === lotId);
          if (existingSibling) {
            await api.put<PosCart>(`/pos/carts/${cart.id}/items/${existingSibling.id}`, {
              quantity: qty,
              lotId,
              uomId: editLineUomId || undefined,
              notes: editLineNotes.trim(),
              isTakeAway: editLineIsTakeAway,
            });
          } else {
            await api.post<PosCart>(`/pos/carts/${cart.id}/items`, {
              productId: pId,
              quantity: qty,
              lotId,
              uomId: editLineUomId || undefined,
              notes: editLineNotes.trim(),
              isTakeAway: editLineIsTakeAway,
            });
          }
        }

        // 3. Delete any sibling lines whose lot quantity was set to 0
        const activeLotKeys = new Set(lotEntries.map(([k]) => k));
        for (const sibling of sameProductLines) {
          if (sibling.id !== editingLine.id && sibling.lotId && !activeLotKeys.has(sibling.lotId)) {
            await api.delete(`/pos/carts/${cart.id}/items/${sibling.id}`);
          }
        }

        if (activeSession) {
          const refreshed = await api.get<PosCart>(`/pos/carts/active?posSessionId=${activeSession.id}`);
          setCart(refreshed);
          syncToCustomerDisplay(refreshed, 'SCANNING');
        }
        setEditingLine(null);
        showNotification('success', 'Alokasi multi-lot fisik barang berhasil disimpan!');
        return;
      } catch (err: any) {
        showNotification('error', err.message || (locale === 'id' ? 'Gagal menyimpan alokasi multi-lot' : 'Failed to save multi-lot allocation'));
        return;
      }
    }

    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/items/${editingLine.id}`, {
        quantity: editLineQty,
        lotId: editLineLotId || undefined,
        uomId: editLineUomId || undefined,
        discountAmount: Math.min(grossSubtotal, Math.max(0, computedDiscount)),
        notes: editLineNotes.trim(),
        isTakeAway: editLineIsTakeAway,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      setEditingLine(null);
      showNotification('success', 'Rincian item keranjang berhasil diperbarui');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memperbarui rincian item' : 'Failed to update item details'));
    }
  };

  // Toggle Take-Away for Cart Line (Restaurant Mode)
  const handleToggleTakeaway = async (line: CartLine, isTakeAway: boolean) => {
    if (!cart) return;
    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/items/${line.id}`, {
        isTakeAway,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      showNotification('success', isTakeAway ? (locale === 'id' ? 'Item diset untuk dibungkus (Take-Away)' : 'Item set for packing (Take-Away)') : (locale === 'id' ? 'Item diset untuk makan di meja (Dine-In)' : 'Item set for dine-in (Dine-In)'));
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengubah status bungkus item' : 'Failed to change item packing status'));
    }
  };

  // Open Split Take-Away Modal
  const handleOpenSplitTakeaway = (line: CartLine) => {
    setSplitTakeawayLine(line);
    setSplitTakeawayQty(1);
  };

  // Confirm Split Take-Away
  const handleConfirmSplitTakeaway = async () => {
    if (!cart || !splitTakeawayLine) return;
    setSplittingInProgress(true);
    try {
      const res = await api.post<PosCart>(`/pos/carts/${cart.id}/items/${splitTakeawayLine.id}/split-takeaway`, {
        takeAwayQty: splitTakeawayQty,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      setSplitTakeawayLine(null);
      showNotification('success', (locale === 'id' ? `${splitTakeawayQty} porsi berhasil dipisahkan ke baris Bungkus (Take-Away)!` : `${splitTakeawayQty} portions split into a Take-Away row!`));
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memecah porsi take-away' : 'Failed to split take-away portion'));
    } finally {
      setSplittingInProgress(false);
    }
  };



  // Remove Cart Line
  const handleRemoveLine = async (lineId: string) => {
    if (!cart) return;
    try {
      const res = await api.delete<PosCart>(`/pos/carts/${cart.id}/items/${lineId}`);
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus item' : 'Failed to remove item'));
    }
  };

  // Clear Cart Dialog Trigger
  const handleClearCart = () => {
    if (!cart) return;
    const hasItems = (cart.lines?.length || 0) > 0;
    const hasTable = Boolean(cart.tableId);
    const hasCustomer = Boolean(cart.customerName || cart.customer);
    const hasNotes = Boolean(cart.notes);
    if (!hasItems && !hasTable && !hasCustomer && !hasNotes) return;
    setClearCartConfirmOpen(true);
  };

  // Close / Suspend Active Cart (Holds the table order safely and opens a fresh clean cart)
  const handleCloseCart = async () => {
    if (!cart || !activeSession) return;
    try {
      const res = await api.post<PosCart>(`/pos/carts/${cart.id}/hold`, {});
      setCart(res);
      setVoucherInput('');
      setPointsInput('0');
      setCustomerNameDraft('');
      syncToCustomerDisplay(res, 'IDLE');
      loadRestaurantTablesForPos(false);
      refreshHeldCartsCount(activeSession.id);
      showNotification(
        'info',
        locale === 'id'
          ? 'Pesanan meja ditutup & tersimpan. Keranjang baru siap digunakan.'
          : 'Table order closed & saved. New cart is ready.',
      );
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menutup keranjang' : 'Failed to close cart'));
    }
  };

  // Confirm Clear Cart
  const handleConfirmClearCart = async () => {
    if (!cart) return;
    setClearingCart(true);
    try {
      const res = await api.delete<PosCart>(`/pos/carts/${cart.id}/items`);
      setCart(res);
      setVoucherInput('');
      setPointsInput('0');
      setCustomerNameDraft('');
      syncToCustomerDisplay(res, 'IDLE');
      loadRestaurantTablesForPos(false);
      refreshHeldCartsCount(activeSession?.id);
      showNotification('success', locale === 'id' ? 'Keranjang & Meja berhasil dikosongkan' : 'Cart & Table cleared successfully');
      setClearCartConfirmOpen(false);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengosongkan keranjang' : 'Failed to clear cart'));
    } finally {
      setClearingCart(false);
    }
  };

  // Detach Table directly from cart
  const handleDetachTable = async () => {
    if (!cart || !cart.tableId) return;
    const sentCount = (cart.lines || []).filter((l: any) => l.kitchenStatus === 'SENT').length;
    if (sentCount > 0) {
      showNotification(
        'warning',
        locale === 'id'
          ? 'Pesanan sudah di-order. Meja tidak dapat dilepas tanpa proses Void.'
          : 'Order already placed. Cannot detach table without Void.',
      );
      return;
    }
    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/restaurant-context`, {
        tableId: null,
        diningType: 'DINE_IN',
      });
      setCart(res);
      loadRestaurantTablesForPos(false);
      showNotification('success', locale === 'id' ? 'Meja berhasil dilepas dari keranjang ini' : 'Table detached from order');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal melepas meja' : 'Failed to release table'));
    }
  };

  // Hold Cart
  const handleHoldCart = async () => {
    if (!cart || !cart.lines?.length) {
      showNotification('error', 'Keranjang masih kosong untuk ditahan');
      return;
    }
    try {
      const res = await api.post<PosCart>(`/pos/carts/${cart.id}/hold`, { notes: holdNote });
      setHoldModalOpen(false);
      setHoldNote('');
      showNotification('success', locale === 'id' ? 'Transaksi berhasil ditahan' : 'Transaction held successfully');
      if (res && res.id) {
        setCart(res);
        setCustomerNameDraft('');
        syncToCustomerDisplay(res, 'IDLE');
      } else if (activeSession) {
        await loadCart(activeSession.id);
      }
      if (activeSession) {
        refreshHeldCartsCount(activeSession.id);
        if (isRestaurantOutlet) {
          loadRestaurantTablesForPos(false);
        }
      }
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menahan transaksi' : 'Failed to hold transaction'));
    }
  };

  // Load Held Carts
  const loadHeldCarts = async () => {
    if (!activeSession) return;
    try {
      const res = await api.get<any[]>(`/pos/carts/held?posSessionId=${activeSession.id}`);
      const list = res || [];
      setHeldCarts(list);
      setHeldCartsCount(list.length);
      setHeldCartsModalOpen(true);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat antrean transaksi tertahan' : 'Failed to load held transactions queue'));
    }
  };

  // Restore Held Cart
  const handleRestoreCart = async (cartId: string) => {
    try {
      const res = await api.post<PosCart>(`/pos/carts/${cartId}/restore`, {});
      setCart(res);
      setCustomerNameDraft(res.customerName || '');
      syncToCustomerDisplay(res, 'SCANNING');
      setHeldCartsModalOpen(false);
      showNotification('success', res.table ? (locale === 'id' ? `Transaksi Meja ${res.table.name} berhasil dipulihkan!` : `Table ${res.table.name} transaction restored!`) : 'Transaksi tertahan berhasil dipulihkan!');
      if (activeSession) {
        refreshHeldCartsCount(activeSession.id);
        loadRestaurantTablesForPos(false);
      }
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memulihkan transaksi' : 'Failed to restore transaction'));
    }
  };

  // Apply Voucher (can pass code directly or use voucherInput state)
  const handleApplyVoucher = async (codeOverride?: string) => {
    if (!cart) return;
    const code = codeOverride || voucherInput.trim();
    if (!code) return;
    setApplyingVoucher(true);
    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/voucher`, {
        voucherCode: code,
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      if (codeOverride) {
        setVoucherInput(codeOverride);
      }
      showNotification('success', locale === 'id' ? `Voucher "${code}" berhasil diterapkan!` : `Voucher "${code}" applied successfully!`);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Kode voucher tidak valid atau syarat tidak terpenuhi' : 'Invalid voucher code or conditions not met'));
    } finally {
      setApplyingVoucher(false);
    }
  };

  // Remove Voucher
  const handleRemoveVoucher = async () => {
    if (!cart) return;
    try {
      const res = await api.delete<PosCart>(`/pos/carts/${cart.id}/voucher`);
      setCart(res);
      setVoucherInput('');
      syncToCustomerDisplay(res, 'SCANNING');
      showNotification('success', locale === 'id' ? 'Voucher berhasil dilepas' : 'Voucher removed successfully');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus voucher' : 'Failed to remove voucher'));
    }
  };

  // Apply Loyalty Points
  const handleApplyPoints = async () => {
    if (!cart) return;
    const pts = parseInt(pointsInput) || 0;
    if (pts <= 0) return;
    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/redeem-points`, { points: pts });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      showNotification('success', (locale === 'id' ? `${pts} poin berhasil ditukarkan!` : `${pts} points redeemed!`));
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menukarkan poin' : 'Failed to redeem points'));
    }
  };

  // Apply Manual Discount
  const handleApplyManualDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cart || !manualDiscountValue) return;
    const val = parseFloat(manualDiscountValue) || 0;
    if (val <= 0) return;

    let computedDiscount = val;
    if (manualDiscountType === 'PERCENTAGE') {
      computedDiscount = ((cart.subtotal || 0) * val) / 100;
    }

    try {
      const res = await api.put<PosCart>(`/pos/carts/${cart.id}/manual-discount`, {
        discountAmount: computedDiscount,
        reason: manualDiscountReason.trim(),
      });
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      setPromoModalOpen(false);
      setManualDiscountValue('');
      setManualDiscountReason('');
      showNotification('success', `Diskon manual ${formatCurrency(computedDiscount)} diterapkan`);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menerapkan diskon manual' : 'Failed to apply manual discount'));
    }
  };

  // Remove Manual Discount
  const handleRemoveManualDiscount = async () => {
    if (!cart) return;
    try {
      const res = await api.delete<PosCart>(`/pos/carts/${cart.id}/manual-discount`);
      setCart(res);
      syncToCustomerDisplay(res, 'SCANNING');
      showNotification('success', 'Diskon manual berhasil dilepas');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus diskon manual' : 'Failed to remove manual discount'));
    }
  };

  // Cash In / Out Adjustment
  const handleCashAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const amount = parseFloat(cashAdjustAmount) || 0;
    if (amount <= 0) {
      showNotification('error', 'Masukkan nominal mutasi kas yang valid');
      return;
    }
    try {
      await api.post(`/pos/sessions/${activeSession.id}/cash-adjust`, {
        // Backend (PosCashInOutDto) & rekonsiliasi kas memakai CASH_IN / CASH_OUT
        type: cashAdjustType === 'IN' ? 'CASH_IN' : 'CASH_OUT',
        amount,
        reason: cashAdjustReason.trim(),
        supervisorPin: cashAdjustPin.trim() || undefined,
      });
      setCashAdjustModalOpen(false);
      setCashAdjustAmount('');
      setCashAdjustReason('');
      setCashAdjustPin('');
      showNotification('success', `Mutasi kas ${cashAdjustType === 'IN' ? 'Masuk' : 'Keluar'} ${formatCurrency(amount)} tercatat`);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mencatat mutasi kas' : 'Failed to record cash movement'));
    }
  };

  // Open Checkout Modal
  const openCheckout = () => {
    if (!cart || !cart.lines.length) {
      showNotification('error', locale === 'id' ? 'Keranjang masih kosong' : 'Cart is empty');
      return;
    }
    // RESTAURANT INVARIANT: Meja wajib dipilih untuk pesanan Dine-In pada outlet restoran
    if (isRestaurantOutlet && (cart.diningType || 'DINE_IN') === 'DINE_IN' && !cart.tableId) {
      showNotification(
        'warning',
        'Pilih Nomor Meja terlebih dahulu untuk pesanan Makan di Tempat (Dine-in) sebelum melakukan pembayaran!'
      );
      loadRestaurantTablesForPos(true);
      return;
    }
    setAmountPaidInput(String(cart.grandTotal));
    setSplitPayments([]);
    setIsSplitMode(false);
    setSplitAmountInput('');
    // Default to first available payment method ID
    if (paymentMethods.length > 0 && !selectedPaymentMethod) {
      setSelectedPaymentMethod(paymentMethods[0]?.id || '');
    }
    setCheckoutModalOpen(true);
    syncToCustomerDisplay(cart, 'PAYMENT', { amountPaid: cart.grandTotal });
  };

  // Process Checkout
  const handleProcessCheckout = async () => {
    if (!cart || !activeSession) return;

    // RESTAURANT INVARIANT: Meja wajib dipilih untuk pesanan Dine-In pada outlet restoran
    if (isRestaurantOutlet && (cart.diningType || 'DINE_IN') === 'DINE_IN' && !cart.tableId) {
      showNotification(
        'warning',
        'Pilih Nomor Meja terlebih dahulu untuk pesanan Makan di Tempat (Dine-in) sebelum melakukan pembayaran!'
      );
      setCheckoutModalOpen(false);
      loadRestaurantTablesForPos(true);
      return;
    }

    setProcessingCheckout(true);

    try {
      let paymentsPayload: { paymentMethodId: string; amount: number; referenceNumber?: string }[] = [];
      const totalDue = cart.grandTotal;

      if (isSplitMode) {
        paymentsPayload = splitPayments;
      } else {
        if (!selectedPaymentMethod) {
          showNotification('error', 'Pilih metode pembayaran terlebih dahulu');
          setProcessingCheckout(false);
          return;
        }
        const amt = parseFloat(amountPaidInput) || totalDue;
        paymentsPayload = [{ paymentMethodId: selectedPaymentMethod, amount: amt }];
      }

      const res = await api.post<any>(`/pos/checkout`, {
        cartId: cart.id,
        payments: paymentsPayload,
      });

      const selectedPmObj = paymentMethods.find((pm) => pm.id === (isSplitMode ? splitPayments[0]?.paymentMethodId : selectedPaymentMethod));
      const totalPaidNum = paymentsPayload.reduce((s, p) => s + p.amount, 0);
      const changeDue = Math.max(0, totalPaidNum - totalDue);

      const receipt: ReceiptData = {
        orderNumber: res.orderNumber || res.invoiceNumber || 'POS-' + Date.now(),
        date: new Date().toLocaleString(locale === 'id' ? 'id-ID' : 'en-US', {
          timeZone: activeOutlet?.timezone || 'Asia/Makassar',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }),
        cashier: user?.displayName || user?.email || 'Kasir',
        waiterName: isRestaurantOutlet ? (cart.waiter?.displayName || (cart.waiter as any)?.name || (cart.waiterUserId ? 'Waiter' : undefined)) : undefined,
        channelName: cart.salesChannel?.name || 'POS Kasir',
        customer: cart.customer?.name || 'Walk-in Customer',
        register: activeSession?.register?.name || 'POS Main',
        outletName: activeOutlet?.name || 'RjPOS Store',
        diningType: isRestaurantOutlet ? (res.diningType || cart.diningType) : undefined,
        tableName: isRestaurantOutlet ? cart.table?.name : undefined,
        queueNumber: isRestaurantOutlet ? (res.queueNumber ?? cart.queueNumber ?? undefined) : undefined,
        formattedQueueNumber: (isRestaurantOutlet && (res.queueNumber || cart.queueNumber)) ? `#${String(res.queueNumber || cart.queueNumber).padStart(3, '0')}` : undefined,
        items: cart.lines.flatMap((l: any) => {
          const prodObj = l.product || products.find((p) => p.id === l.productId);
          const isCombo = prodObj?.type === 'COMBO';
          const comboItems = isCombo && prodObj?.comboItems
            ? prodObj.comboItems.map((ci: any) => ({
                name: ci.componentProduct?.name || 'Item',
                quantity: ci.quantity * l.quantity,
                uom: ci.componentProduct?.baseUom?.symbol || ci.componentProduct?.baseUom?.code || ci.componentProduct?.baseUom?.name || 'Pcs',
              }))
            : undefined;

          const originalPrice = (l.originalPrice && l.originalPrice > l.unitPrice)
            ? l.originalPrice
            : (prodObj?.baseSellingPrice && prodObj.baseSellingPrice > l.unitPrice ? prodObj.baseSellingPrice : undefined);
          const discountAmount = l.discountAmount || (originalPrice && originalPrice > l.unitPrice ? (originalPrice - l.unitPrice) * l.quantity : undefined);

          const productName = l.product?.name || l.productName || 'Produk';
          const uom = l.product?.baseUom?.code || l.uom?.code || '';
          // If the line has multiple lot allocations (multi-lot FEFO), expand each into a sub-row
          if (l.lotAllocations && l.lotAllocations.length > 1) {
            return l.lotAllocations.map((alloc: any) => ({
              name: productName,
              qty: alloc.quantity,
              uom,
              price: l.unitPrice,
              originalPrice,
              discountAmount,
              total: alloc.quantity * l.unitPrice,
              isCombo,
              lotNumber: alloc.lot?.lotNumber || alloc.lotNumber || undefined,
              expiryDate: alloc.lot?.expiryDate
                ? new Date(alloc.lot.expiryDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')
                : undefined,
              comboItems,
            }));
          }
          // Single-lot or non-lot line
          return [{
            name: l.parentLineId ? `↳ + ${productName}` : productName,
            qty: l.quantity,
            uom,
            price: l.unitPrice,
            originalPrice,
            discountAmount,
            total: l.subtotal,
            isCombo,
            isAddon: Boolean(l.parentLineId || prodObj?.isAddon),
            lotNumber: l.lot?.lotNumber || undefined,
            expiryDate: l.lot?.expiryDate
              ? new Date(l.lot.expiryDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')
              : undefined,
            comboItems,
          }];
        }),

        subtotal: cart.subtotal,
        discount: cart.discountTotal,
        packagingFee: isRestaurantOutlet ? ((cart as any).packagingFee || 0) : 0,
        serviceCharge: isRestaurantOutlet ? ((cart as any).serviceCharge || 0) : 0,
        tax: cart.taxTotal,
        rounding: (cart as any).rounding || 0,
        grandTotal: cart.grandTotal,
        payments: paymentsPayload.map((p) => ({
          method: isSplitMode
            ? (paymentMethods.find((pm) => pm.id === p.paymentMethodId)?.name || p.paymentMethodId)
            : (selectedPmObj?.name || p.paymentMethodId),
          amount: p.amount,
        })),
        change: changeDue,
        isReprint: false,
      };

      setReceiptData(receipt);
      setReceiptModalOpen(true);
      setCheckoutModalOpen(false);

      const enableRating = activeOutlet?.enableCustomerRating !== false;
      const timeoutSec = activeOutlet?.customerRatingTimeoutSeconds || 10;

      syncToCustomerDisplay(cart, 'COMPLETED', {
        paymentMethod: paymentsPayload.map((p) => paymentMethods.find((pm) => pm.id === p.paymentMethodId)?.name || p.paymentMethodId).join(', '),
        amountPaid: totalPaidNum,
        changeDue: changeDue,
        orderId: res.salesOrderId || res.id,
        enableCustomerRating: enableRating,
        customerRatingTimeoutSeconds: timeoutSec,
      });

      if (enableRating) {
        setRatingCountdown(timeoutSec);
      }

      showNotification('success', locale === 'id' ? 'Transaksi pembayaran berhasil diselesaikan!' : 'Payment transaction completed successfully!');
      loadCart(activeSession.id, true);
      loadProducts(true);
    } catch (err: any) {

      showNotification('error', err.message || (locale === 'id' ? 'Gagal memproses transaksi checkout' : 'Failed to process checkout'));
    } finally {
      setProcessingCheckout(false);
    }
  };

  const totalDue = cart?.grandTotal || 0;
  const totalPaidNum = isSplitMode
    ? splitPayments.reduce((s, p) => s + p.amount, 0)
    : parseFloat(amountPaidInput) || 0;
  const changeDue = Math.max(0, totalPaidNum - totalDue);
  const remainingDue = Math.max(0, totalDue - totalPaidNum);

  // Active Promo Chips Calculation
  const activePromoChips = useMemo(() => {
    const chips: { id: string; label: string; amount?: number; onRemove?: () => void }[] = [];
    // Voucher juga muncul di appliedPromotions (isVoucher); gabungkan jadi satu chip
    // "Voucher: KODE" dengan nominal dari promosi tsb agar tidak ganda / bernilai 0.
    const voucherPromo = cart?.appliedPromotions?.find((p) => p.isVoucher);
    if (cart?.voucherCode) {
      chips.push({
        id: 'voucher',
        label: `Voucher: ${cart.voucherCode}`,
        amount: voucherPromo?.discountAmount ?? cart.voucherDiscount ?? 0,
        onRemove: handleRemoveVoucher,
      });
    }
    if (cart?.manualDiscount && cart.manualDiscount > 0) {
      chips.push({
        id: 'manual',
        label: `Diskon Manual: ${cart.manualDiscountReason || ''}`,
        amount: cart.manualDiscount,
        onRemove: handleRemoveManualDiscount,
      });
    }
    if (cart?.customer?.memberLevel?.discountPct) {
      chips.push({
        id: 'member',
        label: `Member ${cart.customer.memberLevel.name} (${cart.customer.memberLevel.discountPct}%)`,
      });
    }
    if (cart?.appliedPromotions && Array.isArray(cart.appliedPromotions)) {
      cart.appliedPromotions.forEach((p) => {
        if (p.isVoucher && cart.voucherCode) return;
        chips.push({
          id: p.id,
          label: `${p.name}`,
          amount: p.discountAmount,
          onRemove: p.isVoucher ? handleRemoveVoucher : () => handleExcludePromotion(p.id),
        });
      });
    }
    return chips;
  }, [cart]);

  return (
    <div className={`pos-terminal-layout pos-container ${isKioskMode ? 'kiosk-mode-active' : ''}`}>

      {/* POS Top Header & Session Bar */}
      <header className="pos-topbar">
        <div className="pos-topbar-left" style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexShrink: 1 }}>
          <div className="pos-brand-logo" style={{ flexShrink: 0 }}>
            <span className="brand-dot"></span>
            <strong>RjPOS</strong>
          </div>

          <div className="session-status-badge" style={{ minWidth: 0, overflow: 'hidden' }}>
            {activeSession ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, justifyContent: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                  <span className="badge badge-success" style={{ flexShrink: 0, fontSize: '10.5px', padding: '1px 6px', lineHeight: '1.2' }}>
                    #{activeSession.sessionNumber}
                  </span>
                  <span
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: 'var(--text-main)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: '180px',
                    }}
                    title={`Outlet: ${activeSession.outlet?.name || activeOutlet?.name || '-'}`}
                  >
                    {activeSession.outlet?.name || activeOutlet?.name}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, fontSize: '11px', color: 'var(--text-muted)' }}>
                  {availableSessionWarehouses.length > 1 ? (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <span title={locale === 'id' ? 'Gudang Sumber Stok' : 'Stock Source Warehouse'}>📦</span>
                      <select
                        aria-label={locale === 'id' ? "Pilih Gudang Sesi Kasir" : "Select Cashier Session Warehouse"}
                        value={activeSession.warehouseId || activeSession.warehouse?.id || ''}
                        disabled={switchingWarehouse}
                        onChange={(e) => handleSwitchWarehouse(e.target.value)}
                        style={{
                          background: 'var(--color-info-bg)',
                          border: '1px solid rgba(2, 132, 199, 0.3)',
                          borderRadius: '6px',
                          padding: '2px 6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          color: 'var(--brand-ocean, #0284c7)',
                          cursor: 'pointer',
                          outline: 'none',
                          maxWidth: '160px',
                        }}
                        title={locale === 'id' ? 'Klik untuk mengganti gudang aktif shift kasir' : 'Click to switch active cashier warehouse'}
                      >
                        {availableSessionWarehouses.map((w: any) => (
                          <option key={w.id} value={w.id}>
                            {w.name} {w.isSalesWarehouse ? '✓' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: '160px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        color: 'var(--brand-ocean, #0284c7)',
                        fontWeight: 500,
                      }}
                      title={`Gudang: ${getSessionWarehouseName(activeSession)}`}
                    >
                      <span>{getSessionWarehouseName(activeSession)}</span>
                    </span>
                  )}
                  <span style={{ color: 'var(--border-color, #cbd5e1)', fontSize: '9px' }}>•</span>
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: '140px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px',
                    }}
                    title={`Register: ${activeSession.register?.name || 'Register POS'}`}
                  >
                    <span>{activeSession.register?.name || 'Register POS'}</span>
                  </span>
                </div>
              </div>
            ) : otherOutletActiveSession ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="badge badge-warning" style={{ fontSize: '11px', padding: '3px 8px', fontWeight: 600 }}>
                  Shift Aktif di {otherOutletActiveSession.outlet?.name || 'Outlet Lain'} ({getSessionWarehouseName(otherOutletActiveSession)})
                </span>
                <button
                  type="button"
                  className="btn btn-danger btn-xs"
                  onClick={() => handleOpenCloseShiftModal(otherOutletActiveSession)}
                  style={{ fontWeight: 700, padding: '3px 10px', fontSize: '11px' }}
                >
                  Tutup Shift #{otherOutletActiveSession.sessionNumber}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-warning btn-xs"
                onClick={() => setOpenSessionModal(true)}
                style={{
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  padding: '4px 12px',
                  borderRadius: 'var(--radius-md)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  boxShadow: '0 2px 6px rgba(245, 158, 11, 0.25)',
                }}
              >
                <span>{locale === 'id' ? "Buka Sesi Kasir" : "Open Cashier Session"}</span>
              </button>
            )}
          </div>
        </div>

        <div className="pos-topbar-center" style={{ flexShrink: 0 }}>
          <div className="pos-quick-shortcuts">
            <span className="shortcut-tag"><kbd>F2</kbd> {locale === 'id' ? 'Cari' : 'Search'}</span>
            <span className="shortcut-tag"><kbd>F4</kbd> {locale === 'id' ? 'Bayar' : 'Pay'}</span>
            <span className="shortcut-tag"><kbd>F8</kbd> {locale === 'id' ? 'Tahan' : 'Hold'}</span>
          </div>
        </div>

        <div className="pos-topbar-right" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {/* Restaurant Mode Quick Action: Floor Plan / Open Bill Table Picker */}
          {isRestaurantOutlet && (
            <button
              type="button"
              className="pos-btn-secondary"
              onClick={() => loadRestaurantTablesForPos(true)}
              disabled={!activeSession}
              title={locale === 'id' ? "Buka Denah Meja & Pemantauan Open Bill Seluruh Meja" : "Open Floor Plan & Monitor Open Bills for All Tables"}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontWeight: 700,
                backgroundColor: occupiedTablesCount > 0 ? 'rgba(234, 179, 8, 0.12)' : 'var(--color-info-bg)',
                borderColor: occupiedTablesCount > 0 ? 'var(--color-warning)' : 'var(--brand-ocean)',
                color: occupiedTablesCount > 0 ? 'var(--color-warning-text)' : 'var(--brand-ocean)',
              }}
            >
              <span>{locale === 'id' ? "Denah Meja" : "Floor Plan"}</span>
              {occupiedTablesCount > 0 && (
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: '99px',
                    backgroundColor: 'rgba(234, 179, 8, 0.25)',
                    color: 'var(--color-warning-text)',
                    border: '1px solid #f59e0b',
                  }}
                  title={`${occupiedTablesCount} meja memiliki pesanan aktif`}
                >
                  {occupiedTablesCount} Terisi
                </span>
              )}
            </button>
          )}

          {/* Quick Action 1: Held Carts */}
          <button
            type="button"
            className="pos-btn-secondary"
            onClick={loadHeldCarts}
            disabled={!activeSession}
            title={locale === 'id' ? 'Daftar Antrean Tertahan' : 'Held Transactions'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: heldCartsCount > 0 ? 700 : 500,
              backgroundColor: heldCartsCount > 0 ? 'var(--color-warning-bg)' : undefined,
              borderColor: heldCartsCount > 0 ? 'var(--color-warning)' : undefined,
              color: heldCartsCount > 0 ? 'var(--color-warning-text)' : undefined,
            }}
          >
            <span>{locale === 'id' ? 'Tertahan' : 'Held'}</span>
            {heldCartsCount > 0 && (
              <span className="badge badge-warning" style={{ fontSize: '10px', padding: '1px 6px', fontWeight: 700 }}>
                {heldCartsCount}
              </span>
            )}
          </button>

          {/* Quick Action 2: Open Cash Drawer */}
          <button
            type="button"
            className="pos-btn-secondary"
            onClick={handleManualKickDrawer}
            disabled={!activeSession}
            title={locale === 'id' ? 'Buka Laci Kasir Fisik (Cash Drawer Kick)' : 'Open Cash Drawer'}
            style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
          >
            <span>{locale === 'id' ? 'Buka Laci' : 'Drawer'}</span>
          </button>

          {/* Quick Action 3: Hardware Indicator */}
          <button
            type="button"
            className="pos-btn-secondary"
            onClick={() => setHardwareModalOpen(true)}
            title={locale === 'id' ? 'Pengaturan Perangkat Keras & Printer' : 'Hardware Settings'}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 10px' }}
          >
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: hardwareManager.getSettings().connectionType !== 'SYSTEM_DIALOG' ? 'var(--color-success)' : 'var(--text-subtle)',
                boxShadow: hardwareManager.getSettings().connectionType !== 'SYSTEM_DIALOG' ? '0 0 6px #10b981' : 'none',
                display: 'inline-block',
              }}
            />
          </button>

          {/* Unified Dropdown Menu: Menu Kasir ▾ */}
          <div ref={adminMenuRef} style={{ position: 'relative', display: 'inline-block' }}>
            <button
              type="button"
              className={`pos-btn-secondary ${adminMenuOpen ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setAdminMenuOpen((prev) => !prev);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontWeight: 600,
                padding: '6px 12px',
                userSelect: 'none',
              }}
            >
              <span>{locale === 'id' ? 'Menu Kasir' : 'POS Menu'}</span>
              <span style={{ fontSize: '9px', opacity: 0.75, transition: 'transform 0.15s ease', transform: adminMenuOpen ? 'rotate(180deg)' : 'none' }}>▼</span>
            </button>

            {/* Dropdown Menu Popup */}
            {adminMenuOpen && (
              <div className="pos-dropdown-popup">
                {/* 1. X-Report */}
                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen(false);
                    handleOpenXReport();
                  }}
                  disabled={!activeSession || loadingXReport}
                  className="pos-dropdown-item"
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{locale === 'id' ? 'Laporan Shift (X-Report)' : 'X-Report (Live)'}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Rekap kas & omzet shift berjalan</div>
                  </div>
                </button>

                {/* 2. Cash In / Out */}
                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen(false);
                    setCashAdjustModalOpen(true);
                  }}
                  disabled={!activeSession}
                  className="pos-dropdown-item"
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{locale === 'id' ? 'Mutasi Kas (Cash In/Out)' : 'Cash In / Out'}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{locale === 'id' ? "Catat kas masuk/keluar laci" : "Record drawer cash in/out"}</div>
                  </div>
                </button>

                {/* 3. Customer Display (CFD) */}
                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen(false);
                    const regId = activeSession?.registerId || otherOutletActiveSession?.registerId || '';
                    window.open(
                      `/pos/display?registerId=${regId}`,
                      'CustomerFacingDisplay',
                      'width=1024,height=768,menubar=no,toolbar=no,location=no,status=no,resizable=yes'
                    );
                  }}
                  className="pos-dropdown-item"
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{locale === 'id' ? 'Layar Pelanggan (CFD)' : 'Customer Display'}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{locale === 'id' ? "Buka di monitor pembeli" : "Open on customer display"}</div>
                  </div>
                </button>

                {/* 4. Hardware Settings */}
                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen(false);
                    setHardwareModalOpen(true);
                  }}
                  className="pos-dropdown-item"
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{locale === 'id' ? 'Pengaturan Hardware' : 'Hardware Settings'}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{locale === 'id' ? "Printer, scanner & laci kasir" : "Printer, scanner & cash drawer"}</div>
                  </div>
                </button>

                {/* 5. Kiosk Mode Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen(false);
                    if (!isKioskMode) {
                      document.body.classList.add('kiosk-mode-active');
                      document.documentElement.requestFullscreen().catch(() => {});
                      setIsKioskMode(true);
                    } else {
                      document.body.classList.remove('kiosk-mode-active');
                      if (document.fullscreenElement) {
                        document.exitFullscreen().catch(() => {});
                      }
                      setIsKioskMode(false);
                    }
                  }}
                  className="pos-dropdown-item"
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{isKioskMode ? (locale === 'id' ? 'Keluar Mode Kios' : 'Exit Kiosk') : (locale === 'id' ? 'Mode Kios (Layar Penuh)' : 'Fullscreen Kiosk')}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{locale === 'id' ? "Tampilan layar kasir penuh" : "Full-screen cashier view"}</div>
                  </div>
                </button>

                {/* Divider */}
                <div style={{ height: '1px', backgroundColor: 'var(--border-subtle)', margin: '4px 0' }} />

                {/* 6. Close Shift (Z-Report) */}
                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen(false);
                    handleOpenCloseShiftModal();
                  }}
                  disabled={!activeSession && !otherOutletActiveSession}
                  className="pos-dropdown-item danger"
                  style={{ fontWeight: 700 }}
                >
                  <div>
                    <div>{locale === 'id' ? 'Rekap & Tutup Shift (Z-Report)' : 'Close Shift (Z-Report)'}</div>
                    <div style={{ fontSize: '0.72rem', opacity: 0.85, fontWeight: 400 }}>{locale === 'id' ? "Selesaikan shift & cetak Z-Report" : "Finish shift & print Z-Report"}</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* POS Main Content Grid */}
      {activeSession ? (
        <div className="pos-body-grid">
          {/* Left Column: Product Catalog & Search */}
          <section className="pos-catalog-panel">
            {/* Catalog Top Toolbar: Dining/Service Mode Selector + Search Bar */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%', flexShrink: 0 }}>
              {isRestaurantOutlet && (
                <div style={{ display: 'inline-flex', gap: '3px', background: 'var(--bg-canvas)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-subtle)', flexShrink: 0 }}>
                  {(
                    [
                      { code: 'DINE_IN', label: 'Dine-In' },
                      { code: 'TAKE_AWAY', label: 'Take-Away' },
                      { code: 'DELIVERY', label: 'Delivery' },
                    ] as const
                  ).map((dt) => {
                    const active = (cart?.diningType || 'DINE_IN') === dt.code;
                    return (
                      <button
                        key={dt.code}
                        type="button"
                        onClick={() => handleUpdateRestaurantContext({ diningType: dt.code })}
                        style={{
                          padding: '6px 10px',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: active ? 800 : 600,
                          border: active ? '1px solid #0284c7' : '1px solid transparent',
                          background: active ? 'var(--brand-ocean)' : 'transparent',
                          color: active ? '#fff' : 'var(--text-main)',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {dt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Search & Barcode Input */}
              <div className="pos-search-wrapper" style={{ flex: 1, minWidth: 0 }}>
                <span className="pos-search-icon">🔍</span>
                <input
                  ref={searchInputRef}
                  type="text"
                  className="pos-search-input"
                  placeholder={locale === 'id' ? "Pindai barcode atau cari nama/SKU produk... [F2]" : "Scan barcode or search product name/SKU... [F2]"}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter' && searchQuery.trim()) {
                      e.preventDefault();
                      const q = searchQuery.trim();
                      try {
                        const targetWhId = activeSession?.warehouseId || openWarehouseId || activeWarehouse?.id || '';
                        const prod = await api.get<any>(`/catalog/products/by-barcode/${encodeURIComponent(q)}${targetWhId ? `?warehouseId=${targetWhId}` : ''}`);
                        if (prod && prod.id) {
                          handleAddToCart(prod);
                          setSearchQuery('');
                          return;
                        }
                      } catch {
                        if (products.length === 1 && products[0]) {
                          handleAddToCart(products[0]);
                          setSearchQuery('');
                        }
                      }
                    }
                  }}
                  autoFocus
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="pos-search-clear"
                    onClick={() => setSearchQuery('')}
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

          {/* Category Tabs */}
          <div className="pos-category-scroller">
            <button
              type="button"
              className={`pos-category-chip ${selectedCategoryId === 'all' ? 'active' : ''}`}
              onClick={() => setSelectedCategoryId('all')}
            >
              {locale === 'id' ? "Semua Kategori" : "All Categories"}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`pos-category-chip ${selectedCategoryId === cat.id ? 'active' : ''}`}
                onClick={() => setSelectedCategoryId(cat.id)}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Product Cards Grid with Infinite Scroll */}
          <div className="pos-product-grid" onScroll={handleProductGridScroll}>
            {loadingProducts ? (
              <div className="pos-loading-state" style={{ gridColumn: '1 / -1', minHeight: '200px' }}>
                <div className="spinner"></div>
                <p>{locale === 'id' ? "Memuat produk katalog..." : "Loading catalog products..."}</p>
              </div>
            ) : products.length === 0 ? (
              <div className="pos-empty-products" style={{ gridColumn: '1 / -1', minHeight: '200px' }}>
                <p>{locale === 'id' ? "Tidak ada produk ditemukan untuk pencarian ini." : "No products found for this search."}</p>
              </div>
            ) : (
              <>
                {products.map((prod) => {
                  const isCombo = prod.type === 'COMBO';
                  const isStorable = !prod.type || prod.type === 'STORABLE';
                  const isService = prod.type === 'SERVICE';
                  const isSoldOut = isRestaurantOutlet && Boolean(prod.isSoldOut);
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      className="pos-product-card"
                      disabled={isSoldOut}
                      style={
                        isSoldOut
                          ? { opacity: 0.55, cursor: 'not-allowed', filter: 'grayscale(0.5)' }
                          : undefined
                      }
                      onClick={() => {
                        if (isSoldOut) {
                          showNotification('warning', `Menu "${prod.name}" sedang HABIS (86 / Sold Out) di cabang ini.`);
                          return;
                        }
                        handleAddToCart(prod);
                      }}
                    >
                      <div className="product-card-image">
                        {prod.imageUrl ? (
                          <img src={prod.imageUrl} alt={prod.name} />
                        ) : (
                          <div className="product-image-fallback">
                            {prod.name.substring(0, 2).toUpperCase()}
                          </div>
                        )}
                        {isRestaurantOutlet && prod.isAddon && (
                          <span
                            style={{
                              position: 'absolute',
                              top: '4px',
                              left: '4px',
                              background: 'rgba(139, 92, 246, 0.92)',
                              color: '#ffffff',
                              border: '1px solid rgba(168, 85, 247, 0.6)',
                              borderRadius: 'var(--radius-sm, 6px)',
                              padding: '2px 6px',
                              fontSize: '10px',
                              fontWeight: 700,
                              zIndex: 2,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              boxShadow: '0 2px 4px rgba(0,0,0,0.25)',
                              backdropFilter: 'blur(4px)',
                            }}
                          >
                            Add-on
                          </span>
                        )}
                        {isSoldOut ? (
                          <span
                            className="stock-pill"
                            style={{
                              background: 'rgba(220, 38, 38, 0.9)',
                              color: '#fff',
                              borderColor: 'var(--color-danger)',
                              fontWeight: 700,
                            }}
                          >
                            {locale === 'id' ? "HABIS (86)" : "SOLD OUT (86)"}
                          </span>
                        ) : isRestaurantOutlet && prod.hasActiveKitBom ? (
                          <span
                            className="stock-pill"
                            style={{
                              background: 'rgba(4, 120, 87, 0.92)',
                              color: '#fff',
                              borderColor: '#34d399',
                              fontWeight: 700,
                            }}
                          >
                            Est: {prod.estimatedKitPortions ?? prod.availableStock ?? 0} {locale === 'id' ? 'Porsi' : 'Portions'}
                          </span>
                        ) : prod.hasVariants ? (
                          <span
                            className="stock-pill"
                            style={{
                              background: 'rgba(37, 141, 203, 0.45)',
                              color: '#fff',
                              borderColor: 'var(--brand-ocean)',
                              fontWeight: 700,
                            }}
                          >
                            {locale === 'id' ? "Multi-Varian" : "Multi-Variant"}
                          </span>
                        ) : isCombo ? (
                          <span
                            className="stock-pill"
                            style={{
                              background: 'rgba(59, 130, 246, 0.35)',
                              color: '#93c5fd',
                              borderColor: 'rgba(59, 130, 246, 0.5)',
                              fontWeight: 600,
                            }}
                          >
                            Paket: {prod.availableStock ?? prod.quantityOnHand ?? 0} {prod.baseUom?.code || prod.uom?.code || ''}
                          </span>
                        ) : isStorable ? (
                          <span
                            className="stock-pill"
                            style={
                              prod.isAddon
                                ? {
                                    background: 'rgba(109, 40, 217, 0.75)',
                                    borderColor: '#a78bfa',
                                    borderWidth: '1px',
                                    borderStyle: 'solid',
                                  }
                                : undefined
                            }
                          >
                            {locale === 'id' ? 'Stok' : 'Stock'}: {prod.availableStock ?? prod.quantityOnHand ?? 0} {prod.baseUom?.code || prod.uom?.code || ''}
                          </span>
                        ) : (
                          <span
                            className="stock-pill"
                            style={{
                              background: 'rgba(255, 255, 255, 0.18)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {isService ? 'Jasa / Layanan' : 'Non-Stok'}
                          </span>
                        )}
                      </div>
                      <div className="product-card-info">
                        <div className="product-sku-code">{prod.sku || prod.code}</div>
                        <div className="product-card-title" title={prod.name}>
                          {prod.name}
                        </div>
                        <div className="product-card-price" style={{ display: 'flex', alignItems: 'baseline', gap: '3px' }}>
                          {(() => {
                            if (prod.hasVariants && prod.variants && prod.variants.length > 0) {
                              const activeVariants = prod.variants.filter((v: any) => v.isActive !== false);
                              const prices = activeVariants
                                .map((v: any) => Number(v.finalPrice ?? (Number(prod.price ?? prod.baseSellingPrice ?? 0) + Number(v.priceExtraTotal ?? v.priceExtra ?? 0))))
                                .filter((p: number) => !isNaN(p) && p > 0);

                              if (prices.length > 0) {
                                const minP = Math.min(...prices);
                                const maxP = Math.max(...prices);
                                return (
                                  <span style={{ fontWeight: 700 }}>
                                    {minP < maxP ? `Mulai ${formatCurrency(minP)}` : formatCurrency(minP)}
                                  </span>
                                );
                              }
                            }
                            return <span>{formatCurrency(prod.price ?? prod.baseSellingPrice ?? 0)}</span>;
                          })()}
                          {(prod.baseUom?.code || prod.uom?.code) && (
                            <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>
                              /{prod.baseUom?.code || prod.uom?.code}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}

                {/* Infinite Scroll Load More Indicator */}
                {loadingMoreProducts && (
                  <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '16px', gap: '8px', color: 'var(--text-muted)', fontSize: '13px' }}>
                    <div className="spinner" style={{ width: '18px', height: '18px', borderWidth: '2px' }}></div>
                    <span>{locale === 'id' ? "Memuat produk baris berikutnya..." : "Loading more products..."}</span>
                  </div>
                )}

                {/* End of list Indicator */}
                {!hasMoreProducts && products.length > 0 && (
                  <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '12px', color: 'var(--text-muted)', fontSize: '11px', opacity: 0.7 }}>
                    {locale === 'id' ? `✓ Semua ${products.length}${totalProductsCount > products.length ? ` dari ${totalProductsCount}` : ''} produk telah dimuat` : `✓ All ${products.length}${totalProductsCount > products.length ? ` of ${totalProductsCount}` : ''} products loaded`}
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Right Column: POS Cart Panel */}
        <section className="pos-cart-panel">
          {/* Cart Header with Customer & Channel selectors */}
          <div className="pos-cart-header">
            <div className="cart-header-top" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, overflow: 'hidden' }}>
                <h3 style={{ margin: 0, fontSize: '14.5px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                  {locale === 'id' ? 'Keranjang' : 'Cart'}
                </h3>
                {cart?.cartNumber && (
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: '5px',
                      background: 'var(--color-info-bg)',
                      color: 'var(--brand-ocean)',
                      border: '1px solid rgba(37, 141, 203, 0.28)',
                      whiteSpace: 'nowrap',
                    }}
                    title={locale === 'id' ? "Nomor Keranjang Aktif" : "Active Cart Number"}
                  >
                    #{cart.cartNumber}
                  </span>
                )}
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  ({cart?.lines?.length || 0} item)
                </span>
              </div>

              {(() => {
                const hasOrderedItems = Boolean(
                  (cart?.lines || []).some(
                    (l: any) => l.kitchenStatus && l.kitchenStatus !== 'UNSENT',
                  ) || ((cart as any)?.roundNumber && (cart as any).roundNumber > 0)
                );

                if (hasOrderedItems) {
                  return (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleCloseCart}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: 'var(--text-main)',
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-subtle)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        flexShrink: 0,
                      }}
                      title={
                        locale === 'id'
                          ? 'Tutup meja ini dan buka transaksi baru (pesanan meja tetap aman tersimpan)'
                          : 'Close this table and open a new cart (order remains safely stored)'
                      }
                    >
                      ✕ {locale === 'id' ? 'Tutup' : 'Close'}
                    </button>
                  );
                }

                const canClearCart = Boolean(
                  cart && (
                    (cart.lines && cart.lines.length > 0) ||
                    cart.tableId ||
                    cart.customerName ||
                    cart.customer ||
                    cart.notes ||
                    cart.voucherCode
                  ),
                );
                return (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleClearCart}
                    disabled={!canClearCart}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: 'var(--color-danger)',
                      background: 'var(--color-danger-bg)',
                      border: '1px solid rgba(239, 68, 68, 0.25)',
                      cursor: !canClearCart ? 'not-allowed' : 'pointer',
                      opacity: !canClearCart ? 0.4 : 1,
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                    title={locale === 'id' ? 'Kosongkan keranjang & lepas meja' : 'Clear cart & detach table'}
                  >
                    {locale === 'id' ? 'Kosongkan' : 'Clear'}
                  </button>
                );
              })()}
            </div>

            {/* Quick Customer Free-Text & Channel Selector Bar */}
            <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                {cart?.customer ? (
                  <div
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      background: 'var(--color-info-bg)',
                      border: '1px solid var(--brand-ocean)',
                      fontSize: '12px',
                    }}
                  >
                    <span style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>
                      {cart.customer.name} <small style={{ opacity: 0.85 }}>({typeof cart.customer.memberLevel === 'object' ? (cart.customer.memberLevel as any)?.name : (cart.customer.memberLevel || 'Member')})</small>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAssignCustomer(undefined, '')}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--color-danger)', fontWeight: 700, fontSize: '13px', padding: '0 4px' }}
                      title={locale === 'id' ? 'Lepas member / kembali ke walk-in' : 'Remove member / back to walk-in'}
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <div style={{ position: 'relative', flex: 1 }}>
                    <input
                      type="text"
                      className="form-control"
                      style={{ paddingLeft: '28px', height: '32px', fontSize: '12px', width: '100%' }}
                      placeholder={locale === 'id' ? 'Nama Tamu / Pemesan (Walk-in)...' : 'Walk-in Guest / Customer Name...'}
                      value={customerNameDraft}
                      onChange={(e) => setCustomerNameDraft(e.target.value)}
                      onBlur={() => {
                        if (customerNameDraft !== (cart?.customerName || '')) {
                          handleAssignCustomer(undefined, customerNameDraft);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAssignCustomer(undefined, customerNameDraft);
                        }
                      }}
                    />
                  </div>
                )}

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ height: '32px', padding: '0 8px', fontSize: '11px', whiteSpace: 'nowrap' }}
                  onClick={() => setCustomerModalOpen(true)}
                  title={locale === 'id' ? 'Cari Member Terdaftar' : 'Search Registered Member'}
                >
                  Member ▾
                </button>
              </div>

              {/* Channel Selector: Only display if Delivery mode (Restaurant) or if Sales Channel is explicitly selected / active */}
              {(isRestaurantOutlet ? (cart?.diningType === 'DELIVERY') : Boolean(cart?.salesChannelId || cart?.salesChannel)) && (
                <button
                  type="button"
                  className="cart-meta-btn"
                  onClick={() => setChannelModalOpen(true)}
                  style={{
                    width: '100%',
                    border: (isRestaurantOutlet && cart?.diningType === 'DELIVERY' && !cart?.salesChannel) ? '1px dashed #f59e0b' : undefined,
                    background: (isRestaurantOutlet && cart?.diningType === 'DELIVERY' && !cart?.salesChannel) ? 'var(--color-warning-bg)' : undefined,
                  }}
                  title={locale === 'id' ? 'Pilih saluran penjualan delivery / online' : 'Select delivery / online sales channel'}
                >
                  {cart?.salesChannel ? cart.salesChannel.name : (locale === 'id' ? 'Pilih Saluran Delivery ▾' : 'Select Delivery Channel ▾')}
                </button>
              )}
            </div>

            {/* Restaurant Mode: Table Selector & Pax Row for Dine-In ONLY */}
            {isRestaurantOutlet && (cart?.diningType || 'DINE_IN') === 'DINE_IN' && (() => {
              const rawName = cart?.table?.name || '';
              const displayTableName = rawName.toLowerCase().startsWith('meja') ? rawName : `Meja ${rawName}`;
              const hasTable = Boolean(cart?.table);

              return (
                <div
                  style={{
                    marginTop: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, minWidth: 0 }}>
                    <button
                      type="button"
                      onClick={() => loadRestaurantTablesForPos(true)}
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        height: '32px',
                        padding: '0 10px',
                        borderRadius: '6px',
                        fontSize: '12px',
                        fontWeight: 700,
                        background: hasTable ? 'var(--color-success-bg)' : 'var(--color-warning-bg)',
                        border: hasTable ? '1px solid rgba(16, 185, 129, 0.4)' : '1px dashed rgba(245, 158, 11, 0.55)',
                        color: hasTable ? 'var(--color-success-text)' : 'var(--color-warning-text)',
                        cursor: 'pointer',
                        minWidth: 0,
                      }}
                      title={hasTable ? (locale === 'id' ? 'Ganti Meja' : 'Change Table') : (locale === 'id' ? 'Pilih Meja Restoran' : 'Select Restaurant Table')}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <span>{hasTable ? displayTableName : (locale === 'id' ? 'Pilih Meja (Wajib)' : 'Select Table (Req)')}</span>
                        {cart?.table?.sectionName && (
                          <span style={{ fontSize: '10px', opacity: 0.75, fontWeight: 500 }}>({cart.table.sectionName})</span>
                        )}
                      </span>
                      <span style={{ fontSize: '10.5px', opacity: 0.85, marginLeft: '6px', flexShrink: 0, fontWeight: 700 }}>
                        ▾
                      </span>
                    </button>

                    {hasTable && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDetachTable();
                        }}
                        title={locale === 'id' ? 'Lepas meja dari keranjang ini' : 'Detach table from cart'}
                        aria-label={locale === 'id' ? 'Lepas meja' : 'Release table'}
                        style={{
                          height: '32px',
                          width: '32px',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: 700,
                          color: 'var(--color-danger)',
                          background: 'var(--color-danger-bg)',
                          border: '1px solid rgba(239, 68, 68, 0.3)',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  {/* Pax Counter row */}
                  <div style={{ display: 'flex', alignItems: 'center', fontSize: '11.5px', color: 'var(--text-muted)', flexShrink: 0 }}>
                    <div
                      title={locale === 'id' ? 'Jumlah tamu (pax)' : 'Number of guests (pax)'}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        height: '32px',
                        padding: '0 6px',
                        borderRadius: '6px',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <span style={{ fontSize: '12px' }} aria-hidden>👥</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRestaurantContext({
                            guestCount: Math.max(1, (cart?.guestCount || 2) - 1),
                          })
                        }
                        style={{ border: 'none', background: 'transparent', fontWeight: 700, cursor: 'pointer', padding: '0 4px', color: 'var(--text-main)', fontSize: '13px' }}
                      >
                        −
                      </button>
                      <strong style={{ minWidth: '18px', textAlign: 'center', color: 'var(--text-main)' }}>{cart?.guestCount || 1}</strong>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRestaurantContext({
                            guestCount: (cart?.guestCount || 1) + 1,
                          })
                        }
                        style={{ border: 'none', background: 'transparent', fontWeight: 700, cursor: 'pointer', padding: '0 4px', color: 'var(--text-main)', fontSize: '13px' }}
                      >
                        +
                      </button>
                      <span style={{ fontSize: '10.5px', opacity: 0.8 }}>Pax</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Restaurant Mode: Take-Away & Delivery Daily Queue Number Banner */}
            {isRestaurantOutlet && (cart?.diningType === 'TAKE_AWAY' || cart?.diningType === 'DELIVERY') && (
              <div
                style={{
                  marginTop: '8px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  background: cart?.diningType === 'TAKE_AWAY' ? 'rgba(168, 85, 247, 0.08)' : 'var(--color-info-bg)',
                  border: cart?.diningType === 'TAKE_AWAY' ? '1px solid rgba(168, 85, 247, 0.35)' : '1px solid rgba(59, 130, 246, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <span style={{ fontSize: '18px', flexShrink: 0 }}>
                    {cart.diningType === 'TAKE_AWAY' ? '🛍️' : '🛵'}
                  </span>
                  <div style={{ minWidth: 0, overflow: 'hidden' }}>
                    <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                      {cart.diningType === 'TAKE_AWAY' ? (locale === 'id' ? 'Antrean Take-Away (Bungkus)' : 'Take-Away Queue') : (locale === 'id' ? 'Antrean Delivery' : 'Delivery Queue')}
                    </div>
                    <div style={{ fontSize: '14.5px', fontWeight: 700, color: cart.diningType === 'TAKE_AWAY' ? '#9333ea' : 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                      No. Antrean {cart.formattedQueueNumber || (cart.queueNumber ? `#${String(cart.queueNumber).padStart(3, '0')}` : '#...')}
                    </div>
                  </div>
                </div>

                <span
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '99px',
                    background: cart.diningType === 'TAKE_AWAY' ? 'rgba(168, 85, 247, 0.16)' : 'var(--color-info-bg)',
                    color: cart.diningType === 'TAKE_AWAY' ? '#7e22ce' : '#1d4ed8',
                    border: '1px solid currentColor',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                  title={locale === 'id' ? 'Nomor antrean harian (tereset otomatis setiap hari)' : 'Daily queue number (resets daily)'}
                >
                  {locale === 'id' ? 'Harian' : 'Daily'}
                </span>
              </div>
            )}
          </div>

          {/* Cart Item Lines */}
          <div className="pos-cart-lines-container">
            {!cart || !cart.lines || cart.lines.length === 0 ? (
              <div className="pos-cart-empty">
                <div className="empty-cart-icon">🛒</div>
                <p>{locale === 'id' ? 'Keranjang masih kosong. Pilih produk di sebelah kiri atau pindai barcode.' : 'Cart is empty. Select products on the left or scan a barcode.'}</p>
              </div>
            ) : (
              cart.lines.map((line: any) => {
                const manualDisc = line.manualDiscount ?? line.discountAmount ?? 0;
                const promoDisc = line.promoDiscount ?? 0;
                const totalLineDisc = line.totalDiscountAmount ?? (manualDisc + promoDisc);
                const hasDisc = totalLineDisc > 0;
                const netSub = line.netSubtotal ?? Math.max(0, line.subtotal - totalLineDisc);
                const isLockedSent = Boolean(isRestaurantOutlet && line.kitchenStatus && line.kitchenStatus !== 'UNSENT');
                const isChildAddon = Boolean(isRestaurantOutlet && line.parentLineId);

                return (
                  <div
                    key={line.id}
                    className="pos-cart-line-item"
                    style={
                      isChildAddon
                        ? {
                            marginLeft: '16px',
                            borderLeft: '3px solid #a855f7',
                            background: 'rgba(168, 85, 247, 0.05)',
                          }
                        : isLockedSent
                          ? {
                              borderLeft: '3px solid #10b981',
                              background: 'var(--color-success-bg)',
                            }
                          : undefined
                    }
                  >
                    {/* Baris 1: Info Produk & Subtotal Harga */}
                    <div className="cart-line-main" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', width: '100%' }}>
                      <div
                        className="cart-line-name cursor-pointer"
                        onClick={() => handleOpenEditLine(line)}
                        title={locale === 'id' ? 'Klik untuk edit diskon atau rincian item' : 'Click to edit item discount or details'}
                        style={{ cursor: 'pointer', flex: '1 1 auto', minWidth: 0, overflowWrap: 'break-word', wordBreak: 'break-word' }}
                      >
                        <strong style={{ display: 'block', fontSize: '13px', lineHeight: '1.35', color: 'var(--text-main)' }}>
                          {isChildAddon && (
                            <span style={{ color: '#c084fc', fontWeight: 700, marginRight: '4px' }}>↳ Add-on:</span>
                          )}
                          {line.product?.name || line.productName || products.find((p) => p.id === line.productId)?.name || 'Produk'}
                        </strong>

                        {line.variantName && (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                            <span
                              style={{
                                fontSize: '10.5px',
                                fontWeight: 700,
                                color: 'var(--brand-ocean)',
                                backgroundColor: 'var(--color-info-bg)',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                border: '1px solid rgba(37, 141, 203, 0.25)',
                              }}
                            >
                              {line.variantName}
                            </span>
                          </div>
                        )}

                        <div className="text-xs text-muted" style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '3px' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                            <span>
                              {formatCurrency(line.unitPrice)} x {line.quantity} {line.product?.baseUom?.code || line.uom?.code || line.uomName || ''}
                            </span>

                            {line.notes && <span className="text-info">{line.notes}</span>}

                            {isRestaurantOutlet && isLockedSent && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  padding: '0 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'var(--color-success-bg)',
                                  color: 'var(--color-success)',
                                  border: '1px solid rgba(16, 185, 129, 0.35)',
                                }}
                              >
                                {locale === 'id' ? 'Dapur' : 'Kitchen'} [R#{line.batchRound || 1}]
                              </span>
                            )}

                            {isRestaurantOutlet && !isLockedSent && (cart?.unsentItemsCount ?? 0) > 0 && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  padding: '0 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'var(--color-warning-bg)',
                                  color: 'var(--color-warning)',
                                  border: '1px solid rgba(245, 158, 11, 0.3)',
                                }}
                              >
                                🆕 {locale === 'id' ? 'Baru' : 'New'} [R#{line.batchRound || 1}]
                              </span>
                            )}

                            {Number(line.packagingFee || 0) > 0 && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  padding: '0 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'var(--color-info-bg)',
                                  color: 'var(--brand-ocean)',
                                }}
                              >
                                +{formatCurrency(Number(line.packagingFee) * line.quantity)}
                              </span>
                            )}
                          </div>

                          {isRestaurantOutlet && line.kitchenNotes && (
                            <div style={{ fontSize: '11px', color: 'var(--color-warning)', fontWeight: 700 }}>
                              Catatan: {line.kitchenNotes}
                            </div>
                          )}

                          {/* Combo Product Components Breakdown */}
                          {(() => {
                            const pObj = line.product || products.find((p) => p.id === line.productId);
                            if (pObj?.type === 'COMBO' && pObj?.comboItems && pObj.comboItems.length > 0) {
                              return (
                                <div style={{ marginTop: '2px', paddingLeft: '6px', borderLeft: '2px solid rgba(59, 130, 246, 0.45)', display: 'flex', flexDirection: 'column', gap: '1px' }}>
                                  {pObj.comboItems.map((ci: any) => (
                                    <span key={ci.id} style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                                      • {ci.quantity * line.quantity}x {ci.componentProduct?.name || 'Item'}
                                    </span>
                                  ))}
                                </div>
                              );
                            }
                            return null;
                          })()}

                          {line.lot?.lotNumber && (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <span
                                className="badge badge-primary"
                                style={{ fontSize: '10px', padding: '1px 5px', fontFamily: 'var(--font-mono)' }}
                              >
                                Lot: {line.lot.lotNumber} {line.lot.expiryDate ? `(Exp: ${new Date(line.lot.expiryDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')})` : ''}
                              </span>
                            </div>
                          )}

                          {hasDisc && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px', marginTop: '1px' }}>
                              {promoDisc > 0 && (
                                <span className="badge badge-success" style={{ fontSize: '10px', padding: '1px 5px' }}>
                                  {line.promoName || line.promoCode || 'Promo'}: -{formatCurrency(promoDisc)}
                                </span>
                              )}
                              {manualDisc > 0 && (
                                <span className="badge badge-warning" style={{ fontSize: '10px', padding: '1px 5px' }}>
                                  Diskon: -{formatCurrency(manualDisc)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Subtotal Harga Item */}
                      <div className="cart-line-subtotal" style={{ textAlign: 'right', flexShrink: 0 }}>
                        {hasDisc && (
                          <div style={{ textDecoration: 'line-through', fontSize: '11px', color: 'var(--text-muted)' }}>
                            {formatCurrency(line.unitPrice * line.quantity)}
                          </div>
                        )}
                        <div style={{ fontWeight: 700, fontSize: '13px', color: hasDisc ? 'var(--color-success)' : 'inherit' }}>
                          {formatCurrency(netSub)}
                        </div>
                      </div>
                    </div>

                    {/* Baris 2: Sub-baris Aksi Terpadu di Bagian Bawah Item */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                        width: '100%',
                        marginTop: '6px',
                        paddingTop: '6px',
                        borderTop: '1px dashed var(--border-subtle)',
                      }}
                    >
                      {/* Sisi Kiri: Aksi Cepat Item Mini */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                        {/* Quick Restaurant Add-on & Kitchen Note */}
                        {isRestaurantOutlet && !isChildAddon && (
                          <button
                            type="button"
                            className="btn btn-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAddonPickerLine(line);
                              setKitchenNoteInput(line.kitchenNotes || '');
                            }}
                            style={{
                              fontSize: '10.5px',
                              padding: '2px 7px',
                              borderRadius: '5px',
                              backgroundColor: 'rgba(168, 85, 247, 0.12)',
                              color: '#c084fc',
                              border: '1px solid rgba(168, 85, 247, 0.3)',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                            title={locale === 'id' ? 'Tambah Add-on / Catatan Dapur' : 'Add Add-on / Kitchen Notes'}
                          >
                            Add-on
                          </button>
                        )}

                        {/* Tombol Cerdas [Bungkus]: Muncul saat Dine-In jika ada lebih dari 1 item atau porsi > 1 */}
                        {isRestaurantOutlet && (cart?.diningType || 'DINE_IN') === 'DINE_IN' && (Boolean(line.isTakeAway) || (cart?.lines?.length || 0) > 1 || line.quantity > 1) && (
                          line.isTakeAway ? (
                            <button
                              type="button"
                              className="btn btn-xs"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleTakeaway(line, false);
                              }}
                              title={locale === 'id' ? 'Klik untuk kembalikan porsi ini menjadi makan di tempat' : 'Click to serve this portion dine-in'}
                              style={{
                                fontSize: '10.5px',
                                padding: '2px 8px',
                                borderRadius: '5px',
                                backgroundColor: 'rgba(234, 88, 12, 0.18)',
                                color: 'var(--color-warning-text)',
                                border: '1px solid #ea580c',
                                fontWeight: 700,
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                              }}
                            >
                              {locale === 'id' ? 'Bungkus ✓' : 'Take-Away ✓'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-xs"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (line.quantity === 1) {
                                  handleToggleTakeaway(line, true);
                                } else {
                                  handleOpenSplitTakeaway(line);
                                }
                              }}
                              title={line.quantity > 1 ? (locale === 'id' ? 'Pecah atau bungkus porsi ini untuk dibawa pulang' : 'Split or take away this portion') : (locale === 'id' ? 'Bungkus porsi ini untuk dibawa pulang' : 'Take away this portion')}
                              style={{
                                fontSize: '10.5px',
                                padding: '2px 8px',
                                borderRadius: '5px',
                                backgroundColor: 'var(--bg-canvas)',
                                color: 'var(--text-main)',
                                border: '1px solid var(--border-subtle)',
                                fontWeight: 600,
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                              }}
                            >
                              {locale === 'id' ? 'Bungkus' : 'Take-Away'}
                            </button>
                          )
                        )}

                        {/* Edit Rincian Item (Diskon Manual, Lot, Catatan) */}
                        <button
                          type="button"
                          className="btn btn-xs btn-secondary"
                          onClick={() => handleOpenEditLine(line)}
                          title={locale === 'id' ? 'Edit rincian, diskon, atau lot item' : 'Edit item details, discount, or lot'}
                          style={{
                            padding: '2px 7px',
                            fontSize: '10.5px',
                            borderRadius: '5px',
                            fontWeight: 600,
                            border: '1px solid var(--border-subtle)',
                            background: 'var(--bg-canvas)',
                          }}
                        >
                          {locale === 'id' ? 'Edit' : 'Edit'}
                        </button>
                      </div>

                      {/* Sisi Kanan: Kontrol Qty Stepper & Tombol Hapus */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                        <div className="qty-stepper" style={{ height: '26px' }}>
                          <button
                            type="button"
                            className="stepper-btn"
                            disabled={isLockedSent}
                            title={isLockedSent ? (locale === 'id' ? 'Item sudah di-order' : 'Item already ordered') : undefined}
                            onClick={() => !isLockedSent && handleUpdateLineQty(line, line.quantity - 1)}
                            style={isLockedSent ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
                          >
                            -
                          </button>
                          <span className="stepper-val" style={{ minWidth: '22px', fontSize: '12px' }}>{line.quantity}</span>
                          <button
                            type="button"
                            className="stepper-btn"
                            disabled={isLockedSent}
                            title={isLockedSent ? (locale === 'id' ? 'Item sudah di-order (klik produk di katalog untuk tambah Round baru)' : 'Item already ordered (click a product in the catalog to add a new Round)') : undefined}
                            onClick={() => !isLockedSent && handleUpdateLineQty(line, line.quantity + 1)}
                            style={isLockedSent ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
                          >
                            +
                          </button>
                        </div>

                        {!isLockedSent && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs text-danger"
                            onClick={() => handleRemoveLine(line.id)}
                            title={locale === 'id' ? 'Hapus baris' : 'Remove item'}
                            style={{
                              padding: '3px 6px',
                              fontSize: '11px',
                              borderRadius: '5px',
                              border: '1px solid rgba(239, 68, 68, 0.2)',
                              background: 'var(--color-danger-bg)',
                            }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Promo Voucher, Stackable Promo Chips & Loyalty Bar */}
          <div className="pos-cart-promos">
            {/* Active Applied Promo Badges */}
            {activePromoChips.length > 0 && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '4px' }}>
                {activePromoChips.map((chip) => (
                  <div
                    key={chip.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 8px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'rgba(34, 197, 94, 0.12)',
                      border: '1px solid rgba(34, 197, 94, 0.3)',
                      color: 'var(--color-success)',
                      fontSize: '11px',
                      fontWeight: 600,
                    }}
                  >
                    <span>{chip.label}</span>
                    {(chip.amount ?? 0) > 0 && <span>(-{formatCurrency(chip.amount ?? 0)})</span>}
                    {chip.onRemove && (
                      <button
                        type="button"
                        onClick={chip.onRemove}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: 'var(--color-danger)',
                          padding: '0 2px',
                          fontSize: '11px',
                          fontWeight: 'bold',
                        }}
                        title={locale === 'id' ? "Hapus promo" : "Remove promo"}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Promo & Voucher: satu baris ringkas */}
            <div className="promo-input-row" style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{
                  height: '34px',
                  padding: '0 10px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px dashed var(--brand-ocean)',
                  background: 'var(--color-info-bg)',
                  color: 'var(--brand-ocean)',
                  fontWeight: 700,
                  fontSize: '12px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  cursor: 'pointer',
                }}
                title={locale === 'id' ? 'Pilih Promo Aktif / Diskon Manual' : 'Apply Promo / Manual Discount'}
                onClick={() => {
                  loadPromotions();
                  setPromoModalOpen(true);
                }}
              >
                🏷 {locale === 'id' ? 'Promo / Diskon' : 'Promo / Discount'}
              </button>
              <input
                type="text"
                placeholder={locale === 'id' ? 'Kode voucher' : 'Voucher code'}
                value={voucherInput}
                onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !cart?.voucherCode && voucherInput.trim() && !applyingVoucher) {
                    e.preventDefault();
                    handleApplyVoucher();
                  }
                }}
                disabled={Boolean(cart?.voucherCode)}
                className="form-control"
                style={{ height: '34px', fontSize: '12px', flex: 1, minWidth: 0, padding: '4px 8px' }}
              />
              {cart?.voucherCode ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  style={{ height: '34px', padding: '0 10px', fontSize: '12px', flexShrink: 0 }}
                  onClick={handleRemoveVoucher}
                >
                  {locale === 'id' ? 'Hapus' : 'Remove'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ height: '34px', padding: '0 12px', fontSize: '12px', fontWeight: 700, flexShrink: 0 }}
                  onClick={() => handleApplyVoucher()}
                  disabled={applyingVoucher || !voucherInput.trim()}
                >
                  {applyingVoucher ? '...' : (locale === 'id' ? 'Terapkan' : 'Apply')}
                </button>
              )}
            </div>

            {/* Loyalty Point Redemption */}
            {cart?.customer && (cart.customer.redeemablePoints || 0) > 0 && (
              <div className="loyalty-point-row" style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <span className="points-label" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  Poin: {cart.customer.redeemablePoints} pts
                </span>
                <input
                  type="number"
                  placeholder={locale === 'id' ? "Jml poin" : "Points qty"}
                  value={pointsInput}
                  onChange={(e) => setPointsInput(e.target.value)}
                  className="form-control"
                  style={{ height: '30px', fontSize: '11px', width: '80px', padding: '2px 6px' }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={handleApplyPoints}
                >
                  Tukar
                </button>
              </div>
            )}
          </div>

          {/* Cart Financial Summary: ringkas bawaan (Grand Total), rincian bisa dibuka */}
          {(() => {
            const deductionKinds = [
              cart?.summary?.lineDiscountTotal,
              cart?.summary?.voucherDiscountTotal || cart?.voucherDiscount,
              cart?.summary?.manualDiscount,
              cart?.summary?.loyaltyDiscount,
            ].filter((v) => Number(v || 0) > 0).length;
            const totalDeduction = Number(cart?.discountTotal || 0);
            return (
              <div className="pos-cart-summary">
                {summaryExpanded && (
                  <>
              <div className="summary-row">
                <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Subtotal Kotor' : 'Gross Subtotal'}</span>
                <span style={{ fontWeight: 600 }}>{formatCurrency(cart?.summary?.subtotalGross || cart?.subtotal || 0)}</span>
              </div>

              {Boolean((cart?.summary?.lineDiscountTotal ?? 0) > 0) && (
                <div className="summary-row text-success">
                  <span>{locale === 'id' ? 'Diskon Item' : 'Item Discount'}</span>
                  <span style={{ fontWeight: 700 }}>-{formatCurrency(cart?.summary?.lineDiscountTotal ?? 0)}</span>
                </div>
              )}

              {/* Potongan level transaksi: summary.voucherDiscountTotal mencakup promo otomatis & voucher,
                  jadi tampilkan per promo dengan label yang benar (bukan selalu "Voucher"). */}
              {(() => {
                const headerTotal = Number(cart?.summary?.voucherDiscountTotal || cart?.voucherDiscount || 0);
                if (!(headerTotal > 0) && !cart?.voucherCode) return null;
                const headers = (cart?.headerDiscounts || []).filter((h) => Number(h.discountAmount) > 0);
                const isVoucherPromo = (h: AppliedHeaderDiscount) =>
                  Boolean(cart?.appliedPromotions?.find((p) => p.id === h.promotionId)?.isVoucher);
                if (headers.length === 0) {
                  return (
                    <div className="summary-row" style={{ color: 'var(--brand-ocean)' }}>
                      <span>
                        {cart?.voucherCode
                          ? `Voucher (${cart.voucherCode})`
                          : (locale === 'id' ? 'Diskon Promo Transaksi' : 'Transaction Promo Discount')}
                      </span>
                      <span style={{ fontWeight: 700 }}>-{formatCurrency(headerTotal)}</span>
                    </div>
                  );
                }
                return headers.map((h) => {
                  const voucher = isVoucherPromo(h);
                  return (
                    <div
                      key={h.promotionId}
                      className="summary-row"
                      style={{ color: voucher ? 'var(--brand-ocean)' : 'var(--color-success)', gap: '8px' }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }} title={h.promotionName}>
                        {voucher
                          ? `Voucher (${cart?.voucherCode || h.promotionCode})`
                          : `Promo: ${h.promotionName}`}
                      </span>
                      <span style={{ fontWeight: 700, flexShrink: 0 }}>-{formatCurrency(Number(h.discountAmount) || 0)}</span>
                    </div>
                  );
                });
              })()}

              {Boolean((cart?.summary?.manualDiscount ?? 0) > 0) && (
                <div className="summary-row" style={{ color: 'var(--color-warning)' }}>
                  <span>{locale === 'id' ? 'Diskon Manual Kasir' : 'Cashier Manual Discount'}</span>
                  <span style={{ fontWeight: 700 }}>-{formatCurrency(cart?.summary?.manualDiscount ?? 0)}</span>
                </div>
              )}

              {Boolean((cart?.summary?.loyaltyDiscount ?? 0) > 0) && (
                <div className="summary-row" style={{ color: 'var(--color-warning)' }}>
                  <span>{locale === 'id' ? 'Diskon Poin Loyalitas' : 'Loyalty Points Discount'}</span>
                  <span style={{ fontWeight: 700 }}>-{formatCurrency(cart?.summary?.loyaltyDiscount ?? 0)}</span>
                </div>
              )}

              {Boolean((cart?.discountTotal ?? 0) > 0) && deductionKinds > 1 && (
                <div className="summary-row" style={{ background: 'var(--color-primary-subtle)', padding: '4px 8px', borderRadius: 'var(--radius-sm)', color: 'var(--color-success)', fontWeight: 700, margin: '4px 0' }}>
                  <span>{locale === 'id' ? "✓ Total Semua Potongan" : "✓ Total All Deductions"}</span>
                  <span>-{formatCurrency(cart?.discountTotal || 0)}</span>
                </div>
              )}

              {isRestaurantOutlet && Boolean((cart?.packagingFeeTotal ?? 0) > 0) && (
                <div className="summary-row" style={{ color: 'var(--brand-ocean)' }}>
                  <span>{locale === 'id' ? "Biaya Kemasan (Takeaway)" : "Packaging Fee (Takeaway)"}</span>
                  <span style={{ fontWeight: 700 }}>+{formatCurrency(cart?.packagingFeeTotal || 0)}</span>
                </div>
              )}

              {isRestaurantOutlet && Boolean((cart?.serviceChargeAmount ?? 0) > 0) && (
                <div className="summary-row" style={{ color: '#a855f7' }}>
                  <span>Service Charge ({cart?.serviceChargeRate || 0}%)</span>
                  <span style={{ fontWeight: 700 }}>+{formatCurrency(cart?.serviceChargeAmount || 0)}</span>
                </div>
              )}

              {Boolean((cart?.taxTotal ?? 0) > 0) && (
                <div className="summary-row">
                  <span>{locale === 'id' ? "Pajak (PPN)" : "Tax (VAT)"}</span>
                  <span>{formatCurrency(cart?.taxTotal || 0)}</span>
                </div>
              )}
                  </>
                )}

                <div className="summary-row-grand-total" style={{ alignItems: 'center', gap: '8px', ...(summaryExpanded ? {} : { borderTop: 'none', marginTop: 0, paddingTop: 0 }) }}>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span style={{ whiteSpace: 'nowrap' }}>Grand Total</span>
                    <button
                      type="button"
                      onClick={toggleSummaryExpanded}
                      aria-expanded={summaryExpanded}
                      title={summaryExpanded ? (locale === 'id' ? 'Sembunyikan rincian' : 'Hide breakdown') : (locale === 'id' ? 'Tampilkan rincian subtotal, potongan, biaya & pajak' : 'Show subtotal, deductions, charges & tax')}
                      style={{
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-subtle)',
                        color: 'var(--text-muted)',
                        borderRadius: '99px',
                        padding: '1px 8px',
                        fontSize: '11px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {locale === 'id' ? 'Rincian' : 'Details'} {summaryExpanded ? '▴' : '▾'}
                    </button>
                  </span>
                    {!summaryExpanded && totalDeduction > 0 && (
                      <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-success)', whiteSpace: 'nowrap' }}>
                        {locale === 'id' ? 'Hemat' : 'Saved'} {formatCurrency(totalDeduction)}
                      </span>
                    )}
                  </span>
                  <span className="grand-total-amount" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {formatCurrency(cart?.grandTotal || 0)}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Restaurant Kitchen Routing & Guest Check Bar (Compact & Sleek) */}
          {isRestaurantOutlet && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1.4fr 1fr',
                gap: '6px',
                padding: '6px 14px 2px 14px',
                background: 'var(--bg-surface)',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              {(() => {
                const isDineInMissingTable = (cart?.diningType || 'DINE_IN') === 'DINE_IN' && !cart?.tableId;
                const unsentCount = (cart?.unsentItemsCount !== undefined && cart?.unsentItemsCount !== null)
                  ? cart.unsentItemsCount
                  : (cart?.lines || []).filter((l: any) => !l.kitchenStatus || l.kitchenStatus === 'UNSENT').reduce((s: number, l: any) => s + (l.quantity || 1), 0);
                const isKitchenDisabled = sendingToKitchen || !cart || !cart.lines || unsentCount === 0 || isDineInMissingTable;

                return (
                  <button
                    type="button"
                    onClick={handleSendToKitchen}
                    disabled={isKitchenDisabled}
                    style={{
                      background: isDineInMissingTable && unsentCount > 0
                        ? 'var(--color-warning-bg)'
                        : unsentCount > 0
                        ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
                        : 'var(--color-success-bg)',
                      color: isDineInMissingTable && unsentCount > 0
                        ? 'var(--color-warning-text)'
                        : unsentCount > 0 ? '#ffffff' : 'var(--color-success)',
                      border: isDineInMissingTable && unsentCount > 0
                        ? '1px dashed #f59e0b'
                        : unsentCount > 0 ? '1px solid #059669' : '1px solid rgba(16, 185, 129, 0.35)',
                      borderRadius: 'var(--radius-md)',
                      padding: '7px 10px',
                      fontWeight: 700,
                      fontSize: '11.5px',
                      cursor: isKitchenDisabled ? 'not-allowed' : 'pointer',
                      opacity: isKitchenDisabled && unsentCount === 0 ? 0.9 : (isKitchenDisabled ? 0.65 : 1),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px',
                      whiteSpace: 'nowrap',
                      transition: 'all 0.15s ease',
                    }}
                    title={isDineInMissingTable ? 'Pilih Nomor Meja terlebih dahulu untuk pesanan Makan di Tempat (Dine-in)!' : unsentCount > 0 ? (locale === 'id' ? 'Kirim pesanan baru (Order) ke stasiun dapur' : 'Send new order to the kitchen station') : (locale === 'id' ? 'Semua pesanan saat ini sudah di-order' : 'All current items have been ordered')}
                  >
                    <span>
                      {sendingToKitchen
                        ? 'Memproses...'
                        : unsentCount > 0
                        ? 'Order'
                        : (locale === 'id' ? "✓ Sudah Order" : "✓ Ordered")}
                    </span>
                    {isDineInMissingTable && unsentCount > 0 ? (
                      <span style={{ fontSize: '10px', background: 'rgba(217, 119, 6, 0.25)', padding: '1px 5px', borderRadius: '4px', fontWeight: 700 }}>{locale === 'id' ? "Pilih Meja" : "Select Table"}</span>
                    ) : unsentCount > 0 ? (
                      <span style={{ fontSize: '10px', background: 'rgba(0, 0, 0, 0.25)', padding: '1px 5px', borderRadius: '99px', fontWeight: 700 }}>+{unsentCount}</span>
                    ) : null}
                  </button>
                );
              })()}

              <button
                type="button"
                onClick={handleOpenGuestCheck}
                disabled={!cart || !cart.lines || cart.lines.length === 0}
                style={{
                  background: 'rgba(168, 85, 247, 0.12)',
                  border: '1px solid rgba(168, 85, 247, 0.35)',
                  color: '#c084fc',
                  borderRadius: 'var(--radius-md)',
                  padding: '7px 10px',
                  fontWeight: 700,
                  fontSize: '11.5px',
                  cursor: (!cart || !cart.lines || cart.lines.length === 0) ? 'not-allowed' : 'pointer',
                  opacity: (!cart || !cart.lines || cart.lines.length === 0) ? 0.5 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease',
                }}
                title={locale === 'id' ? "Cetak Tagihan Sementara (Guest Check Bill) untuk meja" : "Print temporary guest check bill for table"}
              >
                <span>{locale === 'id' ? "Tagihan Sementara" : "Guest Check"}</span>
              </button>
            </div>
          )}

          {/* Cart Bottom Action: Pay & Hold (Compact & Sleek) */}
          <div className="pos-cart-actions" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '6px', padding: '6px 14px 10px 14px', borderTop: isRestaurantOutlet ? 'none' : '1px solid var(--border-subtle)', background: 'var(--bg-surface)' }}>
            <button
              type="button"
              onClick={() => setHoldModalOpen(true)}
              disabled={!cart || !cart.lines || cart.lines.length === 0}
              style={{
                background: 'rgba(234, 179, 8, 0.12)',
                border: '1px solid rgba(234, 179, 8, 0.35)',
                color: 'var(--color-warning)',
                borderRadius: 'var(--radius-md)',
                padding: '8px 10px',
                fontWeight: 700,
                fontSize: '12px',
                cursor: (!cart || !cart.lines || cart.lines.length === 0) ? 'not-allowed' : 'pointer',
                opacity: (!cart || !cart.lines || cart.lines.length === 0) ? 0.5 : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
              title={locale === 'id' ? 'Tahan transaksi saat ini [F8]' : 'Hold current cart [F8]'}
            >
              <span>{locale === 'id' ? 'Tahan [F8]' : 'Hold [F8]'}</span>
            </button>

            {(() => {
              const isDineInMissingTable = Boolean(isRestaurantOutlet && (cart?.diningType || 'DINE_IN') === 'DINE_IN' && !cart?.tableId);
              const isPayDisabled = !cart || !cart.lines || cart.lines.length === 0 || (isRestaurantOutlet && isWaiterOnly);

              return (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={openCheckout}
                  disabled={isPayDisabled}
                  title={
                    isRestaurantOutlet && isWaiterOnly
                      ? (locale === 'id' ? 'Role Waiter hanya dapat mengirim pesanan ke dapur & mencetak Tagihan Sementara. Pembayaran diselesaikan oleh Kasir.' : 'Waiter role can only send orders to the kitchen & print the Guest Check. Payment is completed by the Cashier.')
                      : isDineInMissingTable
                      ? (locale === 'id'
                          ? 'Pilih Nomor Meja terlebih dahulu untuk pesanan Makan di Tempat (Dine-In) sebelum melakukan pembayaran!'
                          : 'Please select a Table Number first for Dine-in orders before proceeding to payment!')
                      : undefined
                  }
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    borderRadius: '12px',
                    fontWeight: 700,
                    fontSize: '13.5px',
                    background: isPayDisabled
                      ? 'var(--bg-canvas)'
                      : isDineInMissingTable
                      ? 'var(--color-warning-bg)'
                      : 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
                    color: isPayDisabled
                      ? 'var(--text-muted)'
                      : isDineInMissingTable
                      ? 'var(--color-warning-text)'
                      : '#ffffff',
                    border: isPayDisabled
                      ? '1px solid var(--border-subtle)'
                      : isDineInMissingTable
                      ? '1px dashed #f59e0b'
                      : '1px solid #0284c7',
                    cursor: isPayDisabled ? 'not-allowed' : 'pointer',
                    opacity: isPayDisabled ? 0.5 : 1,
                    boxShadow: isPayDisabled || isDineInMissingTable
                      ? 'none'
                      : '0 4px 14px rgba(14, 165, 233, 0.38)',
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  }}
                >
                  <span style={{ fontSize: '12.5px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {isRestaurantOutlet && isWaiterOnly ? (
                      (locale === 'id' ? 'Kasir Only' : 'Cashier Only')
                    ) : isDineInMissingTable ? (
                      <>
                        <span>{locale === 'id' ? 'Pilih Meja [F4]' : 'Select Table [F4]'}</span>
                      </>
                    ) : (
                      'Bayar [F4]'
                    )}
                  </span>
                  <span style={{ fontSize: '13.5px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                    {formatCurrency(cart?.grandTotal || 0)} →
                  </span>
                </button>
              );
            })()}
          </div>
        </section>
      </div>
    ) : (
      /* Empty / Hero State when No Session is Open */
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '32px 20px',
          background: 'var(--bg-canvas)',
          minHeight: 'calc(100vh - 70px)',
        }}
      >
        {otherOutletActiveSession ? (
          <div
            className="card"
            style={{
              maxWidth: '620px',
              width: '100%',
              padding: '36px 32px',
              textAlign: 'center',
              background: 'var(--bg-surface)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              boxShadow: '0 12px 36px rgba(0, 0, 0, 0.25)',
              borderRadius: 'var(--radius-xl, 16px)',
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                margin: '0 auto 16px',
                borderRadius: '50%',
                background: 'var(--color-danger-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '32px',
              }}
            >
              ⚠️
            </div>
            <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '8px' }}>
              {locale === 'id' ? "Shift Aktif Berjalan di Outlet Lain" : "Active Shift Running at Another Outlet"}
            </h2>
            <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: '24px' }}>
              Akun kasir Anda saat ini sedang memiliki sesi kasir aktif di <strong>{otherOutletActiveSession.outlet?.name || 'Outlet Lain'}</strong>. Satu akun kasir tidak dapat membuka dua shift bersamaan di outlet berbeda.
            </p>

            <div
              style={{
                background: 'var(--bg-canvas)',
                padding: '16px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-subtle)',
                textAlign: 'left',
                marginBottom: '28px',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>{locale === 'id' ? "Nomor Sesi" : "Session Number"}</div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--brand-ocean)' }}>#{otherOutletActiveSession.sessionNumber}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>{locale === 'id' ? "Outlet Aktif" : "Active Outlet"}</div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>{otherOutletActiveSession.outlet?.name}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Mesin Register</div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>{otherOutletActiveSession.register?.name || '-'}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>{locale === 'id' ? "Gudang Stok" : "Stock Warehouse"}</div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>{otherOutletActiveSession.warehouse?.name || '-'}</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
              {otherOutletActiveSession.outlet && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '10px 22px', fontWeight: 700, fontSize: '14px' }}
                  onClick={() => {
                    if (otherOutletActiveSession.outlet) {
                      setActiveOutlet(otherOutletActiveSession.outlet as any);
                    }
                  }}
                >
                  Pindah ke {otherOutletActiveSession.outlet.name}
                </button>
              )}
              <button
                type="button"
                className="btn btn-danger"
                style={{ padding: '10px 22px', fontWeight: 700, fontSize: '14px' }}
                onClick={() => handleOpenCloseShiftModal(otherOutletActiveSession)}
              >
                {locale === 'id' ? "Tutup Shift di Cabang Lama" : "Close Shift at Previous Outlet"}
              </button>
            </div>
          </div>
        ) : (
          <div
            className="card"
            style={{
              maxWidth: '560px',
              width: '100%',
              padding: '44px 32px',
              textAlign: 'center',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              boxShadow: '0 12px 36px rgba(0, 0, 0, 0.25)',
              borderRadius: 'var(--radius-xl, 16px)',
            }}
          >
            <div
              style={{
                width: '72px',
                height: '72px',
                margin: '0 auto 20px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.2), rgba(245, 158, 11, 0.05))',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '36px',
              }}
            >
              ⚡
            </div>

            <h2 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '8px' }}>
              {locale === 'id' ? "Sesi Kasir Belum Dibuka" : "Cashier Session Not Open"}
            </h2>

            <p style={{ fontSize: '14px', color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: '20px' }}>
              {locale === 'id' ? "Silakan buka sesi kasir (shift) terlebih dahulu untuk memuat menu produk, memindai barcode, dan memproses transaksi di outlet:" : "Please open a cashier session (shift) first to load the product menu, scan barcodes, and process transactions at outlet:"}
            </p>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                background: 'var(--bg-canvas)',
                padding: '8px 16px',
                borderRadius: '30px',
                border: '1px solid var(--border-subtle)',
                marginBottom: '28px',
              }}
            >
              <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-main)' }}>
                {activeOutlet?.name || (locale === 'id' ? 'Outlet Aktif' : 'Active Outlet')}
              </span>
              <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>({activeOutlet?.code || '-'})</span>
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-warning"
                style={{
                  padding: '12px 28px',
                  fontWeight: 700,
                  fontSize: '15px',
                  boxShadow: '0 4px 14px rgba(245, 158, 11, 0.35)',
                }}
                onClick={() => setOpenSessionModal(true)}
              >
                {locale === 'id' ? "Buka Sesi Kasir Sekarang" : "Open Cashier Session Now"}
              </button>
              <Link
                href="/pos/sessions"
                className="btn btn-secondary"
                style={{ padding: '12px 20px', fontWeight: 600, fontSize: '14px' }}
              >
                Riwayat Shift (Rekap)
              </Link>
            </div>
          </div>
        )}
      </div>
    )}

      {/* MODALS */}

      {/* Modal: Checkout & Multi-Tender Payment */}
      <ModalPortal isOpen={checkoutModalOpen} onClose={() => setCheckoutModalOpen(false)}>
        <div className="modal-card modal-card-lg" style={{ maxWidth: '860px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ fontSize: '24px', background: 'var(--color-info-bg)', padding: '6px 12px', borderRadius: '10px' }}>💳</div>
              <div>
                <h3 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>{locale === 'id' ? "Selesaikan Pembayaran Transaksi" : "Complete Transaction Payment"}</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{locale === 'id' ? "Pilih metode pembayaran dan masukkan nominal uang yang diterima" : "Choose a payment method and enter the amount received"}</p>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCheckoutModalOpen(false)}>✕</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '20px' }}>
            {/* Left Pane: Payment Mode & Selection */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-canvas)', padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>{locale === 'id' ? "Skema Pembayaran:" : "Payment Scheme:"}</span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    className={`btn btn-xs ${!isSplitMode ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      setIsSplitMode(false);
                      setSplitPayments([]);
                    }}
                    style={{ fontWeight: 700 }}
                  >
                    Tunggal (Single)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs ${isSplitMode ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setIsSplitMode(true)}
                    style={{ fontWeight: 700 }}
                  >
                    Gabungan (Split Bill)
                  </button>
                </div>
              </div>

              {!isSplitMode ? (
                <>
                  <div>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '12px', marginBottom: '8px', display: 'block' }}>
                      {locale === 'id' ? "Metode Pembayaran *" : "Payment Method *"}
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '10px' }}>
                      {paymentMethods.map((pm) => {
                        const isSelected = selectedPaymentMethod === pm.id;
                        return (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setSelectedPaymentMethod(pm.id)}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              padding: '12px 8px',
                              borderRadius: '10px',
                              border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                              background: isSelected ? 'var(--color-info-bg)' : 'var(--bg-canvas)',
                              color: isSelected ? 'var(--brand-ocean)' : 'var(--text-main)',
                              fontWeight: isSelected ? 800 : 600,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <span style={{ fontSize: '20px' }}>
                              {pm.type === 'CASH' ? '💵' :
                               pm.type === 'QRIS' ? '📱' :
                               pm.type === 'EDC_DEBIT' ? '💳' :
                               pm.type === 'EDC_CREDIT' ? '💎' :
                               pm.type === 'BANK_TRANSFER' ? '🏦' : '🪙'}
                            </span>
                            <span style={{ fontSize: '12px', textAlign: 'center' }}>{pm.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px', display: 'block' }}>
                      {locale === 'id' ? "Nominal Diterima (Rp) *" : "Amount Received (Rp) *"}
                    </label>
                    <input
                      type="number"
                      className="form-control"
                      style={{ height: '48px', fontSize: '22px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}
                      value={amountPaidInput === '0' ? '' : amountPaidInput}
                      onChange={(e) => setAmountPaidInput(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      placeholder="0"
                      min={0}
                      autoFocus
                    />
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        style={{ fontWeight: 700, borderColor: 'var(--brand-ocean)' }}
                        onClick={() => setAmountPaidInput(String(totalDue))}
                      >
                        Uang Pas ({formatCurrency(totalDue)})
                      </button>
                      {[50000, 100000, 200000, 500000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() => setAmountPaidInput(String(amt))}
                        >
                          {formatCurrency(amt)}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ background: 'var(--bg-canvas)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                    <h4 style={{ fontWeight: 700, fontSize: '12px', color: 'var(--text-muted)', margin: '0 0 8px' }}>{locale === 'id' ? "Rincian Pembayaran Masuk:" : "Incoming Payment Details:"}</h4>
                    {splitPayments.length === 0 ? (
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>{locale === 'id' ? "Belum ada entri alokasi bayar." : "No payment allocation entries yet."}</p>
                    ) : (
                      splitPayments.map((sp, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px border-subtle' }}>
                          <span style={{ fontSize: '13px' }}>{paymentMethods.find((pm) => pm.id === sp.paymentMethodId)?.name || 'Metode'}</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <strong style={{ fontSize: '14px', color: 'var(--brand-ocean)' }}>{formatCurrency(sp.amount)}</strong>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs text-danger"
                              onClick={() => setSplitPayments(splitPayments.filter((_, i) => i !== idx))}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div style={{ padding: '12px', border: '1px solid var(--border-subtle)', borderRadius: '8px', background: 'var(--bg-surface)' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Metode</label>
                        <select
                          className="form-select text-xs"
                          value={selectedPaymentMethod}
                          onChange={(e) => setSelectedPaymentMethod(e.target.value)}
                          style={{ height: '36px' }}
                        >
                          {paymentMethods.map((pm) => (
                            <option key={pm.id} value={pm.id}>{pm.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Nominal (Rp)</label>
                        <input
                          type="number"
                          className="form-input text-xs"
                          value={splitAmountInput === '0' ? '' : splitAmountInput}
                          onChange={(e) => setSplitAmountInput(e.target.value)}
                          onFocus={(e) => e.target.select()}
                          placeholder={`Sisa: ${remainingDue}`}
                          style={{ height: '36px' }}
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ width: '100%', fontWeight: 700 }}
                      disabled={!splitAmountInput || parseFloat(splitAmountInput) <= 0}
                      onClick={() => {
                        const amt = parseFloat(splitAmountInput) || 0;
                        if (amt > 0) {
                          setSplitPayments([
                            ...splitPayments,
                            { paymentMethodId: selectedPaymentMethod, amount: amt, referenceNumber: splitRefInput },
                          ]);
                          setSplitAmountInput('');
                          setSplitRefInput('');
                        }
                      }}
                    >
                      {locale === 'id' ? "+ Tambah Alokasi Bayar" : "+ Add Payment Allocation"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right Pane: Total Due & Change Summary */}
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '16px', background: 'var(--bg-canvas)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-subtle)' }}>
              <div>
                <div style={{ textAlign: 'center', padding: '16px', background: 'var(--bg-surface)', borderRadius: '10px', border: '1px solid var(--border-subtle)', marginBottom: '14px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
                    {isSplitMode ? (locale === 'id' ? 'Sisa Tagihan (Due)' : 'Remaining Due') : 'Kembalian (Change)'}
                  </span>
                  <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '4px', color: changeDue >= 0 ? 'var(--color-success)' : 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                    {isSplitMode ? formatCurrency(remainingDue) : formatCurrency(changeDue)}
                  </div>
                  {isSplitMode && changeDue > 0 && (
                    <div style={{ fontSize: '12px', color: 'var(--color-success)', marginTop: '4px', fontWeight: 700 }}>
                      Uang Kembalian: {formatCurrency(changeDue)}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Jumlah Line Item:" : "Line Items:"}</span>
                    <strong>{cart?.lines?.length || 0} item</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Pelanggan:' : 'Customer:'}</span>
                    <strong>{cart?.customer?.name || 'Walk-in Customer'}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border-subtle)', paddingTop: '8px', marginTop: '4px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Total Tagihan Nota:" : "Bill Total:"}</span>
                    <strong>{formatCurrency(totalDue)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 700 }}>
                    <span>{locale === 'id' ? 'Total Uang Diterima:' : 'Total Cash Tendered:'}</span>
                    <span style={{ color: 'var(--brand-ocean)' }}>{formatCurrency(totalPaidNum)}</span>
                  </div>
                </div>
              </div>

              {Boolean(isRestaurantOutlet && (cart?.diningType || 'DINE_IN') === 'DINE_IN' && !cart?.tableId) && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    background: 'var(--color-warning-bg)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    color: 'var(--color-warning-text)',
                    fontSize: '12px',
                    fontWeight: 600,
                    marginBottom: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <span>
                    {locale === 'id'
                      ? 'Nomor Meja belum dipilih untuk pesanan Makan di Tempat (Dine-In). Pembayaran tidak dapat diproses sebelum meja dipilih.'
                      : 'Table has not been selected for Dine-In order. Payment cannot proceed until a table is selected.'}
                  </span>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary"
                onClick={handleProcessCheckout}
                disabled={
                  processingCheckout ||
                  totalPaidNum < totalDue ||
                  Boolean(isRestaurantOutlet && (cart?.diningType || 'DINE_IN') === 'DINE_IN' && !cart?.tableId)
                }
                style={{ height: '52px', fontSize: '16px', fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase' }}
              >
                {processingCheckout ? (locale === 'id' ? 'Memproses Transaksi...' : 'Processing Transaction...') : '✓ SELESAIKAN PEMBAYARAN'}
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* Modal: Edit Cart Line Item */}
      <ModalPortal isOpen={Boolean(editingLine)} onClose={() => setEditingLine(null)}>
        {editingLine && (() => {
          const discVal = parseFloat(editLineDiscount) || 0;
          const unitPriceToDisplay = editingLine.unitPrice || 0;
          const grossSub = unitPriceToDisplay * editLineQty;
          const computedDiscount = editLineDiscountType === 'PERCENTAGE'
            ? (grossSub * discVal) / 100
            : discVal;
          const netSub = Math.max(0, grossSub - computedDiscount);
          const baseUomLabel = editingLine.product?.baseUom?.name || editingLine.product?.baseUom?.code || editingLine.uom?.name || editingLine.uom?.code || 'Satuan Utama';
          const baseUomCode = editingLine.product?.baseUom?.code || editingLine.uom?.code || 'Pcs';

          const prodForEdit = editingLine.product;
          const availableUomsForEdit: Array<{ id: string; code: string; name: string; ratio: number; isBase: boolean }> = (() => {
            const list: Array<{ id: string; code: string; name: string; ratio: number; isBase: boolean }> = [];
            if (!prodForEdit) return list;
            const bId = prodForEdit.baseUom?.id || prodForEdit.baseUomId || '';
            const bCode = prodForEdit.baseUom?.code || prodForEdit.baseUom?.name || 'Unit';
            const bName = prodForEdit.baseUom?.name || bCode;
            if (bId) list.push({ id: bId, code: bCode, name: bName, ratio: 1, isBase: true });
            for (const c of (prodForEdit.uomConversions || [])) {
              const fromId = c.fromUom?.id || c.fromUomId;
              const fromCode = c.fromUom?.code || c.fromUom?.name || 'Unit';
              const fromName = c.fromUom?.name || fromCode;
              const ratio = Number(c.conversionRatio) || 1;
              if (fromId && fromId !== bId && !list.some((u) => u.id === fromId)) {
                list.push({ id: fromId, code: fromCode, name: fromName, ratio, isBase: false });
              }
            }
            return list;
          })();
          const activeUomObj = availableUomsForEdit.find((u) => u.id === editLineUomId) || availableUomsForEdit[0];
          const activeRatio = activeUomObj?.ratio || 1;
          const isNonBaseSelected = Boolean(activeUomObj && !activeUomObj.isBase && activeRatio !== 1);

          return (
            <div className="modal-card modal-card-md" style={{ maxWidth: '540px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ fontSize: '22px', background: 'var(--color-info-bg)', padding: '6px 10px', borderRadius: '8px' }}>📝</div>
                  <div>
                    <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>{locale === 'id' ? 'Edit Rincian Item Keranjang' : 'Edit Cart Item Details'}</h3>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>Ubah kuantitas, diskon item, dan catatan khusus ({baseUomLabel})</p>
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingLine(null)}>✕</button>
              </div>

              <form onSubmit={handleSaveEditLine} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Product Overview Card */}
                <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h4 style={{ margin: '0 0 4px', fontWeight: 700, fontSize: '15px', color: 'var(--text-main)' }}>
                      {editingLine.product?.name || editingLine.productName || 'Produk'}
                    </h4>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', gap: '12px' }}>
                      <span>SKU: <strong style={{ fontFamily: 'var(--font-mono)' }}>{editingLine.product?.sku || editingLine.sku || '-'}</strong></span>
                      <span>{locale === 'id' ? "Satuan:" : "Unit:"} <strong className="text-info">{baseUomLabel}</strong></span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Harga Satuan" : "Unit Price"}</div>
                    <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                      {formatCurrency(unitPriceToDisplay)} <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>/{baseUomCode}</span>
                    </div>
                  </div>
                </div>

                {/* Lot & Expiry Selection Panel */}
                {(loadingLots || availableLots.length > 0 || editingLine.lotId || editingLine.lot) && (
                  <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <div>
                        <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>{locale === 'id' ? "Alokasi Lot & Tanggal Expired" : "Lot & Expiry Allocation"}</span>
                          <span className="badge badge-primary" style={{ fontSize: '10px' }}>Multi-Lot Support</span>
                        </label>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                          {locale === 'id' ? "Sesuaikan kuantitas per lot sesuai fisik barang yang diserahkan pelanggan" : "Adjust quantity per lot to match the physical goods handed to the customer"}
                        </p>
                      </div>
                      {availableLots.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ fontSize: '11px', padding: '3px 8px', fontWeight: 700 }}
                          onClick={() => {
                            let rem = editLineQty;
                            const newAlloc: Record<string, number> = {};
                            for (const lot of availableLots) {
                              if (rem <= 0) break;
                              const avail = lot.qtyAvailable ?? lot.qtyOnHand ?? rem;
                              const take = Math.min(rem, avail);
                              if (take > 0) {
                                newAlloc[lot.lotId] = take;
                                rem -= take;
                              }
                            }
                            setEditLineLotAllocations(newAlloc);
                          }}
                          title={`Distribusikan otomatis kuantitas saat ini ke lot sesuai kebijakan ${activeLotPolicy} yang aktif`}
                        >
                          Auto-Alokasi {activeLotPolicy}
                        </button>
                      )}
                    </div>

                    {loadingLots ? (
                      <div style={{ padding: '12px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? "Memuat data lot stok gudang..." : "Loading warehouse lot data..."}
                      </div>
                    ) : availableLots.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {availableLots.map((lot: any) => {
                          const lotQty = editLineLotAllocations[lot.lotId] || 0;
                          const expDate = lot.expiryDate ? new Date(lot.expiryDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US') : '-';
                          const isNearExp = lot.expiryDate && (new Date(lot.expiryDate).getTime() - Date.now() < 90 * 86400000);
                          // Raw available from server (already net of reservations including this cart's existing reservation)
                          const serverAvail = lot.qtyAvailable ?? lot.qtyOnHand ?? 0;
                          // Effective "Sisa Toko" = server available
                          //   + what was originally allocated to this lot in the cart (already counted as reserved)
                          //   - what we're now allocating to this lot
                          const initialAlloc = initialCartLotAllocations[lot.lotId] || 0;
                          const effectiveAvail = Math.max(0, serverAvail + initialAlloc - lotQty);
                          const isOverAllocated = lotQty > serverAvail + initialAlloc;

                          return (
                            <div
                              key={lot.lotId}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '10px 12px',
                                borderRadius: '8px',
                                border: `1.5px solid ${isOverAllocated ? 'var(--color-danger)' : lotQty > 0 ? 'var(--brand-ocean)' : 'var(--border-subtle)'}`,
                                background: isOverAllocated ? 'var(--color-danger-bg)' : lotQty > 0 ? 'var(--color-info-bg)' : 'var(--bg-surface)',
                                transition: 'all 0.15s ease',
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1, paddingRight: '8px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <strong style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-main)' }}>
                                    {lot.lotNumber}
                                  </strong>
                                  {isNearExp && <span className="badge badge-warning" style={{ fontSize: '9px', padding: '1px 5px' }}>Dekat Exp</span>}
                                  {isOverAllocated && <span className="badge badge-danger" style={{ fontSize: '9px', padding: '1px 5px' }}>{locale === 'id' ? "Melebihi stok!" : "Exceeds stock!"}</span>}
                                </div>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '2px' }}>
                                  <span>Exp: <strong style={{ color: 'var(--text-main)' }}>{expDate}</strong></span>
                                  <span>•</span>
                                  <span>
                                    Sisa Toko:{' '}
                                    <strong style={{ color: isOverAllocated ? 'var(--color-danger)' : effectiveAvail <= 5 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                                      {effectiveAvail} {baseUomCode}
                                    </strong>
                                    {initialAlloc > 0 && (
                                      <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', marginLeft: '4px' }}>
                                        (stok asal: {serverAvail + initialAlloc})
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  style={{ width: '32px', height: '32px', padding: 0, fontWeight: 700, fontSize: '15px' }}
                                  onClick={() => {
                                    const nextVal = Math.max(0, lotQty - 1);
                                    const updated = { ...editLineLotAllocations, [lot.lotId]: nextVal };
                                    setEditLineLotAllocations(updated);
                                    const sum = (Object.values(updated) as number[]).reduce((a, b) => a + b, 0);
                                    setEditLineQty(sum);
                                  }}
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min={0}
                                  max={serverAvail + initialAlloc}
                                  value={lotQty}
                                  onChange={(e) => {
                                    const nextVal = Math.min(
                                      serverAvail + initialAlloc,
                                      Math.max(0, parseInt(e.target.value) || 0),
                                    );
                                    const updated = { ...editLineLotAllocations, [lot.lotId]: nextVal };
                                    setEditLineLotAllocations(updated);
                                    const sum = (Object.values(updated) as number[]).reduce((a, b) => a + b, 0);
                                    setEditLineQty(sum);
                                  }}
                                  className="form-control form-control-sm"
                                  style={{ width: '52px', height: '32px', textAlign: 'center', fontWeight: 700, fontFamily: 'var(--font-mono)' }}
                                />
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  style={{ width: '32px', height: '32px', padding: 0, fontWeight: 700, fontSize: '15px' }}
                                  disabled={lotQty >= serverAvail + initialAlloc}
                                  onClick={() => {
                                    const maxAlloc = serverAvail + initialAlloc;
                                    const nextVal = Math.min(maxAlloc, lotQty + 1);
                                    const updated = { ...editLineLotAllocations, [lot.lotId]: nextVal };
                                    setEditLineLotAllocations(updated);
                                    const sum = (Object.values(updated) as number[]).reduce((a, b) => a + b, 0);
                                    setEditLineQty(sum);
                                  }}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {/* Summary of allocations */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-canvas)', padding: '8px 12px', borderRadius: '6px', fontSize: '12px' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Total Kuantitas Dialokasikan:</span>
                          <strong style={{ color: 'var(--brand-ocean)', fontSize: '14px', fontFamily: 'var(--font-mono)' }}>
                            {(Object.values(editLineLotAllocations) as number[]).reduce((a, b) => a + b, 0)} {baseUomCode}
                          </strong>
                        </div>
                      </div>


                    ) : (
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? "Produk ini tidak memiliki batch lot khusus di gudang toko ini." : "This product has no specific lot batches in this store warehouse."}
                      </div>
                    )}
                  </div>
                )}


                {/* Quantity Stepper (Base UOM only) */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Kuantitas ({baseUomLabel}) *</span>

                    <span className="badge badge-info" style={{ fontSize: '11px', padding: '2px 6px' }}>Satuan Utama: {baseUomCode}</span>
                  </label>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ width: '42px', height: '42px', fontSize: '18px', fontWeight: 700 }}
                      onClick={() => setEditLineQty(Math.max(1, editLineQty - 1))}
                    >
                      -
                    </button>
                    <div style={{ display: 'flex', alignItems: 'center', flex: 1, position: 'relative' }}>
                      <input
                        type="number"
                        className="form-control"
                        min={1}
                        value={editLineQty}
                        onChange={(e) => setEditLineQty(Math.max(1, parseInt(e.target.value) || 1))}
                        style={{ height: '42px', fontSize: '18px', fontWeight: 700, paddingRight: '75px', width: '100%', fontFamily: 'var(--font-mono)' }}
                      />
                      {availableUomsForEdit.length > 1 ? (
                        <select
                          value={editLineUomId || activeUomObj?.id || ''}
                          onChange={(e) => setEditLineUomId(e.target.value)}
                          className="form-select"
                          style={{
                            position: 'absolute',
                            right: '6px',
                            width: 'auto',
                            fontWeight: 700,
                            fontSize: '12px',
                            padding: '2px 8px',
                            borderRadius: '6px',
                            background: 'var(--color-info-bg)',
                            border: '1px solid var(--border-color)',
                            color: 'var(--brand-ocean)',
                            cursor: 'pointer',
                          }}
                          title={locale === 'id' ? 'Pilih satuan terdaftar untuk produk ini' : 'Select registered unit for this product'}
                        >
                          {availableUomsForEdit.map((u) => (
                            <option key={u.id} value={u.id} style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-main)' }}>
                              {u.code} {u.isBase ? '' : `(x${u.ratio})`}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          style={{
                            position: 'absolute',
                            right: '8px',
                            fontWeight: 700,
                            fontSize: '12px',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: 'var(--bg-canvas)',
                            border: '1px solid var(--border-color)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {baseUomCode}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ width: '42px', height: '42px', fontSize: '18px', fontWeight: 700 }}
                      onClick={() => setEditLineQty(editLineQty + 1)}
                    >
                      +
                    </button>
                  </div>
                  {isNonBaseSelected && (
                    <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--brand-ocean)', fontWeight: 700 }}>
                      = {(editLineQty * activeRatio).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')} {baseUomCode} ({locale === 'id' ? 'Satuan Utama' : 'Base Unit'})
                    </div>
                  )}
                  {/* Quick Qty Buttons */}
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                    {[1, 2, 5, 10, 12, 24].map((q) => (
                      <button
                        key={q}
                        type="button"
                        className={`btn btn-xs ${editLineQty === q ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setEditLineQty(q)}
                        style={{ fontWeight: editLineQty === q ? 700 : 500 }}
                      >
                        {q} {baseUomCode}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Discount Type & Value */}
                <div className="form-group" style={{ margin: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', margin: 0 }}>
                      {locale === 'id' ? "Diskon Item" : "Item Discount"}
                    </label>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        type="button"
                        className={`btn btn-xs ${editLineDiscountType === 'NOMINAL' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => {
                          setEditLineDiscountType('NOMINAL');
                          setEditLineDiscount('0');
                        }}
                        style={{ fontWeight: 700 }}
                      >
                        Nominal (Rp)
                      </button>
                      <button
                        type="button"
                        className={`btn btn-xs ${editLineDiscountType === 'PERCENTAGE' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => {
                          setEditLineDiscountType('PERCENTAGE');
                          setEditLineDiscount('0');
                        }}
                        style={{ fontWeight: 700 }}
                      >
                        Persentase (%)
                      </button>
                    </div>
                  </div>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="number"
                      className="form-control"
                      style={{ height: '40px', fontSize: '15px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}
                      value={editLineDiscount}
                      onChange={(e) => setEditLineDiscount(e.target.value)}
                      placeholder="0"
                      min="0"
                    />
                    <span style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                      {editLineDiscountType === 'PERCENTAGE' ? '%' : 'Rp'}
                    </span>
                  </div>

                  {/* Quick Discount Chips */}
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                    {editLineDiscountType === 'PERCENTAGE' ? (
                      [0, 5, 10, 15, 20, 25, 50].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          className={`btn btn-xs ${parseFloat(editLineDiscount) === pct ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => setEditLineDiscount(String(pct))}
                        >
                          {pct === 0 ? (locale === 'id' ? 'Tanpa Diskon' : 'No Discount') : `${pct}%`}
                        </button>
                      ))
                    ) : (
                      [0, 1000, 2000, 5000, 10000, 20000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          className={`btn btn-xs ${parseFloat(editLineDiscount) === amt ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => setEditLineDiscount(String(amt))}
                        >
                          {amt === 0 ? (locale === 'id' ? 'Tanpa Diskon' : 'No Discount') : `Rp ${amt.toLocaleString('id-ID')}`}
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {/* Item Notes */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px', display: 'block' }}>
                    {locale === 'id' ? "Catatan Khusus Item (Opsional)" : "Item Special Notes (Optional)"}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    style={{ height: '40px', fontSize: '13px' }}
                    value={editLineNotes}
                    onChange={(e) => setEditLineNotes(e.target.value)}
                    placeholder={locale === 'id' ? "Contoh: Tanpa Pedas / Kemasan Box Dus / Warna Biru" : "Example: Not Spicy / Box Packaging / Blue Color"}
                  />
                </div>

                {/* Opsi Penyajian: Makan di Tempat vs Dibungkus (Mode Restoran) */}
                {isRestaurantOutlet && (
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px', display: 'block' }}>
                      {locale === 'id' ? 'Cara Penyajian' : 'Serving Method'}
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <button
                        type="button"
                        className={`btn ${!editLineIsTakeAway ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setEditLineIsTakeAway(false)}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '10px', fontWeight: 700 }}
                      >
                        {locale === 'id' ? 'Makan di Tempat' : 'Dine-In'}
                      </button>
                      <button
                        type="button"
                        className={`btn ${editLineIsTakeAway ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setEditLineIsTakeAway(true)}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '10px', fontWeight: 700 }}
                      >
                        {locale === 'id' ? 'Dibungkus' : 'Take-Away'}
                      </button>
                    </div>
                    {editLineIsTakeAway && (
                      <p style={{ fontSize: '11px', color: 'var(--color-warning-text)', marginTop: '4px', fontWeight: 600 }}>
                        {locale === 'id' ? 'Item ini akan dikenakan biaya kemasan jika dikonfigurasi, dan diproses sebagai pesanan bungkus.' : 'This item will apply packaging fee if configured, and processed as take-away order.'}
                      </p>
                    )}
                  </div>
                )}

                {/* Subtotal Calculation Box */}
                <div style={{ background: 'var(--color-info-bg)', border: '1px solid rgba(56, 189, 248, 0.25)', padding: '12px 16px', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--text-muted)' }}>
                    <span>Subtotal Kotor ({editLineQty} pcs):</span>
                    <span>{formatCurrency(grossSub)}</span>
                  </div>
                  {computedDiscount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--color-success)', fontWeight: 600 }}>
                      <span>{locale === 'id' ? 'Potongan Diskon Item:' : 'Item Discount Deductions:'}</span>
                      <span>-{formatCurrency(computedDiscount)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 700, borderTop: '1px dashed rgba(56, 189, 248, 0.3)', paddingTop: '6px', marginTop: '2px' }}>
                    <span>Subtotal Net Item:</span>
                    <span style={{ color: 'var(--brand-ocean)', fontSize: '16px', fontFamily: 'var(--font-mono)' }}>
                      {formatCurrency(netSub)}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', marginTop: '4px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setEditingLine(null)}>
                    {locale === 'id' ? 'Batal' : 'Cancel'}
                  </button>
                  <button type="submit" className="btn btn-primary" style={{ padding: '8px 20px', fontWeight: 700 }}>
                    {locale === 'id' ? '✓ Simpan Perubahan' : '✓ Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
      </ModalPortal>

      {/* Modal: Pecah Porsi untuk Dibungkus */}
      <ModalPortal isOpen={Boolean(splitTakeawayLine)} onClose={() => setSplitTakeawayLine(null)}>
        {splitTakeawayLine && (
          <div className="modal-card" style={{ maxWidth: '420px', width: '92vw', padding: '20px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                {locale === 'id' ? 'Pecah Porsi Bungkus' : 'Split Portion for Take-Away'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSplitTakeawayLine(null)}
              >
                ✕
              </button>
            </div>

            <div style={{ background: 'var(--bg-canvas)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <strong style={{ display: 'block', fontSize: '14px', color: 'var(--text-main)' }}>
                {splitTakeawayLine.product?.name || splitTakeawayLine.productName || 'Produk'}
              </strong>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {locale === 'id' ? 'Total pesanan saat ini:' : 'Total current quantity:'} <strong>{splitTakeawayLine.quantity} {locale === 'id' ? 'porsi' : 'portions'}</strong>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '8px', display: 'block', textAlign: 'center' }}>
                {locale === 'id' ? 'Berapa porsi yang ingin DIBUNGKUS pulang?' : 'How many portions to TAKE AWAY?'}
              </label>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: '40px', height: '40px', fontSize: '18px', fontWeight: 700 }}
                  onClick={() => setSplitTakeawayQty(Math.max(1, splitTakeawayQty - 1))}
                  disabled={splitTakeawayQty <= 1}
                >
                  -
                </button>
                <span style={{ fontSize: '20px', fontWeight: 700, fontFamily: 'var(--font-mono)', minWidth: '40px', textAlign: 'center' }}>
                  {splitTakeawayQty}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: '40px', height: '40px', fontSize: '18px', fontWeight: 700 }}
                  onClick={() => setSplitTakeawayQty(Math.min(splitTakeawayLine.quantity - 1, splitTakeawayQty + 1))}
                  disabled={splitTakeawayQty >= splitTakeawayLine.quantity - 1}
                >
                  +
                </button>
              </div>
              <div style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', marginTop: '8px' }}>
                {splitTakeawayLine.quantity - splitTakeawayQty} {locale === 'id' ? 'porsi di meja' : 'portions dine-in'} • {splitTakeawayQty} {locale === 'id' ? 'porsi dibungkus' : 'portions take-away'}
              </div>
            </div>

            {/* Opsi Bungkus Seluruh Porsi */}
            <div style={{ marginBottom: '16px', textAlign: 'center' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  const targetLine = splitTakeawayLine;
                  setSplitTakeawayLine(null);
                  await handleToggleTakeaway(targetLine, true);
                }}
                style={{ fontSize: '12px', color: 'var(--brand-ocean)' }}
              >
                {locale === 'id' ? `Bungkus Semua (${splitTakeawayLine.quantity} porsi) tanpa dipecah` : `Take away all (${splitTakeawayLine.quantity} portions)`}
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSplitTakeawayLine(null)}
                disabled={splittingInProgress}
              >
                {locale === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmSplitTakeaway}
                disabled={splittingInProgress}
                style={{ fontWeight: 700 }}
              >
                {splittingInProgress ? (locale === 'id' ? 'Memproses...' : 'Processing...') : (locale === 'id' ? `✓ Pecah ${splitTakeawayQty} Porsi Bungkus` : `✓ Split ${splitTakeawayQty} Portions`)}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Modal: Thermal Receipt Preview (58mm / 80mm format) */}
      <ModalPortal isOpen={receiptModalOpen && !!receiptData} onClose={() => setReceiptModalOpen(false)}>
        {receiptData && (
          <div className="modal-card modal-card-md" style={{ maxWidth: '480px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)' }}>
            <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ fontSize: '20px', background: 'rgba(34, 197, 94, 0.12)', padding: '4px 8px', borderRadius: '6px' }}>🧾</div>
                <h3 style={{ margin: 0, fontWeight: 700, fontSize: '18px' }}>{locale === 'id' ? 'Struk Pembayaran' : 'Payment Receipt'}</h3>
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  type="button"
                  className={`btn btn-xs ${receiptPaperWidth === '58mm' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setReceiptPaperWidth('58mm')}
                >
                  58mm
                </button>
                <button
                  type="button"
                  className={`btn btn-xs ${receiptPaperWidth === '80mm' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setReceiptPaperWidth('80mm')}
                >
                  80mm
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptModalOpen(false)}>✕</button>
              </div>
            </div>

            <div style={{ background: 'var(--bg-card-subtle)', padding: '16px', borderRadius: '8px', display: 'flex', justifyContent: 'center' }}>
              <div
                className={`printable-thermal thermal-receipt-paper receipt-width-${receiptPaperWidth}`}
                id="thermal-receipt"
                style={{
                  width: receiptPaperWidth === '58mm' ? '260px' : '340px',
                  padding: '16px',
                  background: '#ffffff', /* printable */
                  color: '#000000',
                  fontFamily: 'Courier New, monospace',
                  fontSize: receiptPaperWidth === '58mm' ? '11px' : '13px',
                  border: '1px dashed #cbd5e1',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                  borderRadius: '4px',
                }}
              >
                {receiptData.isReprint && (
                  <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '11px', border: '1px solid #000', padding: '2px', marginBottom: '8px' }}>
                    *** {receiptData.reprintCount ? `COPY ${receiptData.reprintCount} - ` : ''}{locale === 'id' ? 'SALINAN STRUK' : 'REPRINT'} ***
                  </div>
                )}
                <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                  {activeOutlet?.logoUrl && (
                    <div style={{ marginBottom: '6px' }}>
                      <img
                        src={activeOutlet.logoUrl}
                        alt="Logo Outlet"
                        style={{
                          maxHeight: '48px',
                          maxWidth: '120px',
                          objectFit: 'contain',
                          filter: 'grayscale(100%) contrast(150%)',
                          margin: '0 auto',
                          display: 'block',
                        }}
                      />
                    </div>
                  )}
                  <h4 style={{ margin: '0 0 3px', fontWeight: 700, fontSize: '14px' }}>{receiptData.outletName}</h4>
                  {activeOutlet?.address && (
                    <p style={{ margin: '0 0 2px', fontSize: '10px', color: 'var(--text-muted)', lineHeight: 1.3 }}>{activeOutlet.address}</p>
                  )}
                  {(activeOutlet?.phone || activeOutlet?.email) && (
                    <p style={{ margin: '0 0 4px', fontSize: '9.5px', color: 'var(--text-muted)' }}>
                      {activeOutlet?.phone && <span>Tel: {activeOutlet.phone}</span>}
                      {activeOutlet?.phone && activeOutlet?.email && <span> • </span>}
                      {activeOutlet?.email && <span>{activeOutlet.email}</span>}
                    </p>
                  )}
                  <p style={{ margin: '4px 0' }}>================================</p>
                </div>

                <div style={{ lineHeight: '1.4', fontSize: '11px' }}>
                  <div>No: {receiptData.orderNumber}</div>
                  <div>{locale === 'id' ? 'Tgl:' : 'Date:'} {receiptData.date}</div>
                  <div>{locale === 'id' ? 'Kasir:' : 'Cashier:'} {receiptData.cashier}</div>
                  {isRestaurantOutlet && receiptData.waiterName && (
                    <div>{locale === 'id' ? 'Pramusaji / Waiter:' : 'Waiter:'} {receiptData.waiterName}</div>
                  )}
                  <div>Reg: {receiptData.register}</div>
                  {isRestaurantOutlet && receiptData.diningType && (
                    <div>{locale === 'id' ? 'Layanan:' : 'Service:'} {receiptData.diningType === 'TAKE_AWAY' ? (locale === 'id' ? 'Take-Away (Bungkus)' : 'Take-Away') : receiptData.diningType === 'DELIVERY' ? 'Delivery' : (locale === 'id' ? 'Dine-In (Makan di Tempat)' : 'Dine-In')}</div>
                  )}
                  {receiptData.channelName && (
                    <div>Channel: {receiptData.channelName}</div>
                  )}
                  {isRestaurantOutlet && receiptData.tableName && <div>{locale === 'id' ? 'Meja:' : 'Table:'} {receiptData.tableName}</div>}
                  <div>{locale === 'id' ? 'Pelanggan:' : 'Customer:'} {receiptData.customer}</div>
                </div>
                {isRestaurantOutlet && receiptData.queueNumber && (
                  <div style={{ textAlign: 'center', margin: '6px 0', padding: '5px', border: '1.5px dashed #000', borderRadius: '4px', background: 'var(--bg-card-subtle)' }}>
                    <div style={{ fontSize: '9.5px', fontWeight: 700, letterSpacing: '0.5px' }}>{locale === 'id' ? 'NOMOR ANTREAN' : 'QUEUE NUMBER'}</div>
                    <div style={{ fontSize: '20px', fontWeight: 700, fontFamily: 'monospace' }}>#{String(receiptData.queueNumber).padStart(3, '0')}</div>
                  </div>
                )}
                <p style={{ margin: '4px 0' }}>--------------------------------</p>

                <div>
                  {receiptData.items.map((item, idx) => (
                    <div key={idx} style={{ marginBottom: '6px' }}>
                      <div style={{ fontWeight: 'bold' }}>{item.name}</div>
                      {item.lotNumber && (
                        <div style={{ fontSize: '0.85em', color: '#555', fontStyle: 'italic' }}>
                          Lot: {item.lotNumber}{item.expiryDate ? ` · Exp: ${item.expiryDate}` : ''}
                        </div>
                      )}
                      {/* Combo package child components (Only for COMBO bundle, never for KIT BoM) */}
                      {item.isCombo && item.comboItems && item.comboItems.length > 0 && (
                        <div style={{ paddingLeft: '8px', fontSize: '0.85em', color: '#555', marginTop: '2px' }}>
                          {item.comboItems.map((ci: any, cIdx: number) => (
                            <div key={cIdx}>↳ Isi Combo: {ci.quantity}x {ci.name}</div>
                          ))}
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2px' }}>
                        <span>
                          {item.qty} {item.uom ? `${item.uom} ` : ''}x {formatCurrency(item.price)}
                          {item.originalPrice && item.originalPrice > item.price && (
                            <span style={{ fontSize: '0.85em', color: 'var(--text-muted)', marginLeft: '4px' }}>
                              <span style={{ textDecoration: 'line-through' }}>{formatCurrency(item.originalPrice)}</span>
                              <span style={{ color: '#16a34a', fontWeight: 700, marginLeft: '3px' }}>[Promo]</span>
                            </span>
                          )}
                        </span>
                        <strong>{formatCurrency(item.total)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
                <p style={{ margin: '4px 0' }}>--------------------------------</p>

                <div style={{ lineHeight: '1.4' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Subtotal:</span>
                    <span>{formatCurrency(receiptData.subtotal)}</span>
                  </div>
                  {receiptData.discount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{locale === 'id' ? 'Diskon:' : 'Discount:'}</span>
                      <span>-{formatCurrency(receiptData.discount)}</span>
                    </div>
                  )}
                  {isRestaurantOutlet && ((receiptData as any).packagingFee || 0) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{locale === 'id' ? 'Biaya Kemasan:' : 'Packaging Fee:'}</span>
                      <span>+{formatCurrency((receiptData as any).packagingFee)}</span>
                    </div>
                  )}
                  {isRestaurantOutlet && ((receiptData as any).serviceCharge || 0) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{locale === 'id' ? 'Biaya Layanan:' : 'Service Charge:'}</span>
                      <span>+{formatCurrency((receiptData as any).serviceCharge)}</span>
                    </div>
                  )}
                  {receiptData.tax > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{locale === 'id' ? 'Pajak (PPN/PB1):' : 'Tax (PPN/PB1):'}</span>
                      <span>+{formatCurrency(receiptData.tax)}</span>
                    </div>
                  )}
                  {((receiptData as any).rounding || 0) !== 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{locale === 'id' ? 'Pembulatan:' : 'Rounding:'}</span>
                      <span>{formatCurrency((receiptData as any).rounding)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '14px', marginTop: '4px' }}>
                    <span>{locale === 'id' ? 'TOTAL AKHIR:' : 'GRAND TOTAL:'}</span>
                    <span>{formatCurrency(receiptData.grandTotal)}</span>
                  </div>
                </div>

                <p style={{ margin: '4px 0' }}>--------------------------------</p>
                <div style={{ lineHeight: '1.4' }}>
                  {receiptData.payments.map((p, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{locale === 'id' ? `Bayar (${p.method}):` : `Paid (${p.method}):`}</span>
                      <span>{formatCurrency(p.amount)}</span>
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
                    <span>{locale === 'id' ? 'Kembalian:' : 'Change Due:'}</span>
                    <span>{formatCurrency(receiptData.change)}</span>
                  </div>
                </div>

                <p style={{ margin: '4px 0' }}>================================</p>
                <div style={{ textAlign: 'center', fontSize: '10px', marginTop: '8px' }}>
                  <p style={{ margin: '0 0 2px' }}>{locale === 'id' ? 'Terima kasih atas kunjungan Anda!' : 'Thank you for your visit!'}</p>
                  <p style={{ margin: 0, fontStyle: 'italic' }}>{locale === 'id' ? 'Barang yang sudah dibeli dapat ditukar sesuai syarat & ketentuan.' : 'Goods sold can be exchanged under terms & conditions.'}</p>
                </div>
              </div>
            </div>

            {/* Customer Rating Wait Info Bar */}
            {ratingCountdown !== null && ratingCountdown > 0 && (
              <div
                style={{
                  marginTop: '14px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  background: 'var(--color-warning-bg)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-warning)', display: 'block' }}>
                    {locale === 'id' ? 'Layar Pelanggan Sedang Menampilkan Form Rating Kepuasan' : 'Customer Display Showing Rating Prompt'}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {(() => {
                      const displayCd = ratingCountdown >= 60
                        ? `${Math.floor(ratingCountdown / 60)}m ${ratingCountdown % 60}s`
                        : `${ratingCountdown} detik`;
                      return locale === 'id'
                        ? `Waktu tunggu otomatis: ${displayCd} tersisa`
                        : `Auto-wait timeout: ${ratingCountdown >= 60 ? `${Math.floor(ratingCountdown / 60)}m ${ratingCountdown % 60}s` : `${ratingCountdown}s`} remaining`;
                    })()}
                  </span>
                </div>
              </div>
            )}

            <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button type="button" className="btn btn-secondary" onClick={handlePrintReceipt}>
                {locale === 'id' ? 'Cetak Struk' : 'Print Receipt'}
              </button>
              {ratingCountdown !== null && ratingCountdown > 0 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ fontWeight: 700, background: 'var(--color-warning)', borderColor: 'var(--color-warning-text)', color: '#000' }}
                  onClick={handleDismissRatingWait}
                >
                  {locale === 'id'
                    ? `Lewati / Transaksi Baru (${ratingCountdown >= 60 ? `${Math.floor(ratingCountdown / 60)}m ${ratingCountdown % 60}s` : `${ratingCountdown}s`})`
                    : `Skip / New Sale (${ratingCountdown >= 60 ? `${Math.floor(ratingCountdown / 60)}m ${ratingCountdown % 60}s` : `${ratingCountdown}s`})`}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setRatingCountdown(null);
                    setReceiptModalOpen(false);
                    syncToCustomerDisplay(null, 'IDLE');
                  }}
                >
                  {locale === 'id' ? 'Transaksi Baru →' : 'New Transaction →'}
                </button>
              )}
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Modal: Hold Cart Note (Standard Template) */}
      <ModalPortal isOpen={holdModalOpen} onClose={() => setHoldModalOpen(false)}>
        <div className="modal-card modal-card-md" style={{ maxWidth: '480px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ fontSize: '22px', background: 'rgba(234, 179, 8, 0.14)', padding: '6px 10px', borderRadius: '8px' }}>📋</div>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                  {locale === 'id' ? 'Tahan Transaksi Keranjang' : 'Hold Current Transaction'}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {locale === 'id' ? 'Simpan nota sementara untuk melayani pelanggan berikutnya' : 'Park this cart temporarily to serve next customer'}
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHoldModalOpen(false)}>✕</button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleHoldCart();
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
          >
            {cart && (
              <div style={{ background: 'var(--bg-canvas)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)', fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Nomor Keranjang:" : "Cart Number:"}</span>
                  <strong style={{ fontFamily: 'var(--font-mono)' }}>#{cart.cartNumber}</strong>
                </div>
                {cart.table && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Meja Restoran:" : "Restaurant Table:"}</span>
                    <strong style={{ color: 'var(--color-success)' }}>Meja {cart.table.name}</strong>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Pelanggan / Tamu:" : "Customer / Guest:"}</span>
                  <strong>{cart.customer?.name || cart.customerName || (locale === 'id' ? 'Tamu Umum' : 'Walk-in Guest')}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border-subtle)', paddingTop: '4px', marginTop: '2px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Total Nilai:" : "Total Value:"}</span>
                  <strong style={{ color: 'var(--brand-ocean)' }}>{formatCurrency(cart.grandTotal || cart.subtotal || 0)}</strong>
                </div>
              </div>
            )}

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px', display: 'block' }}>
                {locale === 'id' ? 'Catatan Transaksi Tertahan (Opsional)' : 'Hold Notes (Optional)'}
              </label>
              <input
                type="text"
                className="form-control"
                placeholder={locale === 'id' ? 'Contoh: Tamu ambil dompet / Meja 5 tambah teman...' : 'E.g. Guest taking wallet / Table 5 waiting friend...'}
                value={holdNote}
                onChange={(e) => setHoldNote(e.target.value)}
                autoFocus
                style={{ height: '40px', fontSize: '13px' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setHoldModalOpen(false)}
              >
                {locale === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ fontWeight: 700, padding: '8px 18px' }}
              >
                {locale === 'id' ? 'Tahan Sekarang' : 'Hold Now'}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Cash In / Out Adjustment (Redesigned) */}
      <ModalPortal isOpen={cashAdjustModalOpen} onClose={() => setCashAdjustModalOpen(false)}>
        <div className="modal-card modal-card-md" style={{ maxWidth: '520px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ fontSize: '22px', background: 'var(--color-info-bg)', padding: '6px 10px', borderRadius: '8px' }}>💵</div>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>{locale === 'id' ? "Mutasi Kas Laci Shift" : "Shift Drawer Cash Movement"}</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{locale === 'id' ? "Pencatatan kas masuk ekstra atau pengeluaran operasional toko" : "Record extra cash in or store operating expenses"}</p>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCashAdjustModalOpen(false)}>✕</button>
          </div>

          <form onSubmit={handleCashAdjustment} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Tipe Mutasi Kas</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  className={`btn ${cashAdjustType === 'IN' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ height: '44px', fontWeight: 700 }}
                  onClick={() => setCashAdjustType('IN')}
                >
                  {locale === 'id' ? "Kas Masuk (Cash IN)" : "Cash In"}
                </button>
                <button
                  type="button"
                  className={`btn ${cashAdjustType === 'OUT' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ height: '44px', fontWeight: 700 }}
                  onClick={() => setCashAdjustType('OUT')}
                >
                  {locale === 'id' ? "Kas Keluar (Cash OUT)" : "Cash Out"}
                </button>
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Nominal Kas (Rp) *</label>
              <input
                type="number"
                className="form-control"
                style={{ height: '44px', fontSize: '16px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}
                value={cashAdjustAmount}
                onChange={(e) => setCashAdjustAmount(e.target.value)}
                placeholder={locale === 'id' ? "Contoh: 100000" : "Example: 100000"}
                required
                min="1000"
              />
              {/* Denomination chips */}
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                {[20000, 50000, 100000, 200000, 500000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => setCashAdjustAmount(String(amt))}
                  >
                    +{formatCurrency(amt)}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>{locale === 'id' ? "Alasan / Keterangan Mutasi *" : "Movement Reason / Notes *"}</label>
              <input
                type="text"
                className="form-control"
                style={{ height: '40px', fontSize: '13px' }}
                value={cashAdjustReason}
                onChange={(e) => setCashAdjustReason(e.target.value)}
                placeholder={locale === 'id' ? "Contoh: Tambah uang kembalian / Beli ATK / Pembayaran parkir" : "Example: Add change money / Buy stationery / Parking payment"}
                required
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>{locale === 'id' ? "PIN Supervisor (jika diwajibkan kebijakan)" : "Supervisor PIN (if required by policy)"}</label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                className="form-control"
                style={{ height: '40px', fontSize: '13px' }}
                value={cashAdjustPin}
                onChange={(e) => setCashAdjustPin(e.target.value)}
                placeholder="••••••"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', marginTop: '6px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setCashAdjustModalOpen(false)}>
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button type="submit" className="btn btn-primary" style={{ fontWeight: 700 }}>
                {locale === 'id' ? "Simpan Mutasi Kas ✓" : "Save Cash Movement ✓"}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Customer Selector (High-Contrast Dark Mode) */}
      <ModalPortal isOpen={customerModalOpen} onClose={() => setCustomerModalOpen(false)}>
        <div className="modal-card modal-card-md" style={{ maxWidth: '640px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ fontSize: '22px', background: 'var(--color-info-bg)', padding: '6px 10px', borderRadius: '8px' }}>👤</div>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>{locale === 'id' ? "Pilih Pelanggan / Member" : "Select Customer / Member"}</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{locale === 'id' ? "Tentukan profil pelanggan untuk akumulasi poin & diskon loyalitas" : "Set the customer profile for loyalty point accrual & discounts"}</p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '4px 10px', fontSize: '14px' }}
              onClick={() => setCustomerModalOpen(false)}
            >
              ✕
            </button>
          </div>

          <div style={{ position: 'relative', marginBottom: '16px' }}>
            <input
              type="text"
              className="form-control"
              style={{ paddingLeft: '38px', height: '42px', fontSize: '13px' }}
              placeholder={locale === 'id' ? 'Cari nama pelanggan, nomor telepon, atau ID...' : 'Search customer name, phone number, or ID...'}
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              autoFocus
            />
          </div>

          <div className="customer-selection-list" style={{ maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div
              style={{
                borderRadius: '8px',
                border: !cart?.customerId ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                background: !cart?.customerId ? 'var(--color-info-bg)' : 'var(--bg-canvas)',
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                }}
                onClick={() => handleAssignCustomer(undefined, customerNameDraft)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ fontSize: '20px', background: 'rgba(255,255,255,0.06)', padding: '8px', borderRadius: '8px' }}>🚶</div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)' }}>
                      {locale === 'id' ? 'Pelanggan Walk-in (Umum)' : 'Walk-in Guest (General)'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? 'Transaksi standar tanpa akun membership' : 'Standard transaction without member account'}
                    </div>
                  </div>
                </div>
                <span className="badge badge-subtle">{locale === 'id' ? 'Umum' : 'Walk-in'}</span>
              </div>

              {/* Free-text Walk-in Name Input */}
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', borderTop: '1px dashed var(--border-subtle)', paddingTop: '10px' }}>
                <input
                  type="text"
                  className="form-control"
                  style={{ height: '36px', fontSize: '12.5px', flex: 1 }}
                  placeholder={locale === 'id' ? 'Nama Tamu / Pemesan (mis. Ibu Citra / Pak Budi / Meja Depan)...' : 'Guest / Customer Name (e.g. Mrs. Citra / Mr. Budi)...'}
                  value={customerNameDraft}
                  onChange={(e) => setCustomerNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAssignCustomer(undefined, customerNameDraft);
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ height: '36px', padding: '0 14px', whiteSpace: 'nowrap' }}
                  onClick={() => handleAssignCustomer(undefined, customerNameDraft)}
                >
                  ✓ {locale === 'id' ? 'Terapkan' : 'Apply'}
                </button>
              </div>
            </div>

            {(Array.isArray(customers) ? customers : [])
              .filter((c) =>
                !customerSearch ||
                c.name?.toLowerCase().includes(customerSearch.toLowerCase()) ||
                (c.phone && c.phone.includes(customerSearch))
              )
              .map((c) => {
                const isBlocked = c.status === 'BLOCKED';
                const tierName = c.memberLevel?.name || 'Member';
                const tierColor = isBlocked
                  ? 'badge-danger'
                  : tierName.toLowerCase().includes('diamond')
                  ? 'badge-info'
                  : tierName.toLowerCase().includes('gold')
                  ? 'badge-warning'
                  : tierName.toLowerCase().includes('platinum')
                  ? 'badge-primary'
                  : 'badge-subtle';
                const isSelected = cart?.customerId === c.id;

                return (
                  <button
                    key={c.id}
                    type="button"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      padding: '12px 16px',
                      borderRadius: '8px',
                      border: isBlocked
                        ? '1px solid var(--color-danger)'
                        : isSelected
                        ? '2px solid var(--brand-ocean)'
                        : '1px solid var(--border-subtle)',
                      background: isBlocked
                        ? 'var(--color-danger-bg)'
                        : isSelected
                        ? 'var(--color-info-bg)'
                        : 'var(--bg-canvas)',
                      color: isBlocked ? 'var(--text-muted)' : 'var(--text-main)',
                      cursor: isBlocked ? 'not-allowed' : 'pointer',
                      textAlign: 'left',
                      transition: 'all 0.15s ease',
                      opacity: isBlocked ? 0.75 : 1,
                    }}
                    onClick={() => {
                      if (isBlocked) {
                        showNotification(
                          'error',
                          `Pelanggan "${c.name}" sedang DIBLOKIR (BLOCKED). Transaksi kasir tidak diizinkan.`,
                        );
                        return;
                      }
                      handleAssignCustomer(c);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div
                        style={{
                          fontSize: '20px',
                          background: isBlocked ? 'var(--color-danger-bg)' : 'rgba(255,255,255,0.06)',
                          padding: '8px',
                          borderRadius: '8px',
                        }}
                      >
                        {isBlocked ? '🚫' : '👤'}
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: '14px',
                              color: isBlocked ? 'var(--color-danger)' : 'var(--text-main)',
                              textDecoration: isBlocked ? 'line-through' : 'none',
                            }}
                          >
                            {c.name}
                          </span>
                          {isBlocked ? (
                            <span
                              className="badge"
                              style={{
                                fontSize: '11px',
                                background: 'var(--color-danger)',
                                color: '#fff',
                                fontWeight: 700,
                              }}
                            >
                              DIBLOKIR / BLOCKED
                            </span>
                          ) : (
                            <span className={`badge ${tierColor}`} style={{ fontSize: '11px' }}>
                              {tierName}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {isBlocked ? (
                            <span style={{ color: 'var(--color-danger)', fontWeight: 600 }}>
                              {locale === 'id' ? "Akun pelanggan ditangguhkan (Kredit macet/masalah). Tidak dapat bertransaksi." : "Customer account suspended (bad credit/issue). Cannot transact."}
                            </span>
                          ) : (
                            <>{c.phone || '-'} • <strong style={{ color: 'var(--color-warning)' }}>{c.redeemablePoints || 0} pts</strong></>
                          )}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      {isBlocked ? (
                        <span
                          style={{
                            fontSize: '11px',
                            color: 'var(--color-danger)',
                            fontWeight: 700,
                            border: '1px solid var(--color-danger)',
                            padding: '3px 8px',
                            borderRadius: '4px',
                            background: 'var(--color-danger-bg)',
                          }}
                        >
                          DIBLOKIR
                        </span>
                      ) : (
                        <span style={{ fontSize: '12px', color: 'var(--brand-ocean)', fontWeight: 600 }}>
                          {locale === 'id' ? "Pilih →" : "Select →"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
          </div>
        </div>
      </ModalPortal>

      {/* Modal: Sales Channel Selector (High-Contrast Dark Mode) */}
      <ModalPortal isOpen={channelModalOpen} onClose={() => setChannelModalOpen(false)}>
        <div className="modal-card modal-card-sm" style={{ maxWidth: '480px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ fontSize: '22px', background: 'rgba(234, 179, 8, 0.12)', padding: '6px 10px', borderRadius: '8px' }}>🏷️</div>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>{locale === 'id' ? "Pilih Channel Penjualan" : "Select Sales Channel"}</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{locale === 'id' ? "Sesuaikan skema harga dan markup per platform/toko" : "Adjust pricing scheme and markup per platform/store"}</p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '4px 10px', fontSize: '14px' }}
              onClick={() => setChannelModalOpen(false)}
            >
              ✕
            </button>
          </div>

          <div className="channel-selection-list" style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto' }}>
            {salesChannels.map((sc) => {
              const isSelected = cart?.salesChannelId === sc.id || (!cart?.salesChannelId && sc.code === 'STORE');
              const icon = sc.name.toLowerCase().includes('shopee') ? '🛒' :
                           sc.name.toLowerCase().includes('tokopedia') ? '📦' :
                           sc.name.toLowerCase().includes('grab') || sc.name.toLowerCase().includes('go') ? '🛵' :
                           sc.name.toLowerCase().includes('whatsapp') ? '💬' : '🏪';

              return (
                <button
                  key={sc.id}
                  type="button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    padding: '12px 16px',
                    borderRadius: '8px',
                    border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                    background: isSelected ? 'var(--color-info-bg)' : 'var(--bg-canvas)',
                    color: 'var(--text-main)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.15s ease',
                  }}
                  onClick={() => handleAssignSalesChannel(sc)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ fontSize: '20px', background: 'rgba(255,255,255,0.06)', padding: '8px', borderRadius: '8px' }}>{icon}</div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)' }}>{sc.name}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        Kode: {sc.code}
                      </div>
                    </div>
                  </div>
                  <div>
                    {(sc.markupPercentage || sc.markupAmount) ? (
                      <span className="badge badge-warning" style={{ fontSize: '11px' }}>
                        {sc.markupPercentage ? `Markup +${sc.markupPercentage}%` : ''}
                        {sc.markupAmount ? ` +${formatCurrency(sc.markupAmount)}` : ''}
                      </span>
                    ) : (
                      <span className="badge badge-subtle" style={{ fontSize: '11px' }}>{locale === 'id' ? "Harga Reguler" : "Regular Price"}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </ModalPortal>

      {/* Modal: Promo Selector & Manual Discount (Multi-Promo / Stackable) */}
      <ModalPortal isOpen={promoModalOpen} onClose={() => setPromoModalOpen(false)}>
        <div className="modal-card modal-card-md" style={{ maxWidth: '680px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ fontSize: '22px', background: 'rgba(234, 179, 8, 0.12)', padding: '6px 10px', borderRadius: '8px' }}>🏷️</div>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>{locale === 'id' ? "Promo & Diskon" : "Promos & Discounts"}</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  <strong style={{ color: 'var(--color-success)' }}>Promo</strong> = otomatis dipotong per item &nbsp;|&nbsp;
                  <strong style={{ color: 'var(--brand-ocean)' }}>Voucher</strong> = kode diskon di total belanja
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '4px 10px', fontSize: '14px' }}
              onClick={() => setPromoModalOpen(false)}
            >
              ✕
            </button>
          </div>

          {/* Promo Tabs */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
            <button
              type="button"
              className={`btn ${promoTab === 'ACTIVE' ? 'btn-primary' : 'btn-ghost'}`}
              style={{ fontSize: '13px' }}
              onClick={() => setPromoTab('ACTIVE')}
            >
              Promo & Voucher Aktif ({activePromotions.length})
            </button>
            <button
              type="button"
              className={`btn ${promoTab === 'MANUAL' ? 'btn-primary' : 'btn-ghost'}`}
              style={{ fontSize: '13px' }}
              onClick={() => setPromoTab('MANUAL')}
            >
              {locale === 'id' ? "Diskon Manual Kasir" : "Cashier Manual Discount"}
            </button>
          </div>

          {promoTab === 'ACTIVE' ? (
            <div style={{ maxHeight: '420px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {activePromotions.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '32px', marginBottom: '8px', opacity: 0.5 }}>🏷️</div>
                  <p style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>{locale === 'id' ? "Tidak ada promo yang memenuhi syarat keranjang saat ini." : "No promos match the current cart."}</p>
                  <p style={{ margin: '6px 0 0', fontSize: '12px' }}>
                    {locale === 'id' ? "Tambahkan produk ke keranjang agar promo otomatis terpilih. Untuk Voucher, masukkan kode pada kolom di bawah daftar produk." : "Add products to the cart so promos are selected automatically. For Vouchers, enter the code in the field below the product list."}
                  </p>
                </div>
              ) : (() => {
                // Separate promos and vouchers for clear display
                const promoItems = activePromotions.filter((p: any) => !p.isVoucher && !p.voucherCode);
                const voucherItems = activePromotions.filter((p: any) => p.isVoucher || p.voucherCode);

                const renderPromoCard = (p: any) => {
                  const isApplied = p.status === 'APPLIED' || p.isApplied;
                  const isOverridden = p.status === 'OVERRIDDEN' || p.isOverridden;
                  const isExcluded = p.status === 'EXCLUDED' || p.isExcluded;
                  const isVoucherItem = p.isVoucher || !!p.voucherCode;
                  const isStackable = p.stackingMode === 'STACKABLE';

                  let borderStyle = '1px solid var(--border-subtle)';
                  let bgStyle = 'var(--bg-canvas)';
                  let accentColor = isVoucherItem ? 'var(--brand-ocean)' : 'var(--color-success)';

                  if (isApplied) {
                    borderStyle = `2px solid ${accentColor}`;
                    bgStyle = isVoucherItem ? 'var(--color-info-bg)' : 'rgba(34, 197, 94, 0.08)';
                  } else if (isOverridden) {
                    borderStyle = '1.5px solid #f59e0b';
                    bgStyle = 'var(--color-warning-bg)';
                  } else if (isExcluded) {
                    borderStyle = '1.5px dashed var(--border-color)';
                    bgStyle = 'rgba(100, 116, 139, 0.05)';
                  }

                  return (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '11px 14px',
                        borderRadius: '8px',
                        border: borderStyle,
                        background: bgStyle,
                        gap: '12px',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          {/* Type badge */}
                          <span style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '20px',
                            background: isVoucherItem ? 'var(--color-info-bg)' : 'rgba(34, 197, 94, 0.15)',
                            color: isVoucherItem ? 'var(--brand-ocean)' : 'var(--color-success)',
                            letterSpacing: '0.04em',
                            textTransform: 'uppercase' as const,
                            border: `1px solid ${isVoucherItem ? 'rgba(56, 189, 248, 0.4)' : 'rgba(34, 197, 94, 0.4)'}`,
                            flexShrink: 0,
                          }}>
                            {isVoucherItem ? 'VOUCHER' : 'PROMO'}
                          </span>
                          <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-main)' }}>{p.name}</span>
                          <span className={`badge ${isStackable ? 'badge-success' : 'badge-warning'}`} style={{ fontSize: '10px' }}>
                            {isStackable ? 'Stackable' : 'Eksklusif'}
                          </span>
                          {isApplied && (
                            <span style={{ fontSize: '10px', fontWeight: 700, padding: '1px 6px', borderRadius: '12px', background: accentColor, color: '#fff' }}>
                              ✓ {isVoucherItem ? (locale === 'id' ? 'Voucher Aktif' : 'Voucher Active') : 'Terpasang Otomatis'}
                            </span>
                          )}
                          {isOverridden && (
                            <span style={{ fontSize: '10px', fontWeight: 700, padding: '1px 6px', borderRadius: '12px', background: 'var(--color-warning)', color: '#fff' }}>
                              Tertimpa Promo Lain
                            </span>
                          )}
                          {isExcluded && (
                            <span style={{ fontSize: '10px', fontWeight: 600, padding: '1px 6px', borderRadius: '12px', background: 'rgba(100,116,139,0.15)', color: 'var(--text-muted)' }}>
                              Dilepas Manual
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                          {p.voucherCode && <span style={{ fontWeight: 700, color: 'var(--brand-ocean)', marginRight: '6px' }}>Kode: {p.voucherCode}</span>}
                          {p.type === 'PERCENTAGE' ? `Diskon ${p.discountValue}%` :
                           p.type === 'FIXED_AMOUNT' ? `Potongan ${formatCurrency(p.discountValue)}` :
                           p.type === 'BUY_X_GET_Y' ? `Beli ${p.buyQty || 1} Gratis ${p.getQty || 1}` : p.type}
                          {p.minSpendAmount ? ` • Min. Belanja: ${formatCurrency(p.minSpendAmount)}` : ''}
                          {!isVoucherItem && <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', marginLeft: '6px', fontSize: '11px' }}>→ potongan di tiap item</span>}
                          {isVoucherItem && <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', marginLeft: '6px', fontSize: '11px' }}>→ potongan di total</span>}
                          {p.calculatedDiscount && p.calculatedDiscount > 0 && (
                            <span style={{ color: 'var(--color-success)', fontWeight: 700, marginLeft: '8px' }}>
                              Hemat: -{formatCurrency(p.calculatedDiscount)}
                            </span>
                          )}
                        </div>

                        {/* Overridden explanation */}
                        {isOverridden && p.overriddenBy && (
                          <div style={{ fontSize: '11px', color: 'var(--color-warning-text)', marginTop: '3px', fontWeight: 500 }}>
                            Tertimpa oleh promo &ldquo;{p.overriddenBy.promotionName}&rdquo;
                            {p.overriddenBy.productName ? ` pada produk ${p.overriddenBy.productName}` : ''}.
                            Klik &ldquo;Gantikan&rdquo; untuk memasang promo ini.
                          </div>
                        )}
                      </div>

                      <div style={{ flexShrink: 0 }}>
                        {isApplied ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            style={{ fontSize: '11px', whiteSpace: 'nowrap' }}
                            onClick={() => {
                              if (isVoucherItem) {
                                handleRemoveVoucher();
                              } else {
                                handleExcludePromotion(p.id);
                              }
                            }}
                          >
                            Lepas ✕
                          </button>
                        ) : isOverridden ? (
                          <button
                            type="button"
                            className="btn btn-warning btn-sm"
                            style={{ fontSize: '11px', whiteSpace: 'nowrap', fontWeight: 700 }}
                            onClick={() => handleApplyPromoOverride(p.id)}
                            title={locale === 'id' ? "Hanguskan promo lama di item ini dan pasang promo ini" : "Drop the old promo on this item and apply this promo"}
                          >
                            Gantikan
                          </button>
                        ) : isExcluded ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ fontSize: '11px', whiteSpace: 'nowrap' }}
                            onClick={() => handleRestorePromotion(p.id)}
                          >
                            Pasang ↺
                          </button>
                        ) : isVoucherItem ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ fontSize: '11px', whiteSpace: 'nowrap' }}
                            onClick={async () => {
                              setPromoModalOpen(false);
                              await handleApplyVoucher(p.voucherCode || '');
                            }}
                          >
                            Terapkan Voucher →
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ fontSize: '11px', whiteSpace: 'nowrap' }}
                            onClick={() => handleApplyPromoOverride(p.id)}
                          >
                            Terapkan →
                          </button>
                        )}
                      </div>
                    </div>
                  );
                };

                return (
                  <>
                    {/* PROMO Section (Auto-applies to line items) */}
                    {promoItems.length > 0 && (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '4px 0 6px' }}>
                          <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-success)', textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>{locale === 'id' ? "Promo Otomatis (Per Item)" : "Automatic Promos (Per Item)"}</span>
                          <div style={{ flex: 1, height: '1px', background: 'rgba(34, 197, 94, 0.25)' }} />
                        </div>
                        {promoItems.map(renderPromoCard)}
                      </>
                    )}

                    {/* VOUCHER Section (Header / Order-level code-based) */}
                    {voucherItems.length > 0 && (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: `${promoItems.length > 0 ? '14px' : '4px'} 0 6px` }}>
                          <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)', textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>{locale === 'id' ? "Voucher (Potongan Total Belanja)" : "Vouchers (Order Total Deduction)"}</span>
                          <div style={{ flex: 1, height: '1px', background: 'rgba(56, 189, 248, 0.25)' }} />
                        </div>
                        {voucherItems.map(renderPromoCard)}
                      </>
                    )}

                    {/* Reset button if any are excluded/forced */}
                    {activePromotions.some((p: any) => p.isExcluded || p.isForced) && (
                      <div style={{ marginTop: '12px', textAlign: 'right', borderTop: '1px solid var(--border-subtle)', paddingTop: '10px' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ fontSize: '12px', color: 'var(--text-muted)' }}
                          onClick={async () => {
                            if (!cart) return;
                            try {
                              const res = await api.post<PosCart>(`/pos/carts/${cart.id}/promotions/reset`, {});
                              setCart(res);
                              syncToCustomerDisplay(res, 'SCANNING');
                              const updatedList = await api.get<any[]>(`/pos/carts/${res.id}/promotions`);
                              setActivePromotions(Array.isArray(updatedList) ? updatedList : []);
                              showNotification('success', 'Semua promo direset ke otomatis');
                            } catch (err: any) {
                              showNotification('error', err.message || (locale === 'id' ? 'Gagal mereset promo' : 'Failed to reset promos'));
                            }
                          }}
                        >
                          {locale === 'id' ? "↺ Reset Semua Promo ke Otomatis" : "↺ Reset All Promos to Automatic"}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          ) : (
            <form onSubmit={handleApplyManualDiscount} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '8px', display: 'block' }}>{locale === 'id' ? "Tipe Diskon Kasir" : "Cashier Discount Type"}</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className={`btn ${manualDiscountType === 'PERCENTAGE' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setManualDiscountType('PERCENTAGE')}
                    style={{ fontWeight: 700, padding: '8px 16px', fontSize: '13px' }}
                  >
                    % Persentase
                  </button>
                  <button
                    type="button"
                    className={`btn ${manualDiscountType === 'NOMINAL' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setManualDiscountType('NOMINAL')}
                    style={{ fontWeight: 700, padding: '8px 16px', fontSize: '13px' }}
                  >
                    Rp Nominal Langsung
                  </button>
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>
                  {manualDiscountType === 'PERCENTAGE' ? (locale === 'id' ? 'Besaran Diskon (%) *' : 'Discount Rate (%) *') : (locale === 'id' ? 'Nominal Diskon (Rp) *' : 'Discount Amount (Rp) *')}
                </label>
                <input
                  type="number"
                  className="form-control"
                  style={{ height: '42px', fontSize: '16px', fontWeight: 700 }}
                  placeholder={manualDiscountType === 'PERCENTAGE' ? (locale === 'id' ? 'Contoh: 10 untuk 10%' : 'Example: 10 for 10%') : 'Contoh: 15000'}
                  value={manualDiscountValue}
                  onChange={(e) => setManualDiscountValue(e.target.value)}
                  min="0"
                  max={manualDiscountType === 'PERCENTAGE' ? '100' : undefined}
                  required
                  autoFocus
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>{locale === 'id' ? "Alasan / Catatan Diskon *" : "Discount Reason / Notes *"}</label>
                <input
                  type="text"
                  className="form-control"
                  style={{ height: '42px', fontSize: '14px' }}
                  placeholder={locale === 'id' ? "Contoh: Diskon Ulang Tahun / Kemasan Penyok / Izin Manajer" : "Example: Birthday Discount / Dented Packaging / Manager Approval"}
                  value={manualDiscountReason}
                  onChange={(e) => setManualDiscountReason(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPromoModalOpen(false)}
                >
                  {locale === 'id' ? "Batal" : "Cancel"}
                </button>
                <button type="submit" className="btn btn-primary" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? "Terapkan Diskon Manual ✓" : "Apply Manual Discount ✓"}
                </button>
              </div>
            </form>
          )}
        </div>
      </ModalPortal>

      {/* Modal: Held Carts List (Redesigned) */}
      <ModalPortal isOpen={heldCartsModalOpen} onClose={() => setHeldCartsModalOpen(false)}>
        <div className="modal-card modal-card-md" style={{ maxWidth: '560px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ fontSize: '22px', background: 'var(--color-info-bg)', padding: '6px 10px', borderRadius: '8px' }}>📋</div>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>Daftar Pesanan Tertahan ({heldCarts.length})</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{locale === 'id' ? "Antrean transaksi yang disimpan sementara untuk dilanjutkan kembali" : "Transaction queue saved temporarily to resume later"}</p>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHeldCartsModalOpen(false)}>✕</button>
          </div>

          <div style={{ maxHeight: '360px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {heldCarts.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)' }}>
                <div style={{ fontSize: '32px', marginBottom: '8px', opacity: 0.5 }}>📋</div>
                <p style={{ margin: 0, fontSize: '14px' }}>{locale === 'id' ? "Tidak ada antrean transaksi tertahan saat ini." : "No held transactions at the moment."}</p>
              </div>
            ) : (
              heldCarts.map((hc) => (
                <div
                  key={hc.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 16px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-canvas)',
                    gap: '12px',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '14px', color: 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
                        #{hc.cartNumber || hc.id.substring(0, 8)}
                      </strong>

                      {/* Nomor Meja Jika Ada */}
                      {hc.table && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '4px',
                            background: 'var(--color-success-bg)',
                            color: 'var(--color-success)',
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                          }}
                        >
                          Meja {hc.table.name}
                        </span>
                      )}

                      {/* Order Type Badge & Queue Number */}
                      {isRestaurantOutlet && hc.diningType && (
                        <span className="badge badge-subtle" style={{ fontSize: '10.5px' }}>
                          {hc.diningType === 'TAKE_AWAY'
                            ? `Take-Away${hc.queueNumber ? ` • #${String(hc.queueNumber).padStart(3, '0')}` : ''}`
                            : hc.diningType === 'DELIVERY'
                            ? `Delivery${hc.queueNumber ? ` • #${String(hc.queueNumber).padStart(3, '0')}` : ''}`
                            : 'Dine-In'}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      <strong>{hc.customerName || hc.customer?.name || (locale === 'id' ? 'Tamu Umum' : 'Walk-in Guest')}</strong>
                      {hc.notes && <span style={{ marginLeft: '6px', fontStyle: 'italic', color: 'var(--color-warning)' }}>&quot;{hc.notes}&quot;</span>}
                    </div>

                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {hc.lines?.length || 0} item • Total: <strong style={{ color: 'var(--brand-ocean)' }}>{formatCurrency(hc.grandTotal || hc.subtotal || 0)}</strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                    onClick={() => handleRestoreCart(hc.id)}
                  >
                    {locale === 'id' ? 'Pulihkan →' : 'Restore →'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </ModalPortal>

      {/* Modal: X-Report Real-Time Breakdown */}
      <ModalPortal isOpen={xReportModalOpen && !!xReportData} onClose={() => setXReportModalOpen(false)}>
        {xReportData && (
          <div className="modal-card modal-card-md" style={{ maxWidth: '600px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ fontSize: '22px', background: 'rgba(34, 197, 94, 0.12)', padding: '6px 10px', borderRadius: '8px' }}>📈</div>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>{locale === 'id' ? "Laporan Shift Berjalan (X-Report)" : "Current Shift Report (X-Report)"}</h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>Ringkasan real-time omzet & arus kas laci shift #{xReportData.session?.sessionNumber || activeSession?.sessionNumber}</p>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setXReportModalOpen(false)}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
              <div className="card" style={{ padding: '12px', background: 'var(--bg-canvas)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>{locale === 'id' ? "Modal Awal (Float)" : "Opening Float"}</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>
                  {formatCurrency(xReportData.session?.openingCashFloat ?? xReportData.cashReconciliation?.openingCashFloat ?? 0)}
                </div>
              </div>
              <div className="card" style={{ padding: '12px', background: 'var(--bg-canvas)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>{locale === 'id' ? "Total Transaksi Lunas" : "Total Paid Transactions"}</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--brand-ocean)', marginTop: '2px' }}>
                  {xReportData.salesSummary?.orderCount ?? 0} Nota ({formatCurrency(xReportData.salesSummary?.totalNetSales ?? 0)})
                </div>
              </div>
              <div className="card" style={{ padding: '12px', background: 'var(--bg-canvas)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>{locale === 'id' ? "Penjualan Tunai (Cash)" : "Cash Sales"}</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--color-success)', marginTop: '2px' }}>
                  {formatCurrency(xReportData.cashReconciliation?.cashSales ?? 0)}
                </div>
              </div>
              <div className="card" style={{ padding: '12px', background: 'var(--bg-canvas)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>{locale === 'id' ? "Penjualan Non-Tunai" : "Non-Cash Sales"}</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>
                  {formatCurrency((xReportData.salesSummary?.totalNetSales || 0) - (xReportData.cashReconciliation?.cashSales || 0))}
                </div>
              </div>
              <div className="card" style={{ padding: '12px', background: 'rgba(234,179,8,0.08)', border: '1px solid rgba(234,179,8,0.3)', gridColumn: '1 / -1' }}>
                <div style={{ fontSize: '11px', color: 'var(--color-warning)', textTransform: 'uppercase', fontWeight: 700 }}>{locale === 'id' ? "Transaksi Tertahan (Hold)" : "Held Transactions"}</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
                  <span style={{ fontSize: '20px', fontWeight: 700, color: 'var(--color-warning)' }}>{heldCartsCount}</span>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{locale === 'id' ? "keranjang ditahan — belum diselesaikan dalam shift ini" : "carts held — not completed in this shift"}</span>
                </div>
              </div>
            </div>

            <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Kas Masuk Ekstra (Cash IN):" : "Extra Cash In:"}</span>
                <strong>+{formatCurrency(xReportData.cashReconciliation?.cashIn || 0)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Kas Keluar Operasional (Cash OUT):" : "Operating Cash Out:"}</span>
                <strong style={{ color: 'var(--color-danger)' }}>-{formatCurrency(xReportData.cashReconciliation?.cashOut || 0)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 700, borderTop: '1px dashed var(--border-subtle)', paddingTop: '8px', marginTop: '4px' }}>
                <span>{locale === 'id' ? "Estimasi Saldo Kas di Laci:" : "Estimated Drawer Cash Balance:"}</span>
                <span style={{ color: 'var(--brand-ocean)', fontSize: '16px' }}>
                  {formatCurrency(
                    (xReportData.session?.openingCashFloat || 0) +
                    (xReportData.cashReconciliation?.cashSales || 0) +
                    (xReportData.cashReconciliation?.cashIn || 0) -
                    (xReportData.cashReconciliation?.cashOut || 0)
                  )}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                {locale === 'id' ? "Cetak X-Report" : "Print X-Report"}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setXReportModalOpen(false)}>
                {locale === 'id' ? "Tutup" : "Close"}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Modal: Close Shift & Z-Report Interactive Popup (Rekap Tutup Shift) */}
      <ModalPortal isOpen={closeShiftModalOpen && !!closeShiftSummary} onClose={() => setCloseShiftModalOpen(false)}>
        {closeShiftSummary && (() => {
          const openingFloat = closeShiftSummary.session?.openingCashFloat ?? closeShiftSummary.cashReconciliation?.openingCashFloat ?? 0;
          const cashSales = closeShiftSummary.cashReconciliation?.cashSales ?? 0;
          const cashIn = closeShiftSummary.cashReconciliation?.cashIn ?? 0;
          const cashOut = closeShiftSummary.cashReconciliation?.cashOut ?? 0;
          const expectedCashClosing = openingFloat + cashSales + cashIn - cashOut;
          const actualCash = parseFloat(actualCashCounted) || 0;
          const discrepancyClosing = actualCash - expectedCashClosing;

          return (
            <div className="modal-card modal-card-md" style={{ maxWidth: '600px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ fontSize: '22px', background: 'var(--color-danger-bg)', padding: '6px 10px', borderRadius: '8px' }}>🔒</div>
                  <div>
                    <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>{locale === 'id' ? "Rekap & Tutup Shift (Z-Report)" : "Recap & Close Shift (Z-Report)"}</h3>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>Rekonsiliasi fisik uang kas di laci dan penutupan shift #{closeShiftSummary.session?.sessionNumber || activeSession?.sessionNumber}</p>
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCloseShiftModalOpen(false)}>✕</button>
              </div>

              <form onSubmit={handleSubmitCloseShift} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {/* Shift Summary Breakdown */}
                <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Modal Kas Awal:" : "Opening Cash:"}</span>
                    <strong>{formatCurrency(openingFloat)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Penjualan Tunai:" : "Cash Sales:"}</span>
                    <strong style={{ color: 'var(--color-success)' }}>+{formatCurrency(cashSales)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Kas Masuk (Cash IN):" : "Cash In:"}</span>
                    <strong>+{formatCurrency(cashIn)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Kas Keluar (Cash OUT):" : "Cash Out:"}</span>
                    <strong style={{ color: 'var(--color-danger)' }}>-{formatCurrency(cashOut)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700, borderTop: '1px dashed var(--border-subtle)', paddingTop: '6px', marginTop: '2px' }}>
                    <span>Saldo Kas Seharusnya (Expected):</span>
                    <span style={{ color: 'var(--brand-ocean)' }}>{formatCurrency(expectedCashClosing)}</span>
                  </div>
                </div>

                {/* Physical Cash Input & Discrepancy Indicator */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>
                    {locale === 'id' ? "Hitungan Uang Fisik Aktual di Laci (Rp) *" : "Actual Physical Cash Count in Drawer (Rp) *"}
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    style={{ height: '44px', fontSize: '18px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}
                    value={actualCashCounted}
                    onChange={(e) => setActualCashCounted(e.target.value)}
                    placeholder="0"
                    required
                    autoFocus
                  />
                </div>

                {/* Live Discrepancy Alert */}
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: `1px solid ${discrepancyClosing === 0 ? 'rgba(34, 197, 94, 0.4)' : discrepancyClosing > 0 ? 'rgba(234, 179, 8, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                    background: `${discrepancyClosing === 0 ? 'rgba(34, 197, 94, 0.08)' : discrepancyClosing > 0 ? 'rgba(234, 179, 8, 0.08)' : 'var(--color-danger-bg)'}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span style={{ fontSize: '13px', fontWeight: 700 }}>
                    {discrepancyClosing === 0 ? '✓ Saldo Kas Sesuai (Balance)' :
                     discrepancyClosing > 0 ? (locale === 'id' ? '▲ Selisih Kas Lebih (Surplus)' : '▲ Cash Over (Surplus)') : (locale === 'id' ? '▼ Selisih Kas Kurang (Shortage)' : '▼ Cash Short (Shortage)')}
                  </span>
                  <span style={{ fontSize: '15px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                    {discrepancyClosing === 0 ? 'Rp 0' : `${discrepancyClosing > 0 ? '+' : ''}${formatCurrency(discrepancyClosing)}`}
                  </span>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>{locale === 'id' ? "Catatan Serah Terima Shift" : "Shift Handover Notes"}</label>
                  <textarea
                    className="form-control"
                    rows={2}
                    value={shiftClosingNotes}
                    onChange={(e) => setShiftClosingNotes(e.target.value)}
                    placeholder={locale === 'id' ? "Catatan kondisi laci, selisih kas, atau serah terima shift..." : "Notes on drawer condition, cash variance, or shift handover..."}
                  />
                </div>

                {/* Supervisor Authorization Section */}
                <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                      Otorisasi Supervisor (PIN)
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? "Wajib jika ada selisih kas, pesanan tertahan, atau kasir terakhir (BR-009)" : "Required if there is a cash variance, held orders, or the last cashier (BR-009)"}
                    </span>
                  </div>

                  {supervisors.length > 0 && (
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                        {locale === 'id' ? "Pilih Supervisor / Otorisator" : "Select Supervisor / Authorizer"}
                      </label>
                      <select
                        className="form-control"
                        style={{ height: '38px', fontSize: '13px' }}
                        value={supervisorUserId}
                        onChange={(e) => setSupervisorUserId(e.target.value)}
                      >
                        <option value="">{locale === 'id' ? "-- Verifikasi Otomatis / Semua Supervisor --" : "-- Automatic Verification / All Supervisors --"}</option>
                        {supervisors.map((sp: any) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.displayName} ({sp.roles?.join(', ') || 'Supervisor'})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                      PIN Supervisor
                    </label>
                    <input
                      type="password"
                      className="form-control"
                      style={{ height: '38px', fontSize: '14px', letterSpacing: '3px' }}
                      value={supervisorPin}
                      onChange={(e) => setSupervisorPin(e.target.value)}
                      placeholder="•••• (Default: 123456)"
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', marginTop: '6px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setCloseShiftModalOpen(false)}>
                    {locale === 'id' ? "Batal" : "Cancel"}
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={closingShiftProgress} style={{ fontWeight: 700 }}>
                    {closingShiftProgress ? 'Menutup Shift...' : 'Tutup Shift & Cetak Z-Report'}
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
      </ModalPortal>

      {/* Modal: Open POS Session (Explicit Shift Opening) */}
      <ModalPortal isOpen={openSessionModal} onClose={() => { if (activeSession) setOpenSessionModal(false); }}>
        <div className="modal-card modal-card-md" style={{ maxWidth: '540px', width: '92vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ fontSize: '24px', background: 'rgba(234, 179, 8, 0.12)', padding: '6px 10px', borderRadius: '8px' }}>⚡</div>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>{locale === 'id' ? "Buka Sesi Kasir Baru (Open Shift)" : "Open New Cashier Session (Open Shift)"}</h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{locale === 'id' ? "Mulai sesi shift kasir dengan menetapkan mesin register & modal kas awal." : "Start a cashier shift by assigning a register & opening cash float."}</p>
              </div>
            </div>
            {activeSession && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenSessionModal(false)}>✕</button>
            )}
          </div>

          {(() => {
            const currentOpenOutlet = (activeOutlet && activeOutlet.id !== 'ALL' ? outletsData.find((o) => o.id === activeOutlet.id) : null) ||
              outletsData.find((o) => o.id === openOutletId) ||
              outletsData[0] ||
              activeOutlet;
            const outletWhs = (currentOpenOutlet?.warehouses && currentOpenOutlet.warehouses.length > 0)
              ? currentOpenOutlet.warehouses
              : (warehouses || []);
            const selectableWarehouses = outletWhs.filter((w: any) => w.isSalesWarehouse);
            const outletRegs = (currentOpenOutlet?.registers && currentOpenOutlet.registers.length > 0)
              ? currentOpenOutlet.registers
              : (registers || []);
            const selectableRegisters = outletRegs.filter((r: any) => r.status === 'ACTIVE' || !r.status);
            const isOutletNonActive = currentOpenOutlet?.status && currentOpenOutlet?.status !== 'ACTIVE';

            const statusNames: Record<string, string> = {
              RENOVATION: locale === 'id' ? 'Renovasi' : 'Renovation',
              TEMPORARILY_CLOSED: locale === 'id' ? 'Tutup Sementara' : 'Temp. Closed',
              COMING_SOON: locale === 'id' ? 'Segera Hadir' : 'Coming Soon',
              INACTIVE: locale === 'id' ? 'Diarsipkan' : 'Archived',
            };

            return (
              <form onSubmit={handleOpenSession} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Automatic Active Outlet Badge (from Header) */}
                <div
                  style={{
                    background: isOutletNonActive ? 'var(--color-danger-bg)' : 'var(--bg-canvas)',
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-md)',
                    border: isOutletNonActive ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
                      {locale === 'id' ? "Outlet Toko Kasir (Sesuai Pilihan Header)" : "Cashier Store Outlet (Per Header Selection)"}
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>
                      {currentOpenOutlet?.name || activeOutlet?.name || (locale === 'id' ? 'Outlet Aktif' : 'Active Outlet')}{' '}
                      <span style={{ fontSize: '12px', color: 'var(--text-subtle)', fontWeight: 500 }}>
                        ({currentOpenOutlet?.code || activeOutlet?.code || '-'})
                      </span>
                    </div>
                  </div>
                  {isOutletNonActive ? (
                    <span className="badge badge-danger" style={{ fontSize: '11px', padding: '4px 10px', fontWeight: 700 }}>
                      {statusNames[currentOpenOutlet.status] || currentOpenOutlet.status}
                    </span>
                  ) : (
                    <span className="badge badge-primary" style={{ fontSize: '11px', padding: '3px 8px' }}>
                      {locale === 'id' ? "Otomatis Header" : "Automatic (Header)"}
                    </span>
                  )}
                </div>

                {isOutletNonActive && (
                  <div
                    style={{
                      background: 'var(--color-danger-bg)',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      color: 'var(--color-danger-text)',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <span>
                      {locale === 'id'
                        ? `Outlet ini sedang berstatus "${statusNames[currentOpenOutlet.status] || currentOpenOutlet.status}". Sesi kasir tidak dapat dibuka.`
                        : `This outlet is currently "${statusNames[currentOpenOutlet.status] || currentOpenOutlet.status}". POS session cannot be opened.`}
                    </span>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>
                      Mesin Register / POS <span style={{ color: 'var(--color-danger)' }}>*</span>
                    </label>
                    <select
                      className="form-select"
                      value={selectedRegisterId}
                      onChange={(e) => setSelectedRegisterId(e.target.value)}
                      required
                      style={{ height: '40px' }}
                      disabled={isOutletNonActive}
                    >
                      <option value="">-- {locale === 'id' ? 'Pilih Register' : 'Select Register'} --</option>
                      {selectableRegisters.map((r: any) => {
                        const occupiedSession = outletActiveSessions.find((s: any) => s.registerId === r.id);
                        const isOccupied = !!occupiedSession;
                        const occupiedName = occupiedSession?.cashier?.displayName || occupiedSession?.cashier?.email || (locale === 'id' ? 'Kasir Lain' : 'Other Cashier');
                        return (
                          <option key={r.id} value={r.id} disabled={isOccupied}>
                            {r.name} ({r.code}) {isOccupied ? `— Sedang Digunakan (${occupiedName})` : `— ${locale === 'id' ? 'Tersedia' : 'Available'}`}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>
                      Gudang Stok POS <span style={{ color: 'var(--color-danger)' }}>*</span>
                    </label>
                    <select
                      className="form-select"
                      value={openWarehouseId}
                      onChange={(e) => setOpenWarehouseId(e.target.value)}
                      required
                      style={{ height: '40px' }}
                      disabled={isOutletNonActive}
                    >
                      <option value="">{locale === 'id' ? "-- Pilih Gudang Stok --" : "-- Select Stock Warehouse --"}</option>
                      {selectableWarehouses.map((w: any) => (
                        <option key={w.id} value={w.id}>
                          {w.name} {w.isSalesWarehouse ? (locale === 'id' ? '✓ (Gudang Sales)' : '✓ (Sales Warehouse)') : ''} {w.isDefault ? '⭐' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>
                    {locale === 'id' ? "Kasir yang Bertugas" : "Cashier on Duty"}
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={user?.displayName || user?.email || (locale === 'id' ? 'Kasir Bertugas' : 'Active Cashier')}
                    disabled
                    style={{ background: 'var(--bg-canvas)', opacity: 0.95, height: '40px', fontWeight: 600 }}
                  />
                </div>

            <div className="form-group" style={{ margin: 0, background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
              <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>
                Modal Kas Awal di Laci / Opening Float (Rp) <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <input
                type="number"
                className="form-input"
                min="0"
                step="1000"
                value={openFloatInput}
                onChange={(e) => setOpenFloatInput(e.target.value)}
                required
                disabled={isOutletNonActive}
                style={{ height: '42px', fontSize: '16px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}
              />
              {/* Quick Denomination Pills */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                {[0, 50000, 100000, 200000, 500000, 1000000].map((amt) => {
                  const isSelected = parseFloat(openFloatInput) === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      disabled={isOutletNonActive}
                      className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                      style={{
                        padding: '5px 12px',
                        fontSize: '12px',
                        fontWeight: isSelected ? 700 : 500,
                        border: isSelected ? '1px solid var(--brand-ocean)' : '1px solid var(--border-color)',
                      }}
                      onClick={() => setOpenFloatInput(String(amt))}
                    >
                      {amt === 0 ? 'Rp 0 (Tanpa Modal)' : `Rp ${amt.toLocaleString('id-ID')}`}
                    </button>
                  );
                })}
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '8px 0 0' }}>
                {locale === 'id' ? "Uang kembalian pecahan yang dimasukkan ke laci kas saat awal shift." : "Change money placed into the cash drawer at shift start."}
              </p>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '6px' }}>
              <Link href="/pos/sessions" className="btn btn-secondary btn-sm">
                {locale === 'id' ? "Lihat Riwayat Sesi" : "View Session History"}
              </Link>
              <div style={{ display: 'flex', gap: '8px' }}>
                {activeSession && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenSessionModal(false)}>
                    {locale === 'id' ? "Batal" : "Cancel"}
                  </button>
                )}
                <button type="submit" className="btn btn-primary" disabled={openingInProgress || isOutletNonActive} style={{ padding: '8px 18px', fontWeight: 700 }}>
                  {openingInProgress ? 'Membuka Sesi...' : isOutletNonActive ? (locale === 'id' ? 'Outlet Tidak Aktif' : 'Outlet Inactive') : 'Buka Sesi & Mulai Transaksi'}
                </button>
              </div>
            </div>
          </form>
            );
          })()}
        </div>
      </ModalPortal>

      {/* Confirmation Modal for Clearing Cart */}
      <ConfirmationModal
        isOpen={clearCartConfirmOpen}
        title={
          cart?.table
            ? (locale === 'id' ? `Kosongkan Keranjang & Lepas Meja ${cart.table.name}?` : `Clear Cart & Release Table ${cart.table.name}?`)
            : (locale === 'id' ? 'Kosongkan Keranjang Belanja?' : 'Clear Shopping Cart?')
        }
        description={
          cart?.table
            ? (locale === 'id'
                ? `Meja ${cart.table.name} akan dilepaskan kembali ke status Tersedia (Available) dan semua produk/informasi pada keranjang akan dibersihkan.`
                : `Table ${cart.table.name} will be released back to Available and all items/details in this cart will be cleared.`)
            : (locale === 'id'
                ? 'Semua produk yang telah dimasukkan ke keranjang kasir saat ini akan dihapus.'
                : 'All items currently in the cashier cart will be cleared.')
        }
        confirmLabel={locale === 'id' ? 'Ya, Kosongkan' : 'Yes, Clear'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="danger"
        isLoading={clearingCart}
        onConfirm={handleConfirmClearCart}
        onClose={() => setClearCartConfirmOpen(false)}
      />

      {/* Confirmation Modal for Switching Warehouse with Active Cart */}
      <ConfirmationModal
        isOpen={Boolean(switchWarehouseTarget)}
        title={locale === 'id' ? 'Ganti Gudang Aktif Kasir?' : 'Switch Active Cashier Warehouse?'}
        description={
          locale === 'id'
            ? 'Mengganti gudang aktif akan mengosongkan keranjang belanja yang sedang berjalan. Lanjutkan alih gudang?'
            : 'Switching active warehouse will reset the current cart. Proceed with switching?'
        }
        confirmLabel={locale === 'id' ? 'Ya, Alihkan & Reset Keranjang' : 'Yes, Switch & Reset'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="warning"
        isLoading={switchingWarehouse}
        onConfirm={() => {
          if (switchWarehouseTarget) {
            executeSwitchWarehouse(switchWarehouseTarget);
          }
        }}
        onClose={() => setSwitchWarehouseTarget(null)}
      />

      {/* Variant Selection Modal */}
      <ModalPortal isOpen={variantModalOpen && !!variantModalProduct} onClose={() => setVariantModalOpen(false)} zIndex={100000}>
        {variantModalProduct && (() => {
          const lines = variantModalProduct.attributeLines || [];
          const variants = variantModalProduct.variants || [];
          const activeVariants = variants.filter((v: any) => v.isActive !== false);

          // Find variant matching current selection among active variants
          const matchedVariant = activeVariants.find((v: any) => {
            return Object.entries(selectedVariantAttributes).every(([attrId, valId]) => {
              return v.combinations?.some((c: any) =>
                (c.attributeValue?.id === valId || c.attributeValueId === valId) &&
                (c.attributeValue?.attributeId === attrId || c.attributeValue?.attribute?.id === attrId)
              );
            });
          });

          // Helper to select an attribute value with intelligent auto-sync of companion attributes
          const handleSelectAttributeValue = (attrId: string, valId: string) => {
            const tentative = { ...selectedVariantAttributes, [attrId]: valId };
            const exactMatch = activeVariants.some((v: any) => {
              return Object.entries(tentative).every(([aId, vId]) => {
                return v.combinations?.some((c: any) =>
                  (c.attributeValue?.id === vId || c.attributeValueId === vId) &&
                  (c.attributeValue?.attributeId === aId || c.attributeValue?.attribute?.id === aId)
                );
              });
            });

            if (exactMatch) {
              setSelectedVariantAttributes(tentative);
              return;
            }

            // Combination is disabled or inactive: do not select
            return;
          };

          const currentWhId = cart?.warehouseId || activeSession?.warehouseId || openWarehouseId || activeWarehouse?.id;

          const getVariantStock = (v: any): number => {
            if (!v) return 0;
            if (currentWhId && Array.isArray(v.stockBalances)) {
              const sb = v.stockBalances.find((b: any) => b.warehouseId === currentWhId);
              if (sb) return Number(sb.qtyAvailable ?? sb.qtyOnHand ?? 0);
            }
            if (v.availableStock !== undefined && v.availableStock !== null) {
              return Number(v.availableStock);
            }
            if (v.quantityOnHand !== undefined && v.quantityOnHand !== null) {
              return Number(v.quantityOnHand);
            }
            if (Array.isArray(v.stockBalances) && v.stockBalances.length > 0) {
              return v.stockBalances.reduce((sum: number, b: any) => sum + Number(b.qtyAvailable ?? b.qtyOnHand ?? 0), 0);
            }
            return 0;
          };

          const matchedVariantStock = matchedVariant ? getVariantStock(matchedVariant) : 0;

          const getOptionStock = (attrId: string, valId: string): number => {
            const candidateVariants = activeVariants.filter((v: any) => {
              const matchesVal = v.combinations?.some((c: any) =>
                (c.attributeValue?.id === valId || c.attributeValueId === valId) &&
                (c.attributeValue?.attributeId === attrId || c.attributeValue?.attribute?.id === attrId)
              );
              if (!matchesVal) return false;

              return Object.entries(selectedVariantAttributes).every(([otherAttrId, otherValId]) => {
                if (otherAttrId === attrId) return true;
                return v.combinations?.some((c: any) =>
                  (c.attributeValue?.id === otherValId || c.attributeValueId === otherValId) &&
                  (c.attributeValue?.attributeId === otherAttrId || c.attributeValue?.attribute?.id === otherAttrId)
                );
              });
            });

            if (candidateVariants.length === 1) {
              return getVariantStock(candidateVariants[0]);
            }
            if (candidateVariants.length > 1) {
              return candidateVariants.reduce((sum: number, v: any) => sum + getVariantStock(v), 0);
            }

            const anyVariants = activeVariants.filter((v: any) =>
              v.combinations?.some((c: any) => (c.attributeValue?.id === valId || c.attributeValueId === valId))
            );
            return anyVariants.reduce((sum: number, v: any) => sum + getVariantStock(v), 0);
          };

          const basePrice = Number(variantModalProduct.price ?? variantModalProduct.baseSellingPrice ?? 0);
          const extraPrice = matchedVariant ? (Number(matchedVariant.priceExtraTotal ?? matchedVariant.priceExtra) || 0) : 0;
          const finalPrice = matchedVariant
            ? (Number(matchedVariant.finalPrice) || (basePrice + extraPrice))
            : basePrice;
          const subtotalVariant = finalPrice * variantQty;

          const handleAddVariantToCart = async () => {
            if (!matchedVariant || !cart) return;
            setAddingVariantInProgress(true);
            try {
              const res = await api.post<PosCart>(`/pos/carts/${cart.id}/items`, {
                productId: variantModalProduct.id,
                variantId: matchedVariant.id,
                quantity: variantQty,
              });
              setCart(res);
              syncToCustomerDisplay(res, 'SCANNING');
              setVariantModalOpen(false);
              showNotification('success', (locale === 'id' ? `${variantModalProduct.name} - ${matchedVariant.name || matchedVariant.sku} (${variantQty}x) ditambahkan` : `${variantModalProduct.name} - ${matchedVariant.name || matchedVariant.sku} (${variantQty}x) added`));
            } catch (err: any) {
              showNotification('error', err.message || (locale === 'id' ? 'Gagal menambahkan varian ke keranjang' : 'Failed to add variant to cart'));
            } finally {
              setAddingVariantInProgress(false);
            }
          };

          return (
            <div
              className="modal-card"
              style={{
                maxWidth: '560px',
                width: '92vw',
                backgroundColor: 'var(--bg-surface)',
                borderRadius: '16px',
                border: '1px solid var(--border-strong)',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
                overflow: 'hidden',
                margin: 'auto',
                display: 'flex',
                flexDirection: 'column',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div
                style={{
                  padding: '16px 20px',
                  backgroundColor: 'var(--bg-subtle)',
                  borderBottom: '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '10px',
                      backgroundColor: 'var(--color-info-bg)',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: '20px',
                      color: 'var(--brand-ocean)',
                      overflow: 'hidden',
                    }}
                  >
                    {variantModalProduct.imageUrl ? (
                      <img src={variantModalProduct.imageUrl} alt={variantModalProduct.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      '🧩'
                    )}
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                        Pilih Varian: {variantModalProduct.name}
                      </h3>
                      {matchedVariant && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '12px',
                            backgroundColor: matchedVariantStock > 0 ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                            color: matchedVariantStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)',
                            border: `1px solid ${matchedVariantStock > 0 ? 'rgba(5, 150, 105, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          {locale === 'id' ? 'Stok' : 'Stock'}: {matchedVariantStock} pcs {matchedVariantStock > 0 ? (locale === 'id' ? 'Tersedia' : 'Available') : (locale === 'id' ? 'Habis' : 'Out of stock')}
                        </span>
                      )}
                    </div>
                    <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                      SKU: {matchedVariant?.sku || variantModalProduct.sku} • {matchedVariant ? `Harga: ${formatCurrency(finalPrice)}` : `Dasar: ${formatCurrency(basePrice)}`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setVariantModalOpen(false)}
                  className="btn btn-ghost btn-sm"
                  style={{ borderRadius: '50%', width: '30px', height: '30px', padding: 0 }}
                >
                  ✕
                </button>
              </div>

              {/* Attributes Selection Body */}
              <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '18px', maxHeight: '60vh', overflowY: 'auto' }}>
                {lines.map((line: any) => {
                  const attr = line.attribute;
                  const attrId = line.attributeId || attr?.id;
                  const currentSelectedValId = selectedVariantAttributes[attrId];
                  const displayType = attr?.displayType || 'BUTTON';
                  const rawValuesList = line.values && line.values.length > 0
                    ? line.values.map((v: any) => ({
                        id: v.attributeValueId || v.id,
                        name: v.attributeValue?.name || v.name,
                        code: v.attributeValue?.code || v.code,
                        colorHex: v.attributeValue?.colorHex || v.colorHex,
                        priceExtra: v.priceExtra || 0,
                      }))
                    : (attr?.values || []);

                  // Determine if this value forms an active combination with the other currently selected attributes.
                  // If no active variant exists for this combination, it is disabled (tidak dapat dipilih).
                  const valuesList = rawValuesList.map((val: any) => {
                    const hasActiveComb = activeVariants.some((v: any) => {
                      const matchesThis = v.combinations?.some((c: any) =>
                        (c.attributeValue?.id === val.id || c.attributeValueId === val.id) &&
                        (c.attributeValue?.attributeId === attrId || c.attributeValue?.attribute?.id === attrId)
                      );
                      if (!matchesThis) return false;

                      // Check against all other currently selected attributes
                      return Object.entries(selectedVariantAttributes).every(([otherAttrId, otherValId]) => {
                        if (otherAttrId === attrId) return true;
                        return v.combinations?.some((c: any) =>
                          (c.attributeValue?.id === otherValId || c.attributeValueId === otherValId) &&
                          (c.attributeValue?.attributeId === otherAttrId || c.attributeValue?.attribute?.id === otherAttrId)
                        );
                      });
                    });

                    return {
                      ...val,
                      hasActiveCombination: hasActiveComb,
                    };
                  });

                  if (valuesList.length === 0) return null;

                  return (
                    <div key={attrId} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{attr?.name || 'Atribut'}:</span>
                      </div>

                      {displayType === 'SELECT' ? (
                        <div style={{ width: '100%' }}>
                          <select
                            className="form-select"
                            value={currentSelectedValId || ''}
                            onChange={(e) => {
                              if (e.target.value) handleSelectAttributeValue(attrId, e.target.value);
                            }}
                            style={{
                              width: '100%',
                              padding: '10px 14px',
                              borderRadius: '8px',
                              border: currentSelectedValId ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                              backgroundColor: 'var(--bg-card)',
                              color: 'var(--text-main)',
                              fontSize: '13px',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <option value="">-- Pilih {attr?.name || 'Opsi'} --</option>
                            {valuesList.map((val: any) => {
                              const valExtra = Number(val.priceExtra) || 0;
                              const extraText = valExtra !== 0 ? ` (${valExtra > 0 ? `+${formatCurrency(valExtra)}` : formatCurrency(valExtra)})` : '';
                              const optStock = getOptionStock(attrId, val.id);
                              const isDisabled = !val.hasActiveCombination;

                              return (
                                <option key={val.id} value={val.id} disabled={isDisabled}>
                                  {val.name}{extraText} — {isDisabled ? (locale === 'id' ? '[Tidak Tersedia / Non-Aktif]' : '[Unavailable / Inactive]') : `[Stok: ${optStock} pcs${optStock === 0 ? (locale === 'id' ? ' - Habis' : ' - Sold Out') : ''}]`}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      ) : displayType === 'RADIO' ? (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px', width: '100%' }}>
                          {valuesList.map((val: any) => {
                            const isSelected = currentSelectedValId === val.id;
                            const valExtra = Number(val.priceExtra) || 0;
                            const optStock = getOptionStock(attrId, val.id);
                            const isDisabled = !val.hasActiveCombination;

                            return (
                              <label
                                key={val.id}
                                onClick={() => {
                                  if (!isDisabled) handleSelectAttributeValue(attrId, val.id);
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '10px',
                                  padding: '10px 14px',
                                  borderRadius: '8px',
                                  border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                                  backgroundColor: isDisabled ? 'var(--bg-subtle)' : (isSelected ? 'var(--color-info-bg)' : 'var(--bg-canvas)'),
                                  cursor: isDisabled ? 'not-allowed' : 'pointer',
                                  opacity: isDisabled ? 0.45 : 1,
                                  transition: 'all 0.15s ease',
                                }}
                              >
                                <input
                                  type="radio"
                                  name={`attr-${attrId}`}
                                  checked={isSelected}
                                  disabled={isDisabled}
                                  onChange={() => {
                                    if (!isDisabled) handleSelectAttributeValue(attrId, val.id);
                                  }}
                                  style={{ cursor: isDisabled ? 'not-allowed' : 'pointer', width: '16px', height: '16px', accentColor: 'var(--brand-ocean)' }}
                                />
                                {val.colorHex && (
                                  <span
                                    style={{
                                      width: '14px',
                                      height: '14px',
                                      borderRadius: '50%',
                                      backgroundColor: val.colorHex,
                                      border: '1px solid rgba(0,0,0,0.2)',
                                      display: 'inline-block',
                                      filter: isDisabled ? 'grayscale(80%)' : 'none',
                                    }}
                                  />
                                )}
                                <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                                  <span style={{ fontSize: '13px', fontWeight: isSelected ? 700 : 500, color: isDisabled ? 'var(--text-muted)' : 'var(--text-main)', textDecoration: isDisabled ? 'line-through' : 'none' }}>
                                    {val.name}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: '10.5px',
                                      fontWeight: 600,
                                      color: isDisabled ? 'var(--text-muted)' : (optStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)'),
                                    }}
                                  >
                                    {isDisabled ? (locale === 'id' ? 'Tidak Tersedia / Non-Aktif' : 'Unavailable / Inactive') : `Stok: ${optStock} pcs`}
                                  </span>
                                </div>
                                {valExtra !== 0 && !isDisabled && (
                                  <span style={{ fontSize: '11px', color: valExtra > 0 ? 'var(--color-success)' : 'var(--color-danger)', fontWeight: 700 }}>
                                    {valExtra > 0 ? `+${formatCurrency(valExtra)}` : formatCurrency(valExtra)}
                                  </span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                          {valuesList.map((val: any) => {
                            const isSelected = currentSelectedValId === val.id;
                            const valExtra = Number(val.priceExtra) || 0;
                            const optStock = getOptionStock(attrId, val.id);
                            const isDisabled = !val.hasActiveCombination;

                            if (displayType === 'COLOR' && val.colorHex) {
                              return (
                                <button
                                  key={val.id}
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() => {
                                    if (!isDisabled) handleSelectAttributeValue(attrId, val.id);
                                  }}
                                  title={isDisabled ? `${val.name} (Tidak tersedia / Non-aktif)` : `${val.name} (Stok: ${optStock} pcs)${valExtra !== 0 ? ` (${valExtra > 0 ? `+${formatCurrency(valExtra)}` : formatCurrency(valExtra)})` : ''}`}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '6px 14px',
                                    borderRadius: '24px',
                                    border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                                    backgroundColor: isDisabled ? 'var(--bg-subtle)' : (isSelected ? 'var(--color-info-bg)' : 'var(--bg-canvas)'),
                                    cursor: isDisabled ? 'not-allowed' : 'pointer',
                                    opacity: isDisabled ? 0.45 : 1,
                                    boxShadow: isSelected ? '0 0 0 2px rgba(37, 141, 203, 0.25)' : 'none',
                                    transition: 'all 0.15s ease',
                                  }}
                                >
                                  <span
                                    style={{
                                      width: '18px',
                                      height: '18px',
                                      borderRadius: '50%',
                                      backgroundColor: val.colorHex,
                                      border: '1px solid rgba(0,0,0,0.25)',
                                      display: 'inline-block',
                                      boxShadow: isSelected ? 'inset 0 0 0 2px #fff' : 'none',
                                      filter: isDisabled ? 'grayscale(80%)' : 'none',
                                    }}
                                  />
                                  <span style={{ fontSize: '12px', fontWeight: isSelected ? 800 : 600, color: isDisabled ? 'var(--text-muted)' : 'var(--text-main)', textDecoration: isDisabled ? 'line-through' : 'none' }}>
                                    {val.name}
                                  </span>
                                  {isDisabled ? (
                                    <span
                                      style={{
                                        fontSize: '10px',
                                        padding: '1px 5px',
                                        borderRadius: '4px',
                                        backgroundColor: 'rgba(100, 116, 139, 0.15)',
                                        color: 'var(--text-muted)',
                                        fontWeight: 700,
                                      }}
                                    >
                                      {locale === 'id' ? "Non-Aktif" : "Inactive"}
                                    </span>
                                  ) : (
                                    <span
                                      style={{
                                        fontSize: '10px',
                                        padding: '1px 5px',
                                        borderRadius: '4px',
                                        backgroundColor: optStock > 0 ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                                        color: optStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)',
                                        fontWeight: 700,
                                      }}
                                    >
                                      Stok: {optStock}
                                    </span>
                                  )}
                                  {valExtra !== 0 && !isDisabled && (
                                    <span style={{ fontSize: '10px', color: valExtra > 0 ? 'var(--color-success)' : 'var(--color-danger)', fontWeight: 700 }}>
                                      {valExtra > 0 ? `+${formatCurrency(valExtra)}` : formatCurrency(valExtra)}
                                    </span>
                                  )}
                                </button>
                              );
                            }

                            return (
                              <button
                                key={val.id}
                                type="button"
                                disabled={isDisabled}
                                onClick={() => {
                                  if (!isDisabled) handleSelectAttributeValue(attrId, val.id);
                                }}
                                style={{
                                  padding: '8px 14px',
                                  borderRadius: '8px',
                                  border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                                  backgroundColor: isDisabled ? 'var(--bg-subtle)' : (isSelected ? 'var(--color-info-bg)' : 'var(--bg-canvas)'),
                                  color: isDisabled ? 'var(--text-muted)' : (isSelected ? 'var(--brand-ocean)' : 'var(--text-main)'),
                                  fontWeight: isSelected ? 800 : 500,
                                  fontSize: '13px',
                                  cursor: isDisabled ? 'not-allowed' : 'pointer',
                                  opacity: isDisabled ? 0.45 : 1,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                  transition: 'all 0.15s ease',
                                }}
                              >
                                <span style={{ textDecoration: isDisabled ? 'line-through' : 'none' }}>{val.name}</span>
                                {isDisabled ? (
                                  <span
                                    style={{
                                      fontSize: '10px',
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                      backgroundColor: 'rgba(100, 116, 139, 0.15)',
                                      color: 'var(--text-muted)',
                                      fontWeight: 700,
                                    }}
                                  >
                                    {locale === 'id' ? "Non-Aktif" : "Inactive"}
                                  </span>
                                ) : (
                                  <span
                                    style={{
                                      fontSize: '10.5px',
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                      backgroundColor: optStock > 0 ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                                      color: optStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)',
                                      fontWeight: 700,
                                    }}
                                  >
                                    Stok: {optStock}
                                  </span>
                                )}
                                {valExtra !== 0 && !isDisabled && (
                                  <span style={{ fontSize: '10px', color: valExtra > 0 ? 'var(--color-success)' : 'var(--color-danger)', fontWeight: 700 }}>
                                    ({valExtra > 0 ? `+${formatCurrency(valExtra)}` : formatCurrency(valExtra)})
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Fallback for products with variants but no attribute lines */}
                {lines.length === 0 && variants.length > 1 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                      {locale === 'id' ? "Pilih Varian:" : "Select Variant:"}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px' }}>
                      {variants.map((v: any) => {
                        const isSelected = matchedVariant?.id === v.id;
                        const vStock = getVariantStock(v);
                        const isInactive = v.isActive === false;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            disabled={isInactive}
                            onClick={() => {
                              if (isInactive) return;
                              if (v.combinations?.length) {
                                const sel: Record<string, string> = {};
                                for (const c of v.combinations) {
                                  const aId = c.attributeValue?.attributeId || c.attributeValue?.attribute?.id;
                                  const vId = c.attributeValueId || c.attributeValue?.id;
                                  if (aId && vId) sel[aId] = vId;
                                }
                                setSelectedVariantAttributes(sel);
                              }
                            }}
                            style={{
                              padding: '10px 14px',
                              borderRadius: '8px',
                              border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                              backgroundColor: isInactive ? 'var(--bg-subtle)' : (isSelected ? 'var(--color-info-bg)' : 'var(--bg-canvas)'),
                              color: isInactive ? 'var(--text-muted)' : (isSelected ? 'var(--brand-ocean)' : 'var(--text-main)'),
                              fontWeight: isSelected ? 800 : 500,
                              cursor: isInactive ? 'not-allowed' : 'pointer',
                              opacity: isInactive ? 0.45 : 1,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '4px',
                              textAlign: 'left',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: '13px', fontWeight: 700, textDecoration: isInactive ? 'line-through' : 'none' }}>{v.name || v.sku}</span>
                              {isInactive && (
                                <span className="badge badge-neutral" style={{ fontSize: '9.5px', padding: '1px 5px' }}>{locale === 'id' ? "Non-Aktif" : "Inactive"}</span>
                              )}
                            </div>
                            <span style={{ fontSize: '11px', color: isInactive ? 'var(--text-muted)' : (vStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)'), fontWeight: 600 }}>
                              {isInactive ? (locale === 'id' ? 'Tidak dapat dipilih' : 'Not selectable') : `Stok: ${vStock} pcs`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Resolved Variant Details Card */}
                {matchedVariant ? (
                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '10px',
                      backgroundColor: 'var(--bg-canvas)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "SKU Varian:" : "Variant SKU:"}</div>
                        <div style={{ fontSize: '13px', fontWeight: 700, fontFamily: 'monospace', color: 'var(--brand-ocean)' }}>
                          {matchedVariant.sku}
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Harga Satuan:" : "Unit Price:"}</div>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>
                          {formatCurrency(finalPrice)}
                          {extraPrice !== 0 && (
                            <span style={{ fontSize: '11px', marginLeft: '4px', color: extraPrice > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                              ({extraPrice > 0 ? `+${formatCurrency(extraPrice)}` : formatCurrency(extraPrice)})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Prominent Available Quantity Section */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        backgroundColor: matchedVariantStock > 0 ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                        border: `1px solid ${matchedVariantStock > 0 ? 'rgba(5, 150, 105, 0.25)' : 'rgba(239, 68, 68, 0.25)'}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div>
                          <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                            {locale === 'id' ? "Stok Tersedia (Available Quantity):" : "Available Stock (Available Quantity):"}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            Gudang: {getSessionWarehouseName(activeSession)}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          style={{
                            fontSize: '15px',
                            fontWeight: 700,
                            color: matchedVariantStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)',
                          }}
                        >
                          {matchedVariantStock} pcs
                        </span>
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            backgroundColor: matchedVariantStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)',
                            color: '#fff',
                            textTransform: 'uppercase',
                          }}
                        >
                          {matchedVariantStock > 0 ? (locale === 'id' ? 'Tersedia' : 'Available') : (locale === 'id' ? 'Habis' : 'Sold Out')}
                        </span>
                      </div>
                    </div>

                    {matchedVariantStock <= 0 && (
                      <div style={{ fontSize: '11px', color: 'var(--color-danger-text)', fontWeight: 600 }}>
                        Perhatian: Stok varian ini habis di gudang kasir saat ini.
                      </div>
                    )}

                    {matchedVariant.barcode && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                        Barcode: {matchedVariant.barcode}
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '12px 16px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--color-danger-bg)',
                      border: '1px solid #EF4444',
                      color: 'var(--color-danger)',
                      fontSize: '13px',
                      fontWeight: 600,
                    }}
                  >
                    {locale === 'id' ? "Kombinasi opsi ini tidak tersedia dalam katalog atau dinonaktifkan. Silakan pilih opsi lain." : "This option combination is unavailable in the catalog or deactivated. Please choose another option."}
                  </div>
                )}

                {/* Quantity Stepper */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)' }}>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                      {locale === 'id' ? "Jumlah Pembelian:" : "Purchase Quantity:"}
                    </div>
                    {matchedVariant && (
                      <div style={{ fontSize: '11px', color: matchedVariantStock > 0 ? 'var(--text-muted)' : 'var(--color-danger-text)', fontWeight: 600, marginTop: '2px' }}>
                        {matchedVariantStock > 0
                          ? `Tersedia ${matchedVariantStock} pcs di gudang aktif`
                          : (locale === 'id' ? 'Stok varian ini habis (0 pcs)' : 'This variant is out of stock (0 pcs)')}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setVariantQty((prev) => Math.max(1, prev - 1))}
                      style={{ width: '32px', height: '32px', padding: 0, fontWeight: 700, fontSize: '16px' }}
                    >
                      -
                    </button>
                    <span style={{ fontSize: '16px', fontWeight: 700, minWidth: '32px', textAlign: 'center' }}>
                      {variantQty}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setVariantQty((prev) => prev + 1)}
                      style={{ width: '32px', height: '32px', padding: 0, fontWeight: 700, fontSize: '16px' }}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div
                style={{
                  padding: '14px 20px',
                  backgroundColor: 'var(--bg-subtle)',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Subtotal:</div>
                  <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    {formatCurrency(subtotalVariant)}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setVariantModalOpen(false)}
                    disabled={addingVariantInProgress}
                  >
                    {locale === 'id' ? "Batal" : "Cancel"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!matchedVariant || addingVariantInProgress}
                    onClick={handleAddVariantToCart}
                    style={{ fontWeight: 700, minWidth: '150px' }}
                  >
                    {addingVariantInProgress ? 'Menambahkan...' : (locale === 'id' ? '+ Tambah ke Keranjang' : '+ Add to Cart')}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </ModalPortal>

      {/* =================================================================== */}
      {/* RESTAURANT MODE MODALS (ONLY ACTIVE WHEN isRestaurantOutlet)        */}
      {/* =================================================================== */}

      {/* 1. Restaurant Floor Plan & Table Picker Modal */}
      <ModalPortal isOpen={isRestaurantOutlet && tablePickerModalOpen}>
        <div
          className="modal-card"
          style={{
            maxWidth: '1020px',
            width: '96%',
            padding: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '90vh',
          }}
        >
          <div
            style={{
              padding: '16px 20px',
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.14) 0%, rgba(56, 189, 248, 0.08) 100%)',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                Denah Meja & Open Bill ({activeOutlet?.name || 'Restoran'})
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Pilih meja kosong untuk membuka pesanan baru, atau klik meja terisi (Occupied) untuk menambah pesanan / melihat tagihan." : "Select an empty table to open a new order, or click an occupied table to add orders / view the bill."}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              {/* Switcher: Layout Grid vs List View */}
              <div style={{ display: 'inline-flex', background: 'var(--bg-canvas)', borderRadius: '8px', padding: '2px', border: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setTableModalViewMode('LAYOUT')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: tableModalViewMode === 'LAYOUT' ? 800 : 600,
                    background: tableModalViewMode === 'LAYOUT' ? 'var(--color-success)' : 'transparent',
                    color: tableModalViewMode === 'LAYOUT' ? '#fff' : 'var(--text-main)',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {locale === 'id' ? 'Layout Denah' : 'Floor Plan'}
                </button>
                <button
                  type="button"
                  onClick={() => setTableModalViewMode('LIST')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: tableModalViewMode === 'LIST' ? 800 : 600,
                    background: tableModalViewMode === 'LIST' ? 'var(--color-success)' : 'transparent',
                    color: tableModalViewMode === 'LIST' ? '#fff' : 'var(--text-main)',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {locale === 'id' ? 'Daftar Kanban' : 'Kanban List'}
                </button>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => loadRestaurantTablesForPos(false)}
                disabled={loadingRestaurantTables}
              >
                {loadingRestaurantTables ? 'Memuat...' : 'Segarkan'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setTablePickerModalOpen(false)}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Section Filter Tabs */}
          <div
            style={{
              display: 'flex',
              gap: '8px',
              padding: '10px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              overflowX: 'auto',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setSelectedRestSectionId('ALL')}
              style={{
                padding: '5px 14px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: 700,
                border: selectedRestSectionId === 'ALL' ? '1px solid #10b981' : '1px solid var(--border-subtle)',
                background: selectedRestSectionId === 'ALL' ? 'var(--color-success-bg)' : 'var(--bg-surface)',
                color: selectedRestSectionId === 'ALL' ? 'var(--color-success)' : 'var(--text-main)',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Semua Ruangan ({restaurantSections.reduce((acc, s) => acc + (s.tables?.length || 0), 0)})
            </button>
            {restaurantSections.map((sec: any) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSelectedRestSectionId(sec.id)}
                style={{
                  padding: '5px 14px',
                  borderRadius: '20px',
                  fontSize: '12px',
                  fontWeight: 700,
                  border: selectedRestSectionId === sec.id ? '1px solid #10b981' : '1px solid var(--border-subtle)',
                  background: selectedRestSectionId === sec.id ? 'var(--color-success-bg)' : 'var(--bg-surface)',
                  color: selectedRestSectionId === sec.id ? 'var(--color-success)' : 'var(--text-main)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {sec.name} ({sec.tables?.length || 0})
              </button>
            ))}
          </div>

          {/* Status Legend Bar */}
          {(() => {
            const allTables = restaurantSections.flatMap((s: any) => s.tables || []);
            const availCount = allTables.filter((t: any) => t.status === 'AVAILABLE').length;
            const occCount = allTables.filter((t: any) => t.status === 'OCCUPIED').length;
            const resCount = allTables.filter((t: any) => t.status === 'RESERVED').length;
            const cleanCount = allTables.filter((t: any) => t.status === 'CLEANING').length;

            return (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '7px 20px',
                  background: 'var(--bg-surface)',
                  borderBottom: '1px solid var(--border-subtle)',
                  fontSize: '11px',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--color-success)' }} />
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Kosong' : 'Available'}</span>
                    <strong style={{ color: 'var(--color-success)' }}>({availCount})</strong>
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--color-warning)' }} />
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Terisi (Open Bill)' : 'Occupied'}</span>
                    <strong style={{ color: 'var(--color-warning)' }}>({occCount})</strong>
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--brand-ocean)' }} />
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Reservasi' : 'Reserved'}</span>
                    <strong style={{ color: 'var(--brand-ocean)' }}>({resCount})</strong>
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--color-danger)' }} />
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Dibersihkan' : 'Cleaning'}</span>
                    <strong style={{ color: 'var(--color-danger)' }}>({cleanCount})</strong>
                  </span>
                </div>

                {cart?.table && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-muted)', fontSize: '11px' }}>
                    <span>{locale === 'id' ? "Aktif di Keranjang:" : "Active in Cart:"}</span>
                    <span style={{ padding: '2px 7px', borderRadius: '4px', background: 'var(--color-success-bg)', color: 'var(--color-success-text)', fontWeight: 700 }}>
                      {cart.table.name}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Table Cards Grid / List View */}
          <div style={{ padding: '16px 20px', overflowY: 'auto', flex: 1 }}>
            {loadingRestaurantTables ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Memuat denah meja restoran..." : "Loading restaurant floor plan..."}
              </div>
            ) : (() => {
              const statusColors: Record<string, { bg: string; border: string; badgeBg: string; text: string; label: string }> = {
                AVAILABLE: {
                  bg: 'var(--color-success-bg)',
                  border: 'rgba(16, 185, 129, 0.45)',
                  badgeBg: 'var(--color-success)',
                  text: 'var(--color-success)',
                  label: 'KOSONG',
                },
                OCCUPIED: {
                  bg: 'var(--color-warning-bg)',
                  border: 'rgba(245, 158, 11, 0.55)',
                  badgeBg: 'var(--color-warning)',
                  text: 'var(--color-warning-text)',
                  label: 'TERISI (OPEN BILL)',
                },
                RESERVED: {
                  bg: 'var(--color-info-bg)',
                  border: 'rgba(59, 130, 246, 0.45)',
                  badgeBg: 'var(--brand-ocean)',
                  text: 'var(--brand-ocean)',
                  label: 'RESERVASI',
                },
                CLEANING: {
                  bg: 'var(--color-danger-bg)',
                  border: 'rgba(239, 68, 68, 0.45)',
                  badgeBg: 'var(--color-danger)',
                  text: 'var(--color-danger-text)',
                  label: 'DIBERSIHKAN',
                },
              };

              const displayedTables = restaurantSections
                .filter((sec: any) => selectedRestSectionId === 'ALL' || sec.id === selectedRestSectionId)
                .flatMap((sec: any) =>
                  (sec.tables || []).map((t: any) => ({ ...t, sectionName: sec.name })),
                );

              if (displayedTables.length === 0) {
                return (
                  <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Tidak ada meja di ruangan ini' : 'No tables in this section'}
                  </div>
                );
              }

              if (tableModalViewMode === 'LAYOUT') {
                // Mode Layout: Denah Lantai Visual 2D proporsional sesuai letak koordinat (posX, posY, shape, width, height)
                const minX = displayedTables.length > 0 ? Math.min(...displayedTables.map((t: any) => t.posX ?? 40)) : 40;
                const minY = displayedTables.length > 0 ? Math.min(...displayedTables.map((t: any) => t.posY ?? 40)) : 40;
                const offsetX = selectedRestSectionId !== 'ALL' && minX > 80 ? minX - 40 : 0;
                const offsetY = selectedRestSectionId !== 'ALL' && minY > 80 ? minY - 40 : 0;

                const maxX = Math.max(780, ...displayedTables.map((t: any) => (t.posX ?? 40) - offsetX + (t.width || 110) + 70));
                const maxY = Math.max(460, ...displayedTables.map((t: any) => (t.posY ?? 40) - offsetY + (t.height || 95) + 70));

                return (
                  <div
                    style={{
                      position: 'relative',
                      minWidth: `${maxX}px`,
                      minHeight: `${maxY}px`,
                      borderRadius: '14px',
                      border: '1px solid var(--border-subtle)',
                      background: 'radial-gradient(var(--border-subtle) 1.2px, transparent 1.2px) 0 0 / 22px 22px var(--bg-surface)',
                      overflow: 'hidden',
                      boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.03)',
                      padding: '20px',
                    }}
                  >
                    {displayedTables.map((table: any) => {
                      const isCurrentTable = cart?.tableId === table.id;
                      const st = statusColors[table.status] || statusColors.AVAILABLE!;
                      const isRound = table.shape === 'ROUND';
                      const isRect = table.shape === 'RECTANGLE';

                      // Ensure comfortable dimensions so labels and badges never break
                      const baseW = table.width || (isRect ? 130 : isRound ? 104 : 94);
                      const baseH = table.height || (isRect ? 82 : isRound ? 104 : 90);
                      const w = Math.max(baseW, isRect ? 120 : isRound ? 98 : 92);
                      const h = Math.max(baseH, isRound ? 98 : 84);

                      const left = (table.posX ?? 40) - offsetX;
                      const top = (table.posY ?? 40) - offsetY;

                      // Clean short name without parenthetical noise: e.g. "Meja 01", "Sofa VIP 01", "Teras 02"
                      const rawTitle = table.code || table.name || 'Meja';
                      const shortName = rawTitle.replace(/\s*\(.*?\)\s*/g, '').trim();
                      const shapeIcon = isRound ? '🛋️' : isRect ? '🍽️' : '🪑';

                      return (
                        <div
                          key={table.id}
                          data-table-id={table.id}
                          data-table-code={table.code}
                          onClick={() => {
                            if (table.status !== 'CLEANING') {
                              handleSelectRestaurantTable(table);
                            }
                          }}
                          title={`Meja ${table.tableNumber || table.code || table.name} • ${st.label} • Kapasitas ${table.capacity} Pax`}
                          style={{
                            position: 'absolute',
                            left: `${left}px`,
                            top: `${top}px`,
                            width: `${w}px`,
                            height: `${h}px`,
                            borderRadius: isRound ? '999px' : '12px',
                            background: isCurrentTable ? 'var(--color-success-bg)' : st.bg,
                            border: isCurrentTable ? '2.5px solid #10b981' : `2px solid ${st.border}`,
                            boxShadow: isCurrentTable
                              ? '0 0 0 4px rgba(16, 185, 129, 0.25), 0 6px 16px rgba(0,0,0,0.1)'
                              : '0 3px 10px rgba(0,0,0,0.05)',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: isRound ? '10px 8px' : '7px 8px',
                            cursor: table.status === 'CLEANING' ? 'default' : 'pointer',
                            transition: 'all 0.15s cubic-bezier(0.4, 0, 0.2, 1)',
                            zIndex: isCurrentTable ? 10 : 2,
                            userSelect: 'none',
                            overflow: 'hidden',
                          }}
                        >
                          {/* Top micro-bar: Icon & Pax */}
                          <div
                            style={{
                              width: '100%',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '9.5px',
                              fontWeight: 700,
                              color: 'var(--text-muted)',
                              lineHeight: 1,
                              padding: '0 2px',
                            }}
                          >
                            <span style={{ opacity: 0.85 }}>{shapeIcon}</span>
                            <span style={{ opacity: 0.85, fontSize: '9px' }}>{table.capacity}p</span>
                          </div>

                          {/* Center: Table Name & Key Info */}
                          <div style={{ textAlign: 'center', width: '100%', minWidth: 0, padding: '0 2px' }}>
                            <div
                              style={{
                                fontSize: w >= 110 ? '13px' : '11.5px',
                                fontWeight: 700,
                                color: 'var(--text-main)',
                                lineHeight: 1.15,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {shortName}
                            </div>

                            {/* Live Bill / Elapsed time if occupied */}
                            {table.activeCart ? (
                              <div
                                style={{
                                  marginTop: '2px',
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  color: 'var(--color-warning-text)',
                                  lineHeight: 1.1,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {formatCurrency(table.activeCart.grandTotal || table.activeCart.subtotal || 0)}
                              </div>
                            ) : (
                              <div
                                style={{
                                  marginTop: '2px',
                                  fontSize: '9px',
                                  fontWeight: 700,
                                  color: st.text,
                                  opacity: 0.9,
                                }}
                              >
                                {table.status === 'AVAILABLE' ? (locale === 'id' ? 'Tersedia' : 'Available') : st.label}
                              </div>
                            )}
                          </div>

                          {/* Bottom status badge or action */}
                          {table.activeCart ? (
                            <div
                              style={{
                                padding: '1px 5px',
                                borderRadius: '99px',
                                background: 'rgba(15, 23, 42, 0.78)',
                                color: 'var(--brand-ocean)',
                                fontSize: '8.5px',
                                fontWeight: 700,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '3px',
                                maxWidth: '100%',
                                overflow: 'hidden',
                              }}
                            >
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                #{table.activeCart.cartNumber ? table.activeCart.cartNumber.replace(/^CART-\d+-/, '') : ''}
                              </span>
                              {table.occupiedMinutes !== null && table.occupiedMinutes !== undefined && (
                                <span style={{ color: 'var(--color-warning)', flexShrink: 0 }}>• {table.occupiedMinutes}m</span>
                              )}
                            </div>
                          ) : (table.status === 'CLEANING' || (table.status === 'OCCUPIED' && (!table.activeCart || table.activeCart.lineCount === 0))) ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMarkTableAvailableFromPos(e, table);
                              }}
                              title={table.status === 'CLEANING' ? (locale === 'id' ? 'Tandai meja sudah selesai dibersihkan' : 'Mark table as cleaned') : (locale === 'id' ? 'Kosongkan meja ini karena tidak ada pesanan aktif' : 'Clear this table since there is no active order')}
                              style={{
                                padding: '1px 7px',
                                borderRadius: '4px',
                                fontSize: '8.5px',
                                fontWeight: 700,
                                border: 'none',
                                background: table.status === 'CLEANING' ? 'var(--color-success)' : 'var(--color-danger)',
                                color: '#fff',
                                cursor: 'pointer',
                                lineHeight: 1.3,
                                boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
                              }}
                            >
                              {table.status === 'CLEANING' ? 'Bersih' : 'Kosongkan'}
                            </button>
                          ) : isCurrentTable ? (
                            <div
                              style={{
                                padding: '1px 6px',
                                borderRadius: '99px',
                                background: 'var(--color-success)',
                                color: '#fff',
                                fontSize: '8px',
                                fontWeight: 700,
                              }}
                            >
                              {locale === 'id' ? "✓ Aktif" : "✓ Active"}
                            </div>
                          ) : (
                            <div style={{ height: '4px' }} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              }

              // Mode List: Tampilan Model Kartu Kanban (Grid Meja Lengkap)
              return (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '14px' }}>
                  {displayedTables.map((table: any) => {
                    const isCurrentTable = cart?.tableId === table.id;
                    const st = statusColors[table.status] || statusColors.AVAILABLE!;
                    const rawName = table.tableNumber || table.name || 'Meja';
                    const displayTableName = rawName.toLowerCase().startsWith('meja') ? rawName : `Meja ${rawName}`;

                    return (
                      <div
                        key={table.id}
                        data-table-id={table.id}
                        data-table-code={table.code}
                        onClick={() => {
                          if (table.status !== 'CLEANING') {
                            handleSelectRestaurantTable(table);
                          }
                        }}
                        style={{
                          padding: '14px',
                          borderRadius: '12px',
                          background: st.bg,
                          border: isCurrentTable ? '2px solid #38bdf8' : `1px solid ${st.border}`,
                          cursor: table.status === 'CLEANING' ? 'default' : 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: '10px',
                          boxShadow: isCurrentTable ? '0 0 0 3px rgba(56, 189, 248, 0.2)' : 'none',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                            <span style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>
                              {displayTableName}
                            </span>
                            <span
                              style={{
                                fontSize: '9.5px',
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: '99px',
                                backgroundColor: st.badgeBg,
                                color: '#fff',
                              }}
                            >
                              {st.label}
                            </span>
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                            <span>{table.sectionName}</span>
                            <span>Kapasitas {table.capacity} Pax</span>
                          </div>
                        </div>

                        {table.activeCart ? (
                          <div
                            style={{
                              padding: '8px 10px',
                              borderRadius: '8px',
                              backgroundColor: 'rgba(15, 23, 42, 0.45)',
                              border: '1px solid rgba(255, 255, 255, 0.08)',
                              fontSize: '11px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '3px',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                                #{table.activeCart.cartNumber}
                              </strong>
                              {table.occupiedMinutes !== null && table.occupiedMinutes !== undefined && (
                                <span style={{ color: 'var(--color-warning)', fontSize: '10px' }}>{table.occupiedMinutes} mnt</span>
                              )}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--text-main)' }}>
                              <span>{table.activeCart.customerName || (locale === 'id' ? 'Tamu Umum' : 'Walk-in Guest')}</span>
                              <span>{table.activeCart.guestCount || 1} Pax</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                              <span>{table.activeCart.lineCount || 0} menu</span>
                              <strong style={{ color: 'var(--brand-ocean)' }}>
                                {formatCurrency(table.activeCart.grandTotal || table.activeCart.subtotal || 0)}
                              </strong>
                            </div>
                          </div>
                        ) : (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                            {table.status === 'CLEANING'
                              ? (locale === 'id' ? 'Meja selesai makan, menunggu dibersihkan.' : 'Guests finished, awaiting cleaning.')
                              : (locale === 'id' ? 'Siap digunakan untuk tamu baru.' : 'Ready for new guests.')}
                          </div>
                        )}

                        {table.status === 'CLEANING' ? (
                          <button
                            type="button"
                            className="btn btn-success btn-xs"
                            onClick={(e) => handleMarkTableAvailableFromPos(e, table)}
                            style={{ width: '100%', fontWeight: 700, padding: '6px' }}
                          >
                            Tandai Bersih & Kosongkan
                          </button>
                        ) : table.status === 'OCCUPIED' && (!table.activeCart || table.activeCart.lineCount === 0) ? (
                          <div style={{ display: 'flex', gap: '6px', width: '100%' }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-xs"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectRestaurantTable(table);
                              }}
                              style={{ flex: 1, fontWeight: 700, padding: '6px' }}
                            >
                              {locale === 'id' ? "Buka Meja" : "Open Table"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-xs"
                              onClick={(e) => handleMarkTableAvailableFromPos(e, table)}
                              style={{ fontWeight: 700, padding: '6px 10px' }}
                              title={locale === 'id' ? "Kosongkan meja ini karena tidak ada pesanan menu aktif" : "Clear this table because it has no active menu orders"}
                            >
                              Kosongkan
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectRestaurantTable(table);
                            }}
                            style={{ width: '100%', fontWeight: 700, padding: '6px' }}
                          >
                            {isCurrentTable
                              ? (locale === 'id' ? '✓ Meja Sedang Terbuka di Keranjang' : '✓ Table Currently Open in Cart')
                              : (table.activeCart || table.status === 'OCCUPIED')
                                ? (locale === 'id' ? 'Buka / Pulihkan Pesanan Meja Ini →' : 'Open / Restore This Table\'s Order →')
                                : (locale === 'id' ? 'Pilih Meja / Mulai Pesanan' : 'Select Table / Start Order')}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      </ModalPortal>

      {/* 2. Restaurant Add-on / Topping & Kitchen Notes Modal */}
      <ModalPortal isOpen={isRestaurantOutlet && addonPickerLine !== null}>
        {addonPickerLine && (
          <div
            className="modal-card"
            style={{
              maxWidth: '580px',
              width: '95%',
              padding: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '85vh',
            }}
          >
            <div
              style={{
                padding: '14px 18px',
                background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.16) 0%, rgba(249, 115, 22, 0.1) 100%)',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
                  {locale === 'id' ? "Tambah Add-on / Topping & Catatan Dapur" : "Add Add-ons / Toppings & Kitchen Notes"}
                </h3>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Menu Utama: <strong>{addonPickerLine.product?.name || 'Produk'}</strong> (x{addonPickerLine.quantity})
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setAddonPickerLine(null)}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '16px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Kitchen Notes Section */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                  {locale === 'id' ? "Instruksi / Catatan Khusus Dapur (Tampil di Layar KDS):" : "Special Kitchen Instructions / Notes (Shown on KDS):"}
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="text"
                    className="form-control"
                    placeholder={locale === 'id' ? "Contoh: Pedas Banget, Tanpa Bawang, Es Sedikit..." : "Example: Extra Spicy, No Onion, Less Ice..."}
                    value={kitchenNoteInput}
                    onChange={(e) => setKitchenNoteInput(e.target.value)}
                    style={{ flex: 1, fontSize: '12.5px' }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleSaveKitchenNotesForLine}
                    style={{ fontWeight: 700 }}
                  >
                    {locale === 'id' ? "Simpan Catatan" : "Save Notes"}
                  </button>
                </div>
                {/* Quick Preset Tags */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '2px' }}>
                  {['Pedas', 'Tidak Pedas', 'Tanpa Bawang', 'Less Sugar', 'Less Ice', 'Pisah Sambal', 'Bungkus Terpisah'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setKitchenNoteInput((prev) =>
                          prev ? `${prev}, ${preset}` : preset,
                        )
                      }
                      style={{
                        fontSize: '10.5px',
                        padding: '3px 8px',
                        borderRadius: '99px',
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-subtle)',
                        color: 'var(--text-main)',
                        cursor: 'pointer',
                      }}
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Add-on Products Grid */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#c084fc' }}>
                  {locale === 'id' ? "Pilih Produk Add-on / Topping (Otomatis Menginduk ke Menu Ini):" : "Select Add-on / Topping Products (Automatically Linked to This Menu):"}
                </div>
                {products.filter((p) => p.isAddon).length === 0 ? (
                  <div
                    style={{
                      padding: '16px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                      fontSize: '12px',
                      textAlign: 'center',
                    }}
                  >
                    Belum ada produk yang ditandai sebagai <strong>Menu Add-on / Topping (`isAddon`)</strong> di Master Produk.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '8px' }}>
                    {products
                      .filter((p) => p.isAddon)
                      .map((addonProd) => (
                        <button
                          key={addonProd.id}
                          type="button"
                          disabled={Boolean(addonProd.isSoldOut)}
                          onClick={() => handleAddAddonToParentLine(addonProd, addonPickerLine)}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: '1px solid rgba(168, 85, 247, 0.35)',
                            background: addonProd.isSoldOut ? 'var(--bg-subtle)' : 'rgba(168, 85, 247, 0.08)',
                            color: 'var(--text-main)',
                            textAlign: 'left',
                            cursor: addonProd.isSoldOut ? 'not-allowed' : 'pointer',
                            opacity: addonProd.isSoldOut ? 0.5 : 1,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px',
                          }}
                        >
                          <span style={{ fontSize: '12px', fontWeight: 700 }}>{addonProd.name}</span>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px', gap: '6px' }}>
                            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#c084fc' }}>
                              +{formatCurrency(addonProd.baseSellingPrice)}
                            </span>
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 600,
                                padding: '1px 5px',
                                borderRadius: '4px',
                                background: addonProd.isSoldOut
                                  ? 'var(--color-danger-bg)'
                                  : 'var(--bg-subtle)',
                                color: addonProd.isSoldOut
                                  ? 'var(--color-danger)'
                                  : 'var(--text-muted)',
                              }}
                            >
                              {addonProd.isSoldOut
                                ? (locale === 'id' ? 'Habis' : 'Sold Out')
                                : addonProd.hasActiveKitBom
                                ? `Est: ${addonProd.estimatedKitPortions ?? addonProd.availableStock ?? 0}`
                                : addonProd.hasVariants
                                ? 'Varian'
                                : !addonProd.type || addonProd.type === 'STORABLE'
                                ? `Stok: ${addonProd.availableStock ?? addonProd.quantityOnHand ?? 0} ${addonProd.baseUom?.code || addonProd.uom?.code || ''}`
                                : 'Non-Stok'}
                            </span>
                          </div>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div
              style={{
                padding: '12px 18px',
                borderTop: '1px solid var(--border-subtle)',
                backgroundColor: 'var(--bg-subtle)',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setAddonPickerLine(null)}
              >
                {locale === 'id' ? "Tutup" : "Close"}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* 3. Restaurant Guest Check Bill (Tagihan Sementara) Print Modal */}
      <ModalPortal isOpen={isRestaurantOutlet && guestCheckModalOpen && Boolean(guestCheckData)}>
        {guestCheckData && (
          <div
            className="modal-card"
            style={{
              maxWidth: '420px',
              width: '94%',
              padding: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '88vh',
            }}
          >
            <div
              className="no-print"
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
                {locale === 'id' ? 'Pratinjau Tagihan Sementara (Guest Check)' : 'Guest Check Preview'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setGuestCheckModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div
              className="printable-thermal"
              style={{
                padding: '18px',
                overflowY: 'auto',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                backgroundColor: '#ffffff', /* printable */
                color: 'var(--text-main)',
              }}
            >
              <div style={{ textAlign: 'center', borderBottom: '1px dashed #94a3b8', paddingBottom: '10px', marginBottom: '10px' }}>
                <div style={{ fontSize: '15px', fontWeight: 700 }}>{guestCheckData.outletName}</div>
                {guestCheckData.outletAddress && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{guestCheckData.outletAddress}</div>
                )}
                <div
                  style={{
                    marginTop: '8px',
                    padding: '4px 8px',
                    border: '2px solid #0f172a',
                    fontWeight: 700,
                    fontSize: '11px',
                    letterSpacing: '0.5px',
                  }}
                >
                  {guestCheckData.watermark || 'TAGIHAN SEMENTARA - BUKAN BUKTI BAYAR'}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', borderBottom: '1px dashed #94a3b8', paddingBottom: '8px', marginBottom: '8px', fontSize: '11px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Tipe Layanan:</span>
                  <strong>{guestCheckData.diningType}</strong>
                </div>
                {(guestCheckData.orderInfo?.queueNumber || guestCheckData.queueNumber) && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#9333ea', fontWeight: 700 }}>
                    <span>No. Antrean:</span>
                    <strong>{guestCheckData.orderInfo?.formattedQueueNumber || `#${String(guestCheckData.orderInfo?.queueNumber || guestCheckData.queueNumber).padStart(3, '0')}`}</strong>
                  </div>
                )}
                {guestCheckData.table && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Meja / Area:</span>
                    <strong>Meja {guestCheckData.table.tableNumber} ({guestCheckData.table.sectionName})</strong>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Jumlah Tamu:</span>
                  <strong>{guestCheckData.guestCount || 1} Pax</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Pelanggan:</span>
                  <strong>{guestCheckData.customerName}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Petugas:</span>
                  <span>{guestCheckData.printedBy}</span>
                </div>
              </div>

              {/* Items List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderBottom: '1px dashed #94a3b8', paddingBottom: '10px', marginBottom: '10px' }}>
                {(guestCheckData.lines || []).map((ln: any) => (
                  <div
                    key={ln.id}
                    style={{
                      paddingLeft: ln.parentLineId ? '12px' : 0,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: ln.parentLineId ? 600 : 700 }}>
                      <span>
                        {ln.parentLineId ? '↳ + ' : ''}
                        {ln.productName} {ln.variantName ? `(${ln.variantName})` : ''}
                        {ln.batchRound > 1 ? ` [R#${ln.batchRound}]` : ''}
                      </span>
                      <span>{formatCurrency(ln.netSubtotal || ln.subtotal)}</span>
                    </div>
                    <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                      {ln.quantity} x {formatCurrency(ln.unitPrice)}
                      {ln.kitchenNotes ? ` • Note: ${ln.kitchenNotes}` : ''}
                    </div>
                  </div>
                ))}
              </div>

              {/* Totals */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11.5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal:</span>
                  <span>{formatCurrency(guestCheckData.summary?.subtotal || 0)}</span>
                </div>
                {(guestCheckData.summary?.discountTotal || 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Total Diskon:</span>
                    <span>-{formatCurrency(guestCheckData.summary.discountTotal)}</span>
                  </div>
                )}
                {(guestCheckData.summary?.packagingFeeTotal || 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Biaya Kemasan (Takeaway):</span>
                    <span>+{formatCurrency(guestCheckData.summary.packagingFeeTotal)}</span>
                  </div>
                )}
                {(guestCheckData.summary?.serviceChargeAmount || 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Service Charge ({guestCheckData.summary.serviceChargeRate}%):</span>
                    <span>+{formatCurrency(guestCheckData.summary.serviceChargeAmount)}</span>
                  </div>
                )}
                {(guestCheckData.summary?.taxTotal || 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Pajak (PPN):</span>
                    <span>+{formatCurrency(guestCheckData.summary.taxTotal)}</span>
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    borderTop: '2px solid #0f172a',
                    paddingTop: '6px',
                    marginTop: '4px',
                    fontSize: '14px',
                    fontWeight: 700,
                  }}
                >
                  <span>ESTIMASI TOTAL:</span>
                  <span>{formatCurrency(guestCheckData.summary?.grandTotal || 0)}</span>
                </div>
              </div>
            </div>

            <div
              className="no-print"
              style={{
                padding: '12px 18px',
                borderTop: '1px solid var(--border-subtle)',
                backgroundColor: 'var(--bg-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                gap: '8px',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setGuestCheckModalOpen(false)}
              >
                {locale === 'id' ? 'Tutup' : 'Close'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handlePrintGuestBill}
                style={{ fontWeight: 700 }}
              >
                {locale === 'id' ? 'Cetak Tagihan Sementara' : 'Print Guest Check'}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Hardware Settings & Diagnostics Modal */}
      <HardwareSettingsModal
        isOpen={hardwareModalOpen}
        onClose={() => setHardwareModalOpen(false)}
        locale={locale}
        isRestaurantOutlet={isRestaurantOutlet}
      />
    </div>
  );
}
