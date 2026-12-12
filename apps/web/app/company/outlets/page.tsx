'use client';

import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/lib/toast-context';
import { SocialMediaIcon } from '@/components/common/SocialMediaIcons';

export type OutletStatusType = 'ACTIVE' | 'RENOVATION' | 'TEMPORARILY_CLOSED' | 'COMING_SOON' | 'INACTIVE';
export type OutletType = 'RETAIL' | 'RESTAURANT';
export type RestaurantPaymentTiming = 'PAY_LATER' | 'PAY_FIRST';
export type ServiceChargeScope = 'DINE_IN_ONLY' | 'DINE_IN_AND_TAKEAWAY';
export type TaxCalculationBase = 'AFTER_SERVICE_CHARGE' | 'BEFORE_SERVICE_CHARGE';

interface WarehouseItem {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
  isSalesWarehouse?: boolean;
  isDistributionCenter?: boolean;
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
  enableCustomerRating?: boolean;
  customerRatingTimeoutSeconds?: number;
  timezone: string;
  isDefault?: boolean;
  isHeadquarters?: boolean;
  allowNegativeStockMode?: 'INHERIT' | 'ALLOW' | 'BLOCK';
  allocationPolicy?: 'FIFO' | 'FEFO' | 'LIFO';
  outletType?: OutletType;
  restaurantPaymentTiming?: RestaurantPaymentTiming;
  enableServiceCharge?: boolean;
  serviceChargeRate?: number;
  serviceChargeScope?: ServiceChargeScope;
  taxCalculationBase?: TaxCalculationBase;
  warehouses?: WarehouseItem[];
  registers?: RegisterItem[];
}

export type SocialPlatform =
  | 'SHOPEE'
  | 'TOKOPEDIA'
  | 'TIKTOKSHOP'
  | 'LAZADA'
  | 'BLIBLI'
  | 'GOFOOD'
  | 'GRABFOOD'
  | 'SHOPEEFOOD'
  | 'INSTAGRAM'
  | 'TIKTOK'
  | 'WHATSAPP'
  | 'FACEBOOK'
  | 'WEBSITE'
  | 'YOUTUBE'
  | 'TWITTER'
  | 'EMAIL'
  | 'PHONE'
  | 'OTHER';

export interface SocialMediaItem {
  platform: SocialPlatform;
  value: string;
}

export const SOCIAL_PLATFORM_OPTIONS: Array<{
  value: SocialPlatform;
  label: string;
  category: string;
  placeholder: string;
}> = [
  { value: 'SHOPEE', label: 'Shopee', category: 'Marketplace / Online Shop', placeholder: 'shopee.co.id/namatoko' },
  { value: 'TOKOPEDIA', label: 'Tokopedia', category: 'Marketplace / Online Shop', placeholder: 'tokopedia.com/namatoko' },
  { value: 'TIKTOKSHOP', label: 'TikTok Shop', category: 'Marketplace / Online Shop', placeholder: '@namatoko / link toko' },
  { value: 'LAZADA', label: 'Lazada', category: 'Marketplace / Online Shop', placeholder: 'lazada.co.id/shop/namatoko' },
  { value: 'BLIBLI', label: 'Blibli', category: 'Marketplace / Online Shop', placeholder: 'blibli.com/merchant/namatoko' },
  { value: 'GOFOOD', label: 'GoFood', category: 'Food Delivery', placeholder: 'gofood.link/u/namaresto' },
  { value: 'GRABFOOD', label: 'GrabFood', category: 'Food Delivery', placeholder: 'food.grab.com/resto/namatoko' },
  { value: 'SHOPEEFOOD', label: 'ShopeeFood', category: 'Food Delivery', placeholder: 'shopee.co.id/now-food/shop/id' },
  { value: 'INSTAGRAM', label: 'Instagram', category: 'Media Sosial', placeholder: '@nama_akun_instagram' },
  { value: 'TIKTOK', label: 'TikTok', category: 'Media Sosial', placeholder: '@nama_akun_tiktok' },
  { value: 'WHATSAPP', label: 'WhatsApp', category: 'Chat & Kontak', placeholder: '08123456789 / wa.me/62812...' },
  { value: 'FACEBOOK', label: 'Facebook', category: 'Media Sosial', placeholder: 'fb.com/namatoko' },
  { value: 'WEBSITE', label: 'Website', category: 'Website & Lainnya', placeholder: 'https://tokokita.com' },
  { value: 'YOUTUBE', label: 'YouTube', category: 'Media Sosial', placeholder: 'youtube.com/@namachannel' },
  { value: 'TWITTER', label: 'X / Twitter', category: 'Media Sosial', placeholder: '@nama_akun_x' },
  { value: 'EMAIL', label: 'Email', category: 'Chat & Kontak', placeholder: 'cs@tokokita.com' },
  { value: 'PHONE', label: 'Telepon', category: 'Chat & Kontak', placeholder: '021-1234567 / 0812...' },
  { value: 'OTHER', label: 'Lainnya', category: 'Website & Lainnya', placeholder: 'Username / Tautan Akun' },
];

export const parseSocialMediaList = (raw?: string | null): SocialMediaItem[] => {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item: any) => ({
        platform: (item.platform || 'OTHER') as SocialPlatform,
        value: item.value || item.handle || item.url || '',
      })).filter((i) => i.value.trim() !== '');
    }
  } catch {
    return [{ platform: 'OTHER', value: raw.trim() }];
  }
  return [];
};

export interface PromoBannerItem {
  icon: string;
  text: string;
}

export const DEFAULT_PROMO_BANNER_ITEMS: PromoBannerItem[] = [
  {
    icon: '✨',
    text: 'Selamat Datang di {outletName}! Nikmati Pelayanan Cepat & Belanja Menyenangkan.',
  },
  {
    icon: '💳',
    text: 'Menerima Berbagai Tender Pembayaran: QRIS Dinamis, Kartu Debit/Kredit EDC, Transfer & Tunai.',
  },
  {
    icon: '🎁',
    text: 'Kumpulkan Reward Poin Tiap Belanja & Dapatkan Penawaran Diskon Spesial Eksklusif Member!',
  },
  {
    icon: '🛍️',
    text: 'Periksa Kembali Barang Belanjaan & Struk Pembayaran Anda Sebelum Meninggalkan Kasir.',
  },
];

export const AVAILABLE_PROMO_ICONS = [
  '✨', '🔥', '💳', '🎁', '🛍️', '⚡', '📢', '🏷️',
  '⭐', '☕', '🍔', '🍕', '🎉', 'ℹ️', '💯', '🛒',
];

export const parsePromoBannerList = (raw?: string | null): PromoBannerItem[] => {
  if (!raw || !raw.trim()) return [...DEFAULT_PROMO_BANNER_ITEMS];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed
        .map((item: any) => ({
          icon: typeof item.icon === 'string' && item.icon.trim() ? item.icon.trim() : '📢',
          text: typeof item.text === 'string' ? item.text : '',
        }))
        .filter((i) => i.text.trim().length > 0);
    }
  } catch {
    return [
      { icon: '🔥', text: raw.trim() },
      ...DEFAULT_PROMO_BANNER_ITEMS,
    ];
  }
  return [...DEFAULT_PROMO_BANNER_ITEMS];
};

export const parsePromoMediaUrls = (raw?: string | null): string[] => {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((item) => typeof item === 'string' && item.trim().length > 0);
      }
    } catch {
      // Fallback to single string
    }
  }
  return [trimmed];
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
  const [promoImageUrlInput, setPromoImageUrlInput] = useState('');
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
    promoImageList: string[];
    promoBannerText: string;
    promoBannerList: PromoBannerItem[];
    enableCustomerRating: boolean;
    customerRatingTimeoutSeconds: number;
    timezone: string;
    allowNegativeStockMode: 'INHERIT' | 'ALLOW' | 'BLOCK';
    allocationPolicy: 'FIFO' | 'FEFO' | 'LIFO';
    outletType: OutletType;
    restaurantPaymentTiming: RestaurantPaymentTiming;
    enableServiceCharge: boolean;
    serviceChargeRate: number;
    serviceChargeScope: ServiceChargeScope;
    taxCalculationBase: TaxCalculationBase;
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
    promoImageList: [],
    promoBannerText: '',
    promoBannerList: [...DEFAULT_PROMO_BANNER_ITEMS],
    enableCustomerRating: true,
    customerRatingTimeoutSeconds: 10,
    timezone: 'Asia/Makassar',
    allowNegativeStockMode: 'INHERIT',
    allocationPolicy: 'FIFO',
    outletType: 'RETAIL',
    restaurantPaymentTiming: 'PAY_LATER',
    enableServiceCharge: false,
    serviceChargeRate: 0,
    serviceChargeScope: 'DINE_IN_ONLY',
    taxCalculationBase: 'AFTER_SERVICE_CHARGE',
    isDefault: false,
    isHeadquarters: false,
    socialMediaList: [],
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const logoFileRef = useRef<HTMLInputElement>(null);
  const promoMediaFileRef = useRef<HTMLInputElement>(null);

  // Handle Promo Media File Upload (Multi-Image / Single-Video)
  const handlePromoMediaFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (outletForm.promoMediaType === 'VIDEO') {
      // Video is strictly limited to 1 file
      const file = files[0];
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) {
        const msg = locale === 'id' ? 'Ukuran file video promosi maksimal 25MB' : 'Promo video file size must be under 25MB';
        setFormError(msg);
        showNotification('error', msg);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setOutletForm((prev) => ({
          ...prev,
          promoMediaUrl: reader.result as string,
          promoImageList: [],
        }));
      };
      reader.readAsDataURL(file);
    } else {
      // Images: supports multiple image files
      const fileArr = Array.from(files);
      const validFiles = fileArr.filter((file) => {
        if (file.size > 10 * 1024 * 1024) {
          const msg = locale === 'id' ? `Ukuran gambar ${file.name} melebihi 10MB` : `Image ${file.name} exceeds 10MB`;
          setFormError(msg);
          showNotification('error', msg);
          return false;
        }
        return true;
      });

      if (validFiles.length === 0) return;

      Promise.all(
        validFiles.map((f) => {
          return new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.readAsDataURL(f);
          });
        })
      ).then((newImgs) => {
        setOutletForm((prev) => {
          const updated = [...prev.promoImageList, ...newImgs];
          return {
            ...prev,
            promoImageList: updated,
            promoMediaUrl: updated.length === 1 ? updated[0] || '' : JSON.stringify(updated),
          };
        });
      });
    }

    // Reset input value so same files can be re-selected if desired
    e.target.value = '';
  };

  // Add Promo Image URL
  const handleAddPromoImageUrl = () => {
    const trimmed = promoImageUrlInput.trim();
    if (!trimmed) return;
    setOutletForm((prev) => {
      const updated = [...prev.promoImageList, trimmed];
      return {
        ...prev,
        promoImageList: updated,
        promoMediaUrl: updated.length === 1 ? updated[0] || '' : JSON.stringify(updated),
      };
    });
    setPromoImageUrlInput('');
  };

  // Remove Single Promo Image
  const handleRemovePromoImage = (indexToRemove: number) => {
    setOutletForm((prev) => {
      const updated = prev.promoImageList.filter((_, idx) => idx !== indexToRemove);
      return {
        ...prev,
        promoImageList: updated,
        promoMediaUrl: updated.length === 0 ? '' : updated.length === 1 ? updated[0] || '' : JSON.stringify(updated),
      };
    });
  };

  // Clear All Promo Images
  const handleClearAllPromoImages = () => {
    setOutletForm((prev) => ({
      ...prev,
      promoImageList: [],
      promoMediaUrl: '',
    }));
  };

  // Handle Logo File Upload
  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        const msg = locale === 'id' ? 'Ukuran logo maksimal 5MB' : 'Logo image size must be under 5MB';
        setFormError(msg);
        showNotification('error', msg);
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
    isDistributionCenter: false,
  });

  // Modal State: Edit Warehouse
  const [editWarehouseModalOpen, setEditWarehouseModalOpen] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState<{
    id: string;
    code: string;
    name: string;
    isDefault: boolean;
    isSalesWarehouse: boolean;
    isDistributionCenter: boolean;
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
          label: locale === 'id' ? 'Renovasi' : 'Renovation',
          style: { background: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', border: '1px solid rgba(245, 158, 11, 0.35)', fontWeight: 700, fontSize: '10px' },
        };
      case 'TEMPORARILY_CLOSED':
        return {
          label: locale === 'id' ? 'Tutup Sementara' : 'Temp. Closed',
          style: { background: 'var(--color-danger-bg)', color: 'var(--color-danger-text)', border: '1px solid rgba(239, 68, 68, 0.3)', fontWeight: 700, fontSize: '10px' },
        };
      case 'COMING_SOON':
        return {
          label: locale === 'id' ? 'Segera Hadir' : 'Coming Soon',
          style: { background: 'rgba(139, 92, 246, 0.15)', color: '#7c3aed', border: '1px solid rgba(139, 92, 246, 0.35)', fontWeight: 700, fontSize: '10px' },
        };
      case 'INACTIVE':
        return {
          label: locale === 'id' ? 'Diarsipkan' : 'Archived',
          style: { background: 'rgba(107, 114, 128, 0.15)', color: '#6b7280', border: '1px solid rgba(107, 114, 128, 0.3)', fontWeight: 700, fontSize: '10px' },
        };
      case 'ACTIVE':
      default:
        return {
          label: locale === 'id' ? 'Aktif' : 'Active',
          style: { background: 'var(--color-success-bg)', color: 'var(--color-success-text)', border: '1px solid rgba(16, 185, 129, 0.35)', fontWeight: 700, fontSize: '10px' },
        };
    }
  };

  // Open Create Outlet Modal
  const openCreateOutlet = () => {
    setEditingOutletId(null);
    setPromoImageUrlInput('');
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
      promoImageList: [],
      promoBannerText: '',
      promoBannerList: [...DEFAULT_PROMO_BANNER_ITEMS],
      enableCustomerRating: true,
      customerRatingTimeoutSeconds: 10,
      timezone: 'Asia/Makassar',
      allowNegativeStockMode: 'INHERIT',
      allocationPolicy: 'FIFO',
      outletType: 'RETAIL',
      restaurantPaymentTiming: 'PAY_LATER',
      enableServiceCharge: false,
      serviceChargeRate: 5,
      serviceChargeScope: 'DINE_IN_ONLY',
      taxCalculationBase: 'AFTER_SERVICE_CHARGE',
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
    const parsedPromoList = parsePromoBannerList((outlet as any).promoBannerText);
    const mediaType = ((outlet as any).promoMediaType as 'IMAGE' | 'VIDEO') || 'IMAGE';
    const rawMediaUrl = (outlet as any).promoMediaUrl || '';
    const parsedImages = mediaType === 'IMAGE' ? parsePromoMediaUrls(rawMediaUrl) : [];
    setPromoImageUrlInput('');
    setOutletForm({
      code: outlet.code,
      name: outlet.name,
      status: (outlet.status as OutletStatusType) || 'ACTIVE',
      address: outlet.address || '',
      phone: outlet.phone || '',
      email: outlet.email || '',
      logoUrl: outlet.logoUrl || '',
      promoMediaUrl: rawMediaUrl,
      promoMediaType: mediaType,
      promoImageList: parsedImages,
      promoBannerText: (outlet as any).promoBannerText || '',
      promoBannerList: parsedPromoList,
      enableCustomerRating: outlet.enableCustomerRating !== false,
      customerRatingTimeoutSeconds: outlet.customerRatingTimeoutSeconds || 10,
      timezone: outlet.timezone || 'Asia/Makassar',
      allowNegativeStockMode: (outlet as any).allowNegativeStockMode || 'INHERIT',
      allocationPolicy: outlet.allocationPolicy || 'FIFO',
      outletType: (outlet.outletType as OutletType) || 'RETAIL',
      restaurantPaymentTiming: (outlet.restaurantPaymentTiming as RestaurantPaymentTiming) || 'PAY_LATER',
      enableServiceCharge: !!outlet.enableServiceCharge,
      serviceChargeRate: typeof outlet.serviceChargeRate === 'number' ? outlet.serviceChargeRate : 0,
      serviceChargeScope: (outlet.serviceChargeScope as ServiceChargeScope) || 'DINE_IN_ONLY',
      taxCalculationBase: (outlet.taxCalculationBase as TaxCalculationBase) || 'AFTER_SERVICE_CHARGE',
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
      const msg = locale === 'id' ? 'Kode dan Nama Outlet wajib diisi' : 'Outlet code and name are required';
      setFormError(msg);
      showNotification('error', msg);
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
      let finalPromoMediaUrl = '';
      if (outletForm.promoMediaType === 'VIDEO') {
        finalPromoMediaUrl = outletForm.promoMediaUrl.trim();
      } else {
        if (outletForm.promoImageList.length === 1) {
          finalPromoMediaUrl = outletForm.promoImageList[0] || '';
        } else if (outletForm.promoImageList.length > 1) {
          finalPromoMediaUrl = JSON.stringify(outletForm.promoImageList);
        } else {
          finalPromoMediaUrl = outletForm.promoMediaUrl.trim();
        }
      }

      const validPromoItems = outletForm.promoBannerList.filter((p) => p.text.trim().length > 0);
      const payload: any = {
        ...outletForm,
        promoMediaUrl: finalPromoMediaUrl || null,
        promoMediaType: outletForm.promoMediaType,
        promoBannerText:
          validPromoItems.length > 0 ? JSON.stringify(validPromoItems) : null,
        socialMedia:
          outletForm.socialMediaList.filter((s) => s.value.trim()).length > 0
            ? JSON.stringify(outletForm.socialMediaList.filter((s) => s.value.trim()))
            : null,
      };
      delete payload.promoBannerList;
      delete payload.socialMediaList;
      delete payload.promoImageList;

      if (editingOutletId) {
        delete payload.code;
        await api.put(`/company/outlets/${editingOutletId}`, payload);
        showNotification('success', locale === 'id' ? 'Data outlet berhasil diperbarui' : 'Outlet data updated successfully');
      } else {
        await api.post('/company/outlets', payload);
        showNotification('success', locale === 'id' ? 'Outlet baru berhasil ditambahkan' : 'New outlet added successfully');
      }
      setOutletModalOpen(false);
      loadOutlets();
    } catch (err: any) {
      const rawMsg = err.message || '';
      let errMsg = rawMsg || (locale === 'id' ? 'Gagal menyimpan outlet' : 'Failed to save outlet');
      if (rawMsg.toLowerCase().includes('already exists') || rawMsg.toLowerCase().includes('sudah digunakan')) {
        errMsg = locale === 'id'
          ? `Kode outlet "${outletForm.code}" sudah digunakan oleh outlet lain, silakan gunakan kode lain.`
          : `Outlet code "${outletForm.code}" already exists, please use a different code.`;
      }
      setFormError(errMsg);
      showNotification('error', errMsg);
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
        isDistributionCenter: warehouseForm.isDistributionCenter,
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
      isDistributionCenter: !!w.isDistributionCenter,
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
        isDistributionCenter: editingWarehouse.isDistributionCenter,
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
              { key: 'ACTIVE', label: locale === 'id' ? 'Aktif' : 'Active' },
              { key: 'RENOVATION', label: locale === 'id' ? 'Renovasi' : 'Renovation' },
              { key: 'TEMPORARILY_CLOSED', label: locale === 'id' ? 'Tutup Sementara' : 'Temp. Closed' },
              { key: 'COMING_SOON', label: locale === 'id' ? 'Segera Hadir' : 'Coming Soon' },
              { key: 'INACTIVE', label: locale === 'id' ? 'Diarsipkan' : 'Archived' },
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
            placeholder={locale === 'id' ? 'Cari nama, kode, alamat outlet...' : 'Search outlet name, code, address...'}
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
                          {o.isHeadquarters && (
                            <span className="badge" style={{ fontSize: '9px', padding: '1px 5px', background: 'rgba(99, 102, 241, 0.15)', color: '#6366f1', border: '1px solid rgba(99, 102, 241, 0.3)', fontWeight: 700 }}>
                              HQ
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '4px', flexWrap: 'wrap' }}>
                          <span className="badge badge-primary" style={{ fontSize: '10px' }}>{o.code}</span>
                          {o.outletType === 'RESTAURANT' ? (
                            <span
                              className="badge"
                              style={{
                                background: 'rgba(249, 115, 22, 0.15)',
                                color: 'var(--color-warning-text)',
                                border: '1px solid rgba(249, 115, 22, 0.35)',
                                fontSize: '10px',
                                fontWeight: 700,
                              }}
                              title={locale === 'id' ? 'Mode Restoran / F&B (Meja, KDS, Open Bill)' : 'Restaurant / F&B Mode'}
                            >
                              {locale === 'id' ? 'Restoran / F&B' : 'Restaurant'}
                            </span>
                          ) : (
                            <span
                              className="badge"
                              style={{
                                background: 'rgba(14, 165, 233, 0.12)',
                                color: 'var(--brand-ocean)',
                                border: '1px solid rgba(14, 165, 233, 0.3)',
                                fontSize: '10px',
                                fontWeight: 700,
                              }}
                              title={locale === 'id' ? 'Mode Ritel (Scan & Bayar Langsung)' : 'Retail Mode'}
                            >
                              {locale === 'id' ? 'Retail' : 'Retail'}
                            </span>
                          )}
                          <span className="badge" style={statusBadge.style}>
                            {statusBadge.label}
                          </span>
                          <span className="badge" style={{ backgroundColor: 'var(--color-info-bg)', color: 'var(--brand-ocean)', fontSize: '10px', fontWeight: 700 }}>
                            {o.allocationPolicy || 'FIFO'}
                          </span>
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'rgba(139, 92, 246, 0.12)',
                              color: '#7c3aed',
                              border: '1px solid rgba(139, 92, 246, 0.25)',
                              fontSize: '10px',
                              fontWeight: 700,
                            }}
                            title={locale === 'id' ? `Zona Waktu: ${o.timezone || 'Asia/Makassar'}` : `Timezone: ${o.timezone || 'Asia/Makassar'}`}
                          >
                            {(o.timezone || 'Asia/Makassar').replace('Asia/', '')}
                          </span>
                          {o.outletType === 'RESTAURANT' && (
                            <span
                              className="badge"
                              style={{
                                background: 'var(--color-success-bg)',
                                color: 'var(--color-success-text)',
                                border: '1px solid rgba(16, 185, 129, 0.3)',
                                fontSize: '10px',
                                fontWeight: 700,
                              }}
                            >
                              {o.restaurantPaymentTiming === 'PAY_FIRST'
                                ? (locale === 'id' ? 'Bayar di Awal (Pay First)' : 'Pay First')
                                : (locale === 'id' ? 'Open Bill (Pay Later)' : 'Open Bill')}
                              {o.enableServiceCharge && o.serviceChargeRate ? ` • SC ${o.serviceChargeRate}%` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => openEditOutlet(o)}
                        className="btn btn-ghost btn-sm"
                        style={{ flexShrink: 0 }}
                      >
                        {t('common.edit')}
                      </button>
                    </div>
                  </div>

                  {/* Outlet Contact Details */}
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px', lineHeight: 1.6, overflow: 'hidden' }}>
                    {o.address && <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={o.address}>{o.address}</div>}
                    {o.phone && <div>{o.phone}</div>}
                    {o.email && <div>{o.email}</div>}

                    {/* Social Media Badges */}
                    {(() => {
                      const smList = parseSocialMediaList((o as any).socialMedia);
                      if (smList.length === 0) return null;
                      return (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                          {smList.map((sm, smIdx) => (
                            <span
                              key={smIdx}
                              className="badge"
                              style={{
                                fontSize: '11px',
                                padding: '2px 8px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                background: 'var(--color-info-bg)',
                                color: 'var(--text-main)',
                                border: '1px solid rgba(56, 189, 248, 0.25)',
                                borderRadius: 'var(--radius-full)',
                              }}
                            >
                              <SocialMediaIcon platform={sm.platform} size={13} />
                              <span>{sm.value}</span>
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Storage Warehouses Section */}
                  <div style={{ marginTop: '14px', borderTop: '1px solid var(--border-subtle)', paddingTop: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                        {t('outlet.warehouses')} ({o.warehouses?.length || 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetOutletId(o.id);
                          setWarehouseForm({ code: `WH-${Date.now().toString().slice(-4)}`, name: '', isDefault: false, isSalesWarehouse: true, isDistributionCenter: false });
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
                                      {locale === 'id' ? 'Utama' : 'Primary'}
                                    </span>
                                  )}
                                  {w.isDistributionCenter && (
                                    <span className="badge badge-primary" style={{ fontSize: '9px', padding: '1px 5px', fontWeight: 700 }} title={locale === 'id' ? 'Distribution Center (DC / Gudang Pusat)' : 'Distribution Center'}>
                                      DC
                                    </span>
                                  )}
                                  {w.isSalesWarehouse ? (
                                    <span className="badge" style={{ fontSize: '9px', padding: '1px 5px', background: 'var(--color-info-bg)', color: 'var(--brand-ocean)', border: '1px solid rgba(37, 141, 203, 0.3)' }} title={locale === 'id' ? 'Bisa dipilih di Kasir POS' : 'Selectable in POS cashier'}>
                                      ✓ POS Sales
                                    </span>
                                  ) : (
                                    <span className="badge" style={{ fontSize: '9px', padding: '1px 5px', background: 'var(--bg-canvas)', color: 'var(--text-subtle)' }} title={locale === 'id' ? 'Gudang penyimpanan / transit' : 'Storage warehouse'}>
                                      {locale === 'id' ? 'Simpan' : 'Storage'}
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
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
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
                        {t('outlet.registers')} ({o.registers?.length || 0})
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
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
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

            {/* Tipe Operasional & Status Outlet */}
            <div className="grid-2" style={{ marginBottom: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600 }}>
                  {locale === 'id' ? 'Tipe Operasional Outlet *' : 'Outlet Operational Type *'}
                </label>
                <select
                  className="form-select"
                  value={outletForm.outletType}
                  onChange={(e) => setOutletForm((prev) => ({ ...prev, outletType: e.target.value as OutletType }))}
                >
                  <option value="RETAIL">
                    {locale === 'id' ? 'Retail / Toko Ritel (Default)' : 'Retail Store (Default)'}
                  </option>
                  <option value="RESTAURANT">
                    {locale === 'id' ? 'Restoran / Cafe / F&B' : 'Restaurant / Cafe / F&B'}
                  </option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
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
            </div>

            {/* Zona Waktu Operasional Outlet */}
            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>
                {locale === 'id' ? 'Zona Waktu Operasional (Timezone) *' : 'Operational Timezone *'}
              </label>
              <select
                className="form-select"
                value={outletForm.timezone}
                onChange={(e) => setOutletForm((prev) => ({ ...prev, timezone: e.target.value }))}
                required
              >
                <optgroup label={locale === 'id' ? 'Indonesia' : 'Indonesia Timezones'}>
                  <option value="Asia/Makassar">
                    Asia/Makassar — WITA (UTC+8: Makassar, Bali, Balikpapan, Manado) [Default]
                  </option>
                  <option value="Asia/Jakarta">
                    Asia/Jakarta — WIB (UTC+7: Jakarta, Bandung, Surabaya, Medan)
                  </option>
                  <option value="Asia/Jayapura">
                    Asia/Jayapura — WIT (UTC+9: Jayapura, Ambon, Sorong)
                  </option>
                </optgroup>
                <optgroup label={locale === 'id' ? 'Internasional / Sekitar' : 'Regional & International'}>
                  <option value="Asia/Singapore">Asia/Singapore (UTC+8)</option>
                  <option value="Asia/Kuala_Lumpur">Asia/Kuala_Lumpur (UTC+8)</option>
                  <option value="Asia/Bangkok">Asia/Bangkok (UTC+7)</option>
                  <option value="Asia/Tokyo">Asia/Tokyo (UTC+9)</option>
                  <option value="Australia/Perth">Australia/Perth (UTC+8)</option>
                  <option value="UTC">UTC (Coordinated Universal Time)</option>
                </optgroup>
              </select>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                {locale === 'id'
                  ? 'Zona waktu outlet digunakan untuk jam transaksi, pergantian hari nomor antrean Take-Away, jam cetak struk kasir, dan penomoran dokumen POS.'
                  : 'Outlet timezone is used for transaction timestamps, daily queue reset, thermal receipt printing, and POS document sequencing.'}
              </p>
            </div>

            {/* Konfigurasi Operasional Restoran (Muncul hanya jika outletType === 'RESTAURANT') */}
            {outletForm.outletType === 'RESTAURANT' && (
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'rgba(249, 115, 22, 0.06)',
                  border: '1px solid rgba(249, 115, 22, 0.35)',
                  marginBottom: '16px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-warning-text)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>{locale === 'id' ? 'Konfigurasi Operasional Restoran & F&B' : 'Restaurant & F&B Operational Configuration'}</span>
                  </span>
                  <span className="badge" style={{ background: 'rgba(249, 115, 22, 0.15)', color: 'var(--color-warning-text)', fontSize: '10px', fontWeight: 700 }}>
                    {locale === 'id' ? 'Aktif untuk POS & KDS Cabang Ini' : 'Active for this Outlet POS & KDS'}
                  </span>
                </div>

                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '12px', lineHeight: 1.5 }}>
                  {locale === 'id'
                    ? 'Saat kasir membuka POS pada outlet ini, tampilan otomatis menyesuaikan dengan fitur Denah Meja, Open Bill, Modifier/Add-on, dan pengiriman pesanan ke layar KDS Dapur.'
                    : 'When POS is opened for this outlet, the interface adapts with Table Floor Plan, Open Bill, Modifiers/Add-ons, and KDS Kitchen routing.'}
                </p>

                {/* Alur Pembayaran Default Restoran */}
                <div className="form-group" style={{ marginBottom: '14px' }}>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 700 }}>
                    {locale === 'id' ? 'Alur Pembayaran Utama (Payment Timing)' : 'Default Payment Timing Mode'}
                  </label>
                  <select
                    className="form-select form-select-sm"
                    value={outletForm.restaurantPaymentTiming}
                    onChange={(e) => setOutletForm((prev) => ({ ...prev, restaurantPaymentTiming: e.target.value as RestaurantPaymentTiming }))}
                  >
                    <option value="PAY_LATER">
                      {locale === 'id' ? 'Bayar di Akhir / Open Bill (Dine-in Meja makan dulu, bayar belakangan)' : 'Pay Later / Open Bill (Table Service)'}
                    </option>
                    <option value="PAY_FIRST">
                      {locale === 'id' ? 'Bayar di Kasir / Pay First (Counter Service / Fast Casual — langsung bayar & masuk KDS)' : 'Pay First / Counter Service (Fast Casual)'}
                    </option>
                  </select>
                </div>

                {/* Service Charge Configuration */}
                <div
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: outletForm.enableServiceCharge ? '12px' : '0' }}>
                    <div>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                        {locale === 'id' ? 'Biaya Layanan Restoran (Service Charge)' : 'Restaurant Service Charge'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {locale === 'id'
                          ? 'Tambahkan persentase Service Charge otomatis pada tagihan pelanggan'
                          : 'Automatically apply Service Charge percentage to customer bills'}
                      </div>
                    </div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={outletForm.enableServiceCharge}
                        onChange={(e) => setOutletForm((prev) => ({ ...prev, enableServiceCharge: e.target.checked }))}
                      />
                      <span style={{ fontSize: '12px', fontWeight: 700, color: outletForm.enableServiceCharge ? 'var(--color-success)' : 'var(--text-muted)' }}>
                        {outletForm.enableServiceCharge ? (locale === 'id' ? 'Aktif' : 'Enabled') : (locale === 'id' ? 'Nonaktif' : 'Disabled')}
                      </span>
                    </label>
                  </div>

                  {outletForm.enableServiceCharge && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '10px' }}>
                      <div className="grid-2">
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={{ fontSize: '11px', fontWeight: 600 }}>
                            {locale === 'id' ? 'Tarif Service Charge (%)' : 'Service Charge Rate (%)'}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.1"
                            className="form-input form-input-sm"
                            value={outletForm.serviceChargeRate}
                            onChange={(e) => setOutletForm((prev) => ({ ...prev, serviceChargeRate: Math.max(0, Number(e.target.value) || 0) }))}
                          />
                        </div>

                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={{ fontSize: '11px', fontWeight: 600 }}>
                            {locale === 'id' ? 'Cakupan Layanan (Scope)' : 'Service Charge Scope'}
                          </label>
                          <select
                            className="form-select form-select-sm"
                            value={outletForm.serviceChargeScope}
                            onChange={(e) => setOutletForm((prev) => ({ ...prev, serviceChargeScope: e.target.value as ServiceChargeScope }))}
                          >
                            <option value="DINE_IN_ONLY">
                              {locale === 'id' ? 'Hanya Dine-In (Makan di Tempat)' : 'Dine-In Only'}
                            </option>
                            <option value="DINE_IN_AND_TAKEAWAY">
                              {locale === 'id' ? 'Dine-In + Takeaway (Bungkus)' : 'Dine-In + Takeaway'}
                            </option>
                          </select>
                        </div>
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontSize: '11px', fontWeight: 600 }}>
                          {locale === 'id' ? 'Dasar Perhitungan Pajak (PB1 / PPN)' : 'Tax Calculation Base (PB1 / VAT)'}
                        </label>
                        <select
                          className="form-select form-select-sm"
                          value={outletForm.taxCalculationBase}
                          onChange={(e) => setOutletForm((prev) => ({ ...prev, taxCalculationBase: e.target.value as TaxCalculationBase }))}
                        >
                          <option value="AFTER_SERVICE_CHARGE">
                            {locale === 'id'
                              ? 'Default: Pajak dihitung SETELAH Service Charge ((Subtotal - Diskon + Service Charge) × Pajak)'
                              : 'Default: Tax calculated AFTER Service Charge ((Subtotal - Discount + SC) × Tax)'}
                          </option>
                          <option value="BEFORE_SERVICE_CHARGE">
                            {locale === 'id'
                              ? 'Alternatif: Pajak dihitung TANPA Service Charge ((Subtotal - Diskon) × Pajak)'
                              : 'Alternative: Tax calculated BEFORE Service Charge ((Subtotal - Discount) × Tax)'}
                          </option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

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

            {/* Social Media & Online Stores Section with Reordering and Live Preview */}
            <div style={{ padding: '14px', borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {locale === 'id' ? 'Akun Marketplace, Food Delivery, Medsos & Kontak' : 'Marketplace, Food Delivery, Social & Contacts'}
                  </span>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    {locale === 'id'
                      ? 'Atur profil Shopee, Tokopedia, GoFood, GrabFood, Instagram, WhatsApp. Urutan bisa diatur dengan tombol panah.'
                      : 'Configure Shopee, Tokopedia, GoFood, GrabFood, Instagram, WhatsApp. Reorder with arrow buttons.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setOutletForm((prev) => ({
                      ...prev,
                      socialMediaList: [...prev.socialMediaList, { platform: 'SHOPEE', value: '' }],
                    }))
                  }
                  className="btn btn-secondary btn-xs"
                  style={{ fontSize: '11px', padding: '4px 10px', fontWeight: 700, flexShrink: 0 }}
                >
                  + {locale === 'id' ? 'Tambah Akun' : 'Add Account'}
                </button>
              </div>

              {/* Quick Add Preset Buttons */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', fontWeight: 700, textTransform: 'uppercase' }}>
                  {locale === 'id' ? 'Tambah Cepat:' : 'Quick Add:'}
                </span>
                {[
                  { platform: 'SHOPEE' as SocialPlatform, label: 'Shopee' },
                  { platform: 'TOKOPEDIA' as SocialPlatform, label: 'Tokopedia' },
                  { platform: 'TIKTOKSHOP' as SocialPlatform, label: 'TikTok Shop' },
                  { platform: 'GOFOOD' as SocialPlatform, label: 'GoFood' },
                  { platform: 'GRABFOOD' as SocialPlatform, label: 'GrabFood' },
                  { platform: 'WHATSAPP' as SocialPlatform, label: 'WhatsApp' },
                  { platform: 'INSTAGRAM' as SocialPlatform, label: 'Instagram' },
                  { platform: 'TIKTOK' as SocialPlatform, label: 'TikTok' },
                ].map((preset) => {
                  const alreadyAdded = outletForm.socialMediaList.some((sm) => sm.platform === preset.platform);
                  return (
                    <button
                      key={preset.platform}
                      type="button"
                      className="btn btn-ghost btn-xs"
                      style={{
                        fontSize: '11px',
                        padding: '2px 7px',
                        background: alreadyAdded ? 'var(--color-info-bg)' : 'var(--bg-card)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 'var(--radius-full)',
                        fontWeight: alreadyAdded ? 700 : 500,
                      }}
                      onClick={() => {
                        setOutletForm((prev) => ({
                          ...prev,
                          socialMediaList: [...prev.socialMediaList, { platform: preset.platform, value: '' }],
                        }));
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {outletForm.socialMediaList.length === 0 ? (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic', padding: '10px', textAlign: 'center', background: 'var(--bg-card)', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--border-subtle)' }}>
                  {locale === 'id'
                    ? 'Belum ada akun toko online / medsos ditambahkan. Klik tombol "Tambah Akun" atau pilih tombol Tambah Cepat di atas.'
                    : 'No online store or social media accounts added. Click "+ Add Account" or pick a quick preset above.'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                  {outletForm.socialMediaList.map((sm, smIdx) => {
                    const currentOpt = SOCIAL_PLATFORM_OPTIONS.find((o) => o.value === sm.platform);
                    const placeholder = currentOpt?.placeholder || 'Username / URL Akun';

                    return (
                      <div
                        key={smIdx}
                        style={{
                          display: 'flex',
                          gap: '8px',
                          alignItems: 'center',
                          background: 'var(--bg-card)',
                          padding: '8px 10px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        {/* Icon Preview */}
                        <div style={{ width: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <SocialMediaIcon platform={sm.platform} size={18} />
                        </div>

                        {/* Platform Selector Grouped */}
                        <select
                          className="form-select form-select-sm"
                          style={{ width: '160px', flexShrink: 0, fontSize: '12px', fontWeight: 600 }}
                          value={sm.platform}
                          onChange={(e) => {
                            const nextList = [...outletForm.socialMediaList];
                            const target = nextList[smIdx];
                            if (target) {
                              target.platform = (e.target.value as SocialPlatform) || 'OTHER';
                            }
                            setOutletForm((prev) => ({ ...prev, socialMediaList: nextList }));
                          }}
                        >
                          <optgroup label="Marketplace / Online Shop">
                            <option value="SHOPEE">Shopee</option>
                            <option value="TOKOPEDIA">Tokopedia</option>
                            <option value="TIKTOKSHOP">TikTok Shop</option>
                            <option value="LAZADA">Lazada</option>
                            <option value="BLIBLI">Blibli</option>
                          </optgroup>
                          <optgroup label="Food Delivery">
                            <option value="GOFOOD">GoFood</option>
                            <option value="GRABFOOD">GrabFood</option>
                            <option value="SHOPEEFOOD">ShopeeFood</option>
                          </optgroup>
                          <optgroup label={locale === 'id' ? "Media Sosial" : "Social Media"}>
                            <option value="INSTAGRAM">Instagram</option>
                            <option value="TIKTOK">TikTok</option>
                            <option value="FACEBOOK">Facebook</option>
                            <option value="YOUTUBE">YouTube</option>
                            <option value="TWITTER">X / Twitter</option>
                          </optgroup>
                          <optgroup label={locale === 'id' ? "Chat & Kontak" : "Chat & Contact"}>
                            <option value="WHATSAPP">WhatsApp</option>
                            <option value="EMAIL">Email</option>
                            <option value="PHONE">{locale === 'id' ? "Telepon" : "Phone"}</option>
                            <option value="WEBSITE">Website</option>
                            <option value="OTHER">{locale === 'id' ? "Lainnya" : "Other"}</option>
                          </optgroup>
                        </select>

                        {/* Input Value */}
                        <input
                          type="text"
                          className="form-input form-input-sm"
                          style={{ flex: 1, fontSize: '12px' }}
                          placeholder={placeholder}
                          value={sm.value}
                          onChange={(e) => {
                            const nextList = [...outletForm.socialMediaList];
                            const target = nextList[smIdx];
                            if (target) {
                              target.value = e.target.value;
                            }
                            setOutletForm((prev) => ({ ...prev, socialMediaList: nextList }));
                          }}
                        />

                        {/* Up / Down Reorder Buttons */}
                        <div style={{ display: 'flex', gap: '2px' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            style={{ padding: '2px 6px', height: '28px', opacity: smIdx === 0 ? 0.3 : 1 }}
                            disabled={smIdx === 0}
                            title={locale === 'id' ? "Pindah ke Atas" : 'Move Up'}
                            onClick={() => {
                              if (smIdx === 0) return;
                              setOutletForm((prev) => {
                                const nextList = [...prev.socialMediaList];
                                const temp = nextList[smIdx - 1];
                                const current = nextList[smIdx];
                                if (temp && current) {
                                  nextList[smIdx - 1] = current;
                                  nextList[smIdx] = temp;
                                }
                                return { ...prev, socialMediaList: nextList };
                              });
                            }}
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            style={{ padding: '2px 6px', height: '28px', opacity: smIdx === outletForm.socialMediaList.length - 1 ? 0.3 : 1 }}
                            disabled={smIdx === outletForm.socialMediaList.length - 1}
                            title={locale === 'id' ? "Pindah ke Bawah" : 'Move Down'}
                            onClick={() => {
                              if (smIdx >= outletForm.socialMediaList.length - 1) return;
                              setOutletForm((prev) => {
                                const nextList = [...prev.socialMediaList];
                                const temp = nextList[smIdx + 1];
                                const current = nextList[smIdx];
                                if (temp && current) {
                                  nextList[smIdx + 1] = current;
                                  nextList[smIdx] = temp;
                                }
                                return { ...prev, socialMediaList: nextList };
                              });
                            }}
                          >
                            ▼
                          </button>
                        </div>

                        {/* Delete Button */}
                        <button
                          type="button"
                          onClick={() => {
                            setOutletForm((prev) => ({
                              ...prev,
                              socialMediaList: prev.socialMediaList.filter((_, i) => i !== smIdx),
                            }));
                          }}
                          className="btn btn-ghost btn-xs"
                          style={{ color: 'var(--color-danger)', padding: '2px 6px', height: '28px' }}
                          title={locale === 'id' ? "Hapus baris akun" : "Remove account row"}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Preview of Badges */}
              {outletForm.socialMediaList.filter((s) => s.value.trim()).length > 0 && (
                <div style={{ background: 'var(--bg-card)', padding: '10px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, marginBottom: '6px', letterSpacing: '0.5px' }}>
                    {locale === 'id' ? 'Pratinjau Urutan Badge di Kartu Toko & Layar Pelanggan' : 'Live Badges Preview on Store Card & Customer Display'}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {outletForm.socialMediaList
                      .filter((s) => s.value.trim())
                      .map((sm, smIdx) => (
                        <span
                          key={smIdx}
                          className="badge"
                          style={{
                            fontSize: '11px',
                            padding: '3px 9px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            background: 'var(--color-info-bg)',
                            color: 'var(--text-main)',
                            border: '1px solid rgba(56, 189, 248, 0.25)',
                            borderRadius: 'var(--radius-full)',
                            fontWeight: 600,
                          }}
                        >
                          <SocialMediaIcon platform={sm.platform} size={14} />
                          <span>{sm.value}</span>
                        </span>
                      ))}
                  </div>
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
                  {locale === 'id' ? 'Unggah Logo' : 'Upload Logo'}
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
                  {locale === 'id' ? 'Media Promosi Layar Pelanggan (Customer Display)' : 'Customer Display Promo Media'}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Tampil di Layar 2 POS' : 'Displays on POS 2nd Screen'}</span>
              </div>

              <div className="grid-2" style={{ marginBottom: '12px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>{locale === 'id' ? 'Tipe Media' : 'Media Type'}</label>
                  <select
                    className="form-select form-select-sm"
                    value={outletForm.promoMediaType}
                    onChange={(e) => {
                      const newType = e.target.value as 'IMAGE' | 'VIDEO';
                      setOutletForm((prev) => {
                        if (newType === 'VIDEO') {
                          return {
                            ...prev,
                            promoMediaType: 'VIDEO',
                            promoMediaUrl: '',
                            promoImageList: [],
                          };
                        } else {
                          const images = parsePromoMediaUrls(prev.promoMediaUrl);
                          return {
                            ...prev,
                            promoMediaType: 'IMAGE',
                            promoImageList: images,
                            promoMediaUrl: images.length === 1 ? images[0] || '' : images.length > 1 ? JSON.stringify(images) : '',
                          };
                        }
                      });
                    }}
                  >
                    <option value="IMAGE">{locale === 'id' ? 'Gambar / Banner (Bisa > 1 Gambar)' : 'Image / Banner (Multiple Allowed)'}</option>
                    <option value="VIDEO">{locale === 'id' ? 'Video Promosi (Dibatasi 1 Video)' : 'Promo Video (Limited to 1 Video)'}</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>
                    {outletForm.promoMediaType === 'VIDEO'
                      ? (locale === 'id' ? 'Unggah 1 File Video' : 'Upload 1 Video File')
                      : (locale === 'id' ? 'Unggah Gambar (Bisa > 1 File)' : 'Upload Images (> 1 File Allowed)')}
                  </label>
                  <input
                    type="file"
                    ref={promoMediaFileRef}
                    style={{ display: 'none' }}
                    accept={outletForm.promoMediaType === 'VIDEO' ? 'video/*' : 'image/*'}
                    multiple={outletForm.promoMediaType === 'IMAGE'}
                    onChange={handlePromoMediaFileChange}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%', height: '36px' }}
                    onClick={() => promoMediaFileRef.current?.click()}
                  >
                    {outletForm.promoMediaType === 'VIDEO'
                      ? (locale === 'id' ? 'Pilih 1 Video (Maks. 25MB)' : 'Choose 1 Video (Max 25MB)')
                      : (locale === 'id' ? 'Pilih File Gambar (Bisa > 1)' : 'Choose Images (> 1 Allowed)')}
                  </button>
                </div>
              </div>

              {outletForm.promoMediaType === 'IMAGE' ? (
                /* MULTI-IMAGE PROMO MEDIA SECTION */
                <div style={{ marginBottom: '10px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', padding: '12px' }}>
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                    <input
                      type="text"
                      className="form-input form-input-sm"
                      placeholder={locale === 'id' ? 'Atau tempel URL gambar (https://...)' : 'Or paste image URL (https://...)'}
                      value={promoImageUrlInput}
                      onChange={(e) => setPromoImageUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddPromoImageUrl();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ whiteSpace: 'nowrap' }}
                      onClick={handleAddPromoImageUrl}
                    >
                      {locale === 'id' ? 'Tambah URL' : 'Add URL'}
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? `Total Gambar: ${outletForm.promoImageList.length}` : `Total Images: ${outletForm.promoImageList.length}`}
                      {outletForm.promoImageList.length > 1 && (
                        <span style={{ color: 'var(--brand-ocean)', fontWeight: 600, marginLeft: '6px' }}>
                          {locale === 'id' ? 'Otomatis berganti slide setiap 5 detik di Layar 2' : 'Auto-slides every 5s on Customer Display'}
                        </span>
                      )}
                    </div>
                    {outletForm.promoImageList.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        style={{ color: 'var(--color-danger)', fontSize: '11px', padding: '2px 6px' }}
                        onClick={handleClearAllPromoImages}
                      >
                        {locale === 'id' ? 'Hapus Semua' : 'Clear All'}
                      </button>
                    )}
                  </div>

                  {outletForm.promoImageList.length === 0 ? (
                    <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px', border: '1px dashed var(--border-subtle)', borderRadius: '6px' }}>
                      {locale === 'id' ? 'Belum ada gambar promosi. Unggah beberapa gambar sekaligus atau masukkan URL di atas.' : 'No promo images added yet. Upload multiple image files or enter image URLs above.'}
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(105px, 1fr))',
                        gap: '10px',
                        maxHeight: '260px',
                        overflowY: 'auto',
                        padding: '4px',
                      }}
                    >
                      {outletForm.promoImageList.map((imgUrl, imgIdx) => (
                        <div
                          key={`promo-thumb-${imgIdx}`}
                          style={{
                            position: 'relative',
                            aspectRatio: '16/9',
                            background: '#0f172a',
                            borderRadius: '6px',
                            overflow: 'hidden',
                            border: '1px solid var(--border-subtle)',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                          }}
                        >
                          <img
                            src={imgUrl}
                            alt={`Promo ${imgIdx + 1}`}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                          <div
                            style={{
                              position: 'absolute',
                              top: '4px',
                              left: '4px',
                              background: 'rgba(0,0,0,0.7)',
                              color: '#ffffff',
                              fontSize: '10px',
                              fontWeight: 700,
                              padding: '1px 5px',
                              borderRadius: '4px',
                            }}
                          >
                            #{imgIdx + 1}
                          </div>
                          <button
                            type="button"
                            title={locale === 'id' ? 'Hapus gambar ini' : 'Delete this image'}
                            onClick={() => handleRemovePromoImage(imgIdx)}
                            style={{
                              position: 'absolute',
                              top: '4px',
                              right: '4px',
                              width: '20px',
                              height: '20px',
                              borderRadius: '50%',
                              background: 'rgba(239, 68, 68, 0.9)',
                              color: '#ffffff',
                              border: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: 0,
                              lineHeight: 1,
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* SINGLE-VIDEO PROMO MEDIA SECTION */
                <div style={{ marginBottom: '10px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', padding: '12px' }}>
                  <div className="form-group" style={{ marginBottom: '8px' }}>
                    <label className="form-label" style={{ fontSize: '12px' }}>
                      {locale === 'id' ? 'Atau Masukkan URL Video Promosi (Maksimal 1 Video)' : 'Or Enter Promo Video URL (Strictly 1 Video)'}
                    </label>
                    <input
                      type="text"
                      className="form-input form-input-sm"
                      placeholder="https://example.com/promo-video.mp4"
                      value={outletForm.promoMediaUrl}
                      onChange={(e) => setOutletForm((prev) => ({ ...prev, promoMediaUrl: e.target.value }))}
                    />
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                    {locale === 'id' ? 'Media video dibatasi maksimal 1 video promosi. Video akan diputar otomatis tanpa suara (muted, loop) di layar pelanggan.' : 'Video media is strictly limited to 1 video. It will auto-play muted on loop in customer display.'}
                  </div>

                  {outletForm.promoMediaUrl && (
                    <div style={{ textAlign: 'center', padding: '10px', background: '#0f172a', borderRadius: '6px' }}>
                      <video
                        src={outletForm.promoMediaUrl}
                        controls
                        autoPlay
                        muted
                        loop
                        style={{ maxHeight: '160px', maxWidth: '100%', borderRadius: '4px', margin: 'auto', display: 'block' }}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        style={{ color: 'var(--color-danger)', marginTop: '8px' }}
                        onClick={() => setOutletForm((prev) => ({ ...prev, promoMediaUrl: '' }))}
                      >
                        {locale === 'id' ? 'Hapus Video Promosi' : 'Remove Promo Video'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="form-group" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                    {locale === 'id' ? 'Daftar Slogan & Teks Running Banner (Layar Pelanggan)' : 'Customer Display Running Banner & Slogans'}
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ fontSize: '11px', color: 'var(--brand-ocean)' }}
                    onClick={() =>
                      setOutletForm((prev) => ({
                        ...prev,
                        promoBannerList: [...DEFAULT_PROMO_BANNER_ITEMS],
                      }))
                    }
                  >
                    {locale === 'id' ? 'Reset Pesan Bawaan' : 'Reset Defaults'}
                  </button>
                </div>

                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '10px', lineHeight: 1.4 }}>
                  {locale === 'id'
                    ? 'Atur beberapa baris pesan informasi toko, promo, dan tender pembayaran yang berputar di layar kedua pelanggan. Gunakan tag '
                    : 'Manage multiple promotional slogans & notices on customer display. Use tag '}
                  <code
                    style={{
                      background: 'var(--color-info-bg)',
                      color: 'var(--brand-ocean)',
                      padding: '2px 5px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      cursor: 'pointer',
                    }}
                    title={locale === 'id' ? 'Klik untuk tambah teks contoh dengan tag ini' : 'Click to add example with this tag'}
                    onClick={() => {
                      setOutletForm((prev) => ({
                        ...prev,
                        promoBannerList: [
                          ...prev.promoBannerList,
                          { icon: '✨', text: 'Selamat Datang di {outletName}! Belanja hemat & praktis.' },
                        ],
                      }));
                    }}
                  >
                    {'{outletName}'}
                  </code>{' '}
                  {locale === 'id' ? 'untuk menyisipkan nama outlet otomatis.' : 'for dynamic outlet name.'}
                </p>

                {/* Slogan Items List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
                  {outletForm.promoBannerList.map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        background: 'var(--bg-card)',
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {/* Icon selector with presets */}
                      <div style={{ position: 'relative', minWidth: '70px' }}>
                        <select
                          className="form-input form-input-sm"
                          style={{
                            fontSize: '14px',
                            padding: '4px 6px',
                            height: '32px',
                            cursor: 'pointer',
                            textAlign: 'center',
                          }}
                          value={item.icon}
                          onChange={(e) => {
                            const newIcon = e.target.value;
                            setOutletForm((prev) => {
                              const updated = [...prev.promoBannerList];
                              const targetItem = updated[idx];
                              if (targetItem) {
                                targetItem.icon = newIcon;
                              }
                              return { ...prev, promoBannerList: updated };
                            });
                          }}
                        >
                          {AVAILABLE_PROMO_ICONS.map((ico) => (
                            <option key={ico} value={ico}>
                              {ico}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Text Input */}
                      <input
                        type="text"
                        className="form-input form-input-sm"
                        style={{ flex: 1, fontSize: '12px' }}
                        placeholder={
                          locale === 'id'
                            ? 'Tulis pesan slogan / promo... (bisa pakai {outletName})'
                            : 'Write promo text... (e.g. {outletName})'
                        }
                        value={item.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          setOutletForm((prev) => {
                            const updated = [...prev.promoBannerList];
                            const targetItem = updated[idx];
                            if (targetItem) {
                              targetItem.text = val;
                            }
                            return { ...prev, promoBannerList: updated };
                          });
                        }}
                      />

                      {/* Up / Down Move Buttons */}
                      <div style={{ display: 'flex', gap: '2px' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          style={{ padding: '2px 6px', height: '28px', opacity: idx === 0 ? 0.3 : 1 }}
                          disabled={idx === 0}
                          title={locale === 'id' ? "Pindah ke Atas" : 'Move Up'}
                          onClick={() => {
                            if (idx === 0) return;
                            setOutletForm((prev) => {
                              const updated = [...prev.promoBannerList];
                              const temp = updated[idx - 1];
                              const current = updated[idx];
                              if (temp && current) {
                                updated[idx - 1] = current;
                                updated[idx] = temp;
                              }
                              return { ...prev, promoBannerList: updated };
                            });
                          }}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          style={{ padding: '2px 6px', height: '28px', opacity: idx === outletForm.promoBannerList.length - 1 ? 0.3 : 1 }}
                          disabled={idx === outletForm.promoBannerList.length - 1}
                          title={locale === 'id' ? "Pindah ke Bawah" : 'Move Down'}
                          onClick={() => {
                            if (idx >= outletForm.promoBannerList.length - 1) return;
                            setOutletForm((prev) => {
                              const updated = [...prev.promoBannerList];
                              const temp = updated[idx + 1];
                              const current = updated[idx];
                              if (temp && current) {
                                updated[idx + 1] = current;
                                updated[idx] = temp;
                              }
                              return { ...prev, promoBannerList: updated };
                            });
                          }}
                        >
                          ▼
                        </button>
                      </div>

                      {/* Remove Button */}
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        style={{ color: 'var(--color-danger)', padding: '2px 6px', height: '28px' }}
                        title={locale === 'id' ? "Hapus Pesan" : "Remove Message"}
                        onClick={() => {
                          setOutletForm((prev) => {
                            const updated = prev.promoBannerList.filter((_, i) => i !== idx);
                            return {
                              ...prev,
                              promoBannerList: updated.length > 0 ? updated : [{ icon: '✨', text: '' }],
                            };
                          });
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                      </button>
                    </div>
                  ))}
                </div>

                {/* Add Row Button */}
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', marginBottom: '14px' }}
                  onClick={() => {
                    setOutletForm((prev) => ({
                      ...prev,
                      promoBannerList: [
                        ...prev.promoBannerList,
                        { icon: '🔥', text: '' },
                      ],
                    }));
                  }}
                >
                  {locale === 'id' ? 'Tambah Baris Pesan Slogan / Promo' : 'Add Slogan / Promo Line'}
                </button>

                {/* Live Preview Box */}
                <div
                  style={{
                    background: '#0B1724',
                    border: '1px solid #1E293B',
                    borderRadius: 'var(--radius-sm)',
                    padding: '8px 12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '10px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
                      {locale === 'id' ? 'Pratinjau Langsung Running Text' : 'Live Running Text Preview'}
                    </span>
                    <span style={{ fontSize: '10px', color: '#38BDF8', fontWeight: 600 }}>
                      {outletForm.promoBannerList.filter((p) => p.text.trim()).length} {locale === 'id' ? 'pesan aktif' : 'active messages'}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      background: 'rgba(15, 23, 42, 0.8)',
                      padding: '6px 10px',
                      borderRadius: '4px',
                      overflowX: 'auto',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span
                      style={{
                        background: 'linear-gradient(135deg, #FF6B00 0%, #FF007A 100%)',
                        color: '#FFFFFF',
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '4px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        flexShrink: 0,
                      }}
                    >
                      <span>INFO & PROMO</span>
                    </span>

                    <div style={{ display: 'flex', gap: '16px', fontSize: '11px', color: '#F1F5F9' }}>
                      {outletForm.promoBannerList.filter((p) => p.text.trim()).length === 0 ? (
                        <span style={{ color: '#64748B', fontStyle: 'italic' }}>
                          {locale === 'id' ? 'Belum ada teks slogan promo...' : 'No slogans entered...'}
                        </span>
                      ) : (
                        outletForm.promoBannerList
                          .filter((p) => p.text.trim())
                          .map((p, idx) => (
                            <span key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              <span>{p.icon}</span>
                              <span>
                                {p.text.replace(/\{outletName\}/gi, outletForm.name || (locale === 'id' ? 'Toko Kami' : 'Our Store'))}
                              </span>
                            </span>
                          ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Customer Satisfaction Rating Configuration (Rating Pelanggan) */}
            <div style={{ padding: '14px', borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                  {locale === 'id' ? 'Rating & Kepuasan Pelanggan (Customer Rating)' : 'Customer Satisfaction Rating'}
                </span>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={outletForm.enableCustomerRating}
                    onChange={(e) => setOutletForm((prev) => ({ ...prev, enableCustomerRating: e.target.checked }))}
                  />
                  <span style={{ fontSize: '12px', fontWeight: 600, color: outletForm.enableCustomerRating ? 'var(--color-success)' : 'var(--text-muted)' }}>
                    {outletForm.enableCustomerRating
                      ? (locale === 'id' ? 'Aktif' : 'Enabled')
                      : (locale === 'id' ? 'Nonaktif' : 'Disabled')}
                  </span>
                </label>
              </div>

              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: outletForm.enableCustomerRating ? '12px' : '0', lineHeight: 1.5 }}>
                {locale === 'id'
                  ? 'Saat transaksi POS selesai, layar pelanggan akan otomatis menampilkan pop-up rating 1-5 bintang & feedback. Kasir memiliki hitungan mundur waktu tunggu.'
                  : 'Upon checkout completion, the customer display prompts 1-5 star ratings & feedback. Cashier screen displays a synchronized countdown timer.'}
              </p>

              {outletForm.enableCustomerRating && (
                <div className="form-group" style={{ marginBottom: 0, marginTop: '8px' }}>
                  <label className="form-label" style={{ fontSize: '12px', display: 'flex', justifyContent: 'space-between' }}>
                    <span>{locale === 'id' ? 'Durasi Waktu Tunggu Rating di Layar POS' : 'Cashier Rating Wait Timeout'}</span>
                    <strong style={{ color: 'var(--brand-ocean)' }}>
                      {outletForm.customerRatingTimeoutSeconds} {locale === 'id' ? 'detik' : 'seconds'}
                      {outletForm.customerRatingTimeoutSeconds >= 60 && (
                        <span style={{ color: 'var(--text-muted)', fontWeight: 500, marginLeft: '6px' }}>
                          ({Math.floor(outletForm.customerRatingTimeoutSeconds / 60)} {locale === 'id' ? 'menit' : 'min'}
                          {outletForm.customerRatingTimeoutSeconds % 60 > 0 ? ` ${outletForm.customerRatingTimeoutSeconds % 60}s` : ''})
                        </span>
                      )}
                    </strong>
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <input
                      type="range"
                      min={5}
                      max={180}
                      step={5}
                      value={outletForm.customerRatingTimeoutSeconds}
                      onChange={(e) => setOutletForm((prev) => ({ ...prev, customerRatingTimeoutSeconds: Number(e.target.value) || 10 }))}
                      style={{ flex: 1, accentColor: 'var(--brand-ocean)', cursor: 'pointer' }}
                    />
                    <input
                      type="number"
                      min={5}
                      max={180}
                      className="form-input form-input-sm"
                      style={{ width: '85px', textAlign: 'center', fontSize: '12px', fontWeight: 700 }}
                      value={outletForm.customerRatingTimeoutSeconds}
                      onChange={(e) => setOutletForm((prev) => ({ ...prev, customerRatingTimeoutSeconds: Math.max(5, Math.min(180, Number(e.target.value) || 10)) }))}
                    />
                  </div>

                  {/* Quick Preset Buttons */}
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                    {[
                      { sec: 10, label: '10s (Default)' },
                      { sec: 30, label: '30s' },
                      { sec: 60, label: (locale === 'id' ? '1 Menit (60s)' : '1 Minute (60s)') },
                      { sec: 120, label: (locale === 'id' ? '2 Menit (120s)' : '2 Minutes (120s)') },
                      { sec: 180, label: (locale === 'id' ? '3 Menit (180s)' : '3 Minutes (180s)') },
                    ].map((preset) => {
                      const isSel = outletForm.customerRatingTimeoutSeconds === preset.sec;
                      return (
                        <button
                          key={preset.sec}
                          type="button"
                          className={`btn btn-xs ${isSel ? 'btn-primary' : 'btn-secondary'}`}
                          style={{
                            padding: '3px 10px',
                            fontSize: '11px',
                            fontWeight: isSel ? 700 : 500,
                            borderRadius: 'var(--radius-full)',
                          }}
                          onClick={() => setOutletForm((prev) => ({ ...prev, customerRatingTimeoutSeconds: preset.sec }))}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block', marginTop: '6px' }}>
                    {locale === 'id'
                      ? 'Durasi dapat disetel dari 5 detik hingga 180 detik (3 menit). Kasir tetap dapat menekan tombol lewati kapan saja.'
                      : 'Duration can be set from 5s up to 180s (3 minutes). Cashier can click skip anytime.'}
                  </span>
                </div>
              )}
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

            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={warehouseForm.isDistributionCenter}
                  onChange={(e) => setWarehouseForm((prev) => ({ ...prev, isDistributionCenter: e.target.checked }))}
                  style={{ marginTop: '2px' }}
                />
                <div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', display: 'block' }}>
                    {locale === 'id' ? 'Distribution Center (DC / Gudang Pusat)' : 'Distribution Center (DC / Central Hub)'}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {locale === 'id'
                      ? 'Tandai gudang ini sebagai DC agar dapat diakses seluruh cabang untuk permintaan barang (Requisition) & distribusi rantai pasok.'
                      : 'Mark as Distribution Center to allow all branches to request stock (Requisitions) and supply chain logistics.'}
                  </span>
                </div>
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
                  <option value="ACTIVE">{locale === 'id' ? 'ACTIVE (Aktif Digunakan)' : 'ACTIVE (Active)'}</option>
                  <option value="INACTIVE">{locale === 'id' ? 'INACTIVE (Diarsipkan / Nonaktif - Hanya jika stok 0)' : 'INACTIVE (Archived / Inactive - Stock must be 0)'}</option>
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

              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={editingWarehouse.isDistributionCenter}
                    onChange={(e) => setEditingWarehouse({ ...editingWarehouse, isDistributionCenter: e.target.checked })}
                    style={{ marginTop: '2px' }}
                  />
                  <div>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', display: 'block' }}>
                      {locale === 'id' ? 'Distribution Center (DC / Gudang Pusat)' : 'Distribution Center (DC / Central Hub)'}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {locale === 'id'
                        ? 'Tandai gudang ini sebagai DC agar dapat diakses seluruh cabang untuk permintaan barang (Requisition) & distribusi rantai pasok.'
                        : 'Mark as Distribution Center to allow all branches to request stock (Requisitions) and supply chain logistics.'}
                    </span>
                  </div>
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
                  <option value="ACTIVE">{locale === 'id' ? 'ACTIVE (Aktif Digunakan)' : 'ACTIVE (Active)'}</option>
                  <option value="INACTIVE">{locale === 'id' ? 'INACTIVE (Nonaktif / Diarsipkan - Hanya jika shift tutup)' : 'INACTIVE (Archived / Inactive - Shift must be closed)'}</option>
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
