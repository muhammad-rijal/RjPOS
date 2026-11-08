'use client';

import React from 'react';

export type VoucherCardSize = 'STANDARD' | 'TICKET' | 'WIDESCREEN' | 'COMPACT';

export const VOUCHER_CARD_SIZES: Record<
  VoucherCardSize,
  {
    id: VoucherCardSize;
    nameId: string;
    nameEn: string;
    badge: string;
    aspectRatio: string;
    previewWidth: number;
    previewHeight: number;
    compactWidth: number;
    compactHeight: number;
    recommendedResolution: string;
    descriptionId: string;
    descriptionEn: string;
  }
> = {
  STANDARD: {
    id: 'STANDARD',
    nameId: 'Standar Kartu (CR80)',
    nameEn: 'Standard Card (CR80)',
    badge: '💳 85.6 × 54 mm',
    aspectRatio: '1.586 / 1',
    previewWidth: 508,
    previewHeight: 320,
    compactWidth: 356,
    compactHeight: 224,
    recommendedResolution: '1012 × 638 px (300 DPI)',
    descriptionId: 'Format kartu kredit/ATM standar. Cocok untuk gift card fisik dompet.',
    descriptionEn: 'Standard credit/ATM card format. Best for wallet gift cards.',
  },
  TICKET: {
    id: 'TICKET',
    nameId: 'Voucher Tiket / Kupon Kasir (Panjang)',
    nameEn: 'Ticket Voucher / Coupon (Long)',
    badge: '🎫 150 × 65 mm',
    aspectRatio: '2.308 / 1',
    previewWidth: 580,
    previewHeight: 250,
    compactWidth: 406,
    compactHeight: 175,
    recommendedResolution: '1772 × 768 px (300 DPI)',
    descriptionId: 'Format memanjang seperti kupon belanja kasir atau tiket promo.',
    descriptionEn: 'Long horizontal format like cashier shopping coupon or promo ticket.',
  },
  WIDESCREEN: {
    id: 'WIDESCREEN',
    nameId: 'Modern Widescreen (16:9)',
    nameEn: 'Modern Widescreen (16:9)',
    badge: '📺 142 × 80 mm',
    aspectRatio: '16 / 9',
    previewWidth: 533,
    previewHeight: 300,
    compactWidth: 373,
    compactHeight: 210,
    recommendedResolution: '1680 × 945 px (300 DPI)',
    descriptionId: 'Rasio 16:9 modern. Ideal untuk cetak lanskap dan tampilan digital.',
    descriptionEn: 'Modern 16:9 ratio. Ideal for landscape printing and digital display.',
  },
  COMPACT: {
    id: 'COMPACT',
    nameId: 'Mini Pocket Card',
    nameEn: 'Mini Pocket Card',
    badge: '🏷️ 70 × 42 mm',
    aspectRatio: '1.667 / 1',
    previewWidth: 420,
    previewHeight: 250,
    compactWidth: 315,
    compactHeight: 188,
    recommendedResolution: '827 × 496 px (300 DPI)',
    descriptionId: 'Ukuran mini saku. Hemat kertas dan tinta, muat banyak dalam 1 lembar A4.',
    descriptionEn: 'Mini pocket size. Saves paper and ink, fits many on one A4 sheet.',
  },
};

export interface VoucherCardProps {
  promotion: {
    id: string;
    name: string;
    type: string;
    discountValue?: number;
    maxDiscountAmount?: number;
    minSpendAmount?: number;
    endDate?: string | Date | null;
    voucherImageUrl?: string | null;
    voucherCode?: string | null;
    voucherMode?: string | null;
  };
  voucherCode: string;
  status?: 'AVAILABLE' | 'REDEEMED' | 'VOID';
  redeemedAt?: string | Date | null;
  salesInvoiceNumber?: string | null;
  cardSize?: VoucherCardSize;
  isUniqueVoucher?: boolean;
  compact?: boolean;
  locale?: string;
}

/**
 * Generates an SVG pseudo-barcode pattern (Code-128 inspired) based on string characters.
 */
function SimpleBarcode({ code, width = 160, height = 36 }: { code: string; width?: number; height?: number }) {
  const bars: number[] = [];
  // Start guard
  bars.push(2, 1, 1, 2);
  for (let i = 0; i < code.length; i++) {
    const charCode = code.charCodeAt(i);
    const b1 = (charCode % 3) + 1;
    const b2 = ((charCode >> 1) % 3) + 1;
    const b3 = ((charCode >> 2) % 3) + 1;
    bars.push(b1, 1, b2, 1, b3, 1);
  }
  // Stop guard
  bars.push(2, 1, 2, 2);

  const totalUnits = bars.reduce((a, b) => a + b, 0);
  const unitWidth = width / totalUnits;

  let currentX = 0;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
      {bars.map((barWidthUnits, idx) => {
        const barWidth = barWidthUnits * unitWidth;
        const isBlack = idx % 2 === 0;
        const x = currentX;
        currentX += barWidth;
        if (!isBlack) return null;
        return <rect key={idx} x={x} y={0} width={barWidth} height={height} fill="currentColor" />;
      })}
    </svg>
  );
}

export function VoucherCard({
  promotion,
  voucherCode,
  status = 'AVAILABLE',
  redeemedAt,
  salesInvoiceNumber,
  cardSize = 'STANDARD',
  isUniqueVoucher = true,
  compact = false,
  locale = 'id',
}: VoucherCardProps) {
  const isId = locale === 'id';
  const sizeConfig = VOUCHER_CARD_SIZES[cardSize] || VOUCHER_CARD_SIZES.STANDARD;
  const cardWidth = compact ? sizeConfig.compactWidth : sizeConfig.previewWidth;
  const cardHeight = compact ? sizeConfig.compactHeight : sizeConfig.previewHeight;

  // Format Discount Text
  let discountLabel = '';
  if (promotion.type === 'PERCENTAGE') {
    discountLabel = `${promotion.discountValue}% OFF`;
  } else if (promotion.type === 'FIXED_AMOUNT') {
    discountLabel = `Rp ${(promotion.discountValue || 0).toLocaleString(isId ? 'id-ID' : 'en-US')}`;
  } else if (promotion.type === 'BUY_X_GET_Y') {
    discountLabel = isId ? 'BELI X GRATIS Y' : 'BUY X GET Y';
  } else {
    discountLabel = isId ? 'VOUCHER SPESIAL' : 'SPECIAL VOUCHER';
  }

  const hasCustomImage = Boolean(promotion.voucherImageUrl && promotion.voucherImageUrl.trim());

  const formattedExpiry = promotion.endDate
    ? new Date(promotion.endDate).toLocaleDateString(isId ? 'id-ID' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })
    : (isId ? 'Tanpa Batas Waktu' : 'No Expiry');

  return (
    <div
      className="voucher-card-printable"
      style={{
        position: 'relative',
        width: `${cardWidth}px`,
        height: `${cardHeight}px`,
        borderRadius: '16px',
        overflow: 'hidden',
        boxSizing: 'border-box',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.08)',
        border: '1px solid #e2e8f0',
        color: '#0f172a',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        backgroundColor: '#ffffff',
        pageBreakInside: 'avoid',
        breakInside: 'avoid',
      }}
    >
      {/* Background Layer: Custom Image or Default Clean Light Gradient */}
      {hasCustomImage ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url(${promotion.voucherImageUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: status === 'REDEEMED' || status === 'VOID' ? 'grayscale(80%)' : 'none',
          }}
        />
      ) : (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 45%, #f1f5f9 100%)',
            filter: status === 'REDEEMED' || status === 'VOID' ? 'grayscale(80%)' : 'none',
          }}
        >
          {/* Subtle Geometric Decorative Shapes (Light Theme, strictly unbranded) */}
          <div
            style={{
              position: 'absolute',
              top: '-40px',
              right: '-40px',
              width: '200px',
              height: '200px',
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(245, 158, 11, 0.12) 0%, rgba(245, 158, 11, 0) 70%)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: '-30px',
              left: '40%',
              width: '160px',
              height: '160px',
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(14, 165, 233, 0.1) 0%, rgba(14, 165, 233, 0) 70%)',
            }}
          />
          <svg
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.25 }}
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern id="cardGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.2" fill="#cbd5e1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#cardGrid)" />
          </svg>
        </div>
      )}

      {/* When custom image is used: Only render bottom-left Voucher No and Barcode */}
      {hasCustomImage ? (
        <div
          className="voucher-bottom-left-serial"
          style={{
            position: 'absolute',
            bottom: compact ? '14px' : '18px',
            left: compact ? '16px' : '20px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: '4px',
            zIndex: 2,
          }}
        >
          {/* Barcode Graphic */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#000000',
              padding: '4px 8px',
              borderRadius: '4px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.22)',
            }}
          >
            <SimpleBarcode
              code={voucherCode || 'VCH-000000'}
              width={compact ? 120 : 150}
              height={compact ? 22 : 28}
            />
          </div>

          {/* Monospace Serial Code */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              padding: '3px 8px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
            }}
          >
            <span style={{ fontSize: compact ? '9px' : '10px', color: '#64748b', fontWeight: 600 }}>
              {isUniqueVoucher ? (isId ? 'NO. VOUCHER:' : 'VOUCHER NO:') : (isId ? 'KODE VOUCHER:' : 'VOUCHER CODE:')}
            </span>
            <span
              style={{
                fontFamily: "'Courier New', Courier, monospace",
                fontSize: compact ? '12px' : '15px',
                fontWeight: 800,
                color: '#0f172a',
                letterSpacing: '1px',
              }}
            >
              {voucherCode}
            </span>
          </div>
        </div>
      ) : (
        /* Default Light Theme Template: Full Content (Header, Discount, Details, Serial & Barcode) */
        <div
          style={{
            position: 'absolute',
            inset: 0,
            padding: compact ? '16px 18px' : '22px 26px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
          }}
        >
          {/* Top Header: Neutral Title & Discount Value */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: compact ? '10px' : '11px',
                  fontWeight: 700,
                  letterSpacing: '2px',
                  textTransform: 'uppercase',
                  color: '#b45309',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span>✦</span> GIFT VOUCHER <span>✦</span>
              </div>
              <div
                style={{
                  fontSize: compact ? '13px' : '16px',
                  fontWeight: 800,
                  marginTop: '4px',
                  color: '#0f172a',
                  lineHeight: 1.25,
                  wordBreak: 'break-word',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
                title={promotion.name}
              >
                {promotion.name}
              </div>
            </div>

            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div
                style={{
                  fontSize: compact ? '19px' : '26px',
                  fontWeight: 900,
                  color: '#0284c7',
                  letterSpacing: '-0.5px',
                  lineHeight: 1,
                }}
              >
                {discountLabel}
              </div>
              {promotion.maxDiscountAmount && promotion.maxDiscountAmount > 0 ? (
                <div style={{ fontSize: compact ? '9px' : '10px', color: '#64748b', marginTop: '4px', fontWeight: 500 }}>
                  {isId ? 'Maks.' : 'Max'} Rp {promotion.maxDiscountAmount.toLocaleString(isId ? 'id-ID' : 'en-US')}
                </div>
              ) : null}
            </div>
          </div>

          {/* Center Details / Terms */}
          <div style={{ margin: compact ? '4px 0' : '8px 0' }}>
            <div
              style={{
                display: 'inline-flex',
                gap: '12px',
                padding: compact ? '4px 10px' : '6px 14px',
                borderRadius: '8px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                fontSize: compact ? '10px' : '11px',
                color: '#475569',
                fontWeight: 500,
              }}
            >
              {promotion.minSpendAmount && promotion.minSpendAmount > 0 && (
                <span>{isId ? 'Min. Belanja:' : 'Min. Spend:'} Rp {promotion.minSpendAmount.toLocaleString(isId ? 'id-ID' : 'en-US')}</span>
              )}
              <span>{isId ? 'Berlaku s/d:' : 'Valid until:'} {formattedExpiry}</span>
            </div>
          </div>

          {/* BOTTOM ROW: MANDATORY SERIAL NUMBER AT BOTTOM-LEFT */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              width: '100%',
            }}
          >
            {/* Left Corner: Serial Number & Barcode */}
            <div
              className="voucher-bottom-left-serial"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: '4px',
              }}
            >
              {/* Barcode Graphic */}
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#000000',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.06)',
                }}
              >
                <SimpleBarcode
                  code={voucherCode || 'VCH-000000'}
                  width={compact ? 120 : 150}
                  height={compact ? 22 : 28}
                />
              </div>

              {/* Monospace Serial Code */}
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '3px 8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                }}
              >
                <span style={{ fontSize: compact ? '9px' : '10px', color: '#64748b', fontWeight: 600 }}>
                  {isUniqueVoucher ? (isId ? 'NO. VOUCHER:' : 'VOUCHER NO:') : (isId ? 'KODE VOUCHER:' : 'VOUCHER CODE:')}
                </span>
                <span
                  style={{
                    fontFamily: "'Courier New', Courier, monospace",
                    fontSize: compact ? '12px' : '15px',
                    fontWeight: 800,
                    color: '#0f172a',
                    letterSpacing: '1px',
                  }}
                >
                  {voucherCode}
                </span>
              </div>
            </div>

            {/* Right Corner: Status & Terms Pill */}
            <div style={{ textAlign: 'right' }}>
              {status === 'REDEEMED' ? (
                <div>
                  <span
                    style={{
                      display: 'inline-block',
                      background: '#fee2e2',
                      border: '1px solid #ef4444',
                      color: '#b91c1c',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: compact ? '10px' : '11px',
                      fontWeight: 700,
                    }}
                    title={redeemedAt ? `Redeemed: ${new Date(redeemedAt).toLocaleString(isId ? 'id-ID' : 'en-US')}` : undefined}
                  >
                    ✓ {isId ? 'SUDAH DIGUNAKAN' : 'REDEEMED'}
                  </span>
                  {redeemedAt && (
                    <div style={{ fontSize: compact ? '8px' : '9px', color: '#64748b', marginTop: '2px' }}>
                      {new Date(redeemedAt).toLocaleDateString(isId ? 'id-ID' : 'en-US')}
                    </div>
                  )}
                </div>
              ) : status === 'VOID' ? (
                <span
                  style={{
                    display: 'inline-block',
                    background: '#f1f5f9',
                    border: '1px solid #94a3b8',
                    color: '#475569',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: compact ? '10px' : '11px',
                    fontWeight: 700,
                  }}
                >
                  ✕ {isId ? 'VOID / BATAL' : 'VOIDED'}
                </span>
              ) : (
                <div style={{ fontSize: compact ? '9px' : '10px', color: '#64748b', fontWeight: 500 }}>
                  <div>{isUniqueVoucher ? (isId ? '1x Pakai' : 'Single Use') : (isId ? 'Kode Publik' : 'Public Code')}</div>
                  {salesInvoiceNumber && <div>{isId ? 'Faktur:' : 'Invoice:'} {salesInvoiceNumber}</div>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Watermark Overlay for REDEEMED */}
      {status === 'REDEEMED' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              transform: 'rotate(-25deg)',
              border: '3px solid rgba(239, 68, 68, 0.7)',
              color: 'rgba(239, 68, 68, 0.85)',
              fontSize: compact ? '22px' : '32px',
              fontWeight: 900,
              padding: '6px 24px',
              borderRadius: '8px',
              letterSpacing: '3px',
              textTransform: 'uppercase',
              background: 'rgba(0, 0, 0, 0.4)',
              backdropFilter: 'blur(2px)',
            }}
          >
            REDEEMED
          </div>
        </div>
      )}
    </div>
  );
}

