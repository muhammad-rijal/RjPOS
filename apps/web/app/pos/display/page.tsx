'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { safeLocalStorage } from '@/lib/safe-storage';

interface DisplayCartItem {
  id: string;
  name: string;
  qty: number;
  uom?: string;
  price: number;
  discountAmount?: number;
  promoName?: string | null;
  subtotal: number;
}

interface CustomerDisplayState {
  registerName: string;
  cashierName?: string;
  customerName?: string;
  outletName?: string;
  outletLogoUrl?: string;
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
}

export default function CustomerDisplayPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#0F172A', color: '#94A3B8' }}>Loading Customer Display...</div>}>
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

  const [lastSync, setLastSync] = useState<Date>(new Date());
  const [displayTheme, setDisplayTheme] = useState<'light' | 'dark'>('dark');
  const [isFullscreen, setIsFullscreen] = useState(false);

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
            setDisplayState((prev) => ({
              registerName: data.registerName || prev.registerName || 'Register POS',
              cashierName: data.cashierName || prev.cashierName,
              customerName: data.customerName,
              outletName: data.outletName || prev.outletName || 'RjPOS Store',
              outletLogoUrl: data.outletLogoUrl || prev.outletLogoUrl,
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
            }));

            const subtotalGross = res.cart?.summary?.subtotalGross ?? res.cart?.summary?.subtotal ?? res.subtotal ?? 0;
            const lineDiscountTotal = res.cart?.summary?.lineDiscountTotal ?? 0;
            const voucherDiscountTotal = res.cart?.summary?.voucherDiscountTotal ?? 0;
            const subtotal = res.cart?.summary?.subtotal ?? res.subtotal ?? 0;
            const discount = res.cart?.summary?.totalDiscount ?? res.discount ?? 0;
            const tax = res.cart?.summary?.taxAmount ?? res.tax ?? 0;
            const grandTotal = res.cart?.summary?.grandTotal ?? res.grandTotal ?? 0;

            setDisplayState((prev) => ({
              registerName: res.storeInfo?.registerName || res.registerName || prev.registerName,
              cashierName: res.cashierName || prev.cashierName,
              customerName: res.cart?.customerName || res.customerName || prev.customerName,
              outletName: res.storeInfo?.storeName || prev.outletName,
              outletLogoUrl: res.storeInfo?.logoUrl || prev.outletLogoUrl,
              promoMediaUrl: res.storeInfo?.promoMediaUrl || prev.promoMediaUrl,
              promoMediaType: res.storeInfo?.promoMediaType || prev.promoMediaType || 'IMAGE',
              promoBannerText: res.storeInfo?.promoBannerText || prev.promoBannerText,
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
              promoMediaUrl: defaultOut.promoMediaUrl || prev.promoMediaUrl,
              promoMediaType: defaultOut.promoMediaType || prev.promoMediaType || 'IMAGE',
              promoBannerText: defaultOut.promoBannerText || prev.promoBannerText,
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

  return (
    <div className={`customer-display-fullscreen theme-${displayTheme}`}>
      {/* Top Banner with Outlet Logo & Metadata */}
      <header className="customer-display-header">
        <div className="brand-zone" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          {displayState.outletLogoUrl ? (
            <img
              src={displayState.outletLogoUrl}
              alt="Logo Outlet"
              style={{ height: '44px', maxWidth: '120px', objectFit: 'contain', borderRadius: 'var(--radius-sm)' }}
            />
          ) : (
            <span className="brand-logo-glow">⚡</span>
          )}
          <div>
            <h1 className="brand-title" style={{ fontSize: '20px', lineHeight: 1.2 }}>
              {displayState.outletName || 'RjPOS Enterprise'}
            </h1>
            <p className="brand-subtitle" style={{ fontSize: '12px', opacity: 0.85 }}>
              {locale === 'id' ? 'Selamat Datang! / Welcome' : 'Welcome to our store!'}
            </p>
          </div>
        </div>

        <div className="display-meta" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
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
            {isFullscreen ? (locale === 'id' ? '📺 Layar Penuh (Aktif)' : '📺 Fullscreen (Active)') : (locale === 'id' ? '🖥️ Layar Penuh (Kiosk)' : '🖥️ Fullscreen (Kiosk)')}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="theme-toggle-btn"
            title={displayTheme === 'light' ? (locale === 'id' ? 'Beralih ke Mode Gelap' : 'Switch to Dark Mode') : (locale === 'id' ? 'Beralih ke Mode Terang' : 'Switch to Light Mode')}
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
            {displayTheme === 'light' ? (locale === 'id' ? '🌙 Gelap' : '🌙 Dark') : (locale === 'id' ? '☀️ Terang' : '☀️ Light')}
          </button>
        </div>
      </header>

      {/* Main Screen Content */}
      <main className="customer-display-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto' }}>
        {displayState.status === 'IDLE' && displayState.items.length === 0 ? (
          <div className="customer-idle-hero" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, padding: '20px', textAlign: 'center' }}>
            {/* Full Hero Promotional Showcase */}
            {displayState.promoMediaUrl ? (
              <div style={{ maxWidth: '820px', width: '100%', marginBottom: '20px', borderRadius: 'var(--radius-lg)', overflow: 'hidden', boxShadow: '0 12px 36px rgba(0,0,0,0.45)', border: '1px solid rgba(56, 189, 248, 0.25)', background: '#0B1724' }}>
                {displayState.promoMediaType === 'VIDEO' ? (
                  <video
                    src={displayState.promoMediaUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    style={{ width: '100%', maxHeight: '420px', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  <img
                    src={displayState.promoMediaUrl}
                    alt="Promosi Toko"
                    style={{ width: '100%', maxHeight: '420px', objectFit: 'contain', display: 'block', margin: 'auto' }}
                  />
                )}
              </div>
            ) : (
              <div className="idle-card" style={{ marginBottom: '20px' }}>
                <div className="idle-icon" style={{ fontSize: '56px', marginBottom: '12px' }}>✨🛍️</div>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                  {locale === 'id' ? `Selamat Datang di ${displayState.outletName || 'Toko Kami'}` : `Welcome to ${displayState.outletName || 'Our Store'}`}
                </h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '15px' }}>
                  {locale === 'id' ? 'Kasir siap melayani transaksi belanja Anda dengan cepat dan nyaman.' : 'Cashier is ready to serve your checkout quickly and securely.'}
                </p>
              </div>
            )}

            {/* Promotional Ticker */}
            <div className="promotional-ticker" style={{ maxWidth: '750px', width: '100%', padding: '12px 24px', borderRadius: 'var(--radius-full)', background: 'rgba(56, 189, 248, 0.12)', border: '1px solid rgba(56, 189, 248, 0.3)', color: '#7DD3FC', fontSize: '15px', fontWeight: 600 }}>
              {displayState.promoBannerText || (locale === 'id' ? '✨ Dapatkan promo poin member & potongan diskon spesial hari ini di seluruh outlet kami! ✨' : '✨ Earn member reward points and enjoy exclusive discounts today at all branches! ✨')}
            </div>
          </div>
        ) : (
          <div className="customer-active-grid" style={{ flex: 1 }}>
            {/* Left: Cart Items Stream */}
            <div className="customer-items-panel">
              <div className="panel-title-bar">
                <h2>{locale === 'id' ? 'Daftar Belanja Anda' : 'Your Shopping Bag'}</h2>
                <span className="items-count-tag">
                  {displayState.items.reduce((sum, item) => sum + item.qty, 0)} {locale === 'id' ? 'Item' : 'Items'}
                </span>
              </div>

              <div className="customer-items-list">
                {displayState.items.map((item, idx) => {
                  const hasDisc = Boolean(item.discountAmount && item.discountAmount > 0);
                  const netTotal = Math.max(0, item.subtotal - (item.discountAmount || 0));

                  return (
                    <div key={idx} className="customer-item-card">
                      <div className="item-main-details">
                        <div className="item-name" style={{ fontWeight: 700 }}>{item.name}</div>
                        <div className="item-qty-price" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          {item.qty} {item.uom ? `${item.uom} ` : ''}× {formatCurrency(item.price)}
                        </div>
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
                        <div style={{ fontWeight: 800, color: hasDisc ? 'var(--color-success)' : 'inherit', fontSize: '15px' }}>
                          {formatCurrency(netTotal)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Promotional Box & Payment/Total Display */}
            <div className="customer-summary-panel" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Mini Promotional Media Banner while scanning */}
              {displayState.promoMediaUrl && (
                <div style={{ borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid rgba(56, 189, 248, 0.25)', background: '#0B1724', maxHeight: '160px' }}>
                  {displayState.promoMediaType === 'VIDEO' ? (
                    <video
                      src={displayState.promoMediaUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      style={{ width: '100%', maxHeight: '160px', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    <img
                      src={displayState.promoMediaUrl}
                      alt="Promosi"
                      style={{ width: '100%', maxHeight: '160px', objectFit: 'cover', display: 'block' }}
                    />
                  )}
                </div>
              )}

              {displayState.status === 'COMPLETED' ? (
                <div className="customer-complete-card">
                  <div className="complete-icon">🎉</div>
                  <h2>{locale === 'id' ? 'Pembayaran Selesai!' : 'Payment Completed!'}</h2>
                  <p>{locale === 'id' ? 'Terima kasih atas kunjungan Anda.' : 'Thank you for shopping with us.'}</p>

                  <div className="complete-details-box">
                    <div className="c-row">
                      <span>{locale === 'id' ? 'Total Belanja:' : 'Grand Total:'}</span>
                      <strong>{formatCurrency(displayState.grandTotal)}</strong>
                    </div>
                    <div className="c-row">
                      <span>{locale === 'id' ? 'Uang Diterima:' : 'Amount Tendered:'}</span>
                      <span>{formatCurrency(displayState.amountPaid || 0)}</span>
                    </div>
                    <div className="c-row c-highlight">
                      <span>{locale === 'id' ? 'Kembalian:' : 'Change Due:'}</span>
                      <strong className="text-success">
                        {formatCurrency(displayState.changeDue || 0)}
                      </strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="customer-total-card">
                  <div className="total-calculation-rows">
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
                      <div className="calc-row text-success" style={{ background: 'rgba(34, 197, 94, 0.12)', padding: '6px 10px', borderRadius: 'var(--radius-sm)', margin: '4px 0', fontWeight: 800 }}>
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

                  <div className="grand-total-hero">
                    <span className="grand-total-label">{locale === 'id' ? 'TOTAL HARUS DIBAYAR' : 'TOTAL AMOUNT DUE'}</span>
                    <h1 className="grand-total-amount">
                      {formatCurrency(displayState.grandTotal)}
                    </h1>
                  </div>

                  {displayState.paymentMethod === 'QRIS' && (
                    <div className="qris-display-box">
                      <p className="qris-title">{locale === 'id' ? 'Scan QRIS untuk Pembayaran' : 'Scan QRIS to Pay'}</p>
                      <div className="qris-code-placeholder">
                        <div className="qris-qr-mock">📱 QRIS DINAMIS</div>
                      </div>
                      <span className="qris-instructions">
                        {locale === 'id' ? 'Buka aplikasi BCA / Mandiri / GoPay / OVO / Dana / ShopeePay' : 'Open any Indonesian mobile banking or e-wallet app'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Ticker in active mode */}
              {displayState.promoBannerText && (
                <div style={{ padding: '8px 14px', borderRadius: 'var(--radius-md)', background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.2)', color: '#7DD3FC', fontSize: '12px', textAlign: 'center', fontWeight: 600 }}>
                  {displayState.promoBannerText}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Footer Bar */}
      <footer className="customer-display-footer">
        <span>{displayState.outletName || 'RjPOS Enterprise'} • Next-Gen Point of Sale</span>
        <span>•</span>
        <span>{locale === 'id' ? 'Sinkronisasi Realtime:' : 'Real-time Sync:'} {lastSync.toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US')}</span>
      </footer>
    </div>
  );
}
