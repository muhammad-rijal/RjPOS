'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { Pagination } from '@/components/common/Pagination';

interface OutletOption {
  id: string;
  code: string;
  name: string;
  outletType?: 'RETAIL' | 'RESTAURANT';
}

interface FoodWasteLogItem {
  id: string;
  salesOrderId?: string | null;
  productId: string;
  variantId?: string | null;
  quantity: number;
  unitCost: number;
  totalCost: number;
  reason: string;
  loggedByUserId: string;
  createdAt: string;
  product?: {
    id: string;
    sku: string;
    name: string;
    baseUom?: { id: string; code: string; name: string };
  };
  outlet?: { id: string; code: string; name: string };
  warehouse?: { id: string; code: string; name: string } | null;
  loggedBy?: { id: string; displayName?: string; email?: string };
}

interface WasteLogsResponse {
  summary: {
    totalRecords: number;
    totalWasteQty: number;
    totalWasteCost: number;
  };
  items: FoodWasteLogItem[];
}

export default function RestaurantWasteLogsPage() {
  const router = useRouter();
  const { activeOutlet } = useAuth();
  const { showToast } = useToast();

  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [logs, setLogs] = useState<FoodWasteLogItem[]>([]);
  const [summary, setSummary] = useState<{ totalRecords: number; totalWasteQty: number; totalWasteCost: number }>({
    totalRecords: 0,
    totalWasteQty: 0,
    totalWasteCost: 0,
  });
  const [loading, setLoading] = useState<boolean>(true);

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  // Load Outlets on Mount
  useEffect(() => {
    async function loadOutlets() {
      try {
        const res = await api.get<OutletOption[]>('/company/outlets');
        const list = Array.isArray(res) ? res : [];
        setOutlets(list);
        if (activeOutlet?.id) {
          setSelectedOutletId(activeOutlet.id);
        } else if (list.length > 0) {
          const restOutlet = list.find((o) => o.outletType === 'RESTAURANT') || list[0];
          if (restOutlet) setSelectedOutletId(restOutlet.id);
        }
      } catch {
        if (activeOutlet?.id) setSelectedOutletId(activeOutlet.id);
      }
    }
    loadOutlets();
  }, [activeOutlet?.id]);

  // Load Waste Logs
  const fetchWasteLogs = async (outletId: string) => {
    setLoading(true);
    try {
      const qParams = new URLSearchParams();
      if (outletId) qParams.append('outletId', outletId);
      if (searchQuery.trim()) qParams.append('search', searchQuery.trim());

      const res = await api.get<WasteLogsResponse>(`/restaurant/food-waste?${qParams.toString()}`);
      if (res && Array.isArray(res.items)) {
        setLogs(res.items);
        setSummary(res.summary || { totalRecords: res.items.length, totalWasteQty: 0, totalWasteCost: 0 });
      } else {
        setLogs([]);
        setSummary({ totalRecords: 0, totalWasteQty: 0, totalWasteCost: 0 });
      }
    } catch (err: any) {
      showToast(err?.message || 'Gagal memuat log limbah dapur', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWasteLogs(selectedOutletId);
  }, [selectedOutletId, searchQuery]);

  // Paginated Table
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return logs.slice(start, start + pageSize);
  }, [logs, currentPage, pageSize]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h1 className="page-title">🗑️ Buku Kerugian Limbah Dapur (Food Waste Log)</h1>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '999px',
                background: 'rgba(239, 68, 68, 0.15)',
                color: '#dc2626',
              }}
            >
              Audit Kerugian F&B (M12-019 / M12-026)
            </span>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
            Pencatatan resmi menu masak yang dibuang (spoilage / voided after cooking) tanpa mengembalikan stok fisik secara keliru (No Auto-Restock Rule).
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* Outlet Selector */}
          <select
            className="form-input"
            style={{ minWidth: '220px', fontWeight: 600 }}
            value={selectedOutletId}
            onChange={(e) => setSelectedOutletId(e.target.value)}
          >
            <option value="">Semua Cabang Restoran</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.outletType === 'RESTAURANT' ? '🍽️ ' : '🏪 '}
                {o.code} - {o.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => router.push('/restaurant/kds')}
            title="Buka Layar Dapur"
          >
            📺 Layar Dapur (KDS)
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '12px',
        }}
      >
        <div className="card" style={{ padding: '16px', borderLeft: '4px solid #ef4444' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#dc2626' }}>
            TOTAL KERUGIAN FINANSIAL (HPP)
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, marginTop: '4px', color: '#dc2626' }}>
            Rp {summary.totalWasteCost.toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Beban operasional pengurang laba kotor
          </div>
        </div>

        <div className="card" style={{ padding: '16px', borderLeft: '4px solid #f59e0b' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#d97706' }}>
            TOTAL KUANTITAS MAKANAN DIBUANG
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, marginTop: '4px', color: '#d97706' }}>
            {summary.totalWasteQty.toLocaleString('id-ID')} Porsi
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Akumulasi fisik porsi menu yang terbuang
          </div>
        </div>

        <div className="card" style={{ padding: '16px', borderLeft: '4px solid #3b82f6' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb' }}>
            TOTAL KEJADIAN PEMBUANGAN
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, marginTop: '4px', color: '#2563eb' }}>
            {summary.totalRecords} Insiden
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Frekuensi void / waste yang tercatat
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div
        className="card"
        style={{
          padding: '12px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div style={{ minWidth: '300px', flex: 1 }}>
          <input
            type="text"
            className="form-input"
            placeholder="Cari menu masakan, nomor pesanan, atau alasan pembatalan..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => fetchWasteLogs(selectedOutletId)}
        >
          🔄 Segarkan Data
        </button>
      </div>

      {/* Table Content */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-container">
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Waktu & Tanggal</th>
                <th>Menu Masakan (Produk)</th>
                <th>Cabang / Gudang</th>
                <th style={{ textAlign: 'center' }}>Jumlah Porsi</th>
                <th style={{ textAlign: 'right' }}>Estimasi HPP (Rp)</th>
                <th>Alasan Pembatalan / Pembuangan</th>
                <th>Dicatat Oleh</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ padding: '36px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Memuat data log limbah dapur...
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '36px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Tidak ada catatan limbah dapur yang ditemukan.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((log) => {
                  const logDate = new Date(log.createdAt);
                  return (
                    <tr key={log.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>
                          {logDate.toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                          ⏰ {logDate.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                        {log.salesOrderId && (
                          <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--brand-ocean)', marginTop: '2px' }}>
                            Ref: {log.salesOrderId}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 800 }}>{log.product?.name || 'Menu Restoran'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                          SKU: {log.product?.sku || '-'}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{log.outlet?.name || '-'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                          {log.warehouse?.name || 'Gudang Dapur'}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 800, color: '#dc2626' }}>
                        {log.quantity} {log.product?.baseUom?.code || log.product?.baseUom?.name || 'Porsi'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 800, color: '#dc2626' }}>
                          Rp {log.totalCost.toLocaleString('id-ID')}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                          @ Rp {log.unitCost.toLocaleString('id-ID')}
                        </div>
                      </td>
                      <td>
                        <div
                          style={{
                            padding: '4px 8px',
                            borderRadius: '6px',
                            background: 'rgba(239, 68, 68, 0.08)',
                            border: '1px solid rgba(239, 68, 68, 0.2)',
                            fontSize: '12px',
                            fontWeight: 600,
                            color: '#dc2626',
                          }}
                        >
                          💬 {log.reason}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{log.loggedBy?.displayName || 'Staf Kasir/Koki'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                          {log.loggedBy?.email || ''}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={logs.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setCurrentPage(1);
          }}
        />
      </div>
    </div>
  );
}

