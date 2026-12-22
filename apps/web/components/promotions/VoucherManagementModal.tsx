'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ModalPortal } from '../common/Modal';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { Pagination } from '../common/Pagination';
import { VoucherCard, VoucherCardSize, VOUCHER_CARD_SIZES } from './VoucherCard';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';

export interface VoucherManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  promotion: {
    id: string;
    code: string;
    name: string;
    type: string;
    discountValue?: number;
    maxDiscountAmount?: number;
    minSpendAmount?: number;
    endDate?: string | Date | null;
    voucherImageUrl?: string | null;
    voucherCode?: string | null;
    voucherMode?: string | null;
    usageLimitGlobal?: number | null;
    currentUsageCount?: number;
  } | null;
  onPromotionUpdated?: () => void;
  locale?: string;
}

interface VoucherItem {
  id: string;
  code: string;
  status: 'AVAILABLE' | 'REDEEMED' | 'VOID';
  redeemedAt?: string | null;
  customer?: { id: string; code: string; name: string; phone?: string } | null;
  salesInvoice?: { id: string; invoiceNumber: string; totalAmount: number } | null;
  salesOrder?: { id: string; orderNumber: string; totalAmount: number } | null;
  createdAt: string;
}

export function VoucherManagementModal({
  isOpen,
  onClose,
  promotion,
  onPromotionUpdated,
  locale = 'id',
}: VoucherManagementModalProps) {
  const isId = locale === 'id';
  const { showToast } = useToast();
  const isUniqueSerials = promotion?.voucherMode === 'UNIQUE_SERIALS';
  const [activeTab, setActiveTab] = useState<'LIST' | 'DESIGN' | 'PRINT'>(isUniqueSerials ? 'LIST' : 'DESIGN');

  // Vouchers state (Only for UNIQUE_SERIALS)
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'REDEEMED' | 'VOID'>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalCount, setTotalCount] = useState(0);
  const [counts, setCounts] = useState({ total: 0, available: 0, redeemed: 0, void: 0 });

  // Card Size Options State
  const [selectedCardSize, setSelectedCardSize] = useState<VoucherCardSize>('STANDARD');
  const [nonUniquePrintCopies, setNonUniquePrintCopies] = useState<number>(8);

  // Generate Serials State
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [generateCount, setGenerateCount] = useState(10);
  const [generatePrefix, setGeneratePrefix] = useState('VCH-');
  const [isGenerating, setIsGenerating] = useState(false);
  const [usageLimitGlobal, setUsageLimitGlobal] = useState<number | null>(promotion?.usageLimitGlobal ?? null);

  // Template Design State
  const [customImageUrl, setCustomImageUrl] = useState<string>('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Print State
  const [selectedVouchersToPrint, setSelectedVouchersToPrint] = useState<VoucherItem[]>([]);
  const [printFilter, setPrintFilter] = useState<'AVAILABLE' | 'ALL'>('AVAILABLE');
  const [printLayout, setPrintLayout] = useState<'GRID' | 'SINGLE'>('GRID');

  // Deletion Confirmation
  const [voucherToDelete, setVoucherToDelete] = useState<VoucherItem | null>(null);

  // Load saved card size preference
  useEffect(() => {
    if (promotion?.id && typeof window !== 'undefined') {
      const saved = localStorage.getItem(`rjpos_voucher_card_size_${promotion.id}`) as VoucherCardSize | null;
      if (saved && VOUCHER_CARD_SIZES[saved]) {
        setSelectedCardSize(saved);
      } else {
        setSelectedCardSize('STANDARD');
      }
    }
  }, [promotion?.id]);

  const handleCardSizeChange = (newSize: VoucherCardSize) => {
    setSelectedCardSize(newSize);
    if (promotion?.id && typeof window !== 'undefined') {
      localStorage.setItem(`rjpos_voucher_card_size_${promotion.id}`, newSize);
    }
  };

  // Sync template url & active tab on promotion change
  useEffect(() => {
    if (promotion) {
      setCustomImageUrl(promotion.voucherImageUrl || '');
      if (promotion.voucherMode !== 'UNIQUE_SERIALS') {
        setActiveTab('DESIGN');
      } else {
        setActiveTab('LIST');
      }
    }
  }, [promotion?.id, promotion?.voucherMode]);

  // Load vouchers from backend (only if UNIQUE_SERIALS)
  const loadVouchers = async () => {
    if (!promotion?.id || !isUniqueSerials) return;
    setLoading(true);
    try {
      const queryParams = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        status: statusFilter,
      });
      if (search.trim()) {
        queryParams.set('search', search.trim());
      }
      const res = await api.get<{
        data: VoucherItem[];
        meta: {
          page: number;
          pageSize: number;
          total: number;
          totalPages: number;
          usageLimitGlobal?: number | null;
          counts: { total: number; available: number; redeemed: number; void: number };
        };
      }>(`/promotions/${promotion.id}/vouchers?${queryParams.toString()}`);
      setVouchers(res.data);
      setTotalCount(res.meta.total);
      if (res.meta.usageLimitGlobal !== undefined) {
        setUsageLimitGlobal(res.meta.usageLimitGlobal ?? null);
      }
      if (res.meta.counts) {
        setCounts(res.meta.counts);
      }
    } catch (err: any) {
      showToast('error', err?.message || (isId ? 'Gagal memuat daftar nomor voucher' : 'Failed to load voucher codes list'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && promotion?.id && isUniqueSerials) {
      loadVouchers();
    }
  }, [isOpen, promotion?.id, isUniqueSerials, page, pageSize, statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    loadVouchers();
  };

  // Generate Unique Serials
  const handleGenerateSerials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promotion?.id) return;
    const count = Math.min(500, Math.max(1, Number(generateCount) || 1));
    setIsGenerating(true);
    try {
      const res = await api.post<{ message: string; generatedCount: number }>(
        `/promotions/${promotion.id}/vouchers/generate`,
        { count, prefix: generatePrefix.trim().toUpperCase() || 'VCH-' }
      );
      showToast('success', res.message || (isId ? `Berhasil membuat ${count} nomor voucher unik` : `Successfully generated ${count} unique voucher codes`));
      setShowGenerateModal(false);
      loadVouchers();
      if (onPromotionUpdated) onPromotionUpdated();
    } catch (err: any) {
      showToast('error', err?.message || (isId ? 'Gagal membuat nomor voucher unik' : 'Failed to generate unique voucher codes'));
    } finally {
      setIsGenerating(false);
    }
  };

  // Upload or Change Template Image
  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showToast('error', isId ? 'Ukuran gambar maksimal 2 MB' : 'Maximum image size is 2 MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveTemplate = async (imageUrl: string) => {
    if (!promotion?.id) return;
    setIsSavingTemplate(true);
    try {
      await api.put(`/promotions/${promotion.id}/voucher-template`, {
        voucherImageUrl: imageUrl,
      });
      showToast(
        'success',
        imageUrl
          ? (isId ? 'Template gambar kustom berhasil disimpan' : 'Custom background template saved successfully')
          : (isId ? 'Kembali menggunakan template bawaan netral' : 'Reverted to neutral default template')
      );
      if (onPromotionUpdated) onPromotionUpdated();
    } catch (err: any) {
      showToast('error', err?.message || (isId ? 'Gagal menyimpan template voucher' : 'Failed to save voucher template'));
    } finally {
      setIsSavingTemplate(false);
    }
  };

  // Delete Voucher
  const handleDeleteVoucher = async () => {
    if (!promotion?.id || !voucherToDelete) return;
    try {
      await api.delete(`/promotions/${promotion.id}/vouchers/${voucherToDelete.id}`);
      showToast('success', isId ? 'Nomor voucher berhasil dihapus' : 'Voucher code successfully deleted');
      setVoucherToDelete(null);
      loadVouchers();
      if (onPromotionUpdated) onPromotionUpdated();
    } catch (err: any) {
      showToast('error', err?.message || (isId ? 'Gagal menghapus nomor voucher' : 'Failed to delete voucher code'));
    }
  };

  // Open Print Tab for Single Voucher
  const handlePrintSingle = (vch: VoucherItem) => {
    setSelectedVouchersToPrint([vch]);
    setActiveTab('PRINT');
  };

  // Open Print Tab for Multiple Vouchers
  const handlePrintAll = (filter: 'AVAILABLE' | 'ALL') => {
    const printList = filter === 'AVAILABLE' ? vouchers.filter((v) => v.status === 'AVAILABLE') : vouchers;
    setSelectedVouchersToPrint(printList);
    setPrintFilter(filter);
    setActiveTab('PRINT');
  };

  const triggerWindowPrint = () => {
    window.print();
  };

  if (!isOpen || !promotion) return null;

  return (
    <ModalPortal isOpen={isOpen} onClose={onClose} zIndex={100000}>
      <div
        className="modal-card"
        style={{
          width: '95vw',
          maxWidth: '1080px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: 'var(--bg-surface, #ffffff)',
          color: 'var(--text-main, #0f172a)',
          borderRadius: '16px',
          overflow: 'hidden',
          boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
          border: '1px solid var(--border-subtle, rgba(0,0,0,0.1))',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                {isUniqueSerials
                  ? (isId ? 'Manajemen Nomor Voucher & Cetak Kartu' : 'Voucher Serial Numbers & Card Printing')
                  : (isId ? 'Desain Template Kartu & Cetak Voucher' : 'Voucher Card Template & Printing')}
              </h2>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
              {isUniqueSerials ? (
                <>
                  {isId ? 'Promosi:' : 'Promotion:'} <strong>{promotion.name}</strong> ({promotion.code}) • {isId ? 'Plafon Kuota Global:' : 'Global Quota Cap:'} <strong>{usageLimitGlobal ?? '∞'}</strong> • {isId ? 'Terpakai:' : 'Redeemed:'} <strong>{counts.redeemed}</strong>
                </>
              ) : (
                <>
                  {isId ? 'Promosi:' : 'Promotion:'} <strong>{promotion.name}</strong> ({promotion.code}) • {isId ? 'Kode Voucher Publik:' : 'Public Voucher Code:'}{' '}
                  <span
                    style={{
                      fontFamily: "'Courier New', Courier, monospace",
                      fontWeight: 700,
                      backgroundColor: 'var(--bg-surface)',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--brand-ocean, #2563eb)',
                    }}
                  >
                    {promotion.voucherCode || promotion.code}
                  </span>{' '}
                  • <span className="badge badge-primary">{isId ? 'Voucher Kode Publik (Multi-Use)' : 'Public Voucher (Multi-Use)'}</span>
                </>
              )}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary btn-sm"
              style={{ padding: '6px 12px', borderRadius: '8px' }}
            >
              ✕ {isId ? 'Tutup' : 'Close'}
            </button>
          </div>
        </div>

        {/* Modal Navigation Tabs */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            padding: '12px 24px',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          {isUniqueSerials && (
            <button
              type="button"
              className={`btn btn-sm ${activeTab === 'LIST' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setActiveTab('LIST')}
            >
              {isId ? 'Daftar Nomor Voucher' : 'Serial Codes List'} ({counts.total})
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'DESIGN' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setActiveTab('DESIGN')}
          >
            {isId ? 'Desain Template Kartu' : 'Card Template Design'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'PRINT' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              if (isUniqueSerials) {
                handlePrintAll('AVAILABLE');
              } else {
                setActiveTab('PRINT');
              }
            }}
          >
            {isId ? 'Cetak Voucher Fisik' : 'Print Voucher Cards'}
          </button>
        </div>

        {/* TAB 1: LIST VOUCHERS */}
        {activeTab === 'LIST' && (
          <div style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
            {/* KPI Summary Cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px',
                marginBottom: '16px',
              }}
            >
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {isId ? 'TOTAL DITERBITKAN' : 'TOTAL ISSUED'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>
                  {counts.total}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'rgba(34, 197, 94, 0.08)',
                  border: '1px solid rgba(34, 197, 94, 0.3)',
                }}
              >
                <div style={{ fontSize: '11px', color: '#16a34a', fontWeight: 700 }}>
                  {isId ? 'BELUM DIGUNAKAN (TERSEDIA)' : 'UNUSED (AVAILABLE)'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 700, color: '#16a34a', marginTop: '2px' }}>
                  {counts.available}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                }}
              >
                <div style={{ fontSize: '11px', color: 'var(--color-danger-text)', fontWeight: 700 }}>
                  {isId ? 'SUDAH DIREDEEM (TERPAKAI)' : 'REDEEMED (USED)'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--color-danger-text)', marginTop: '2px' }}>
                  {counts.redeemed}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {isId ? 'DIBATALKAN (VOID)' : 'VOIDED'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-muted)', marginTop: '2px' }}>
                  {counts.void}
                </div>
              </div>
            </div>

            {/* Action Bar & Filter */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '16px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={isId ? 'Cari nomor voucher...' : 'Search voucher code...'}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ width: '220px', height: '34px', fontSize: '13px' }}
                  />
                  <button type="submit" className="btn btn-secondary btn-sm" style={{ height: '34px' }}>
                    {isId ? 'Cari' : 'Search'}
                  </button>
                </form>

                <select
                  className="form-select"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as any);
                    setPage(1);
                  }}
                  style={{ width: '170px', height: '34px', fontSize: '13px' }}
                >
                  <option value="ALL">{isId ? 'Semua Status' : 'All Statuses'}</option>
                  <option value="AVAILABLE">{isId ? 'Belum Digunakan' : 'Unused (Available)'}</option>
                  <option value="REDEEMED">{isId ? 'Sudah Diredeem' : 'Redeemed'}</option>
                  <option value="VOID">{isId ? 'Dibatalkan (Void)' : 'Voided'}</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setShowGenerateModal(true)}
                  className="btn btn-primary btn-sm"
                  style={{ height: '34px', fontWeight: 700 }}
                >
                  {isId ? 'Generate Nomor Seri Baru' : 'Generate New Codes'}
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintAll('AVAILABLE')}
                  className="btn btn-secondary btn-sm"
                  style={{ height: '34px' }}
                  disabled={counts.available === 0}
                >
                  {isId ? `Cetak Voucher Tersedia (${counts.available})` : `Print Available Vouchers (${counts.available})`}
                </button>
              </div>
            </div>

            {/* Vouchers Table */}
            <div className="table-responsive" style={{ border: '1px solid var(--border-subtle)', borderRadius: '10px' }}>
              <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{isId ? 'Nomor Voucher' : 'Voucher Code'}</th>
                    <th>Status</th>
                    <th>{isId ? 'Tanggal Dibuat' : 'Created Date'}</th>
                    <th>{isId ? 'Info Pemakaian (Redeem)' : 'Redemption Info'}</th>
                    <th style={{ textAlign: 'right' }}>{isId ? 'Aksi' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                        {isId ? 'Memuat nomor voucher...' : 'Loading voucher codes...'}
                      </td>
                    </tr>
                  ) : vouchers.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                        {isId
                          ? 'Belum ada nomor voucher. Klik tombol Generate Nomor Seri Baru di atas untuk membuat nomor voucher otomatis.'
                          : 'No voucher codes yet. Click Generate New Codes above to create automated voucher codes.'}
                      </td>
                    </tr>
                  ) : (
                    vouchers.map((vch) => {
                      const createdDateStr = new Date(vch.createdAt).toLocaleDateString(isId ? 'id-ID' : 'en-US', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      });
                      const redeemedDateStr = vch.redeemedAt
                        ? new Date(vch.redeemedAt).toLocaleString(isId ? 'id-ID' : 'en-US', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '-';

                      return (
                        <tr key={vch.id}>
                          <td>
                            <span
                              style={{
                                fontFamily: "'Courier New', Courier, monospace",
                                fontWeight: 700,
                                fontSize: '14px',
                                color: 'var(--brand-ocean, #2563eb)',
                                backgroundColor: 'var(--bg-subtle)',
                                padding: '3px 8px',
                                borderRadius: '6px',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              {vch.code}
                            </span>
                          </td>
                          <td>
                            {vch.status === 'AVAILABLE' ? (
                              <span className="badge badge-success" style={{ fontWeight: 700 }}>
                                {isId ? 'Tersedia (Belum Dipakai)' : 'Available (Unused)'}
                              </span>
                            ) : vch.status === 'REDEEMED' ? (
                              <span className="badge badge-danger" style={{ fontWeight: 700 }}>
                                {isId ? 'Sudah Digunakan' : 'Redeemed (Used)'}
                              </span>
                            ) : (
                              <span className="badge badge-neutral">{isId ? 'Batal (Void)' : 'Voided'}</span>
                            )}
                          </td>
                          <td>
                            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{createdDateStr}</span>
                          </td>
                          <td>
                            {vch.status === 'REDEEMED' ? (
                              <div style={{ fontSize: '12px' }}>
                                <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{redeemedDateStr}</div>
                                {vch.salesInvoice && (
                                  <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>
                                    {isId ? 'Faktur:' : 'Invoice:'} <strong>{vch.salesInvoice.invoiceNumber}</strong>
                                  </div>
                                )}
                                {vch.customer && (
                                  <div style={{ color: 'var(--text-muted)', marginTop: '1px' }}>
                                    {vch.customer.name} ({vch.customer.phone || vch.customer.code})
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>-</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ padding: '3px 8px', fontSize: '12px' }}
                                onClick={() => handlePrintSingle(vch)}
                                title={isId ? 'Cetak Kartu Voucher' : 'Print Voucher Card'}
                              >
                                {isId ? 'Cetak' : 'Print'}
                              </button>
                              {vch.status === 'AVAILABLE' && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ padding: '3px 8px', fontSize: '12px', color: 'var(--danger, #ef4444)' }}
                                  onClick={() => setVoucherToDelete(vch)}
                                  title={isId ? 'Hapus / Batalkan Kode' : 'Delete / Void Code'}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div style={{ marginTop: '12px' }}>
              <Pagination
                currentPage={page}
                pageSize={pageSize}
                totalItems={totalCount}
                onPageChange={(p) => setPage(p)}
                onPageSizeChange={(ps) => {
                  setPageSize(ps);
                  setPage(1);
                }}
              />
            </div>
          </div>
        )}

        {/* TAB 2: DESIGN & TEMPLATE */}
        {activeTab === 'DESIGN' && (
          <div style={{ padding: '24px', overflowY: 'auto', flex: 1 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', alignItems: 'start' }}>
              {/* Left Column: Live Card Preview */}
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '8px', color: 'var(--text-main)' }}>
                  {isId ? 'Live Preview Kartu Voucher' : 'Live Voucher Card Preview'}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                  {isUniqueSerials
                    ? (isId
                        ? 'Nomor seri voucher dan barcode otomatis diletakkan di pojok kiri bawah kartu pada saat dicetak.'
                        : 'Voucher serial code and barcode are automatically positioned in the bottom-left corner when printed.')
                    : (isId
                        ? 'Kode voucher publik dan barcode otomatis diletakkan di pojok kiri bawah kartu pada saat dicetak.'
                        : 'Public voucher code and barcode are automatically positioned in the bottom-left corner when printed.')}
                </p>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '24px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px dashed var(--border-subtle)',
                    minHeight: '360px',
                    overflowX: 'auto',
                  }}
                >
                  <VoucherCard
                    promotion={{
                      ...promotion,
                      voucherImageUrl: customImageUrl,
                    }}
                    voucherCode={
                      isUniqueSerials
                        ? (vouchers[0]?.code || 'VCH-SAMPLE99')
                        : (promotion.voucherCode || promotion.code)
                    }
                    status="AVAILABLE"
                    cardSize={selectedCardSize}
                    isUniqueVoucher={isUniqueSerials}
                    locale={locale}
                  />

                  {/* Dimension & Canvas Resolution Info */}
                  <div
                    style={{
                      marginTop: '16px',
                      fontSize: '11px',
                      color: 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span className="badge badge-sand">{VOUCHER_CARD_SIZES[selectedCardSize].badge}</span>
                    <span>
                      {isId ? 'Rasio:' : 'Ratio:'} <strong>{VOUCHER_CARD_SIZES[selectedCardSize].aspectRatio}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      {isId ? 'Rekomendasi Kanvas:' : 'Recommended Canvas:'}{' '}
                      <strong>{VOUCHER_CARD_SIZES[selectedCardSize].recommendedResolution}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Column: Template Controls */}
              <div
                style={{
                  padding: '20px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '8px', color: 'var(--text-main)' }}>
                  {isId ? 'Pengaturan Gambar & Ukuran Template' : 'Image, Size & Template Settings'}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                  {isId
                    ? 'Atur ukuran kartu fisik dan pilih antara template netral bawaan atau unggah desain gambar sendiri.'
                    : 'Configure physical card dimensions and choose between neutral default template or your custom design.'}
                </p>

                {/* 1. Card Size Options Selector */}
                <div style={{ marginBottom: '20px' }}>
                  <label className="form-label" style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {isId ? '1. Pilihan Ukuran Kartu Voucher' : '1. Voucher Card Size Options'}
                  </label>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 10px' }}>
                    {isId
                      ? 'Pilih dimensi kartu fisik yang sesuai dengan printer atau bahan cetak Anda.'
                      : 'Select physical card dimensions matching your paper type or card printer.'}
                  </p>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, 1fr)',
                      gap: '8px',
                    }}
                  >
                    {(Object.keys(VOUCHER_CARD_SIZES) as VoucherCardSize[]).map((sizeKey) => {
                      const opt = VOUCHER_CARD_SIZES[sizeKey];
                      const isSelected = selectedCardSize === sizeKey;
                      return (
                        <button
                          key={sizeKey}
                          type="button"
                          onClick={() => handleCardSizeChange(sizeKey)}
                          style={{
                            textAlign: 'left',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            border: isSelected
                              ? '2px solid var(--brand-ocean, #2563eb)'
                              : '1px solid var(--border-subtle, rgba(0,0,0,0.1))',
                            backgroundColor: isSelected
                              ? 'rgba(37, 99, 235, 0.08)'
                              : 'var(--bg-surface, #ffffff)',
                            color: 'var(--text-main)',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '12px', fontWeight: isSelected ? 800 : 600 }}>
                              {isId ? opt.nameId : opt.nameEn}
                            </span>
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 700,
                                color: isSelected ? 'var(--brand-ocean, #2563eb)' : 'var(--text-muted)',
                                backgroundColor: isSelected ? 'rgba(37, 99, 235, 0.12)' : 'var(--bg-subtle)',
                                padding: '2px 5px',
                                borderRadius: '4px',
                              }}
                            >
                              {opt.badge}
                            </span>
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.25 }}>
                            {isId ? opt.descriptionId : opt.descriptionEn}
                          </div>
                          <div style={{ fontSize: '10px', color: 'var(--brand-ocean, #2563eb)', fontWeight: 600, marginTop: '2px' }}>
                            {opt.recommendedResolution}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Default Neutral Template */}
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginBottom: '16px' }}>
                  <label className="form-label" style={{ fontWeight: 700 }}>
                    {isId ? '2. Template Bawaan Netral (Default)' : '2. Neutral Default Template'}
                  </label>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 8px' }}>
                    {isId
                      ? 'Desain kartu elegan dengan tema terang (Light) minimalis dan label Gift Voucher. Bersih, unbranded, dan hemat tinta cetak.'
                      : 'Elegant minimal light theme card design with Gift Voucher badge. Clean, completely unbranded, and print-friendly.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setCustomImageUrl('');
                      handleSaveTemplate('');
                    }}
                    disabled={!customImageUrl || isSavingTemplate}
                  >
                    {isId ? 'Gunakan Template Bawaan Netral' : 'Use Neutral Default Template'}
                  </button>
                </div>

                {/* 3. Custom Background Image */}
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginBottom: '16px' }}>
                  <label className="form-label" style={{ fontWeight: 700 }}>
                    {isId ? '3. Unggah Gambar Latar Kustom' : '3. Upload Custom Background Image'}
                  </label>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 10px' }}>
                    {isId
                      ? `Unggah gambar desain kartu Anda sendiri (Rekomendasi untuk ukuran aktif: ${VOUCHER_CARD_SIZES[selectedCardSize].recommendedResolution}, PNG/JPG maks 2MB).`
                      : `Upload your own card background design (Recommended for active size: ${VOUCHER_CARD_SIZES[selectedCardSize].recommendedResolution}, PNG/JPG max 2MB).`}
                  </p>

                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/png, image/jpeg, image/webp"
                    style={{ display: 'none' }}
                    onChange={handleImageFileChange}
                  />

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {isId ? 'Pilih Gambar dari Komputer' : 'Choose Image from Computer'}
                    </button>
                    {customImageUrl && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSaveTemplate(customImageUrl)}
                        disabled={isSavingTemplate}
                      >
                        {isSavingTemplate ? (isId ? 'Menyimpan...' : 'Saving...') : (isId ? 'Simpan Template Gambar' : 'Save Template Image')}
                      </button>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    padding: '12px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--color-info-bg)',
                    border: '1px solid rgba(59, 130, 246, 0.2)',
                    fontSize: '12px',
                    color: 'var(--text-main)',
                  }}
                >
                  <strong>{isId ? 'Catatan Penempatan Nomor & Barcode:' : 'Number & Barcode Positioning Note:'}</strong>{' '}
                  {isId
                    ? 'Pada template gambar kustom, pastikan area pojok kiri bawah (sekitar 180×60 px) tidak tertutup teks penting agar nomor voucher dan barcode dapat terbaca dan discan kasir dengan jelas.'
                    : 'On custom images, ensure the bottom-left corner area (~180×60 px) has no important text so voucher code and barcode remain easily readable and scannable by cashier.'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PRINT PREVIEW */}
        {activeTab === 'PRINT' && (
          <div style={{ padding: '24px', overflowY: 'auto', flex: 1 }}>
            {/* Print Controls Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '20px',
                paddingBottom: '16px',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                  {isUniqueSerials
                    ? (isId
                        ? `Preview Siap Cetak (${selectedVouchersToPrint.length} Kartu Nomor Unik)`
                        : `Print-Ready Preview (${selectedVouchersToPrint.length} Unique Voucher Cards)`)
                    : (isId
                        ? `Preview Siap Cetak (${nonUniquePrintCopies} Salinan Kartu Voucher)`
                        : `Print-Ready Preview (${nonUniquePrintCopies} Voucher Card Copies)`)}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {isUniqueSerials
                    ? (isId
                        ? 'Setiap kartu memuat nomor seri unik yang hanya berlaku 1 kali transaksi.'
                        : 'Each printed card contains a single-use unique voucher serial code.')
                    : (isId
                        ? `Mencetak kartu voucher publik (${promotion.voucherCode || promotion.code}). Tentukan jumlah salinan yang ingin dicetak.`
                        : `Printing public voucher cards (${promotion.voucherCode || promotion.code}). Select number of copies to print.`)}
                </p>
              </div>

              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                {/* For Unique Serials: Filter Available or All */}
                {isUniqueSerials && (
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${printFilter === 'AVAILABLE' ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => {
                        setPrintFilter('AVAILABLE');
                        setSelectedVouchersToPrint(vouchers.filter((v) => v.status === 'AVAILABLE'));
                      }}
                    >
                      {isId ? 'Tersedia Saja' : 'Available Only'}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${printFilter === 'ALL' ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => {
                        setPrintFilter('ALL');
                        setSelectedVouchersToPrint(vouchers);
                      }}
                    >
                      {isId ? 'Semua' : 'All'}
                    </button>
                  </div>
                )}

                {/* For Non-Unique Vouchers: Quick Copies Selector */}
                {!isUniqueSerials && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                      {isId ? 'Jumlah Salinan:' : 'Copies:'}
                    </span>
                    {[1, 4, 8, 12, 16, 24].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        className={`btn btn-sm ${nonUniquePrintCopies === cnt ? 'btn-primary' : 'btn-ghost'}`}
                        style={{ padding: '3px 8px', fontSize: '12px', minWidth: '32px' }}
                        onClick={() => setNonUniquePrintCopies(cnt)}
                      >
                        {cnt}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={nonUniquePrintCopies}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!isNaN(val) && val >= 1) setNonUniquePrintCopies(Math.min(val, 200));
                      }}
                      className="form-input"
                      style={{ width: '55px', height: '30px', fontSize: '12px', textAlign: 'center', padding: '2px 4px' }}
                      title={isId ? 'Ketik jumlah salinan (maks 200)' : 'Type copy count (max 200)'}
                    />
                  </div>
                )}

                {/* Grid Sheet or Single Card Layout */}
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${printLayout === 'GRID' ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setPrintLayout('GRID')}
                  >
                    {isId ? 'Lembaran Grid' : 'Grid Sheet'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${printLayout === 'SINGLE' ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setPrintLayout('SINGLE')}
                  >
                    {isId ? 'Kartu Satuan' : 'Single Card'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={triggerWindowPrint}
                  className="btn btn-primary"
                  style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  {isId ? 'Cetak Sekarang (Print Dialog)' : 'Print Now (Print Dialog)'}
                </button>
              </div>
            </div>

            {/* Printable Container */}
            <div
              id="printable-voucher-container"
              style={{
                display: 'flex',
                flexDirection: printLayout === 'GRID' ? 'row' : 'column',
                flexWrap: 'wrap',
                gap: '24px',
                justifyContent: 'center',
                padding: '16px',
              }}
            >
              {isUniqueSerials ? (
                selectedVouchersToPrint.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                    {isId ? 'Tidak ada kartu voucher yang dipilih untuk dicetak.' : 'No voucher cards selected for printing.'}
                  </div>
                ) : (
                  selectedVouchersToPrint.map((vch) => (
                    <div key={vch.id} style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
                      <VoucherCard
                        promotion={{
                          ...promotion,
                          voucherImageUrl: customImageUrl,
                        }}
                        voucherCode={vch.code}
                        status={vch.status}
                        cardSize={selectedCardSize}
                        isUniqueVoucher={true}
                        compact={printLayout === 'GRID'}
                        locale={locale}
                      />
                    </div>
                  ))
                )
              ) : (
                Array.from({ length: nonUniquePrintCopies }).map((_, idx) => (
                  <div key={idx} style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
                    <VoucherCard
                      promotion={{
                        ...promotion,
                        voucherImageUrl: customImageUrl,
                      }}
                      voucherCode={promotion.voucherCode || promotion.code}
                      status="AVAILABLE"
                      cardSize={selectedCardSize}
                      isUniqueVoucher={false}
                      compact={printLayout === 'GRID'}
                      locale={locale}
                    />
                  </div>
                ))
              )}
            </div>

            {/* Print CSS Rules */}
            <style jsx global>{`
              @media print {
                body * {
                  visibility: hidden;
                }
                #printable-voucher-container,
                #printable-voucher-container * {
                  visibility: visible;
                }
                #printable-voucher-container {
                  position: absolute;
                  left: 0;
                  top: 0;
                  width: 100%;
                  padding: 0;
                  margin: 0;
                }
                .voucher-card-printable {
                  box-shadow: none !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                  margin-bottom: 20px;
                }
              }
            `}</style>
          </div>
        )}
      </div>

      {/* Modal Generate Serials */}
      {showGenerateModal && (() => {
        const hasCap = Boolean(usageLimitGlobal && usageLimitGlobal > 0);
        const currentIssued = counts.available + counts.redeemed;
        const remainingCap = hasCap ? Math.max(0, (usageLimitGlobal as number) - currentIssued) : null;
        const isCappedOut = hasCap && remainingCap === 0;

        return (
          <ModalPortal isOpen={showGenerateModal} onClose={() => setShowGenerateModal(false)} zIndex={100005}>
            <div
              className="modal-card"
              style={{
                width: '460px',
                backgroundColor: 'var(--bg-surface, #ffffff)',
                color: 'var(--text-main, #0f172a)',
                borderRadius: '14px',
                padding: '24px',
                boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
              }}
            >
              <h3 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 8px' }}>
                {isId ? 'Generate Nomor Seri Voucher Otomatis' : 'Generate Automated Voucher Serial Codes'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '0 0 16px' }}>
                {isId
                  ? 'Sistem akan membuat nomor seri voucher unik yang hanya berlaku 1 kali pakai. Promosi tetap 1 baris di master promosi.'
                  : 'System generates unique single-use voucher codes. The promotion rule stays as 1 master row.'}
              </p>

              {/* Quota Cap & Issuance Status Card */}
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-subtle)',
                  marginBottom: '16px',
                  fontSize: '12px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{isId ? 'Plafon Total Kuota Promosi:' : 'Master Promotion Global Cap:'}</span>
                  <strong>{hasCap ? `${usageLimitGlobal} ${isId ? 'tiket' : 'tickets'}` : (isId ? 'Tak Terbatas (∞)' : 'Unlimited (∞)')}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{isId ? 'Sudah Diterbitkan (Valid):' : 'Currently Issued (Valid):'}</span>
                  <span>{currentIssued} {isId ? 'tiket' : 'tickets'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '6px' }}>
                  <span style={{ fontWeight: 600 }}>{isId ? 'Sisa Kuota yang Dapat Diterbitkan:' : 'Remaining Generation Quota:'}</span>
                  <strong style={{ color: isCappedOut ? 'var(--danger, #ef4444)' : 'var(--success, #10b981)' }}>
                    {hasCap ? `${remainingCap} ${isId ? 'tiket' : 'tickets'}` : (isId ? 'Bebas (Tanpa Batas)' : 'Unlimited')}
                  </strong>
                </div>
              </div>

              {isCappedOut && (
                <div
                  style={{
                    background: 'var(--color-danger-bg)',
                    border: '1px solid #ef4444',
                    color: 'var(--color-danger)',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    marginBottom: '16px',
                    lineHeight: 1.4,
                  }}
                >
                  <strong>{isId ? 'Plafon Kuota Telah Terpenuhi:' : 'Issuance Cap Reached:'}</strong>{' '}
                  {isId
                    ? `Seluruh kuota (${usageLimitGlobal} tiket) telah diterbitkan. Tingkatkan nilai Total Kuota Global pada form edit promosi untuk menerbitkan tiket tambahan.`
                    : `All quota (${usageLimitGlobal} tickets) has been issued. Increase Total Global Quota in the promotion edit form to issue more tickets.`}
                </div>
              )}

              <form onSubmit={handleGenerateSerials}>
                <div className="form-group" style={{ marginBottom: '12px' }}>
                  <label className="form-label">{isId ? 'Prefix Kode Voucher' : 'Voucher Code Prefix'}</label>
                  <input
                    type="text"
                    className="form-input"
                    value={generatePrefix}
                    onChange={(e) => setGeneratePrefix(e.target.value.toUpperCase())}
                    placeholder={isId ? 'Contoh: VCH-, PROMO-' : 'e.g. VCH-, PROMO-'}
                    required
                    disabled={isCappedOut}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '16px' }}>
                  <label className="form-label">
                    {isId ? 'Jumlah Nomor Seri Voucher' : 'Number of Voucher Codes'}
                    {hasCap && remainingCap !== null && !isCappedOut && (
                      <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> (Maks: {Math.min(500, remainingCap)})</span>
                    )}
                  </label>
                  <input
                    type="number"
                    className="form-input"
                    min="1"
                    max={hasCap && remainingCap !== null ? Math.min(500, remainingCap) : 500}
                    value={generateCount}
                    onChange={(e) => {
                      const maxAllowed = hasCap && remainingCap !== null ? Math.min(500, remainingCap) : 500;
                      setGenerateCount(Math.min(maxAllowed, Math.max(1, Number(e.target.value) || 1)));
                    }}
                    required
                    disabled={isCappedOut}
                  />
                  <small style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                    {isId
                      ? (hasCap
                          ? `Jumlah generasi dibatasi sesuai sisa kuota penerbitan (${remainingCap} tiket tersisa).`
                          : (locale === 'id' ? 'Plafon tidak terbatas: Anda dapat menerbitkan voucher sesuai kebutuhan kapan saja.' : 'Unlimited quota: you can issue vouchers as needed at any time.'))
                      : (hasCap
                          ? `Generation is constrained by remaining issuance quota (${remainingCap} tickets remaining).`
                          : 'Unlimited cap: You can generate vouchers on-demand anytime.')}
                  </small>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowGenerateModal(false)}
                    disabled={isGenerating}
                  >
                    {isId ? 'Batal' : 'Cancel'}
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={isGenerating || isCappedOut}>
                    {isGenerating
                      ? (isId ? 'Membuat...' : 'Generating...')
                      : (isId ? `Buat ${generateCount} Nomor Sekarang` : `Generate ${generateCount} Codes Now`)}
                  </button>
                </div>
              </form>
            </div>
          </ModalPortal>
        );
      })()}

      {/* Confirmation Modal for Voucher Deletion */}
      <ConfirmationModal
        isOpen={!!voucherToDelete}
        title={isId ? 'Hapus Nomor Voucher' : 'Delete Voucher Code'}
        message={
          voucherToDelete
            ? (isId
                ? `Apakah Anda yakin ingin menghapus nomor voucher unik '${voucherToDelete.code}'? Nomor voucher yang dihapus tidak dapat dipulihkan.`
                : `Are you sure you want to delete unique voucher code '${voucherToDelete.code}'? Deleted voucher codes cannot be recovered.`)
            : ''
        }
        confirmLabel={isId ? 'Ya, Hapus Voucher' : 'Yes, Delete Voucher'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        variant="danger"
        onConfirm={handleDeleteVoucher}
        onCancel={() => setVoucherToDelete(null)}
      />
    </ModalPortal>
  );
}