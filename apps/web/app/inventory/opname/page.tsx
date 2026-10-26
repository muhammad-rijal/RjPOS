'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';
import * as XLSX from 'xlsx';

interface OpnameLine {
  id: string;
  productId: string;
  variantId?: string;
  variantName?: string;
  lotId?: string;
  lotNumber?: string;
  expiryDate?: string;
  sku: string;
  productName: string;
  expectedQty: number;
  actualQty: number;
  unitCost: number;
  notes?: string;
}


interface StockOpnameSession {
  id: string;
  opnameNumber: string;
  warehouseId: string;
  warehouseName: string;
  status: 'DRAFT' | 'IN_PROGRESS' | 'RECONCILED' | 'COMPLETED' | 'CANCELLED';
  createdAt: string;
  reconciledAt?: string;
  reconciledBy?: string;
  totalItems: number;
  totalVarianceQty: number;
  totalVarianceValue: number;
  lines: OpnameLine[];
}

export default function StockOpnamePage() {
  const { activeOutlet, activeWarehouse, warehouses } = useAuth();
  const { t, locale } = useI18n();
  const { toast } = useToast();

  const [sessions, setSessions] = useState<StockOpnameSession[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [activeSession, setActiveSession] = useState<StockOpnameSession | null>(null);
  const [editingOpnameId, setEditingOpnameId] = useState<string | null>(null);
  const [editingOpnameNumber, setEditingOpnameNumber] = useState<string>('');
  
  // Form State for new/active opname (Outlet -> Warehouse Hierarchy)
  const [targetOutletId, setTargetOutletId] = useState('');
  const [targetWarehouseId, setTargetWarehouseId] = useState('');
  const [opnameNotes, setOpnameNotes] = useState('');
  const [opnameLines, setOpnameLines] = useState<OpnameLine[]>([]);
  const [opnameProductSearch, setOpnameProductSearch] = useState('');
  const [supervisorUserId, setSupervisorUserId] = useState('');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Export & Import Opname States
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importWarehouseId, setImportWarehouseId] = useState('');
  const [importNotes, setImportNotes] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importParsedLines, setImportParsedLines] = useState<any[]>([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);

  // Load user accessible outlets & warehouses
  useEffect(() => {
    async function loadOutlets() {
      try {
        const [outRes, usersRes] = await Promise.all([
          api.get<any[]>('/company/outlets').catch(() => []),
          api.get<any[]>('/company/supervisors').catch(() => []),
        ]);
        const loadedOutlets = outRes || [];
        setOutlets(loadedOutlets);
        setUsers(usersRes || []);

        const initOutletId = activeOutlet?.id || loadedOutlets[0]?.id || '';
        setSelectedOutletId(initOutletId);
        setTargetOutletId(initOutletId);

        const initWhs = loadedOutlets.find((o: any) => o.id === initOutletId)?.warehouses || warehouses;
        if (initWhs && initWhs.length > 0) {
          setTargetWarehouseId(initWhs[0].id);
          setImportWarehouseId(initWhs[0].id);
        }
      } catch (err) {
        console.warn('Could not load outlets for opname:', err);
      }
    }
    loadOutlets();
  }, [activeOutlet]);

  // Load catalog products for client-side SKU validation
  useEffect(() => {
    async function loadCatalog() {
      try {
        const res = await api.get<any>('/catalog/products?limit=500');
        const items = res?.items || (Array.isArray(res) ? res : []);
        setCatalogProducts(items);
      } catch (err) {
        console.warn('Failed to load catalog products for opname import:', err);
      }
    }
    loadCatalog();
  }, []);

  // Check URL query parameters for auto-opening import modal
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('action') === 'import' || urlParams.get('import') === 'true') {
        const defWh = selectedWarehouseId || targetWarehouseId || (warehouses[0]?.id || '');
        setImportWarehouseId(defWh);
        setIsImportModalOpen(true);
      }
    }
  }, [warehouses, selectedWarehouseId, targetWarehouseId]);

  // Filter available warehouses based on selected outlet in main filter
  const currentFilteredWarehouses = selectedOutletId
    ? warehouses.filter((w) => w.outletId === selectedOutletId)
    : warehouses;

  // Filter warehouses for modal based on target outlet
  const modalTargetWarehouses = targetOutletId
    ? warehouses.filter((w) => w.outletId === targetOutletId)
    : warehouses;

  useEffect(() => {
    fetchOpnameData();
  }, [selectedWarehouseId, selectedOutletId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, selectedOutletId, selectedWarehouseId]);

  useEffect(() => {
    const handleOutletChanged = (e: any) => {
      if (e.detail?.activeOutlet?.id) {
        setSelectedOutletId(e.detail.activeOutlet.id);
        setTargetOutletId(e.detail.activeOutlet.id);
      }
      setSelectedWarehouseId('');
      if (e.detail?.activeWarehouse?.id) {
        setTargetWarehouseId(e.detail.activeWarehouse.id);
      }
      fetchOpnameData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    if (type === 'success') toast.success(text);
    else toast.error(text);
  };

  const fetchOpnameData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedWarehouseId) params.append('warehouseId', selectedWarehouseId);
      if (statusFilter !== 'ALL') {
        params.append('status', statusFilter === 'RECONCILED' ? 'COMPLETED' : statusFilter);
      }
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      params.append('limit', '50');

      const res = await api.get<any>(`/inventory/opnames?${params.toString()}`);
      const rawList = res?.items || (Array.isArray(res) ? res : []);
      const mapped = rawList.map((item: any) => ({
        ...item,
        status: item.status === 'COMPLETED' ? 'RECONCILED' : item.status,
      }));
      setSessions(mapped);
    } catch (err: any) {
      showToast('error', err.message || 'Failed to fetch stock opname sessions');
    } finally {
      setLoading(false);
    }
  };

  const loadStockForOpname = async (whId: string) => {
    try {
      const summaryRes = await api.get<any[]>(`/inventory/stock-summary-by-product?warehouseId=${whId}`).catch(() => []);
      const productsSummary = summaryRes || [];

      if (Array.isArray(productsSummary) && productsSummary.length > 0) {
        const lines: OpnameLine[] = [];
        let lineCounter = 0;

        for (const p of productsSummary) {
          if (p.hasVariants && p.variants && p.variants.length > 0) {
            // Product has variants -> Add separate opname line per Variant
            for (const v of p.variants) {
              lineCounter++;
              lines.push({
                id: `line-${p.productId}-${v.id}`,
                productId: p.productId,
                variantId: v.id,
                variantName: v.variantName,
                sku: v.sku || p.sku,
                productName: `${p.name} - ${v.variantName}`,
                expectedQty: Number(v.currentOnHand || 0),
                actualQty: Number(v.currentOnHand || 0),
                unitCost: Number(v.costPrice || p.avgCost || 0),
              });
            }
          } else if (p.lots && p.lots.length > 0) {
            // Product is lot-tracked -> Add separate opname line per Lot
            for (const l of p.lots) {
              lineCounter++;
              lines.push({
                id: `line-${p.productId}-${l.lotId || lineCounter}`,
                productId: p.productId,
                lotId: l.lotId,
                lotNumber: l.lotNumber,
                expiryDate: l.expiryDate,
                sku: p.sku,
                productName: p.name,
                expectedQty: Number(l.qtyOnHand || 0),
                actualQty: Number(l.qtyOnHand || 0),
                unitCost: Number(l.avgCost || p.avgCost || 0),
              });
            }
          } else {
            // Non-lot general product
            lineCounter++;
            lines.push({
              id: `line-${p.productId}-${lineCounter}`,
              productId: p.productId,
              sku: p.sku,
              productName: p.name,
              expectedQty: Number(p.currentOnHand || 0),
              actualQty: Number(p.currentOnHand || 0),
              unitCost: Number(p.avgCost || 0),
            });
          }
        }
        setOpnameLines(lines);
      } else {
        setOpnameLines([]);
      }
    } catch {
      setOpnameLines([]);
    }
  };


  const handleResumeOpname = async (session: StockOpnameSession) => {
    try {
      setLoading(true);
      const detail = await api.get<any>(`/inventory/opnames/${session.id}`);
      if (!detail) throw new Error('Data opname tidak ditemukan');

      setEditingOpnameId(detail.id);
      setEditingOpnameNumber(detail.opnameNumber);
      setTargetOutletId(detail.outletId || '');
      setTargetWarehouseId(detail.warehouseId);
      setOpnameNotes(detail.notes || '');
      setSupervisorUserId('');
      setSupervisorPin('');
      setOpnameProductSearch('');

      const lines: OpnameLine[] = (detail.lines || []).map((l: any) => ({
        id: l.id,
        productId: l.productId,
        variantId: l.variantId,
        variantName: l.variantName,
        lotId: l.lotId,
        lotNumber: l.lotNumber,
        expiryDate: l.expiryDate,
        sku: l.sku,
        productName: l.variantName ? `${l.productName} - ${l.variantName}` : l.productName,
        expectedQty: Number(l.expectedQty) || 0,
        actualQty: Number(l.actualQty) || 0,
        unitCost: Number(l.unitCost) || 0,
        notes: l.notes || '',
      }));
      setOpnameLines(lines);

      setIsDetailModalOpen(false);
      setIsModalOpen(true);
    } catch (err: any) {
      showToast('error', err.message || 'Gagal memuat sesi opname');
    } finally {
      setLoading(false);
    }
  };

  const handleStartNewOpname = async () => {
    setEditingOpnameId(null);
    setEditingOpnameNumber('');
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast('error', locale === 'id' ? 'Silakan pilih spesifik cabang outlet pada header (bukan Semua Outlet) sebelum memulai Stock Opname.' : 'Please select a specific outlet in the header before starting Stock Opname.');
      return;
    }
    const defOutlet = (activeOutlet && outlets.find((o) => o.id === activeOutlet.id)) || outlets[0];
    const defWhs = warehouses.filter((w) => w.outletId === defOutlet?.id);
    const defWhId = (activeWarehouse?.id && defWhs.some((w) => w.id === activeWarehouse.id))
      ? activeWarehouse.id
      : (defWhs[0]?.id || '');
    setTargetOutletId(defOutlet?.id || '');
    setTargetWarehouseId(defWhId);
    setOpnameLines([]);
    setOpnameNotes('');
    setSupervisorUserId('');
    setSupervisorPin('');
    setOpnameProductSearch('');

    setIsModalOpen(true);
    if (defWhId) {
      await loadStockForOpname(defWhId);
    }
  };

  const handleTargetWarehouseChange = async (newWhId: string) => {
    setTargetWarehouseId(newWhId);
    if (newWhId) {
      await loadStockForOpname(newWhId);
    }
  };

  const handleLineActualQtyChange = (lineId: string, val: number) => {
    setOpnameLines((prev) =>
      prev.map((l) => (l.id === lineId ? { ...l, actualQty: Math.max(0, val) } : l)),
    );
  };

  const handlePostReconciliation = async (asReconciled: boolean) => {
    if (asReconciled) {
      const hasDiscrepancy = opnameLines.some((l) => l.actualQty !== l.expectedQty);
      if (hasDiscrepancy) {
        if (!supervisorUserId) {
          showToast('error', 'Pilih Supervisor / Manager yang memberikan otorisasi rekonsiliasi.');
          return;
        }
        if (!supervisorPin.trim()) {
          showToast('error', 'PIN Supervisor wajib diisi untuk otorisasi rekonsiliasi opname (BR-009).');
          return;
        }
      }
    }

    if (!targetWarehouseId) {
      showToast('error', 'Gudang target belum dipilih.');
      return;
    }

    if (opnameLines.length === 0) {
      showToast('error', 'Tidak ada item produk untuk dihitung pada gudang ini.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        warehouseId: targetWarehouseId,
        notes: opnameNotes || undefined,
        status: asReconciled ? 'COMPLETED' : 'IN_PROGRESS',
        asReconciled,
        supervisorUserId: asReconciled ? (supervisorUserId || undefined) : undefined,
        supervisorPin: asReconciled ? supervisorPin : undefined,
        lines: opnameLines.map((line) => ({
          id: line.id && !line.id.startsWith('line-') ? line.id : undefined,
          productId: line.productId,
          variantId: line.variantId || undefined,
          lotId: line.lotId || undefined,
          lotNumber: line.lotNumber || undefined,
          expectedQty: Number(line.expectedQty) || 0,
          actualQty: Number(line.actualQty) || 0,
          unitCost: Number(line.unitCost) || 0,
          notes: line.notes || undefined,
        })),
      };

      if (editingOpnameId) {
        await api.put(`/inventory/opnames/${editingOpnameId}`, payload);
      } else {
        await api.post('/inventory/opnames', payload);
      }

      setIsModalOpen(false);
      setEditingOpnameId(null);
      setEditingOpnameNumber('');
      showToast(
        'success',
        asReconciled
          ? (locale === 'id' ? 'Stock Opname berhasil dibukukan dan mutasi penyesuaian stok dicatat!' : 'Stock Opname posted and ledger balances reconciled successfully!')
          : (locale === 'id' ? 'Draft Stock Opname berhasil disimpan (In-Progress).' : 'Stock Opname draft saved in progress.'),
      );
      await fetchOpnameData();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to save stock opname');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Export Opnames to Excel / CSV
  const handleExportOpnames = (format: 'xlsx' | 'csv') => {
    try {
      if (sessions.length === 0) {
        showToast('error', 'Tidak ada data sesi opname untuk diekspor.');
        return;
      }
      const rows = sessions.map((s, idx) => ({
        'No': idx + 1,
        'Nomor Opname': s.opnameNumber,
        'Gudang': s.warehouseName,
        'Status': s.status,
        'Tanggal Sesi': new Date(s.createdAt).toLocaleDateString('id-ID'),
        'Tanggal Rekonsiliasi': s.reconciledAt ? new Date(s.reconciledAt).toLocaleDateString('id-ID') : '-',
        'Diotorisasi Oleh': s.reconciledBy || '-',
        'Total Produk': s.totalItems,
        'Selisih Unit (Qty)': s.totalVarianceQty > 0 ? `+${s.totalVarianceQty}` : s.totalVarianceQty,
        'Nilai Selisih (Rp)': s.totalVarianceValue,
      }));

      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [
        { wch: 6 },
        { wch: 22 },
        { wch: 20 },
        { wch: 14 },
        { wch: 14 },
        { wch: 18 },
        { wch: 24 },
        { wch: 14 },
        { wch: 18 },
        { wch: 20 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Stock Opname');

      const dateStr = new Date().toISOString().slice(0, 10);
      if (format === 'xlsx') {
        XLSX.writeFile(wb, `Laporan_Stock_Opname_${dateStr}.xlsx`);
      } else {
        XLSX.writeFile(wb, `Laporan_Stock_Opname_${dateStr}.csv`, { bookType: 'csv' });
      }
      setIsExportDropdownOpen(false);
      showToast('success', `Laporan Stock Opname berhasil diekspor (${format.toUpperCase()})`);
    } catch (err: any) {
      showToast('error', `Gagal mengekspor data: ${err.message}`);
    }
  };

  // Download official Template for Opname / Stock Adjustment Import
  const downloadOpnameTemplate = (format: 'xlsx' | 'csv') => {
    try {
      const targetWh = warehouses.find((w) => w.id === importWarehouseId) || warehouses[0];
      const sampleProd1 = catalogProducts[0] || { sku: 'SKU-SAMPLE-01', name: 'Contoh Produk A' };
      const sampleProd2 = catalogProducts[1] || { sku: 'SKU-SAMPLE-02', name: 'Contoh Produk B' };

      const templateData = [
        {
          'Gudang': targetWh?.code || 'GUDANG-PUSAT',
          'SKU Produk': sampleProd1.sku,
          'Nama Produk': sampleProd1.name,
          'Jumlah Fisik': 50,
          'Tipe Mode': 'FISIK',
          'Nomor Lot': 'LOT-2026-X1',
          'Expired Date': '2028-12-31',
          'Catatan': 'Hasil hitung fisik rak utama',
        },
        {
          'Gudang': targetWh?.code || 'GUDANG-PUSAT',
          'SKU Produk': sampleProd2.sku,
          'Nama Produk': sampleProd2.name,
          'Jumlah Fisik': 25,
          'Tipe Mode': 'FISIK',
          'Nomor Lot': '',
          'Expired Date': '',
          'Catatan': 'Hasil hitung fisik rak display',
        },
      ];

      const ws = XLSX.utils.json_to_sheet(templateData);
      ws['!cols'] = [
        { wch: 16 },
        { wch: 18 },
        { wch: 28 },
        { wch: 14 },
        { wch: 12 },
        { wch: 16 },
        { wch: 14 },
        { wch: 24 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Template Opname');

      if (format === 'xlsx') {
        XLSX.writeFile(wb, 'Template_Import_Stock_Opname.xlsx');
      } else {
        XLSX.writeFile(wb, 'Template_Import_Stock_Opname.csv', { bookType: 'csv' });
      }
      showToast('success', `Template Stock Opname (${format.toUpperCase()}) berhasil diunduh.`);
    } catch (err: any) {
      showToast('error', `Gagal mengunduh template: ${err.message}`);
    }
  };

  // Parse uploaded Excel / CSV file
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportFile(file);
    setImportErrors([]);
    setImportParsedLines([]);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'binary', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        if (!sheetName) {
          setImportErrors(['Sheet dalam file Excel tidak ditemukan.']);
          return;
        }

        const sheet = workbook.Sheets[sheetName];
        if (!sheet) {
          setImportErrors(['Sheet dalam file Excel kosong.']);
          return;
        }
        const rawJson: any[] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, dateNF: 'YYYY-MM-DD' });

        if (rawJson.length < 2) {
          setImportErrors(['File kosong atau tidak memiliki baris data.']);
          return;
        }

        let headerRowIndex = -1;
        const colIndices: Record<string, number> = {};

        for (let r = 0; r < Math.min(rawJson.length, 5); r++) {
          const row = (rawJson[r] || []).map((c: any) => String(c || '').toLowerCase().trim());
          if (row.some((cell: string) => cell.includes('sku') || cell.includes('produk') || cell.includes('fisik') || cell.includes('qty'))) {
            headerRowIndex = r;
            row.forEach((cell: string, idx: number) => {
              if (cell.includes('gudang')) colIndices.warehouse = idx;
              else if (cell.includes('sku')) colIndices.sku = idx;
              else if (cell.includes('barcode')) colIndices.barcode = idx;
              else if (cell.includes('nama')) colIndices.name = idx;
              else if (cell.includes('fisik') || cell.includes('jumlah') || cell.includes('qty') || cell.includes('aktual') || cell.includes('count')) colIndices.qty = idx;
              else if (cell.includes('tipe') || cell.includes('mode') || cell.includes('jenis')) colIndices.type = idx;
              else if (cell.includes('lot') || cell.includes('batch')) colIndices.lot = idx;
              else if (cell.includes('exp') || cell.includes('kedaluwarsa') || cell.includes('kadaluarsa')) colIndices.expiry = idx;
              else if (cell.includes('catatan') || cell.includes('note') || cell.includes('alasan') || cell.includes('keterangan')) colIndices.notes = idx;
            });
            break;
          }
        }

        if (headerRowIndex === -1 || (colIndices.sku === undefined && colIndices.barcode === undefined)) {
          setImportErrors(['Format header file tidak dikenali. Pastikan terdapat kolom SKU Produk dan Jumlah / Qty Fisik. Silakan gunakan template resmi.']);
          return;
        }

        const parsed: any[] = [];
        const errList: string[] = [];

        for (let r = headerRowIndex + 1; r < rawJson.length; r++) {
          const row = rawJson[r] || [];
          if (!row || row.every((val: any) => val === null || val === undefined || String(val).trim() === '')) {
            continue;
          }

          const rowNum = r + 1;
          const sku = colIndices.sku !== undefined ? String(row[colIndices.sku] || '').trim() : '';
          const barcode = colIndices.barcode !== undefined ? String(row[colIndices.barcode] || '').trim() : '';
          const name = colIndices.name !== undefined ? String(row[colIndices.name] || '').trim() : '';
          const qtyRaw = colIndices.qty !== undefined ? String(row[colIndices.qty] || '0').replace(/[^0-9.-]/g, '') : '0';
          const typeRaw = colIndices.type !== undefined ? String(row[colIndices.type] || '').trim().toUpperCase() : 'FISIK';
          const lotNum = colIndices.lot !== undefined ? String(row[colIndices.lot] || '').trim() : '';
          let expDate = colIndices.expiry !== undefined ? String(row[colIndices.expiry] || '').trim() : '';
          const notes = colIndices.notes !== undefined ? String(row[colIndices.notes] || '').trim() : '';

          const qty = parseFloat(qtyRaw);

          if (expDate && expDate.includes('/')) {
            const parts = expDate.split('/');
            const p0 = parts[0];
            const p1 = parts[1];
            const p2 = parts[2];
            if (parts.length === 3 && p0 && p1 && p2 && p2.length === 4) {
              expDate = `${p2}-${p1.padStart(2, '0')}-${p0.padStart(2, '0')}`;
            }
          }

          const rowErrors: string[] = [];
          if (!sku && !barcode) rowErrors.push('SKU / Barcode kosong');

          const matchedProduct = catalogProducts.find((p) =>
            (sku && p.sku?.toLowerCase() === sku.toLowerCase()) ||
            (barcode && p.code?.toLowerCase() === barcode.toLowerCase()) ||
            (barcode && p.barcode?.toLowerCase() === barcode.toLowerCase())
          );

          if (!matchedProduct) {
            rowErrors.push(`Produk dengan SKU '${sku}' tidak ditemukan di katalog`);
          }

          if (isNaN(qty) || qty < 0) {
            rowErrors.push('Jumlah fisik harus angka >= 0');
          }

          if (matchedProduct?.isLotTracked && !lotNum) {
            rowErrors.push(`Produk '${matchedProduct.name}' wajib nomor Lot`);
          }

          if (matchedProduct?.isExpiryTracked && lotNum && !expDate) {
            rowErrors.push(`Produk '${matchedProduct.name}' wajib expired date`);
          }

          const isValid = rowErrors.length === 0;
          if (!isValid) errList.push(`Baris ${rowNum}: ${rowErrors.join(', ')}`);

          let countMode = 'ACTUAL_QTY';
          let adjustmentType: string | undefined = undefined;
          if (typeRaw.includes('OUT') || typeRaw.includes('KELUAR') || typeRaw.includes('KURANG') || '-' === typeRaw) {
            countMode = 'ADJUSTMENT_QTY';
            adjustmentType = 'ADJUSTMENT_OUT';
          } else if (typeRaw.includes('IN') || typeRaw.includes('MASUK') || typeRaw.includes('TAMBAH') || '+' === typeRaw) {
            countMode = 'ADJUSTMENT_QTY';
            adjustmentType = 'ADJUSTMENT_IN';
          }

          parsed.push({
            rowNum,
            isValid,
            errors: rowErrors,
            sku: matchedProduct?.sku || sku,
            barcode: matchedProduct?.barcode || barcode,
            productName: matchedProduct?.name || name || 'Produk Tidak Ditemukan',
            productId: matchedProduct?.id || '',
            quantity: qty,
            countMode,
            adjustmentType,
            lotNumber: lotNum || undefined,
            expiryDate: expDate || undefined,
            notes: notes || 'Import Hasil Hitung Fisik Opname',
          });
        }

        setImportParsedLines(parsed);
        setImportErrors(errList);
      } catch (err: any) {
        setImportErrors([`Gagal membaca file: ${err.message || 'Format tidak valid'}`]);
        setImportParsedLines([]);
      }
    };
    reader.readAsBinaryString(file);
  };

  // Submit and create IN_PROGRESS Stock Opname session from import
  const handleExecuteImport = async () => {
    const validLines = importParsedLines.filter((l) => l.isValid);
    if (validLines.length === 0) {
      showToast('error', 'Tidak ada baris data valid untuk di-import.');
      return;
    }

    if (!importWarehouseId) {
      showToast('error', 'Silakan pilih gudang target.');
      return;
    }

    setIsImporting(true);
    try {
      const payload = {
        warehouseId: importWarehouseId,
        notes: importNotes.trim() || 'Import Hasil Hitung Fisik / Penyesuaian Stok',
        items: validLines.map((l) => ({
          sku: l.sku,
          barcode: l.barcode,
          productName: l.productName,
          quantity: l.quantity,
          countMode: l.countMode,
          adjustmentType: l.adjustmentType,
          lotNumber: l.lotNumber,
          expiryDate: l.expiryDate,
          notes: l.notes,
        })),
      };

      const res = await api.post<any>('/inventory/opnames/import', payload);
      showToast(
        'success',
        `✓ Berhasil import ${validLines.length} produk! Sesi Stock Opname #${res.opnameNumber} dibuat dengan status IN_PROGRESS.`,
      );

      setIsImportModalOpen(false);
      setImportFile(null);
      setImportParsedLines([]);
      setImportErrors([]);
      setImportNotes('');

      await fetchOpnameData();

      if (res && res.id) {
        setActiveSession({
          id: res.id,
          opnameNumber: res.opnameNumber,
          warehouseId: res.warehouseId,
          warehouseName: res.warehouseName,
          status: 'IN_PROGRESS',
          createdAt: res.createdAt,
          totalItems: res.totalItems,
          totalVarianceQty: res.totalVarianceQty,
          totalVarianceValue: res.totalVarianceValue,
          lines: res.lines,
        });
        setIsDetailModalOpen(true);
      }
    } catch (err: any) {
      showToast('error', err.message || 'Gagal mengimpor data ke sesi stock opname.');
    } finally {
      setIsImporting(false);
    }
  };

  const filteredSessions = sessions.filter((s) => {
    if (selectedWarehouseId && s.warehouseId !== selectedWarehouseId) return false;
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        s.opnameNumber.toLowerCase().includes(q) ||
        s.warehouseName.toLowerCase().includes(q) ||
        (s.reconciledBy && s.reconciledBy.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const paginatedSessions = filteredSessions.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Filtered opname lines for modal search
  const visibleOpnameLines = opnameLines.filter((line) => {
    if (!opnameProductSearch.trim()) return true;
    const q = opnameProductSearch.toLowerCase();
    return line.productName.toLowerCase().includes(q) || line.sku.toLowerCase().includes(q);
  });

  // Calculate Summary KPI metrics
  const totalOpnames = sessions.length;
  const reconciledOpnames = sessions.filter((s) => s.status === 'RECONCILED').length;
  const totalNetVarianceValue = sessions.reduce((acc, s) => acc + s.totalVarianceValue, 0);

  return (
    <div>
      {/* Page Header */}
      <div className="page-header-container" style={{ marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', marginBottom: '4px' }}>
            {t('inventory.opnameTitle')}
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
            {t('inventory.opnameSubtitle')}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {/* Export Dropdown */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setIsExportDropdownOpen(!isExportDropdownOpen)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <span>📥</span>
              <span>Export Opname ▾</span>
            </button>
            {isExportDropdownOpen && (
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '100%',
                  marginTop: '4px',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  boxShadow: 'var(--shadow-lg)',
                  zIndex: 20,
                  minWidth: '180px',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 14px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '13px',
                    color: 'var(--text-main)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  onClick={() => handleExportOpnames('xlsx')}
                >
                  📊 Export Excel (.xlsx)
                </button>
                <button
                  type="button"
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 14px',
                    background: 'transparent',
                    border: 'none',
                    borderTop: '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                    fontSize: '13px',
                    color: 'var(--text-main)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  onClick={() => handleExportOpnames('csv')}
                >
                  📄 Export CSV (.csv)
                </button>
              </div>
            )}
          </div>

          {/* Import Penyesuaian (Stock Opname) */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              const defWh = selectedWarehouseId || targetWarehouseId || (warehouses[0]?.id || '');
              setImportWarehouseId(defWh);
              setIsImportModalOpen(true);
            }}
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <span>📤</span>
            <span>Import Penyesuaian (Opname)</span>
          </button>

          {/* Mulai Stock Opname */}
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleStartNewOpname}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            {t('inventory.startOpname')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>TOTAL OPNAME SESSIONS</span>
            <span>📋</span>
          </div>
          <div className="kpi-value">{totalOpnames}</div>
          <div className="kpi-subtext">Recorded count sessions</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>RECONCILED & POSTED</span>
            <span>✅</span>
          </div>
          <div className="kpi-value" style={{ color: 'var(--color-success)' }}>
            {reconciledOpnames}
          </div>
          <div className="kpi-subtext">Ledger adjustments synchronized</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>NET VARIANCE VALUATION</span>
            <span>⚖️</span>
          </div>
          <div
            className="kpi-value"
            style={{
              color: totalNetVarianceValue < 0 ? 'var(--color-danger)' : 'var(--brand-ocean)',
            }}
          >
            Rp {Math.abs(totalNetVarianceValue).toLocaleString('id-ID')}
            <span style={{ fontSize: '14px', marginLeft: '6px' }}>
              {totalNetVarianceValue < 0 ? '(Loss)' : '(Gain)'}
            </span>
          </div>
          <div className="kpi-subtext">Total financial discrepancy impact</div>
        </div>
      </div>

      {/* Filter Bar with Outlet -> Warehouse Hierarchy */}
      <div className="card" style={{ marginBottom: '20px', padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Search */}
          <div style={{ flex: '1 1 200px' }}>
            <input
              type="text"
              className="form-input"
              placeholder={`${t('common.search')} nomor opname, nama gudang...`}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          {/* Warehouse Filter Hierarchy */}
          <div style={{ minWidth: '180px' }}>
            <select
              className="form-select"
              value={selectedWarehouseId}
              onChange={(e) => {
                setSelectedWarehouseId(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="">{locale === 'id' ? 'Semua Gudang' : 'All Warehouses'}</option>
              {currentFilteredWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  📦 {w.name} ({w.code})
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div style={{ minWidth: '150px' }}>
            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">{locale === 'id' ? 'Semua Status' : 'All Status'}</option>
              <option value="RECONCILED">Reconciled (Posted)</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="DRAFT">Draft</option>
            </select>
          </div>
        </div>
      </div>

      {/* Sessions Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{locale === 'id' ? 'No. Opname' : 'Opname #'}</th>
              <th>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
              <th>{locale === 'id' ? 'Status' : 'Status'}</th>
              <th>{locale === 'id' ? 'Tanggal Dibuat' : 'Created At'}</th>
              <th>{locale === 'id' ? 'Item Dihitung' : 'Items Counted'}</th>
              <th>{locale === 'id' ? 'Selisih Qty' : 'Qty Discrepancy'}</th>
              <th>{locale === 'id' ? 'Dampak Valuasi' : 'Valuation Impact'}</th>
              <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '32px' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : filteredSessions.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  No stock opname sessions found. Click &quot;New Stock Opname&quot; to begin physical counting.
                </td>
              </tr>
            ) : (
              paginatedSessions.map((session) => (
                <tr key={session.id}>
                  <td style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    {session.opnameNumber}
                  </td>
                  <td>{session.warehouseName}</td>
                  <td>
                    <span
                      className={`badge ${
                        session.status === 'RECONCILED'
                          ? 'badge-success'
                          : session.status === 'IN_PROGRESS'
                          ? 'badge-warning'
                          : 'badge-neutral'
                      }`}
                    >
                      {session.status}
                    </span>
                  </td>
                  <td>{new Date(session.createdAt).toLocaleDateString()}</td>
                  <td>{session.totalItems} products</td>
                  <td
                    style={{
                      fontWeight: 700,
                      color:
                        session.totalVarianceQty < 0
                          ? 'var(--color-danger)'
                          : session.totalVarianceQty > 0
                          ? 'var(--color-success)'
                          : 'var(--text-main)',
                    }}
                  >
                    {session.totalVarianceQty > 0 ? `+${session.totalVarianceQty}` : session.totalVarianceQty}
                  </td>
                  <td
                    style={{
                      fontWeight: 600,
                      color:
                        session.totalVarianceValue < 0
                          ? 'var(--color-danger)'
                          : session.totalVarianceValue > 0
                          ? 'var(--color-success)'
                          : 'var(--text-main)',
                    }}
                  >
                    Rp {Math.abs(session.totalVarianceValue).toLocaleString('id-ID')}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <ActionMenu
                      items={[
                        ...(session.status === 'IN_PROGRESS' || session.status === 'DRAFT'
                          ? [
                              {
                                label: locale === 'id' ? '⚡ Proses / Lanjutkan Opname' : '⚡ Resume / Process Opname',
                                icon: '⚡',
                                onClick: () => handleResumeOpname(session),
                              },
                            ]
                          : []),
                        {
                          label: locale === 'id' ? 'Lihat Detail Opname' : 'View Opname Details',
                          icon: '🔍',
                          onClick: () => {
                            setActiveSession(session);
                            setIsDetailModalOpen(true);
                          },
                        },
                        ...(session.status !== 'RECONCILED' && session.status !== 'COMPLETED'
                          ? [
                              {
                                label: locale === 'id' ? '🗑️ Batalkan Sesi Opname' : '🗑️ Cancel Opname Session',
                                icon: '🗑️',
                                onClick: async () => {
                                  if (confirm(locale === 'id' ? `Yakin ingin membatalkan sesi opname ${session.opnameNumber}?` : `Delete opname session ${session.opnameNumber}?`)) {
                                    try {
                                      await api.delete(`/inventory/opnames/${session.id}`);
                                      showToast('success', locale === 'id' ? 'Sesi opname berhasil dihapus' : 'Opname session deleted');
                                      fetchOpnameData();
                                    } catch (err: any) {
                                      showToast('error', err.message || 'Gagal menghapus sesi opname');
                                    }
                                  }
                                },
                              },
                            ]
                          : []),
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredSessions.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel={locale === 'id' ? 'sesi opname' : 'opname sessions'}
        />
      </div>

      {/* NEW / EDIT STOCK OPNAME MODAL */}
      <ModalPortal isOpen={isModalOpen} onClose={() => {
        if (!isSubmitting) {
          setIsModalOpen(false);
          setEditingOpnameId(null);
          setEditingOpnameNumber('');
        }
      }}>
        <div
          className="modal-card"
          style={{ maxWidth: '850px', width: '100%' }}
        >
          <div className="card-header">
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 800 }}>
                {editingOpnameId
                  ? `📋 Lanjutkan Stock Opname #${editingOpnameNumber}`
                  : '📋 Pelaksanaan Stock Opname Fisik'}
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {editingOpnameId
                  ? (locale === 'id'
                      ? 'Perbarui hasil hitung fisik (Physical Count). Anda dapat menyimpan progres kembali atau langsung membukukan rekonsiliasi.'
                      : 'Update physical counts. You can save progress again or post reconciliation.')
                  : (locale === 'id'
                      ? 'Pilih outlet & gudang, lalu isi hasil hitung fisik (Physical Count default = System Qty).'
                      : 'Select outlet & warehouse, then enter physical counts.')}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setIsModalOpen(false);
                setEditingOpnameId(null);
                setEditingOpnameNumber('');
              }}
              disabled={isSubmitting}
            >
              ✕
            </button>
          </div>

          {/* Hirarki Pemilihan Outlet -> Gudang */}
          <div className="grid-3" style={{ marginBottom: '16px', alignItems: 'center' }}>
            <div>
              <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                1. Outlet Opname (Mengikuti Header)
              </label>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                minHeight: '38px',
              }}>
                <span style={{ fontWeight: 700, fontSize: '13px' }}>
                  🏬 {outlets.find((o) => o.id === targetOutletId)?.name || activeOutlet?.name || 'Outlet'}
                </span>
                <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>🔒 Otomatis</span>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">2. Gudang Opname *</label>
              {editingOpnameId ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    minHeight: '38px',
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: '13px' }}>
                    📦 {warehouses.find((w) => w.id === targetWarehouseId)?.name || targetWarehouseId}
                  </span>
                  <span className="badge badge-neutral" style={{ fontSize: '10px', padding: '2px 6px' }}>🔒 Terkunci</span>
                </div>
              ) : (
                <SearchableSelect
                  options={modalTargetWarehouses.map((w) => ({
                    value: w.id,
                    label: `📦 ${w.name}`,
                    subLabel: w.code,
                  }))}
                  value={targetWarehouseId}
                  onChange={(val) => handleTargetWarehouseChange(val)}
                  disabled={isSubmitting}
                  placeholder="-- Pilih Gudang --"
                  searchPlaceholder="Cari gudang..."
                  required
                />
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Catatan / Tujuan Audit</label>
              <input
                type="text"
                className="form-input"
                placeholder="cth: Audit Rutin Akhir Bulan Kosmetik"
                value={opnameNotes}
                onChange={(e) => setOpnameNotes(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
          </div>

          {/* Live Search & Summary Header */}
          <div style={{ marginBottom: '12px', display: 'flex', gap: '10px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 240px' }}>
              <input
                type="text"
                className="form-input"
                placeholder="🔍 Cari produk opname (Nama atau SKU)..."
                value={opnameProductSearch}
                onChange={(e) => setOpnameProductSearch(e.target.value)}
              />
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              Menampilkan {visibleOpnameLines.length} dari {opnameLines.length} produk di gudang
            </div>
          </div>

          {/* Opname Line Items Table */}
          <div style={{ marginBottom: '20px' }}>
            <div className="table-container" style={{ maxHeight: '300px', overflowY: 'auto' }}>
              <table className="data-table" style={{ fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                    <th>{locale === 'id' ? 'SKU' : 'SKU'}</th>
                    <th>{t('inventory.expectedQty')} (Sistem)</th>
                    <th style={{ width: '140px' }}>{t('inventory.actualQty')} (Fisik)</th>
                    <th>{t('inventory.variance')}</th>
                    <th>{locale === 'id' ? 'Selisih Nilai (Rp)' : 'Valuation Difference (Rp)'}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleOpnameLines.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                        {opnameLines.length === 0 ? 'Belum ada data stok di gudang yang dipilih.' : 'Tidak ada produk yang cocok dengan pencarian.'}
                      </td>
                    </tr>
                  ) : (
                    visibleOpnameLines.map((line) => {
                      const variance = line.actualQty - line.expectedQty;
                      const valImpact = variance * line.unitCost;
                      return (
                        <tr key={line.id}>
                          <td style={{ fontWeight: 600 }}>
                            <div>{line.productName}</div>
                            {line.lotNumber && (
                              <div style={{ marginTop: '2px' }}>
                                <span className="badge badge-primary" style={{ fontSize: '10.5px', padding: '1px 6px', fontFamily: 'var(--font-mono)' }}>
                                  🏷️ Lot: {line.lotNumber} {line.expiryDate ? `(Exp: ${new Date(line.expiryDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')})` : ''}
                                </span>
                              </div>
                            )}
                          </td>

                          <td><code>{line.sku}</code></td>
                          <td style={{ fontWeight: 600, color: 'var(--text-muted)' }}>{line.expectedQty}</td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              className="form-input"
                              style={{
                                padding: '4px 8px',
                                height: '32px',
                                fontWeight: 700,
                                borderColor: variance !== 0 ? (variance < 0 ? '#DC2626' : '#059669') : undefined,
                              }}
                              value={line.actualQty}
                              onChange={(e) => handleLineActualQtyChange(line.id, Number(e.target.value))}
                            />
                          </td>
                          <td
                            style={{
                              fontWeight: 700,
                              color:
                                variance < 0
                                  ? 'var(--color-danger)'
                                  : variance > 0
                                  ? 'var(--color-success)'
                                  : 'var(--text-main)',
                            }}
                          >
                            {variance > 0 ? `+${variance}` : variance}
                          </td>
                          <td
                            style={{
                              fontWeight: 600,
                              color:
                                valImpact < 0
                                  ? 'var(--color-danger)'
                                  : valImpact > 0
                                  ? 'var(--color-success)'
                                  : 'var(--text-muted)',
                            }}
                          >
                            Rp {Math.abs(valImpact).toLocaleString('id-ID')}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Supervisor / Manager Authorization for Reconciliation */}
          <div
            style={{
              padding: '16px',
              background: 'var(--bg-canvas)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-subtle)',
              marginBottom: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <label className="form-label" style={{ color: 'var(--color-warning)', fontWeight: 700, margin: 0 }}>
                🔒 Otorisasi Supervisor / Manager (Wajib untuk Rekonsiliasi) *
              </label>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Audit Trail Discrepancy (BR-009)</span>
            </div>

            <div className="grid-2" style={{ gap: '14px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600 }}>
                  1. Supervisor / Manager Pengotorisasi *
                </label>
                <SearchableSelect
                  options={users.map((u) => ({
                    value: u.id,
                    label: u.displayName,
                    subLabel: (u.roles && u.roles.length > 0 ? (Array.isArray(u.roles) ? (typeof u.roles[0] === 'string' ? u.roles.join(', ') : u.roles.map((r: any) => r.name || r).join(', ')) : String(u.roles)) : u.email),
                  }))}
                  value={supervisorUserId}
                  onChange={(val) => setSupervisorUserId(val)}
                  placeholder="-- Pilih Supervisor / Manager --"
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600 }}>
                  2. PIN Otorisasi *
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  className="form-input"
                  placeholder="Masukkan 4-6 digit PIN..."
                  value={supervisorPin}
                  onChange={(e) => setSupervisorPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                />
              </div>
            </div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px', display: 'block' }}>
              Rekonsiliasi opname yang menghasilkan selisih akan membukukan mutasi penyesuaian inventori atas otorisasi manajer yang dipilih.
            </span>
          </div>

          {/* Modal Actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setIsModalOpen(false);
                setEditingOpnameId(null);
                setEditingOpnameNumber('');
              }}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handlePostReconciliation(false)}
              disabled={isSubmitting}
            >
              {locale === 'id' ? 'Simpan sebagai In-Progress' : 'Save as In-Progress'}
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handlePostReconciliation(true)}
              disabled={isSubmitting}
            >
              {isSubmitting ? t('common.loading') : locale === 'id' ? 'Bukukan Rekonsiliasi (Reconciled)' : 'Post Reconciliation (Reconciled)'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* DETAIL MODAL */}
      <ModalPortal isOpen={isDetailModalOpen && !!activeSession} onClose={() => setIsDetailModalOpen(false)}>
        {activeSession && (
          <div
            className="modal-card"
            style={{ maxWidth: '780px', width: '100%' }}
          >
            <div className="card-header">
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800 }}>
                  Stock Opname #{activeSession.opnameNumber}
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  Warehouse: {activeSession.warehouseName} | Status: {activeSession.status}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setIsDetailModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="table-container" style={{ marginBottom: '20px' }}>
              <table className="data-table" style={{ fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                    <th>{locale === 'id' ? 'SKU' : 'SKU'}</th>
                    <th>{locale === 'id' ? 'Ekspektasi Sistem' : 'System Expected'}</th>
                    <th>{locale === 'id' ? 'Hitung Fisik' : 'Physical Count'}</th>
                    <th>{locale === 'id' ? 'Selisih' : 'Discrepancy'}</th>
                    <th>{locale === 'id' ? 'Selisih Valuasi' : 'Valuation Difference'}</th>
                  </tr>
                </thead>
                <tbody>
                  {activeSession.lines.map((line) => {
                    const variance = line.actualQty - line.expectedQty;
                    const valImpact = variance * line.unitCost;
                    return (
                      <tr key={line.id}>
                        <td style={{ fontWeight: 600 }}>{line.productName}</td>
                        <td><code>{line.sku}</code></td>
                        <td>{line.expectedQty}</td>
                        <td>{line.actualQty}</td>
                        <td
                          style={{
                            fontWeight: 700,
                            color:
                              variance < 0
                                ? 'var(--color-danger)'
                                : variance > 0
                                ? 'var(--color-success)'
                                : 'var(--text-main)',
                          }}
                        >
                          {variance > 0 ? `+${variance}` : variance}
                        </td>
                        <td
                          style={{
                            fontWeight: 600,
                            color:
                              valImpact < 0
                                ? 'var(--color-danger)'
                                : valImpact > 0
                                ? 'var(--color-success)'
                                : 'var(--text-main)',
                          }}
                        >
                          Rp {Math.abs(valImpact).toLocaleString('id-ID')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsDetailModalOpen(false)}
              >
                {t('common.close') || 'Tutup'}
              </button>
              {(activeSession.status === 'IN_PROGRESS' || activeSession.status === 'DRAFT') && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleResumeOpname(activeSession)}
                  style={{ fontWeight: 700 }}
                >
                  ⚡ {locale === 'id' ? 'Proses / Lanjutkan Opname Ini' : 'Process / Resume This Opname'}
                </button>
              )}
            </div>
          </div>
        )}
      </ModalPortal>

      {/* MODAL IMPORT PENYESUAIAN STOCK OPNAME */}
      <ModalPortal isOpen={isImportModalOpen} onClose={() => {
        if (!isImporting) {
          setIsImportModalOpen(false);
          setImportFile(null);
          setImportParsedLines([]);
          setImportErrors([]);
        }
      }}>
        <div className="modal-card" style={{ maxWidth: '840px', width: '100%' }}>
          <div className="card-header">
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 800 }}>
                📤 Import Penyesuaian Stok ke Stock Opname
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                File yang di-import akan otomatis membuat sesi Stock Opname baru dengan status <strong>IN_PROGRESS</strong>.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (!isImporting) {
                  setIsImportModalOpen(false);
                  setImportFile(null);
                  setImportParsedLines([]);
                  setImportErrors([]);
                }
              }}
              disabled={isImporting}
            >
              ✕
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '16px' }}>
            {/* Info Banner */}
            <div
              style={{
                background: 'rgba(59, 130, 246, 0.08)',
                border: '1px solid rgba(59, 130, 246, 0.3)',
                borderRadius: 'var(--radius-sm)',
                padding: '12px 14px',
                fontSize: '12px',
                lineHeight: '1.5',
                color: 'var(--text-main)',
              }}
            >
              ℹ️ <strong>Status Sesi IN-PROGRESS:</strong> Penyesuaian stok dari file Excel/CSV tidak langsung memotong atau menambah ledger mutasi stok secara instan. Hasil import akan dimasukkan ke sesi <strong>Stock Opname</strong> berstatus <strong>IN_PROGRESS</strong> agar selisih stok (variance) dapat ditinjau terlebih dahulu dan disetujui (rekonsiliasi) oleh Supervisor.
            </div>

            {/* Warehouse selection & Notes */}
            <div className="grid-2" style={{ gap: '14px' }}>
              <div>
                <label className="form-label" style={{ fontSize: '12px' }}>
                  Gudang Target *
                </label>
                <select
                  className="form-input"
                  value={importWarehouseId}
                  onChange={(e) => setImportWarehouseId(e.target.value)}
                  disabled={isImporting}
                >
                  <option value="">-- Pilih Gudang Target --</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} - {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="form-label" style={{ fontSize: '12px' }}>
                  Catatan Sesi Opname
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Contoh: Hasil Opname Fisik Akhir Bulan / Penyesuaian Stok"
                  value={importNotes}
                  onChange={(e) => setImportNotes(e.target.value)}
                  disabled={isImporting}
                />
              </div>
            </div>

            {/* Template Download Section */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--bg-canvas)',
                padding: '10px 14px',
                borderRadius: 'var(--radius-sm)',
                border: '1px dashed var(--border-subtle)',
              }}
            >
              <div>
                <strong style={{ fontSize: '12px', display: 'block' }}>Format Template Resmi:</strong>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  Kolom: Gudang, SKU Produk*, Nama Produk, Jumlah Fisik*, Tipe (FISIK/ADJUSTMENT_IN/ADJUSTMENT_OUT), Nomor Lot, Expired Date (YYYY-MM-DD), Catatan.
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => downloadOpnameTemplate('xlsx')}
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: '11px' }}
                >
                  📥 Template Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => downloadOpnameTemplate('csv')}
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: '11px' }}
                >
                  📥 Template CSV (.csv)
                </button>
              </div>
            </div>

            {/* File Upload Input */}
            <div>
              <label className="form-label" style={{ fontSize: '12px' }}>
                Pilih File Penyesuaian / Hasil Opname (.xlsx, .xls, .csv) *
              </label>
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileChange}
                className="form-input"
                style={{ padding: '6px' }}
                disabled={isImporting}
              />
              {importFile && (
                <div style={{ marginTop: '4px', fontSize: '11px', color: 'var(--brand-ocean)' }}>
                  📄 {importFile.name} ({(importFile.size / 1024).toFixed(1)} KB)
                </div>
              )}
            </div>

            {/* Error alerts if any */}
            {importErrors.length > 0 && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '10px 14px',
                  maxHeight: '120px',
                  overflowY: 'auto',
                }}
              >
                <strong style={{ fontSize: '12px', color: 'var(--color-danger)', display: 'block', marginBottom: '4px' }}>
                  ⚠️ Ditemukan {importErrors.length} kendala dalam file:
                </strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '11px', color: 'var(--color-danger)' }}>
                  {importErrors.slice(0, 10).map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                  {importErrors.length > 10 && <li>...dan {importErrors.length - 10} baris error lainnya.</li>}
                </ul>
              </div>
            )}

            {/* Preview Table */}
            {importParsedLines.length > 0 && (
              <div style={{ marginTop: '4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <strong style={{ fontSize: '13px' }}>
                    Preview Pembacaan File ({importParsedLines.length} baris):
                  </strong>
                  <div style={{ display: 'flex', gap: '8px', fontSize: '12px' }}>
                    <span className="badge badge-success">
                      ✓ {importParsedLines.filter((l) => l.isValid).length} Baris Valid
                    </span>
                    {importParsedLines.filter((l) => !l.isValid).length > 0 && (
                      <span className="badge badge-danger">
                        ⚠️ {importParsedLines.filter((l) => !l.isValid).length} Baris Error
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ maxHeight: '240px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                  <table className="table" style={{ fontSize: '12px', margin: 0 }}>
                    <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-canvas)', zIndex: 1 }}>
                      <tr>
                        <th style={{ width: '40px' }}>#</th>
                        <th style={{ width: '80px' }}>Status</th>
                        <th>SKU / Produk</th>
                        <th style={{ textAlign: 'right' }}>Jumlah Fisik</th>
                        <th>Tipe / Mode</th>
                        <th>Nomor Lot / Exp</th>
                        <th>Catatan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importParsedLines.map((line, idx) => (
                        <tr key={idx} style={{ background: line.isValid ? 'transparent' : 'rgba(239, 68, 68, 0.08)' }}>
                          <td>{line.rowNum}</td>
                          <td>
                            {line.isValid ? (
                              <span className="badge badge-success" style={{ fontSize: '10px' }}>✓ Siap</span>
                            ) : (
                              <span className="badge badge-danger" style={{ fontSize: '10px' }} title={line.errors?.join(', ')}>⚠️ Error</span>
                            )}
                          </td>
                          <td>
                            <strong style={{ display: 'block' }}>{line.productName}</strong>
                            <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {line.sku}
                            </span>
                            {!line.isValid && line.errors?.length > 0 && (
                              <div style={{ color: 'var(--color-danger)', fontSize: '10px', marginTop: '2px' }}>
                                {line.errors.join(' | ')}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            {line.quantity}
                          </td>
                          <td>
                            <span className="badge badge-neutral" style={{ fontSize: '10px' }}>
                              {line.countMode === 'ADJUSTMENT_QTY' ? (line.adjustmentType || 'ADJUSTMENT') : 'FISIK'}
                            </span>
                          </td>
                          <td>
                            {line.lotNumber ? (
                              <div>
                                <code style={{ fontSize: '11px' }}>{line.lotNumber}</code>
                                {line.expiryDate && (
                                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                    Exp: {line.expiryDate}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>-</span>
                            )}
                          </td>
                          <td>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {line.notes || '-'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Modal Footer */}
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setIsImportModalOpen(false);
                  setImportFile(null);
                  setImportParsedLines([]);
                  setImportErrors([]);
                }}
                className="btn btn-secondary"
                disabled={isImporting}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteImport}
                className="btn btn-primary"
                disabled={isImporting || importParsedLines.filter((l) => l.isValid).length === 0 || !importWarehouseId}
              >
                {isImporting
                  ? 'Menyimpan Opname In-Progress...'
                  : `✓ Simpan Sebagai Opname In-Progress (${importParsedLines.filter((l) => l.isValid).length} Baris Valid)`}
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}
