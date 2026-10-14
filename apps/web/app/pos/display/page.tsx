'use client';

import React, { useEffect, useState, useRef, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { safeLocalStorage } from '@/lib/safe-storage';
import { SocialChannelBadge } from '@/components/common/SocialMediaIcons';

interface ComboSubItem {
  id: string;
  name: string;
  quantity: number;
  unitQty?: number;
  uom?: string;
}

interface DisplayCartItem {
  id: string;
  name: string;
  qty: number;
  uom?: string;
  price: number;
  discountAmount?: number;
  promoName?: string | null;
  subtotal: number;
  isCombo?: boolean;
  comboItems?: ComboSubItem[];
}

interface SocialMediaItem {
  platform: string;
  value: string;
}

const parseSocialMedia = (raw?: string | null): SocialMediaItem[] => {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => ({
          platform: item.platform || 'OTHER',
          value: item.value || item.handle || item.url || '',
        }))
        .filter((i) => i.value.trim() !== '');
    }
  } catch {
    return [{ platform: 'OTHER', value: raw.trim() }];
  }
  return [];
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

interface CustomerDisplayState {
  registerName: string;
  cashierName?: string;
  customerName?: string;
  outletName?: string;
  outletLogoUrl?: string;
  outletAddress?: string;
  outletPhone?: string;
  outletEmail?: string;
  outletSocialMedia?: string;
  promoMediaUrl?: string;
  promoMediaType?: 'IMAGE' | 'VIDEO';
  promoBannerText?: string;
  items: DisplayCartItem[];
  subtotalGross?: number;
  lineDiscountTotal?: number;
  voucherDiscountTotal?: number;
  subtotal: number;
  discount: number;
  tax: number;
  grandTotal: number;
  status: 'IDLE' | 'SCANNING' | 'PAYMENT' | 'COMPLETED';
  paymentMethod?: string;
  amountPaid?: number;
  changeDue?: number;
  qrisPayload?: string;
  orderId?: string;
  enableCustomerRating?: boolean;
  customerRatingTimeoutSeconds?: number;
}

interface PromoBannerItem {
  icon: string;
  text: string;
}

const DEFAULT_PROMO_SLOGANS_ID: PromoBannerItem[] = [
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

const DEFAULT_PROMO_SLOGANS_EN: PromoBannerItem[] = [
  {
    icon: '✨',
    text: 'Welcome to {outletName}! Enjoy Fast, Secure & Pleasant Checkout Experience.',
  },
  {
    icon: '💳',
    text: 'Payment Methods Accepted: Dynamic QRIS, EDC Debit/Credit Cards, Bank Transfer & Cash.',
  },
  {
    icon: '🎁',
    text: 'Collect Reward Points with Every Purchase & Unlock Exclusive Member Privileges!',
  },
  {
    icon: '🛍️',
    text: 'Please check your items and receipt before leaving the cashier counter.',
  },
];

function getPromoBannerSlogans(
  promoText?: string,
  outletName?: string,
  locale: string = 'id'
): PromoBannerItem[] {
  const activeOutletName = outletName || (locale === 'id' ? 'Toko Kami' : 'Our Store');
  const replaceVariables = (txt: string) => {
    return txt
      .replace(/\{outletName\}/gi, activeOutletName)
      .replace(/\{namaOutlet\}/gi, activeOutletName);
  };

  if (promoText && promoText.trim()) {
    try {
      const parsed = JSON.parse(promoText);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const list = parsed
          .map((item: any) => ({
            icon: typeof item.icon === 'string' && item.icon.trim() ? item.icon.trim() : '📢',
            text: typeof item.text === 'string' ? replaceVariables(item.text.trim()) : '',
          }))
          .filter((item) => item.text.length > 0);

        if (list.length > 0) {
          return list;
        }
      }
    } catch {
      // Fallback for plain string (legacy single-line promo banner)
      const defaults = locale === 'id' ? DEFAULT_PROMO_SLOGANS_ID : DEFAULT_PROMO_SLOGANS_EN;
      return [
        { icon: '🔥', text: replaceVariables(promoText.trim()) },
        ...defaults.map((d) => ({ icon: d.icon, text: replaceVariables(d.text) })),
      ];
    }
  }

  const defaultList = locale === 'id' ? DEFAULT_PROMO_SLOGANS_ID : DEFAULT_PROMO_SLOGANS_EN;
  return defaultList.map((d) => ({ icon: d.icon, text: replaceVariables(d.text) }));
}

function RunningPromoMarquee({
  promoText,
  outletName,
  locale,
  speedSeconds = 72,
}: {
  promoText?: string;
  outletName?: string;
  locale: string;
  compact?: boolean;
  speedSeconds?: number;
}) {
  const slogans = React.useMemo(() => {
    return getPromoBannerSlogans(promoText, outletName, locale);
  }, [promoText, outletName, locale]);

  const repeatedSlogans = React.useMemo(() => {
    if (!slogans || slogans.length === 0) return [];
    let base = [...slogans];
    while (base.length < 6) {
      base = [...base, ...slogans];
    }
    return base;
  }, [slogans]);

  return (
    <div className="running-marquee-wrapper">
      <div className="running-marquee-badge">
        <span>📢</span>
        <span>PROMO & NEWS</span>
      </div>

      <div className="running-marquee-viewport">
        <div className="running-marquee-track" style={{ animationDuration: `${speedSeconds}s` }}>
          {repeatedSlogans.map((s, idx) => (
            <div key={`s1-${idx}`} className="marquee-item">
              <span className="marquee-icon">{s.icon}</span>
              <span>{s.text}</span>
            </div>
          ))}
          {repeatedSlogans.map((s, idx) => (
            <div key={`s2-${idx}`} className="marquee-item">
              <span className="marquee-icon">{s.icon}</span>
              <span>{s.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function RunningSocialChannelsMarquee({
  socialLinks,
  locale,
  theme = 'dark',
  speedSeconds = 48,
}: {
  socialLinks: SocialMediaItem[];
  locale: string;
  theme?: 'light' | 'dark';
  compact?: boolean;
  speedSeconds?: number;
}) {
  const activeLinks = React.useMemo(() => {
    if (socialLinks && socialLinks.length > 0) return socialLinks;
    return [
      { platform: 'SHOPEE', value: 'Shopee Official Store' },
      { platform: 'TOKOPEDIA', value: 'Tokopedia Official' },
      { platform: 'TIKTOK', value: '@official_store' },
      { platform: 'INSTAGRAM', value: '@official_store' },
      { platform: 'WHATSAPP', value: 'CS Online Order' },
    ];
  }, [socialLinks]);

  const repeatedLinks = React.useMemo(() => {
    if (!activeLinks || activeLinks.length === 0) return [];
    let base = [...activeLinks];
    while (base.length < 8) {
      base = [...base, ...activeLinks];
    }
    return base;
  }, [activeLinks]);

  if (repeatedLinks.length === 0) return null;

  return (
    <div className="running-channels-wrapper">
      <div className="running-channels-badge">
        <span>🛍️</span>
        <span>{locale === 'id' ? 'TOKO ONLINE & SOSIAL' : 'ONLINE STORES & SOCIALS'}</span>
      </div>

      <div className="running-channels-viewport">
        <div className="running-channels-track" style={{ animationDuration: `${speedSeconds}s` }}>
          {repeatedLinks.map((sm, idx) => (
            <SocialChannelBadge
              key={`sc1-${idx}`}
              platform={sm.platform}
              value={sm.value}
              theme={theme}
              variant="compact"
            />
          ))}
          {repeatedLinks.map((sm, idx) => (
            <SocialChannelBadge
              key={`sc2-${idx}`}
              platform={sm.platform}
              value={sm.value}
              theme={theme}
              variant="compact"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function CustomerDisplayPromoMediaShowcase({
  promoMediaUrl,
  promoMediaType,
  outletName,
  locale,
}: {
  promoMediaUrl?: string;
  promoMediaType?: 'IMAGE' | 'VIDEO';
  outletName?: string;
  locale: string;
}) {
  const images = useMemo(() => {
    if (promoMediaType === 'VIDEO') return [];
    return parsePromoMediaUrls(promoMediaUrl);
  }, [promoMediaUrl, promoMediaType]);

  const [currentIndex, setCurrentIndex] = useState(0);

  // Reset index when images list changes
  useEffect(() => {
    setCurrentIndex(0);
  }, [images.length]);

  // Auto-rotate every 5 seconds if more than 1 image is configured
  useEffect(() => {
    if (images.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % images.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [images.length]);

  if (promoMediaType === 'VIDEO') {
    const videoUrl = promoMediaUrl?.trim();
    if (!videoUrl) {
      return (
        <div className="promo-media-fallback">
          <div style={{ fontSize: '54px', marginBottom: '12px' }}>✨🛍️</div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', margin: '0 0 6px', textAlign: 'center' }}>
            {locale === 'id' ? `Selamat Datang di ${outletName || 'Toko Kami'}` : `Welcome to ${outletName || 'Our Store'}`}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', margin: 0, textAlign: 'center', maxWidth: '520px' }}>
            {locale === 'id' ? 'Nikmati Pelayanan Cepat, Nyaman & Belanja Menyenangkan Bersama Kami.' : 'Enjoy Fast, Accurate & Secure POS Checkout Experience With Us.'}
          </p>
        </div>
      );
    }
    return (
      <video
        key={videoUrl}
        src={videoUrl}
        autoPlay
        loop
        muted
        playsInline
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', margin: 'auto' }}
      />
    );
  }

  // IMAGE Mode
  if (images.length === 0) {
    return (
      <div className="promo-media-fallback">
        <div style={{ fontSize: '54px', marginBottom: '12px' }}>✨🛍️</div>
        <h2 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', margin: '0 0 6px', textAlign: 'center' }}>
          {locale === 'id' ? `Selamat Datang di ${outletName || 'Toko Kami'}` : `Welcome to ${outletName || 'Our Store'}`}
        </h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '14px', margin: 0, textAlign: 'center', maxWidth: '520px' }}>
          {locale === 'id' ? 'Nikmati Pelayanan Cepat, Nyaman & Belanja Menyenangkan Bersama Kami.' : 'Enjoy Fast, Accurate & Secure POS Checkout Experience With Us.'}
        </p>
      </div>
    );
  }

  if (images.length === 1) {
    return (
      <img
        src={images[0]}
        alt="Promosi Toko"
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', margin: 'auto' }}
      />
    );
  }

  // Multiple images: smooth cross-fade rotation with slide counter & indicator dots
  return (
    <div style={{ flex: 1, position: 'relative', width: '100%', height: '100%', minHeight: 0, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {images.map((imgUrl: string, idx: number) => (
        <img
          key={`${imgUrl.slice(0, 32)}-${idx}`}
          src={imgUrl}
          alt={`Promosi ${idx + 1}`}
          style={{
            position: idx === 0 ? 'relative' : 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            margin: 'auto',
            opacity: idx === currentIndex ? 1 : 0,
            transition: 'opacity 0.75s ease-in-out',
            pointerEvents: idx === currentIndex ? 'auto' : 'none',
          }}
        />
      ))}

      {/* Slide Badge Indicator */}
      <div
        style={{
          position: 'absolute',
          top: '12px',
          right: '12px',
          background: 'rgba(0, 0, 0, 0.6)',
          color: '#ffffff',
          fontSize: '11px',
          fontWeight: 700,
          padding: '4px 10px',
          borderRadius: '14px',
          backdropFilter: 'blur(6px)',
          zIndex: 3,
          display: 'flex',
          alignItems: 'center',
          gap: '5px',
          boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
        }}
      >
        <span>🖼️</span>
        <span>{currentIndex + 1} / {images.length}</span>
      </div>

      {/* Dots Indicator */}
      <div
        style={{
          position: 'absolute',
          bottom: '12px',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          background: 'rgba(0, 0, 0, 0.5)',
          padding: '4px 10px',
          borderRadius: '20px',
          backdropFilter: 'blur(6px)',
          zIndex: 3,
        }}
      >
        {images.map((_: string, dotIdx: number) => (
          <button
            key={dotIdx}
            type="button"
            onClick={() => setCurrentIndex(dotIdx)}
            style={{
              width: dotIdx === currentIndex ? '20px' : '8px',
              height: '8px',
              borderRadius: '4px',
              background: dotIdx === currentIndex ? 'var(--brand-ocean, #0ea5e9)' : 'rgba(255, 255, 255, 0.65)',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
            }}
            title={`Slide ${dotIdx + 1}`}
          />
        ))}
      </div>
    </div>
  );
}

export default function CustomerDisplayPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: '100vh',
            display: 'grid',
            placeItems: 'center',
            background: '#0B1724',
            color: '#94A3B8',
          }}
        >
          Memuat Layar Pelanggan RjPOS...
        </div>
      }
    >
      <CustomerDisplayContent />
    </Suspense>
  );
}

function CustomerDisplayContent() {
  const { locale, setLocale } = useI18n();
  const searchParams = useSearchParams();
  const registerId = searchParams?.get('registerId');

  const [displayState, setDisplayState] = useState<CustomerDisplayState>({
    registerName: 'Kasir Register 1',
    outletName: 'RjPOS Flagship Store',
    items: [],
    subtotal: 0,
    discount: 0,
    tax: 0,
    grandTotal: 0,
    status: 'IDLE',
  });

  const [mounted, setMounted] = useState(false);
  const [lastSync, setLastSync] = useState<Date>(new Date());
  const [displayTheme, setDisplayTheme] = useState<'light' | 'dark'>('dark');
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Customer Satisfaction Rating State
  const [selectedRating, setSelectedRating] = useState<number | null>(null);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [feedbackText, setFeedbackText] = useState('');
  const [isSubmittingRating, setIsSubmittingRating] = useState(false);
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const [ratingPopupOpen, setRatingPopupOpen] = useState(false);
  const [dismissedOrderId, setDismissedOrderId] = useState<string | null>(null);
  const [ratingTimeoutRemaining, setRatingTimeoutRemaining] = useState<number | null>(null);

  const displayStateRef = useRef(displayState);
  useEffect(() => {
    displayStateRef.current = displayState;
  }, [displayState]);

  // Automatic countdown timer for customer display rating popup
  useEffect(() => {
    if (!ratingPopupOpen || ratingSubmitted || displayState.status !== 'COMPLETED') {
      setRatingTimeoutRemaining(null);
      return;
    }

    const timeoutSec = displayState.customerRatingTimeoutSeconds || 10;
    setRatingTimeoutRemaining(timeoutSec);

    const timer = setInterval(() => {
      setRatingTimeoutRemaining((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(timer);
          setRatingPopupOpen(false);
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [ratingPopupOpen, ratingSubmitted, displayState.status, displayState.customerRatingTimeoutSeconds, displayState.orderId]);

  // Reset rating form when new order arrives or cashier resets
  useEffect(() => {
    if (displayState.status !== 'COMPLETED') {
      setSelectedRating(null);
      setHoverRating(null);
      setSelectedTags([]);
      setFeedbackText('');
      setRatingSubmitted(false);
    }
  }, [displayState.status, displayState.orderId]);

  useEffect(() => {
    const saved = localStorage.getItem('rjpos_customer_display_theme') as 'light' | 'dark';
    if (saved) {
      setDisplayTheme(saved);
    }

    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleTheme = () => {
    const next = displayTheme === 'light' ? 'dark' : 'light';
    setDisplayTheme(next);
    safeLocalStorage.setItem('rjpos_customer_display_theme', next);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.warn('Fullscreen request failed:', err);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat(locale === 'id' ? 'id-ID' : 'en-US', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(val || 0);
  };

  const handleRatingSubmit = async (scoreToSubmit?: number) => {
    const finalScore = scoreToSubmit || selectedRating;
    const targetOrderId = displayState.orderId;
    if (!finalScore || !targetOrderId) return;

    setIsSubmittingRating(true);
    try {
      await api.post(`/pos/transactions/${targetOrderId}/rating`, {
        ratingScore: finalScore,
        ratingFeedback: feedbackText.trim() || undefined,
        ratingTags: selectedTags.length > 0 ? selectedTags.join(', ') : undefined,
      });
      setRatingSubmitted(true);
      setTimeout(() => {
        setRatingPopupOpen(false);
      }, 2500);
    } catch (e: any) {
      console.warn('Failed to submit rating:', e);
      setRatingSubmitted(true);
      setTimeout(() => {
        setRatingPopupOpen(false);
      }, 2500);
    } finally {
      setIsSubmittingRating(false);
    }
  };

  // Poll customer display state & listen to BroadcastChannel
  useEffect(() => {
    // 1. BroadcastChannel for instant local screen synchronization (0ms delay)
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        channel = new BroadcastChannel('rjpos_customer_display');
        channel.onmessage = (event) => {
          const data = event.data;
          if (data && (!registerId || data.registerId === registerId)) {
            if (data.status === 'COMPLETED' && data.enableCustomerRating !== false) {
              setRatingPopupOpen(true);
              setSelectedRating(null);
              setHoverRating(null);
              setSelectedTags([]);
              setFeedbackText('');
              setRatingSubmitted(false);
            } else if (data.status !== 'COMPLETED') {
              setRatingPopupOpen(false);
            }

            setDisplayState((prev) => ({
              registerName: data.registerName || prev.registerName || 'Register POS',
              cashierName: data.cashierName || prev.cashierName,
              customerName: data.customerName,
              outletName: data.outletName || prev.outletName || 'RjPOS Store',
              outletLogoUrl: data.outletLogoUrl || prev.outletLogoUrl,
              outletAddress: data.outletAddress || prev.outletAddress,
              outletPhone: data.outletPhone || prev.outletPhone,
              outletEmail: data.outletEmail || prev.outletEmail,
              outletSocialMedia: data.outletSocialMedia || prev.outletSocialMedia,
              promoMediaUrl: data.promoMediaUrl !== undefined ? data.promoMediaUrl : prev.promoMediaUrl,
              promoMediaType: data.promoMediaType || prev.promoMediaType || 'IMAGE',
              promoBannerText: data.promoBannerText !== undefined ? data.promoBannerText : prev.promoBannerText,
              items: data.items || [],
              subtotalGross: data.subtotalGross || data.subtotal || 0,
              lineDiscountTotal: data.lineDiscountTotal || 0,
              voucherDiscountTotal: data.voucherDiscountTotal || 0,
              subtotal: data.subtotal || 0,
              discount: data.discount || 0,
              tax: data.tax || 0,
              grandTotal: data.grandTotal || 0,
              status: data.status || (data.items?.length > 0 ? 'SCANNING' : 'IDLE'),
              paymentMethod: data.paymentMethod,
              amountPaid: data.amountPaid,
              changeDue: data.changeDue,
              qrisPayload: data.qrisPayload,
              orderId: data.orderId || prev.orderId,
              enableCustomerRating: data.enableCustomerRating !== undefined ? data.enableCustomerRating : prev.enableCustomerRating,
              customerRatingTimeoutSeconds: data.customerRatingTimeoutSeconds || prev.customerRatingTimeoutSeconds,
            }));
            setLastSync(new Date());
          }
        };
      }
    } catch (e) {
      console.warn('BroadcastChannel not supported or error:', e);
    }

    // 2. HTTP Polling Fallback & Initial Outlet Metadata fetch
    const fetchState = async () => {
      try {
        if (registerId) {
          const res = await api.get<any>(`/pos/customer-display/${registerId}`);
          if (res) {
            const items: DisplayCartItem[] = (res.cart?.items || res.items || []).map((item: any, idx: number) => ({
              id: item.id || `item-${idx}`,
              name: item.name || item.productName || item.product?.name || 'Item',
              qty: item.quantity ?? item.qty ?? 1,
              uom: item.uom ?? item.uomCode ?? item.product?.baseUom?.code ?? item.uomSymbol ?? '',
              price: item.unitPrice ?? item.price ?? 0,
              discountAmount: item.discountAmount || item.promoDiscount || 0,
              promoName: item.promoName || null,
              subtotal: item.subtotal ?? ((item.quantity ?? 1) * (item.unitPrice ?? 0)),
              isCombo: item.isCombo || item.product?.type === 'COMBO',
              comboItems: item.comboItems,
            }));

            const subtotalGross = res.cart?.summary?.subtotalGross ?? res.cart?.summary?.subtotal ?? res.subtotal ?? 0;
            const lineDiscountTotal = res.cart?.summary?.lineDiscountTotal ?? 0;
            const voucherDiscountTotal = res.cart?.summary?.voucherDiscountTotal ?? 0;
            const subtotal = res.cart?.summary?.subtotal ?? res.subtotal ?? 0;
            const discount = res.cart?.summary?.totalDiscount ?? res.discount ?? 0;
            const tax = res.cart?.summary?.taxAmount ?? res.tax ?? 0;
            const grandTotal = res.cart?.summary?.grandTotal ?? res.grandTotal ?? 0;

            const isCurrentlyCompleted = displayStateRef.current.status === 'COMPLETED';
            if (isCurrentlyCompleted && items.length === 0 && res.status !== 'ACTIVE_TRANSACTION') {
              // Screen is actively showing COMPLETED receipt & rating prompt.
              // Do not overwrite with WAITING_FOR_ITEMS or close rating popup.
              return;
            }

            if (res.status === 'COMPLETED' && res.storeInfo?.enableCustomerRating !== false && res.recentCompletedOrder?.id && res.recentCompletedOrder.id !== dismissedOrderId) {
              setRatingPopupOpen(true);
            } else if (res.status !== 'COMPLETED') {
              setRatingPopupOpen(false);
            }

            setDisplayState((prev) => ({
              registerName: res.storeInfo?.registerName || res.registerName || prev.registerName,
              cashierName: res.cashierName || prev.cashierName,
              customerName: res.cart?.customerName || res.customerName || prev.customerName,
              outletName: res.storeInfo?.storeName || prev.outletName,
              outletLogoUrl: res.storeInfo?.logoUrl || prev.outletLogoUrl,
              outletAddress: res.storeInfo?.address || prev.outletAddress,
              outletPhone: res.storeInfo?.phone || prev.outletPhone,
              outletEmail: res.storeInfo?.email || prev.outletEmail,
              outletSocialMedia: res.storeInfo?.socialMedia || prev.outletSocialMedia,
              promoMediaUrl: res.storeInfo?.promoMediaUrl || prev.promoMediaUrl,
              promoMediaType: res.storeInfo?.promoMediaType || prev.promoMediaType || 'IMAGE',
              promoBannerText: res.storeInfo?.promoBannerText || prev.promoBannerText,
              enableCustomerRating: res.storeInfo?.enableCustomerRating !== undefined ? res.storeInfo?.enableCustomerRating : prev.enableCustomerRating,
              customerRatingTimeoutSeconds: res.storeInfo?.customerRatingTimeoutSeconds || prev.customerRatingTimeoutSeconds,
              items,
              subtotalGross,
              lineDiscountTotal,
              voucherDiscountTotal,
              subtotal,
              discount,
              tax,
              grandTotal,
              status: res.status === 'ACTIVE_TRANSACTION' || items.length > 0 ? 'SCANNING' : res.status || 'IDLE',
              paymentMethod: res.paymentMethod || prev.paymentMethod,
              amountPaid: res.amountPaid || prev.amountPaid,
              changeDue: res.changeDue || prev.changeDue,
              qrisPayload: res.qrisPayload || prev.qrisPayload,
              orderId: res.recentCompletedOrder?.id || prev.orderId,
            }));
            setLastSync(new Date());
          }
        } else {
          // If no registerId provided, fetch default outlet metadata
          const outlets = await api.get<any[]>('/company/outlets').catch(() => []);
          if (outlets && outlets.length > 0) {
            const defaultOut = outlets.find((o: any) => o.isDefault) || outlets[0];
            setDisplayState((prev) => ({
              ...prev,
              outletName: defaultOut.name || prev.outletName,
              outletLogoUrl: defaultOut.logoUrl || prev.outletLogoUrl,
              outletAddress: defaultOut.address || prev.outletAddress,
              outletPhone: defaultOut.phone || prev.outletPhone,
              outletEmail: defaultOut.email || prev.outletEmail,
              outletSocialMedia: defaultOut.socialMedia || prev.outletSocialMedia,
              promoMediaUrl: defaultOut.promoMediaUrl || prev.promoMediaUrl,
              promoMediaType: defaultOut.promoMediaType || prev.promoMediaType || 'IMAGE',
              promoBannerText: defaultOut.promoBannerText || prev.promoBannerText,
              enableCustomerRating: defaultOut.enableCustomerRating,
              customerRatingTimeoutSeconds: defaultOut.customerRatingTimeoutSeconds,
            }));
          }
        }
      } catch (err) {
        // Silently retry polling
      }
    };

    fetchState();
    const interval = setInterval(fetchState, 2000);
    return () => {
      clearInterval(interval);
      channel?.close();
    };
  }, [registerId]);

  const socialLinks = parseSocialMedia(displayState.outletSocialMedia);

  return (
    <div className={`customer-display-fullscreen theme-${displayTheme}`}>
      {/* Top Banner with Outlet Logo, Title, Address & Register Status */}
      <header className="customer-display-header" style={{ padding: '12px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
        <div className="brand-zone" style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: 1 }}>
          {displayState.outletLogoUrl ? (
            <img
              src={displayState.outletLogoUrl}
              alt="Logo Outlet"
              style={{ height: '46px', maxWidth: '140px', objectFit: 'contain', borderRadius: 'var(--radius-sm)' }}
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/logo-rjpos.png';
              }}
            />
          ) : (
            <span className="brand-logo-glow" style={{ fontSize: '32px' }}>⚡</span>
          )}
          <div style={{ minWidth: 0 }}>
            <h1 className="brand-title" style={{ fontSize: '20px', lineHeight: 1.2, margin: 0 }}>
              {displayState.outletName || 'RjPOS Enterprise Store'}
            </h1>

            {/* Outlet Contact & Location Info */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '4px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
              {displayState.outletAddress && (
                <span>📍 {displayState.outletAddress}</span>
              )}
              {displayState.outletPhone && (
                <span>📞 {displayState.outletPhone}</span>
              )}
              {displayState.outletEmail && (
                <span>✉️ {displayState.outletEmail}</span>
              )}
            </div>
          </div>
        </div>

        <div className="display-meta" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flexShrink: 0 }}>
          <div className="meta-pill">
            <span>Register:</span> <strong>{displayState.registerName}</strong>
          </div>
          {displayState.cashierName && (
            <div className="meta-pill">
              <span>{locale === 'id' ? 'Kasir:' : 'Cashier:'}</span> <strong>{displayState.cashierName}</strong>
            </div>
          )}
          {displayState.customerName && (
            <div className="meta-pill highlight">
              <span>Member:</span> <strong>{displayState.customerName}</strong>
            </div>
          )}
          <button
            type="button"
            onClick={() => setLocale(locale === 'id' ? 'en' : 'id')}
            className="theme-toggle-btn"
            title="Switch Language / Ganti Bahasa"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '6px 12px',
              borderRadius: 'var(--radius-full)',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 700,
              background: 'rgba(255, 255, 255, 0.1)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-main)',
            }}
          >
            🌐 {locale.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="theme-toggle-btn"
            title={locale === 'id' ? 'Beralih ke Layar Penuh (Kiosk Mode)' : 'Toggle Fullscreen Kiosk Mode'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 700,
              background: isFullscreen ? 'rgba(34, 197, 94, 0.2)' : 'rgba(56, 189, 248, 0.15)',
              border: `1px solid ${isFullscreen ? '#22c55e' : '#38bdf8'}`,
              color: isFullscreen ? '#4ade80' : '#7dd3fc',
              transition: 'all 0.15s ease',
            }}
          >
            {isFullscreen ? (locale === 'id' ? '📺 Layar Penuh' : '📺 Fullscreen') : (locale === 'id' ? '🖥️ Kiosk' : '🖥️ Kiosk')}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="theme-toggle-btn"
            title={displayTheme === 'light' ? (locale === 'id' ? 'Mode Gelap' : 'Dark Mode') : (locale === 'id' ? 'Mode Terang' : 'Light Mode')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 700,
              transition: 'all 0.15s ease',
            }}
          >
            {displayTheme === 'light' ? '🌙' : '☀️'}
          </button>
        </div>
      </header>

      {/* Main Screen Content */}
      <main className="customer-display-body" style={{ flex: 1, minHeight: 0, padding: '16px 24px', display: 'flex', flexDirection: 'column' }}>
        <div className="customer-active-grid">
          {/* SISI KIRI (70%): Unified Customer Display Promo Media Card with Integrated Running Tickers */}
          <div className="customer-left-card">
            {/* 1. Customer Display Promo Media Showcase (Upper area) */}
            <div className="promo-media-container">
              <CustomerDisplayPromoMediaShowcase
                promoMediaUrl={displayState.promoMediaUrl}
                promoMediaType={displayState.promoMediaType}
                outletName={displayState.outletName}
                locale={locale}
              />
            </div>

            {/* 2. Docked Running Text Tickers INSIDE the 70% Card */}
            <div className="promo-tickers-dock">
              <RunningPromoMarquee
                promoText={displayState.promoBannerText}
                outletName={displayState.outletName}
                locale={locale}
                compact={true}
              />
              <RunningSocialChannelsMarquee
                socialLinks={socialLinks}
                locale={locale}
                theme={displayTheme}
                compact={true}
              />
            </div>
          </div>

          {/* SISI KANAN (30%): Your Shopping Bag & Gross Subtotal */}
          <div className="customer-right-column">
            {/* 1. Your Shopping Bag */}
            <div className="customer-items-panel" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div className="panel-title-bar">
                <h2>{locale === 'id' ? 'Daftar Belanja Anda' : 'Your Shopping Bag'}</h2>
                <span className="items-count-tag">
                  {displayState.items.reduce((sum, item) => sum + item.qty, 0)} {locale === 'id' ? 'Item' : 'Items'}
                </span>
              </div>

              {displayState.items.length === 0 ? (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center', color: 'var(--text-muted)', minHeight: '140px' }}>
                  <div style={{ fontSize: '38px', marginBottom: '8px', opacity: 0.8 }}>🛒</div>
                  <p style={{ fontWeight: 700, fontSize: '14.5px', margin: '0 0 4px', color: 'var(--text-main)' }}>
                    {locale === 'id' ? 'Keranjang Belanja Masih Kosong' : 'Your Shopping Bag is Empty'}
                  </p>
                  <p style={{ fontSize: '12px', margin: 0 }}>
                    {locale === 'id' ? 'Kasir siap melayani transaksi belanja Anda.' : 'Cashier is ready to scan your items.'}
                  </p>
                </div>
              ) : (
                <div className="customer-items-list">
                  {displayState.items.map((item, idx) => {
                    const hasDisc = Boolean(item.discountAmount && item.discountAmount > 0);
                    const netTotal = Math.max(0, item.subtotal - (item.discountAmount || 0));

                    return (
                      <div key={idx} className="customer-item-card">
                        <div className="item-main-details">
                          <div className="item-name" style={{ fontWeight: 700, fontSize: '15px' }}>
                            <span style={{ color: 'var(--brand-ocean)', marginRight: '6px' }}>#{idx + 1}</span>
                            {item.name}
                          </div>
                          <div className="item-qty-price" style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                            {item.qty} {item.uom ? `${item.uom} ` : ''}× {formatCurrency(item.price)}
                          </div>

                          {/* Combo Product Components Breakdown on Customer Display */}
                          {item.comboItems && item.comboItems.length > 0 && (
                            <div style={{ marginTop: '6px', paddingLeft: '10px', borderLeft: '2px solid rgba(56, 189, 248, 0.5)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                              <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                📦 {locale === 'id' ? 'Isi Paket Combo:' : 'Combo Components:'}
                              </span>
                              {item.comboItems.map((ci, cIdx) => (
                                <span key={cIdx} style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                  • {ci.quantity}x {ci.name}
                                </span>
                              ))}
                            </div>
                          )}

                          {hasDisc && (
                            <div style={{ marginTop: '4px' }}>
                              <span className="badge badge-success" style={{ fontSize: '11px', padding: '2px 6px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                🏷️ {item.promoName || (locale === 'id' ? 'Diskon Item' : 'Item Discount')}: -{formatCurrency(item.discountAmount || 0)}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="item-line-total" style={{ textAlign: 'right' }}>
                          {hasDisc && (
                            <div style={{ textDecoration: 'line-through', fontSize: '12px', color: 'var(--text-muted)' }}>
                              {formatCurrency(item.subtotal)}
                            </div>
                          )}
                          <div style={{ fontWeight: 800, color: hasDisc ? 'var(--color-success)' : 'inherit', fontSize: '16px' }}>
                            {formatCurrency(netTotal)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Gross Subtotal & Total Bill / Payment / Completed */}
            <div className="customer-summary-panel">
              {displayState.status === 'COMPLETED' ? (
                <div className="customer-complete-card" style={{ padding: '16px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <div className="complete-icon" style={{ fontSize: '36px', marginBottom: '2px' }}>🎉</div>
                    <h2 style={{ fontSize: '19px', fontWeight: 800, color: 'var(--color-success)', margin: '0 0 2px' }}>
                      {locale === 'id' ? 'Pembayaran Selesai!' : 'Payment Completed!'}
                    </h2>
                    <p style={{ color: 'var(--text-muted)', fontSize: '12px', margin: 0 }}>
                      {locale === 'id' ? 'Terima kasih atas kunjungan Anda.' : 'Thank you for shopping with us.'}
                    </p>
                  </div>

                  <div className="complete-details-box" style={{ background: 'var(--bg-canvas)', borderRadius: '10px', padding: '12px 14px', border: '1px solid var(--border-subtle)' }}>
                    <div className="c-row" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '13px' }}>
                      <span>{locale === 'id' ? 'Total Belanja:' : 'Grand Total:'}</span>
                      <strong>{formatCurrency(displayState.grandTotal)}</strong>
                    </div>
                    <div className="c-row" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '13px' }}>
                      <span>{locale === 'id' ? 'Uang Diterima:' : 'Amount Tendered:'}</span>
                      <span>{formatCurrency(displayState.amountPaid || 0)}</span>
                    </div>
                    <div className="c-row c-highlight" style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '6px', borderTop: '1px dashed var(--border-subtle)', fontSize: '15px' }}>
                      <span style={{ fontWeight: 700 }}>{locale === 'id' ? 'Kembalian:' : 'Change Due:'}</span>
                      <strong className="text-success" style={{ color: '#22c55e', fontSize: '17px' }}>
                        {formatCurrency(displayState.changeDue || 0)}
                      </strong>
                    </div>
                  </div>

                  {/* Re-Open Rating Trigger if closed */}
                  {displayState.enableCustomerRating !== false && (
                    <button
                      type="button"
                      onClick={() => {
                        setRatingPopupOpen(true);
                        setRatingSubmitted(false);
                      }}
                      className="btn btn-warning"
                      style={{ width: '100%', fontWeight: 800, padding: '10px', fontSize: '13px', background: '#f59e0b', borderColor: '#d97706', color: '#000', borderRadius: '10px' }}
                    >
                      ⭐ {locale === 'id' ? 'Beri Penilaian Pelayanan Kasir' : 'Rate Your Customer Experience'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="customer-total-card" style={{ padding: '18px 20px', gap: '12px' }}>
                  <div className="total-calculation-rows" style={{ gap: '6px' }}>
                    <div className="calc-row">
                      <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Subtotal Kotor:' : 'Gross Subtotal:'}</span>
                      <span style={{ fontWeight: 600 }}>{formatCurrency(displayState.subtotalGross || displayState.subtotal)}</span>
                    </div>

                    {Boolean((displayState.lineDiscountTotal ?? 0) > 0) && (
                      <div className="calc-row text-success">
                        <span>🏷️ {locale === 'id' ? 'Diskon Produk (Item):' : 'Item Discounts:'}</span>
                        <span style={{ fontWeight: 700 }}>-{formatCurrency(displayState.lineDiscountTotal || 0)}</span>
                      </div>
                    )}

                    {Boolean((displayState.voucherDiscountTotal ?? 0) > 0) && (
                      <div className="calc-row" style={{ color: 'var(--brand-ocean)' }}>
                        <span>🎟️ {locale === 'id' ? 'Potongan Voucher:' : 'Voucher Discount:'}</span>
                        <span style={{ fontWeight: 700 }}>-{formatCurrency(displayState.voucherDiscountTotal || 0)}</span>
                      </div>
                    )}

                    {displayState.discount > 0 && (
                      <div className="calc-row text-success" style={{ background: 'rgba(34, 197, 94, 0.12)', padding: '4px 8px', borderRadius: 'var(--radius-sm)', margin: '2px 0', fontWeight: 800 }}>
                        <span>✓ {locale === 'id' ? 'Total Potongan Hemat:' : 'Total Savings:'}</span>
                        <span>-{formatCurrency(displayState.discount)}</span>
                      </div>
                    )}

                    {displayState.tax > 0 && (
                      <div className="calc-row">
                        <span>{locale === 'id' ? 'PPN (Pajak):' : 'Tax (PPN):'}</span>
                        <span>{formatCurrency(displayState.tax)}</span>
                      </div>
                    )}
                  </div>

                  <div className="grand-total-hero" style={{ paddingTop: '10px' }}>
                    <span className="grand-total-label">{locale === 'id' ? 'TOTAL HARUS DIBAYAR' : 'TOTAL AMOUNT DUE'}</span>
                    <h1 className="grand-total-amount" style={{ fontSize: '32px', margin: '4px 0 0' }}>
                      {formatCurrency(displayState.grandTotal)}
                    </h1>
                  </div>

                  {displayState.paymentMethod === 'QRIS' && (
                    <div className="qris-display-box" style={{ marginTop: '8px' }}>
                      <p className="qris-title" style={{ margin: '0 0 6px', fontWeight: 700, fontSize: '13px' }}>
                        {locale === 'id' ? 'Scan QRIS untuk Pembayaran' : 'Scan QRIS to Pay'}
                      </p>
                      <div className="qris-code-placeholder" style={{ padding: '12px' }}>
                        <div className="qris-qr-mock">📱 QRIS DINAMIS</div>
                      </div>
                      <span className="qris-instructions" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Buka aplikasi BCA / Mandiri / GoPay / OVO / Dana / ShopeePay' : 'Open any Indonesian mobile banking or e-wallet app'}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Real-time Status Footer Bar */}
      <footer
        className="customer-display-footer"
        style={{
          padding: '8px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderTop: '1px solid var(--border-subtle)',
          fontSize: '11.5px',
          color: 'var(--text-muted)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#22c55e', boxShadow: '0 0 8px #22c55e' }} />
          <span>{displayState.outletName || 'RjPOS Enterprise'} • {locale === 'id' ? 'Layar Pelanggan Interaktif' : 'Customer Display'}</span>
        </div>
        <span suppressHydrationWarning>
          {locale === 'id' ? 'Sinkronisasi Realtime:' : 'Real-time Sync:'} {mounted ? lastSync.toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US') : '--:--:--'}
        </span>
      </footer>

      {/* Dedicated Interactive Customer Satisfaction Rating Pop-up Modal Overlay */}
      {ratingPopupOpen && displayState.status === 'COMPLETED' && displayState.enableCustomerRating !== false && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(5, 12, 22, 0.85)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              maxWidth: '620px',
              width: '100%',
              background: 'linear-gradient(180deg, #111e2f 0%, #0c1624 100%)',
              border: '2px solid rgba(245, 158, 11, 0.5)',
              borderRadius: '24px',
              padding: '30px 32px',
              boxShadow: '0 24px 70px rgba(0, 0, 0, 0.7), 0 0 50px rgba(245, 158, 11, 0.2)',
              textAlign: 'center',
              position: 'relative',
            }}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => {
                setRatingPopupOpen(false);
                if (displayState.orderId) setDismissedOrderId(displayState.orderId);
              }}
              style={{
                position: 'absolute',
                top: '18px',
                right: '18px',
                background: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                color: 'var(--text-muted)',
                borderRadius: '50%',
                width: '36px',
                height: '36px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '15px',
                fontWeight: 700,
              }}
              title={locale === 'id' ? 'Tutup' : 'Close'}
            >
              ✕
            </button>

            {ratingSubmitted ? (
              <div style={{ padding: '24px 10px' }}>
                <div style={{ fontSize: '60px', marginBottom: '16px' }}>🎉🌟</div>
                <h2 style={{ fontSize: '26px', fontWeight: 900, color: '#f59e0b', margin: '0 0 10px' }}>
                  {locale === 'id' ? 'Terima Kasih Banyak Atas Penilaian Anda!' : 'Thank You Very Much For Your Feedback!'}
                </h2>
                <p style={{ fontSize: '14px', color: '#94a3b8', margin: '0 0 20px', lineHeight: 1.6 }}>
                  {locale === 'id'
                    ? 'Masukan Anda sangat berharga untuk terus meningkatkan mutu dan kenyamanan belanja di toko kami.'
                    : 'Your review helps us maintain the highest standard of service and quality for you.'}
                </p>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '8px 20px', borderRadius: 'var(--radius-full)', background: 'rgba(34, 197, 94, 0.18)', border: '1.5px solid #22c55e', color: '#4ade80', fontSize: '14px', fontWeight: 800 }}>
                  <span>✓</span> {locale === 'id' ? 'Penilaian Berhasil Disimpan' : 'Feedback Successfully Saved'}
                </div>
              </div>
            ) : (
              <div>
                {/* Header Badge & Countdown Timer */}
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', marginBottom: '14px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 16px', background: 'rgba(245, 158, 11, 0.18)', borderRadius: 'var(--radius-full)', color: '#f59e0b', fontSize: '12px', fontWeight: 800, letterSpacing: '0.5px', border: '1px solid rgba(245, 158, 11, 0.35)' }}>
                    <span>⭐</span>
                    <span>{locale === 'id' ? 'PENILAIAN KEPUASAN PELANGGAN' : 'CUSTOMER SATISFACTION RATING'}</span>
                  </div>
                  {ratingTimeoutRemaining !== null && ratingTimeoutRemaining > 0 && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '5px 12px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: 'var(--radius-full)', color: '#cbd5e1', fontSize: '11px', fontWeight: 700, border: '1px solid rgba(255, 255, 255, 0.15)' }}>
                      <span>⏳</span>
                      <span>
                        {ratingTimeoutRemaining >= 60
                          ? `${Math.floor(ratingTimeoutRemaining / 60)}m ${ratingTimeoutRemaining % 60}s`
                          : `${ratingTimeoutRemaining}s`}{' '}
                        {locale === 'id' ? 'tersisa' : 'left'}
                      </span>
                    </div>
                  )}
                </div>

                <h2 style={{ fontSize: '24px', fontWeight: 900, color: '#f8fafc', margin: '0 0 6px', letterSpacing: '-0.3px' }}>
                  {locale === 'id' ? 'Bagaimana Pelayanan Kasir Kami Hari Ini?' : 'How Was Your Checkout Experience Today?'}
                </h2>
                <p style={{ fontSize: '13px', color: '#94a3b8', margin: '0 0 20px' }}>
                  {locale === 'id'
                    ? 'Sentuh salah satu bintang di bawah ini untuk menilai kepuasan Anda'
                    : 'Tap a star below to rate your satisfaction with our cashier service'}
                </p>

                {/* 5 Big Star Buttons */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '10px', marginBottom: '18px' }}>
                  {[1, 2, 3, 4, 5].map((star) => {
                    const isFilled = (hoverRating || selectedRating || 0) >= star;
                    const emojiMap: Record<number, string> = { 1: '😡', 2: '🙁', 3: '😐', 4: '😊', 5: '😍' };
                    const labelMap: Record<number, { id: string; en: string }> = {
                      1: { id: 'Kecewa', en: 'Poor' },
                      2: { id: 'Kurang', en: 'Fair' },
                      3: { id: 'Cukup', en: 'Good' },
                      4: { id: 'Puas', en: 'Very Good' },
                      5: { id: 'Sangat Puas', en: 'Excellent' },
                    };

                    return (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setSelectedRating(star)}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(null)}
                        style={{
                          background: isFilled ? 'rgba(245, 158, 11, 0.22)' : 'rgba(255, 255, 255, 0.04)',
                          border: `2px solid ${isFilled ? '#f59e0b' : 'rgba(255, 255, 255, 0.1)'}`,
                          borderRadius: '14px',
                          padding: '12px 6px',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '6px',
                          transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                          transform: (hoverRating === star || selectedRating === star) ? 'scale(1.08)' : 'scale(1)',
                          boxShadow: isFilled ? '0 8px 20px rgba(245, 158, 11, 0.25)' : 'none',
                        }}
                      >
                        <span style={{ fontSize: '32px', lineHeight: 1, filter: isFilled ? 'drop-shadow(0 0 8px rgba(245, 158, 11, 0.8))' : 'grayscale(80%)' }}>
                          {emojiMap[star]}
                        </span>
                        <span style={{ fontSize: '20px', color: isFilled ? '#f59e0b' : 'rgba(255,255,255,0.3)', lineHeight: 1 }}>
                          {isFilled ? '★' : '☆'}
                        </span>
                        <span style={{ fontSize: '11px', fontWeight: 800, color: isFilled ? '#f59e0b' : '#94a3b8' }}>
                          {locale === 'id' ? (labelMap[star]?.id || '') : (labelMap[star]?.en || '')}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Chips & Comments */}
                <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '10px' }}>
                    {locale === 'id' ? 'Apa yang paling Anda sukai? (Bisa pilih lebih dari satu)' : 'What did you like the most? (Multiple choice)'}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', marginBottom: '14px' }}>
                    {[
                      { id: 'FAST_SERVICE', idLabel: '⚡ Pelayanan Cepat', enLabel: '⚡ Fast Service' },
                      { id: 'FRIENDLY_STAFF', idLabel: '😊 Kasir Ramah', enLabel: '😊 Friendly Staff' },
                      { id: 'CLEAN_STORE', idLabel: '🧼 Toko Bersih', enLabel: '🧼 Clean Store' },
                      { id: 'GREAT_PRICE', idLabel: '🏷️ Harga Sesuai', enLabel: '🏷️ Great Prices' },
                      { id: 'FULL_STOCK', idLabel: '📦 Produk Lengkap', enLabel: '📦 Complete Stock' },
                      { id: 'GOOD_PROMO', idLabel: '🎁 Promo Menarik', enLabel: '🎁 Good Promos' },
                    ].map((chip) => {
                      const chipText = locale === 'id' ? chip.idLabel : chip.enLabel;
                      const isSelected = selectedTags.includes(chipText);
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setSelectedTags(selectedTags.filter((t) => t !== chipText));
                            } else {
                              setSelectedTags([...selectedTags, chipText]);
                            }
                          }}
                          style={{
                            padding: '6px 14px',
                            borderRadius: 'var(--radius-full)',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            background: isSelected ? 'rgba(56, 189, 248, 0.25)' : 'rgba(255, 255, 255, 0.06)',
                            border: `1.5px solid ${isSelected ? '#38bdf8' : 'rgba(255, 255, 255, 0.12)'}`,
                            color: isSelected ? '#38bdf8' : '#e2e8f0',
                            transition: 'all 0.15s ease',
                            transform: isSelected ? 'scale(1.05)' : 'scale(1)',
                          }}
                        >
                          {chipText}
                        </button>
                      );
                    })}
                  </div>

                  <textarea
                    className="form-textarea"
                    rows={2}
                    placeholder={locale === 'id' ? 'Tuliskan saran atau ulasan tambahan Anda di sini (opsional)...' : 'Write additional feedback or suggestions here (optional)...'}
                    style={{ fontSize: '13px', width: '100%', marginBottom: '16px', background: 'rgba(0, 0, 0, 0.3)', border: '1px solid rgba(255, 255, 255, 0.12)', borderRadius: '10px', color: '#fff', padding: '10px 14px' }}
                    value={feedbackText}
                    onChange={(e) => setFeedbackText(e.target.value)}
                  />

                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '10px 20px', fontSize: '13px', color: '#94a3b8' }}
                      onClick={() => {
                        setRatingPopupOpen(false);
                        if (displayState.orderId) setDismissedOrderId(displayState.orderId);
                      }}
                    >
                      {locale === 'id' ? 'Lewati' : 'Skip'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{
                        padding: '10px 28px',
                        fontSize: '14px',
                        fontWeight: 800,
                        background: selectedRating ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' : '#475569',
                        borderColor: selectedRating ? '#d97706' : '#334155',
                        color: selectedRating ? '#000' : '#94a3b8',
                        cursor: selectedRating ? 'pointer' : 'not-allowed',
                        boxShadow: selectedRating ? '0 6px 20px rgba(245, 158, 11, 0.35)' : 'none',
                        borderRadius: '10px',
                      }}
                      disabled={!selectedRating || isSubmittingRating}
                      onClick={() => handleRatingSubmit()}
                    >
                      {isSubmittingRating
                        ? (locale === 'id' ? 'Mengirim...' : 'Submitting...')
                        : (locale === 'id' ? '⭐ Kirim Penilaian' : '⭐ Submit Rating')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
