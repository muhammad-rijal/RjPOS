'use client';

import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/lib/toast-context';
import { Pagination } from '@/components/common/Pagination';

interface SplitItemDraft {
  lineId: string;
  productName: string;
  sku?: string;
  uomName?: string;
  originalQty: number;
  splitQty: number;
  unitPrice: number;
}

type TableShape = 'SQUARE' | 'RECTANGLE' | 'ROUND';
type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING' | 'BLOCKED';

interface OutletOption {
  id: string;
  code: string;
  name: string;
  outletType?: 'RETAIL' | 'RESTAURANT';
}

interface RestaurantSection {
  id: string;
  outletId: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  _count?: { tables: number };
}

interface RestaurantTable {
  id: string;
  outletId: string;
  sectionId: string;
  code: string;
  name?: string | null;
  capacity: number;
  shape: TableShape;
  posX: number;
  posY: number;
  width: number;
  height: number;
  status: TableStatus;
  currentOrderId?: string | null;
  occupiedSince?: string | null;
  isActive: boolean;
  section?: {
    id: string;
    name: string;
    sortOrder: number;
  };
  currentOrder?: {
    id: string;
    orderNumber: string;
    guestCount?: number;
    grandTotal?: number;
    waiter?: { fullName: string };
    customer?: { name: string };
  } | null;
}

const STATUS_META: Record<
  TableStatus,
  { label: string; bg: string; border: string; text: string; dot: string; icon: string }
> = {
  AVAILABLE: {
    label: 'Tersedia',
    bg: 'rgba(16, 185, 129, 0.12)',
    border: '#10b981',
    text: '#059669',
    dot: '#10b981',
    icon: '🟢',
  },
  OCCUPIED: {
    label: 'Terisi / Makan',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: '#ef4444',
    text: '#dc2626',
    dot: '#ef4444',
    icon: '🍽️',
  },
  RESERVED: {
    label: 'Reservasi',
    bg: 'rgba(245, 158, 11, 0.14)',
    border: '#f59e0b',
    text: '#d97706',
    dot: '#f59e0b',
    icon: '📅',
  },
  CLEANING: {
    label: 'Dibersihkan',
    bg: 'rgba(59, 130, 246, 0.14)',
    border: '#3b82f6',
    text: '#2563eb',
    dot: '#3b82f6',
    icon: '🧹',
  },
  BLOCKED: {
    label: 'Ditutup / Nonaktif',
    bg: 'rgba(107, 114, 128, 0.15)',
    border: '#6b7280',
    text: '#4b5563',
    dot: '#6b7280',
    icon: '⛔',
  },
};

export default function RestaurantTablesPage() {
  const { activeOutlet, hasPermission } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission('restaurant.tables.manage');

  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [sections, setSections] = useState<RestaurantSection[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // View & Filter state
  const [viewMode, setViewMode] = useState<'FLOOR_PLAN' | 'LIST'>('FLOOR_PLAN');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLayoutEditMode, setIsLayoutEditMode] = useState<boolean>(false);
  const [dirtyPositions, setDirtyPositions] = useState<
    Record<string, { posX: number; posY: number; width: number; height: number; shape: TableShape }>
  >({});
  const [savingLayout, setSavingLayout] = useState<boolean>(false);
  const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(null);

  // Drag state on Floor Plan canvas
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [draggingTableId, setDraggingTableId] = useState<string | null>(null);
  const dragOffsetRef = useRef<{ offsetX: number; offsetY: number }>({ offsetX: 0, offsetY: 0 });

  // Pagination for List View
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  // Section Modal
  const [sectionModalOpen, setSectionModalOpen] = useState<boolean>(false);
  const [editingSection, setEditingSection] = useState<RestaurantSection | null>(null);
  const [sectionForm, setSectionForm] = useState<{ name: string; sortOrder: number; isActive: boolean }>({
    name: '',
    sortOrder: 1,
    isActive: true,
  });
  const [savingSection, setSavingSection] = useState<boolean>(false);

  // Table Modal
  const [tableModalOpen, setTableModalOpen] = useState<boolean>(false);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [tableForm, setTableForm] = useState<{
    sectionId: string;
    code: string;
    name: string;
    capacity: number;
    shape: TableShape;
    posX: number;
    posY: number;
    width: number;
    height: number;
    status: TableStatus;
    isActive: boolean;
  }>({
    sectionId: '',
    code: '',
    name: '',
    capacity: 4,
    shape: 'SQUARE',
    posX: 40,
    posY: 40,
    width: 96,
    height: 96,
    status: 'AVAILABLE',
    isActive: true,
  });
  const [savingTable, setSavingTable] = useState<boolean>(false);

  // Delete Confirmation Modal
  const [confirmDelete, setConfirmDelete] = useState<{
    open: boolean;
    type: 'SECTION' | 'TABLE';
    id: string;
    label: string;
  }>({ open: false, type: 'TABLE', id: '', label: '' });

  const router = useRouter();

  // M12-020: Transfer Table Modal State
  const [transferModalOpen, setTransferModalOpen] = useState<boolean>(false);
  const [transferSourceTableId, setTransferSourceTableId] = useState<string>('');
  const [transferTargetTableId, setTransferTargetTableId] = useState<string>('');
  const [transferReason, setTransferReason] = useState<string>('');
  const [transferLoading, setTransferLoading] = useState<boolean>(false);

  // M12-021: Merge Tables Modal State
  const [mergeModalOpen, setMergeModalOpen] = useState<boolean>(false);
  const [mergeTargetTableId, setMergeTargetTableId] = useState<string>('');
  const [mergeSourceTableIds, setMergeSourceTableIds] = useState<string[]>([]);
  const [mergeReason, setMergeReason] = useState<string>('');
  const [mergeLoading, setMergeLoading] = useState<boolean>(false);

  // M12-022: Split Bill Modal State
  const [splitModalOpen, setSplitModalOpen] = useState<boolean>(false);
  const [splitSourceTable, setSplitSourceTable] = useState<RestaurantTable | null>(null);
  const [splitMode, setSplitMode] = useState<'BY_ITEM' | 'EVENLY'>('BY_ITEM');
  const [splitCount, setSplitCount] = useState<number>(2);
  const [splitItems, setSplitItems] = useState<SplitItemDraft[]>([]);
  const [splitTargetTableId, setSplitTargetTableId] = useState<string>('');
  const [splitGuestNote, setSplitGuestNote] = useState<string>('');
  const [splitEvenlyResult, setSplitEvenlyResult] = useState<
    Array<{ partNumber: number; totalParts: number; amount: number; orderNumber?: string; customerName?: string }>
  | null>(null);
  const [splitLoading, setSplitLoading] = useState<boolean>(false);
  const [loadingSplitLines, setLoadingSplitLines] = useState<boolean>(false);

  // Load Outlets on mount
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
        if (activeOutlet?.id) {
          setSelectedOutletId(activeOutlet.id);
        }
      }
    }
    loadOutlets();
  }, [activeOutlet?.id]);

  const fetchFloorData = async (outletId: string) => {
    if (!outletId) return;
    setLoading(true);
    try {
      const [secRes, tblRes] = await Promise.all([
        api.get<RestaurantSection[]>(`/restaurant/sections?outletId=${outletId}&includeInactive=true`),
        api.get<RestaurantTable[]>(`/restaurant/tables?outletId=${outletId}&includeInactive=true`),
      ]);
      const secList = Array.isArray(secRes) ? secRes : [];
      const tblList = Array.isArray(tblRes) ? tblRes : [];
      setSections(secList);
      setTables(tblList);
      setDirtyPositions({});

      if (secList.length > 0 && (!selectedSectionId || !secList.some((s) => s.id === selectedSectionId))) {
        setSelectedSectionId(secList[0]?.id || '');
      } else if (secList.length === 0) {
        setSelectedSectionId('');
      }
    } catch (err: any) {
      showToast(err?.message || 'Gagal memuat data denah meja', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedOutletId) {
      fetchFloorData(selectedOutletId);
    }
  }, [selectedOutletId]);

  const currentOutlet = useMemo(
    () => outlets.find((o) => o.id === selectedOutletId) || activeOutlet,
    [outlets, selectedOutletId, activeOutlet],
  );

  // Filtered tables
  const filteredTables = useMemo(() => {
    return tables.filter((t) => {
      if (selectedSectionId && selectedSectionId !== 'ALL' && t.sectionId !== selectedSectionId) {
        return false;
      }
      if (statusFilter !== 'ALL' && t.status !== statusFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchCode = t.code.toLowerCase().includes(q);
        const matchName = (t.name || '').toLowerCase().includes(q);
        const matchSec = (t.section?.name || '').toLowerCase().includes(q);
        if (!matchCode && !matchName && !matchSec) return false;
      }
      return true;
    });
  }, [tables, selectedSectionId, statusFilter, searchQuery]);

  const paginatedTables = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTables.slice(start, start + pageSize);
  }, [filteredTables, currentPage, pageSize]);

  // KPI Counters
  const kpi = useMemo(() => {
    const activeTables = tables.filter((t) => t.isActive);
    return {
      totalTables: activeTables.length,
      totalSeats: activeTables.reduce((acc, t) => acc + (t.capacity || 0), 0),
      available: activeTables.filter((t) => t.status === 'AVAILABLE').length,
      occupied: activeTables.filter((t) => t.status === 'OCCUPIED').length,
      reserved: activeTables.filter((t) => t.status === 'RESERVED').length,
      cleaningOrBlocked: activeTables.filter((t) => t.status === 'CLEANING' || t.status === 'BLOCKED').length,
    };
  }, [tables]);

  // =========================================================================
  // DRAG & DROP HANDLERS ON FLOOR PLAN CANVAS
  // =========================================================================

  const handleTablePointerDown = (e: React.MouseEvent, table: RestaurantTable) => {
    e.stopPropagation();
    setSelectedTable(table);

    if (!isLayoutEditMode || !canManage) return;
    if (!canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const currentPos = dirtyPositions[table.id] || table;
    dragOffsetRef.current = {
      offsetX: e.clientX - rect.left - currentPos.posX,
      offsetY: e.clientY - rect.top - currentPos.posY,
    };
    setDraggingTableId(table.id);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (!draggingTableId || !isLayoutEditMode || !canvasRef.current) return;
    const table = tables.find((t) => t.id === draggingTableId);
    if (!table) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const current = dirtyPositions[table.id] || {
      posX: table.posX,
      posY: table.posY,
      width: table.width,
      height: table.height,
      shape: table.shape,
    };

    const rawX = e.clientX - rect.left - dragOffsetRef.current.offsetX;
    const rawY = e.clientY - rect.top - dragOffsetRef.current.offsetY;

    const maxX = Math.max(0, rect.width - current.width - 10);
    const maxY = Math.max(0, rect.height - current.height - 10);
    const snappedX = Math.min(maxX, Math.max(10, Math.round(rawX / 10) * 10));
    const snappedY = Math.min(maxY, Math.max(10, Math.round(rawY / 10) * 10));

    setDirtyPositions((prev) => ({
      ...prev,
      [table.id]: {
        ...current,
        posX: snappedX,
        posY: snappedY,
      },
    }));
  };

  const handleCanvasMouseUp = () => {
    if (draggingTableId) {
      setDraggingTableId(null);
    }
  };

  const handleAutoArrangeGrid = () => {
    const nextDirty = { ...dirtyPositions };
    filteredTables.forEach((t, idx) => {
      const col = idx % 5;
      const row = Math.floor(idx / 5);
      nextDirty[t.id] = {
        posX: 30 + col * 150,
        posY: 30 + row * 140,
        width: dirtyPositions[t.id]?.width ?? t.width,
        height: dirtyPositions[t.id]?.height ?? t.height,
        shape: dirtyPositions[t.id]?.shape ?? t.shape,
      };
    });
    setDirtyPositions(nextDirty);
    showToast('Meja disusun otomatis ke dalam grid rapi. Klik "Simpan Denah" untuk menyimpan.', 'info');
  };

  const handleSaveLayoutBatch = async () => {
    const entries = Object.entries(dirtyPositions);
    if (entries.length === 0) {
      setIsLayoutEditMode(false);
      return;
    }

    setSavingLayout(true);
    try {
      await api.put('/restaurant/tables/layout/batch', {
        outletId: selectedOutletId,
        items: entries.map(([id, pos]) => ({
          id,
          posX: pos.posX,
          posY: pos.posY,
          width: pos.width,
          height: pos.height,
          shape: pos.shape,
        })),
      });
      showToast(`Tata letak ${entries.length} meja berhasil disimpan`, 'success');
      setIsLayoutEditMode(false);
      await fetchFloorData(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan tata letak meja', 'error');
    } finally {
      setSavingLayout(false);
    }
  };

  // =========================================================================
  // STARTER SEED, SECTION & TABLE CRUD HANDLERS
  // =========================================================================

  const handleSeedStarter = async () => {
    if (!selectedOutletId) return;
    try {
      const res = await api.post<{ sectionsCreated: number; tablesCreated: number }>(
        '/restaurant/tables/seed-starter',
        { outletId: selectedOutletId },
      );
      showToast(
        `Berhasil membuat ${res.sectionsCreated} area dan ${res.tablesCreated} meja standar!`,
        'success',
      );
      await fetchFloorData(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal membuat template denah meja', 'error');
    }
  };

  const openCreateSectionModal = () => {
    setEditingSection(null);
    setSectionForm({
      name: '',
      sortOrder: sections.length + 1,
      isActive: true,
    });
    setSectionModalOpen(true);
  };

  const openEditSectionModal = (sec: RestaurantSection) => {
    setEditingSection(sec);
    setSectionForm({
      name: sec.name,
      sortOrder: sec.sortOrder,
      isActive: sec.isActive,
    });
    setSectionModalOpen(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionForm.name.trim()) {
      showToast('Nama area wajib diisi', 'error');
      return;
    }

    setSavingSection(true);
    try {
      if (editingSection) {
        await api.put(`/restaurant/sections/${editingSection.id}`, sectionForm);
        showToast('Area berhasil diperbarui', 'success');
      } else {
        const created = await api.post<RestaurantSection>('/restaurant/sections', {
          outletId: selectedOutletId,
          ...sectionForm,
        });
        showToast('Area baru berhasil ditambahkan', 'success');
        if (created?.id) setSelectedSectionId(created.id);
      }
      setSectionModalOpen(false);
      await fetchFloorData(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan area', 'error');
    } finally {
      setSavingSection(false);
    }
  };

  const openCreateTableModal = () => {
    if (sections.length === 0) {
      showToast('Buat minimal 1 Area / Lantai terlebih dahulu sebelum menambah meja', 'error');
      openCreateSectionModal();
      return;
    }
    const targetSecId =
      selectedSectionId && selectedSectionId !== 'ALL' ? selectedSectionId : sections[0]?.id || '';
    const secTablesCount = tables.filter((t) => t.sectionId === targetSecId).length;
    const nextNum = String(secTablesCount + 1).padStart(2, '0');
    const col = secTablesCount % 5;
    const row = Math.floor(secTablesCount / 5);

    setEditingTable(null);
    setTableForm({
      sectionId: targetSecId,
      code: `M-${nextNum}`,
      name: `Meja ${nextNum}`,
      capacity: 4,
      shape: 'SQUARE',
      posX: 30 + col * 140,
      posY: 30 + row * 140,
      width: 96,
      height: 96,
      status: 'AVAILABLE',
      isActive: true,
    });
    setTableModalOpen(true);
  };

  const openEditTableModal = (tbl: RestaurantTable) => {
    const pos = dirtyPositions[tbl.id] || tbl;
    setEditingTable(tbl);
    setTableForm({
      sectionId: tbl.sectionId,
      code: tbl.code,
      name: tbl.name || '',
      capacity: tbl.capacity,
      shape: pos.shape,
      posX: pos.posX,
      posY: pos.posY,
      width: pos.width,
      height: pos.height,
      status: tbl.status,
      isActive: tbl.isActive,
    });
    setTableModalOpen(true);
  };

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableForm.code.trim() || !tableForm.sectionId) {
      showToast('Kode meja dan Area wajib diisi', 'error');
      return;
    }

    setSavingTable(true);
    try {
      if (editingTable) {
        await api.put(`/restaurant/tables/${editingTable.id}`, tableForm);
        showToast(`Meja ${tableForm.code} berhasil diperbarui`, 'success');
      } else {
        await api.post('/restaurant/tables', {
          outletId: selectedOutletId,
          ...tableForm,
        });
        showToast(`Meja ${tableForm.code} berhasil ditambahkan`, 'success');
      }
      setTableModalOpen(false);
      await fetchFloorData(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan meja', 'error');
    } finally {
      setSavingTable(false);
    }
  };

  const handleQuickStatusChange = async (table: RestaurantTable, status: TableStatus) => {
    try {
      const updated = await api.put<RestaurantTable>(`/restaurant/tables/${table.id}/status`, {
        status,
      });
      showToast(`Status ${table.code} diubah menjadi ${STATUS_META[status].label}`, 'success');
      setTables((prev) => prev.map((t) => (t.id === table.id ? { ...t, ...updated } : t)));
      if (selectedTable?.id === table.id) {
        setSelectedTable((prev) => (prev ? { ...prev, ...updated } : null));
      }
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengubah status meja', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    const { type, id } = confirmDelete;
    try {
      if (type === 'SECTION') {
        await api.delete(`/restaurant/sections/${id}`);
        showToast('Area berhasil dihapus', 'success');
      } else {
        const res = await api.delete<{ deleted: boolean; deactivated?: boolean; message?: string }>(
          `/restaurant/tables/${id}`,
        );
        showToast(res.message || 'Meja berhasil dihapus', 'success');
        if (selectedTable?.id === id) setSelectedTable(null);
      }
      setConfirmDelete({ open: false, type: 'TABLE', id: '', label: '' });
      await fetchFloorData(selectedOutletId);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menghapus data', 'error');
    }
  };

  // =========================================================================
  // M12-020 s/d M12-023: TABLE OPERATION HANDLERS
  // =========================================================================

  const openTransferModal = (sourceTable?: RestaurantTable) => {
    const occupiedTables = tables.filter((t) => t.status === 'OCCUPIED' || t.currentOrderId);
    const defaultSourceId =
      sourceTable?.id || (occupiedTables.length > 0 ? occupiedTables[0]?.id || '' : '');
    setTransferSourceTableId(defaultSourceId);
    setTransferTargetTableId('');
    setTransferReason('');
    setTransferModalOpen(true);
  };

  const handleTransferTable = async () => {
    if (!transferSourceTableId) {
      showToast('Pilih meja asal yang ingin dipindahkan', 'warning');
      return;
    }
    if (!transferTargetTableId) {
      showToast('Pilih meja tujuan yang kosong (AVAILABLE)', 'warning');
      return;
    }
    setTransferLoading(true);
    try {
      const res: any = await api.post('/restaurant/tables/transfer', {
        sourceTableId: transferSourceTableId,
        targetTableId: transferTargetTableId,
        reason: transferReason.trim() || undefined,
      });
      showToast(res?.message || 'Berhasil memindahkan tagihan meja', 'success');
      setTransferModalOpen(false);
      setSelectedTable(null);
      if (selectedOutletId) {
        await fetchFloorData(selectedOutletId);
      }
    } catch (err: any) {
      showToast(err?.message || 'Gagal memindahkan meja', 'error');
    } finally {
      setTransferLoading(false);
    }
  };

  const openMergeModal = (targetTable?: RestaurantTable) => {
    const occupied = tables.filter((t) => t.status === 'OCCUPIED' || t.currentOrderId);
    const defaultTargetId =
      targetTable?.id || (occupied.length > 0 ? occupied[0]?.id || '' : '');
    setMergeTargetTableId(defaultTargetId);
    setMergeSourceTableIds([]);
    setMergeReason('');
    setMergeModalOpen(true);
  };

  const handleMergeTables = async () => {
    if (!mergeTargetTableId) {
      showToast('Pilih meja target utama', 'warning');
      return;
    }
    if (mergeSourceTableIds.length === 0) {
      showToast('Pilih minimal 1 meja sumber untuk digabungkan', 'warning');
      return;
    }
    setMergeLoading(true);
    try {
      const res: any = await api.post('/restaurant/tables/merge', {
        targetTableId: mergeTargetTableId,
        sourceTableIds: mergeSourceTableIds,
        reason: mergeReason.trim() || undefined,
      });
      showToast(res?.message || 'Berhasil menggabungkan meja', 'success');
      setMergeModalOpen(false);
      setSelectedTable(null);
      if (selectedOutletId) {
        await fetchFloorData(selectedOutletId);
      }
    } catch (err: any) {
      showToast(err?.message || 'Gagal menggabungkan meja', 'error');
    } finally {
      setMergeLoading(false);
    }
  };

  const openSplitModal = async (tbl: RestaurantTable) => {
    setSplitSourceTable(tbl);
    setSplitMode('BY_ITEM');
    setSplitCount(2);
    setSplitEvenlyResult(null);
    setSplitTargetTableId('');
    setSplitGuestNote('');
    setSplitItems([]);
    setSplitModalOpen(true);

    if (tbl.currentOrderId) {
      setLoadingSplitLines(true);
      try {
        const orderData: any = await api.get(`/pos/orders/${tbl.currentOrderId}`);
        if (orderData && Array.isArray(orderData.lines)) {
          setSplitItems(
            orderData.lines.map((l: any) => ({
              lineId: l.id,
              productName: l.product?.name || 'Item Menu',
              sku: l.product?.sku,
              uomName: l.uom?.name || l.uom?.code || 'Porsi',
              originalQty: l.quantity,
              splitQty: 0,
              unitPrice: l.unitPrice,
            })),
          );
        }
      } catch (err: any) {
        showToast(err?.message || 'Gagal memuat rincian item pesanan untuk dipisahkan', 'error');
      } finally {
        setLoadingSplitLines(false);
      }
    }
  };

  const handleSplitBill = async () => {
    if (!splitSourceTable) return;
    setSplitLoading(true);
    try {
      if (splitMode === 'EVENLY') {
        const res: any = await api.post('/restaurant/tables/split-bill', {
          sourceTableId: splitSourceTable.id,
          sourceOrderId: splitSourceTable.currentOrderId || undefined,
          splitMode: 'EVENLY',
          splitCount: Number(splitCount) || 2,
        });
        setSplitEvenlyResult(res.splits || []);
        showToast(res?.message || 'Berhasil menghitung pembagian rata', 'success');
      } else {
        const chosenItems = splitItems.filter((i) => i.splitQty > 0);
        if (chosenItems.length === 0) {
          showToast('Tentukan minimal 1 kuantitas item yang ingin dipisahkan ke tagihan baru', 'warning');
          setSplitLoading(false);
          return;
        }

        const res: any = await api.post('/restaurant/tables/split-bill', {
          sourceTableId: splitSourceTable.id,
          sourceOrderId: splitSourceTable.currentOrderId || undefined,
          splitMode: 'BY_ITEM',
          items: chosenItems.map((i) => ({ lineId: i.lineId, quantity: i.splitQty })),
          targetTableId: splitTargetTableId || undefined,
          guestNote: splitGuestNote.trim() || undefined,
        });
        showToast(res?.message || 'Berhasil memisahkan tagihan ke faktur baru', 'success');
        setSplitModalOpen(false);
        setSelectedTable(null);
        if (selectedOutletId) {
          await fetchFloorData(selectedOutletId);
        }
      }
    } catch (err: any) {
      showToast(err?.message || 'Gagal memisahkan tagihan', 'error');
    } finally {
      setSplitLoading(false);
    }
  };

  const handleOpenTableInPos = (tbl: RestaurantTable) => {
    router.push(`/pos?tableId=${tbl.id}`);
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h1 style={{ fontSize: '22px', fontWeight: 800, margin: 0 }}>
              🪑 Manajemen Meja & Denah Visual (Floor Plan)
            </h1>
            {currentOutlet && (
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: '999px',
                  background:
                    (currentOutlet as any).outletType === 'RESTAURANT'
                      ? 'rgba(16, 185, 129, 0.15)'
                      : 'rgba(245, 158, 11, 0.15)',
                  color:
                    (currentOutlet as any).outletType === 'RESTAURANT' ? '#059669' : '#d97706',
                }}
              >
                {(currentOutlet as any).outletType === 'RESTAURANT'
                  ? '🍽️ Outlet Mode Restoran'
                  : '🏪 Outlet Mode Retail'}
              </span>
            )}
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
            Atur pembagian area/lantai, kapasitas kursi (pax), bentuk meja, dan tata letak koordinat X/Y secara drag-and-drop.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* Outlet Selector */}
          <select
            className="form-input"
            style={{ minWidth: '210px', fontWeight: 600 }}
            value={selectedOutletId}
            onChange={(e) => setSelectedOutletId(e.target.value)}
          >
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.outletType === 'RESTAURANT' ? '🍽️ ' : '🏪 '}
                {o.code} - {o.name}
              </option>
            ))}
          </select>

          {canManage && sections.length === 0 && !loading && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSeedStarter}
              style={{ fontWeight: 700 }}
            >
              ⚡ Buat Template Denah Standar
            </button>
          )}

          {canManage && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => openTransferModal()}
                title="Pindahkan pesanan dari satu meja ke meja lain"
              >
                🔀 Pindah Meja
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => openMergeModal()}
                title="Gabungkan tagihan dari beberapa meja menjadi satu"
              >
                🔗 Gabung Meja
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => router.push('/restaurant/reservations')}
                title="Buka Buku Reservasi Meja"
              >
                📅 Buku Reservasi
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={openCreateSectionModal}
              >
                + Tambah Area / Lantai
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={openCreateTableModal}
              >
                + Tambah Meja
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px',
        }}
      >
        <div className="card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)' }}>
            TOTAL MEJA & KAPASITAS
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px' }}>
            {kpi.totalTables} Meja{' '}
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
              ({kpi.totalSeats} Pax)
            </span>
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #10b981' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#059669' }}>
            🟢 TERSEDIA (AVAILABLE)
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#059669' }}>
            {kpi.available}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #ef4444' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#dc2626' }}>
            🍽️ TERISI (OCCUPIED)
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#dc2626' }}>
            {kpi.occupied}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #f59e0b' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#d97706' }}>
            📅 RESERVASI (RESERVED)
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#d97706' }}>
            {kpi.reserved}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderLeft: '4px solid #3b82f6' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb' }}>
            🧹 DIBERSIHKAN / BLOKIR
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px', color: '#2563eb' }}>
            {kpi.cleaningOrBlocked}
          </div>
        </div>
      </div>

      {/* Section Tabs & Toolbar */}
      <div
        className="card"
        style={{
          padding: '14px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
        }}
      >
        {/* Section Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {sections.map((sec) => {
            const isSelected = selectedSectionId === sec.id;
            const secCount = tables.filter((t) => t.sectionId === sec.id).length;
            return (
              <div
                key={sec.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  borderRadius: '8px',
                  border: isSelected
                    ? '2px solid var(--brand-ocean)'
                    : '1px solid var(--border-subtle)',
                  background: isSelected ? 'rgba(37, 141, 203, 0.12)' : 'var(--bg-surface)',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedSectionId(sec.id)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: '7px 12px',
                    fontWeight: isSelected ? 800 : 600,
                    fontSize: '13px',
                    color: isSelected ? 'var(--brand-ocean)' : 'var(--text-primary)',
                    cursor: 'pointer',
                  }}
                >
                  📍 {sec.name} ({secCount})
                </button>
                {canManage && (
                  <button
                    type="button"
                    title="Edit Area"
                    onClick={() => openEditSectionModal(sec)}
                    style={{
                      border: 'none',
                      borderLeft: '1px solid var(--border-subtle)',
                      background: 'transparent',
                      padding: '7px 8px',
                      cursor: 'pointer',
                      fontSize: '12px',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    ✏️
                  </button>
                )}
              </div>
            );
          })}

          {sections.length > 1 && (
            <button
              type="button"
              onClick={() => setSelectedSectionId('ALL')}
              style={{
                border:
                  selectedSectionId === 'ALL'
                    ? '2px solid var(--brand-ocean)'
                    : '1px solid var(--border-subtle)',
                background:
                  selectedSectionId === 'ALL'
                    ? 'rgba(37, 141, 203, 0.12)'
                    : 'var(--bg-surface)',
                padding: '7px 12px',
                borderRadius: '8px',
                fontWeight: selectedSectionId === 'ALL' ? 800 : 600,
                fontSize: '13px',
                cursor: 'pointer',
                color: selectedSectionId === 'ALL' ? 'var(--brand-ocean)' : 'var(--text-primary)',
              }}
            >
              Semua Area ({tables.length})
            </button>
          )}
        </div>

        {/* Right Controls: Status Filter, View Switcher & Editor Mode */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <select
            className="form-input"
            style={{ width: '160px', fontSize: '13px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">Semua Status</option>
            <option value="AVAILABLE">🟢 Tersedia</option>
            <option value="OCCUPIED">🍽️ Terisi</option>
            <option value="RESERVED">📅 Reservasi</option>
            <option value="CLEANING">🧹 Dibersihkan</option>
            <option value="BLOCKED">⛔ Ditutup</option>
          </select>

          <div
            style={{
              display: 'inline-flex',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('FLOOR_PLAN')}
              style={{
                border: 'none',
                padding: '7px 12px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                background: viewMode === 'FLOOR_PLAN' ? 'var(--brand-ocean)' : 'transparent',
                color: viewMode === 'FLOOR_PLAN' ? '#fff' : 'var(--text-primary)',
              }}
            >
              🗺️ Denah Visual
            </button>
            <button
              type="button"
              onClick={() => setViewMode('LIST')}
              style={{
                border: 'none',
                padding: '7px 12px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                background: viewMode === 'LIST' ? 'var(--brand-ocean)' : 'transparent',
                color: viewMode === 'LIST' ? '#fff' : 'var(--text-primary)',
              }}
            >
              📋 Daftar Tabel
            </button>
          </div>

          {viewMode === 'FLOOR_PLAN' && canManage && (
            <>
              {!isLayoutEditMode ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsLayoutEditMode(true)}
                  style={{ fontWeight: 700 }}
                >
                  ✋ Atur Posisi (Drag & Drop)
                </button>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleAutoArrangeGrid}
                    title="Susun meja ke dalam barisan rapi"
                  >
                    📐 Susun Rapi Otomatis
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setDirtyPositions({});
                      setIsLayoutEditMode(false);
                    }}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={savingLayout}
                    onClick={handleSaveLayoutBatch}
                  >
                    {savingLayout ? 'Menyimpan...' : '💾 Simpan Denah'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* MAIN CONTENT: FLOOR PLAN OR LIST */}
      {loading ? (
        <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-secondary)' }}>
          Memuat denah meja restoran...
        </div>
      ) : sections.length === 0 ? (
        <div className="card" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <div style={{ fontSize: '42px', marginBottom: '12px' }}>🪑</div>
          <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800 }}>
            Belum Ada Area & Denah Meja di Cabang Ini
          </h3>
          <p style={{ margin: '0 auto 20px', maxWidth: '520px', fontSize: '13px', color: 'var(--text-secondary)' }}>
            Mulai dengan membuat area makan (seperti Lantai 1 Indoor, Teras Outdoor, atau VIP Room) atau gunakan tombol template standar di bawah untuk langsung membuat contoh denah lengkap.
          </p>
          {canManage && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={handleSeedStarter}>
                ⚡ Buat Template Denah Standar (3 Area + 11 Meja)
              </button>
              <button type="button" className="btn btn-secondary" onClick={openCreateSectionModal}>
                + Buat Area Manual
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'FLOOR_PLAN' ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: selectedTable ? '1fr 340px' : '1fr',
            gap: '16px',
            alignItems: 'start',
          }}
        >
          {/* Interactive 2D Floor Plan Canvas */}
          <div
            className="card"
            style={{
              padding: '0',
              overflow: 'hidden',
              border: isLayoutEditMode
                ? '2px dashed var(--brand-ocean)'
                : '1px solid var(--border-subtle)',
            }}
          >
            {isLayoutEditMode && (
              <div
                style={{
                  padding: '10px 16px',
                  background: 'rgba(37, 141, 203, 0.12)',
                  borderBottom: '1px solid rgba(37, 141, 203, 0.25)',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: 'var(--brand-ocean)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>
                  ✋ MODE EDITOR TATA LETAK AKTIF: Klik & tahan meja untuk menggeser posisi (otomatis snap ke grid 10px).
                </span>
                <span>{Object.keys(dirtyPositions).length} meja digeser</span>
              </div>
            )}

            <div
              ref={canvasRef}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={handleCanvasMouseUp}
              onClick={() => setSelectedTable(null)}
              style={{
                position: 'relative',
                width: '100%',
                minHeight: '540px',
                backgroundImage:
                  'radial-gradient(rgba(148, 163, 184, 0.35) 1.5px, transparent 1.5px)',
                backgroundSize: '20px 20px',
                userSelect: 'none',
                overflow: 'auto',
              }}
            >
              {filteredTables.length === 0 ? (
                <div
                  style={{
                    padding: '80px 24px',
                    textAlign: 'center',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Tidak ada meja pada filter/area ini. Klik <strong>+ Tambah Meja</strong> untuk menambahkan.
                </div>
              ) : (
                filteredTables.map((table) => {
                  const pos = dirtyPositions[table.id] || table;
                  const meta = STATUS_META[table.status] || STATUS_META.AVAILABLE;
                  const isSelected = selectedTable?.id === table.id;
                  const isRound = pos.shape === 'ROUND';

                  return (
                    <div
                      key={table.id}
                      onMouseDown={(e) => handleTablePointerDown(e, table)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedTable(table);
                      }}
                      style={{
                        position: 'absolute',
                        left: `${pos.posX}px`,
                        top: `${pos.posY}px`,
                        width: `${pos.width}px`,
                        height: `${pos.height}px`,
                        borderRadius: isRound ? '999px' : '14px',
                        background: meta.bg,
                        border: isSelected
                          ? '3px solid var(--brand-ocean)'
                          : `2px solid ${meta.border}`,
                        boxShadow: isSelected
                          ? '0 0 0 4px rgba(37, 141, 203, 0.22)'
                          : '0 4px 12px rgba(0,0,0,0.06)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        alignItems: 'center',
                        padding: '6px',
                        cursor: isLayoutEditMode ? 'grab' : 'pointer',
                        transition: draggingTableId === table.id ? 'none' : 'box-shadow 0.15s ease',
                        opacity: table.isActive ? 1 : 0.45,
                        zIndex: isSelected || draggingTableId === table.id ? 20 : 5,
                      }}
                    >
                      <div
                        style={{
                          fontSize: '13px',
                          fontWeight: 800,
                          color: 'var(--text-primary)',
                          lineHeight: 1.1,
                          textAlign: 'center',
                        }}
                      >
                        {table.code}
                      </div>
                      <div
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          color: meta.text,
                          marginTop: '3px',
                        }}
                      >
                        👥 {table.capacity} Pax
                      </div>
                      <div
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          marginTop: '3px',
                          padding: '1px 6px',
                          borderRadius: '999px',
                          background: 'rgba(255,255,255,0.75)',
                          color: meta.text,
                        }}
                      >
                        {meta.icon} {meta.label}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Inspector Drawer when a table is clicked */}
          {selectedTable && (
            <div className="card" style={{ padding: '18px', position: 'sticky', top: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '999px',
                      background: STATUS_META[selectedTable.status].bg,
                      color: STATUS_META[selectedTable.status].text,
                    }}
                  >
                    {STATUS_META[selectedTable.status].icon}{' '}
                    {STATUS_META[selectedTable.status].label}
                  </span>
                  <h3 style={{ margin: '8px 0 2px', fontSize: '18px', fontWeight: 800 }}>
                    {selectedTable.code} {selectedTable.name ? `— ${selectedTable.name}` : ''}
                  </h3>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    📍 Area: <strong>{selectedTable.section?.name || '-'}</strong> • 👥 Kapasitas:{' '}
                    <strong>{selectedTable.capacity} Pax</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTable(null)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    fontSize: '18px',
                    cursor: 'pointer',
                    color: 'var(--text-secondary)',
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Active Order Info if Occupied */}
              {selectedTable.currentOrder && (
                <div
                  style={{
                    marginTop: '14px',
                    padding: '12px',
                    borderRadius: '10px',
                    background: 'rgba(239, 68, 68, 0.08)',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                  }}
                >
                  <div style={{ fontSize: '11px', fontWeight: 800, color: '#dc2626' }}>
                    TAGIHAN AKTIF (OPEN BILL)
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, marginTop: '4px' }}>
                    {selectedTable.currentOrder.orderNumber}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    Tamu: {selectedTable.currentOrder.guestCount || 1} Pax • Pelayan:{' '}
                    {selectedTable.currentOrder.waiter?.fullName || '-'}
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#dc2626', marginTop: '6px' }}>
                    Total: Rp {(selectedTable.currentOrder.grandTotal || 0).toLocaleString('id-ID')}
                  </div>
                </div>
              )}

              {/* Quick Table Operations if Occupied / Has Order */}
              {(selectedTable.currentOrder || selectedTable.status === 'OCCUPIED') && (
                <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)' }}>
                    OPERASIONAL TAGIHAN MEJA
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => openTransferModal(selectedTable)}
                      style={{ fontWeight: 700, fontSize: '12px', padding: '8px 10px' }}
                    >
                      🔀 Pindah Meja
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => openMergeModal(selectedTable)}
                      style={{ fontWeight: 700, fontSize: '12px', padding: '8px 10px' }}
                    >
                      🔗 Gabung Meja
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => openSplitModal(selectedTable)}
                      style={{ fontWeight: 700, fontSize: '12px', padding: '8px 10px' }}
                    >
                      ✂️ Pisah Bon
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleOpenTableInPos(selectedTable)}
                      style={{ fontWeight: 700, fontSize: '12px', padding: '8px 10px' }}
                    >
                      💳 Bayar di Kasir
                    </button>
                  </div>
                </div>
              )}

              {/* Cleaning Complete Action */}
              {selectedTable.status === 'CLEANING' && (
                <div style={{ marginTop: '14px' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ width: '100%', background: '#10b981', borderColor: '#10b981', fontWeight: 800 }}
                    onClick={() => handleQuickStatusChange(selectedTable, 'AVAILABLE')}
                  >
                    🧹 Selesai Bersih (Ubah ke Tersedia)
                  </button>
                </div>
              )}

              {/* Reserved Table Quick Actions */}
              {selectedTable.status === 'RESERVED' && (
                <div style={{ marginTop: '14px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: '100%', borderColor: '#f59e0b', color: '#d97706', fontWeight: 800 }}
                    onClick={() => router.push('/restaurant/reservations')}
                  >
                    📅 Buka Buku Reservasi / Check-in Tamu
                  </button>
                </div>
              )}

              {/* Available Table Booking Shortcut */}
              {selectedTable.status === 'AVAILABLE' && (
                <div style={{ marginTop: '12px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%', fontWeight: 700 }}
                    onClick={() => router.push('/restaurant/reservations')}
                  >
                    📅 Booking Reservasi Tamu
                  </button>
                </div>
              )}

              {/* Quick Status Buttons */}
              <div style={{ marginTop: '16px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  UBAH STATUS CEPAT
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  {(['AVAILABLE', 'RESERVED', 'CLEANING', 'BLOCKED'] as TableStatus[]).map((st) => {
                    const m = STATUS_META[st];
                    const active = selectedTable.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleQuickStatusChange(selectedTable, st)}
                        style={{
                          padding: '8px 10px',
                          borderRadius: '8px',
                          border: active ? `2px solid ${m.border}` : '1px solid var(--border-subtle)',
                          background: active ? m.bg : 'var(--bg-surface)',
                          color: active ? m.text : 'var(--text-primary)',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        {m.icon} {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Shape & Size Editor */}
              {canManage && (
                <div
                  style={{
                    marginTop: '16px',
                    paddingTop: '14px',
                    borderTop: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                    KOORDINAT & DIMENSI MEJA
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    Posisi: X={(dirtyPositions[selectedTable.id] || selectedTable).posX}px, Y={' '}
                    {(dirtyPositions[selectedTable.id] || selectedTable).posY}px • Ukuran:{' '}
                    {(dirtyPositions[selectedTable.id] || selectedTable).width}×
                    {(dirtyPositions[selectedTable.id] || selectedTable).height}px (
                    {(dirtyPositions[selectedTable.id] || selectedTable).shape})
                  </div>

                  <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1 }}
                      onClick={() => openEditTableModal(selectedTable)}
                    >
                      ✏️ Edit Detail Meja
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ color: '#dc2626' }}
                      onClick={() =>
                        setConfirmDelete({
                          open: true,
                          type: 'TABLE',
                          id: selectedTable.id,
                          label: selectedTable.code,
                        })
                      }
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* LIST VIEW */
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', gap: '12px' }}>
            <input
              type="text"
              className="form-input"
              placeholder="Cari kode meja, nama meja, atau area..."
              style={{ maxWidth: '320px' }}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Kode Meja</th>
                  <th>Nama / Keterangan</th>
                  <th>Area / Lantai</th>
                  <th>Kapasitas</th>
                  <th>Bentuk & Koordinat</th>
                  <th>Status Saat Ini</th>
                  <th style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paginatedTables.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px' }}>
                      Tidak ada data meja ditemukan.
                    </td>
                  </tr>
                ) : (
                  paginatedTables.map((t) => {
                    const meta = STATUS_META[t.status] || STATUS_META.AVAILABLE;
                    return (
                      <tr key={t.id}>
                        <td style={{ fontWeight: 800 }}>{t.code}</td>
                        <td>{t.name || '-'}</td>
                        <td>{t.section?.name || '-'}</td>
                        <td style={{ fontWeight: 700 }}>👥 {t.capacity} Pax</td>
                        <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                          {t.shape} ({t.width}×{t.height}) @ ({t.posX}, {t.posY})
                        </td>
                        <td>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '4px 10px',
                              borderRadius: '999px',
                              background: meta.bg,
                              color: meta.text,
                            }}
                          >
                            {meta.icon} {meta.label}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            {t.status !== 'AVAILABLE' && t.status !== 'OCCUPIED' && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '4px 8px', fontSize: '11px' }}
                                onClick={() => handleQuickStatusChange(t, 'AVAILABLE')}
                              >
                                🟢 Set Tersedia
                              </button>
                            )}
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '4px 8px', fontSize: '11px' }}
                                  onClick={() => openEditTableModal(t)}
                                >
                                  ✏️ Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '4px 8px', fontSize: '11px', color: '#dc2626' }}
                                  onClick={() =>
                                    setConfirmDelete({
                                      open: true,
                                      type: 'TABLE',
                                      id: t.id,
                                      label: t.code,
                                    })
                                  }
                                >
                                  🗑️
                                </button>
                              </>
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

          <Pagination
            currentPage={currentPage}
            totalItems={filteredTables.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(s: number) => {
              setPageSize(s);
              setCurrentPage(1);
            }}
          />
        </div>
      )}

      {/* MODAL: CREATE / EDIT SECTION */}
      <ModalPortal isOpen={sectionModalOpen} onClose={() => setSectionModalOpen(false)}>
        <div
          className="modal-content"
          style={{ maxWidth: '460px', width: '100%' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
              {editingSection ? '✏️ Edit Area / Lantai' : '📍 Tambah Area / Lantai Baru'}
            </h3>
            <button
              type="button"
              className="modal-close"
              onClick={() => setSectionModalOpen(false)}
            >
              ✕
            </button>
          </div>
          <form onSubmit={handleSaveSection}>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="form-label">Nama Area / Ruangan *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Contoh: Lantai 1 - Indoor AC, Teras Outdoor, VIP Room"
                  value={sectionForm.name}
                  onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="form-label">Urutan Tampil (Sort Order)</label>
                <input
                  type="number"
                  className="form-input"
                  value={sectionForm.sortOrder}
                  onChange={(e) =>
                    setSectionForm({ ...sectionForm, sortOrder: Number(e.target.value) || 0 })
                  }
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={sectionForm.isActive}
                  onChange={(e) => setSectionForm({ ...sectionForm, isActive: e.target.checked })}
                />
                Area Aktif Digunakan
              </label>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between' }}>
              {editingSection ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ color: '#dc2626' }}
                  onClick={() => {
                    setSectionModalOpen(false);
                    setConfirmDelete({
                      open: true,
                      type: 'SECTION',
                      id: editingSection.id,
                      label: editingSection.name,
                    });
                  }}
                >
                  🗑️ Hapus Area
                </button>
              ) : (
                <div />
              )}
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSectionModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingSection}>
                  {savingSection ? 'Menyimpan...' : 'Simpan Area'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* MODAL: CREATE / EDIT TABLE */}
      <ModalPortal isOpen={tableModalOpen} onClose={() => setTableModalOpen(false)}>
        <div
          className="modal-content"
          style={{ maxWidth: '540px', width: '100%' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
              {editingTable ? `✏️ Edit Meja ${editingTable.code}` : '🪑 Tambah Meja Restoran'}
            </h3>
            <button
              type="button"
              className="modal-close"
              onClick={() => setTableModalOpen(false)}
            >
              ✕
            </button>
          </div>
          <form onSubmit={handleSaveTable}>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Area / Lantai *</label>
                  <select
                    className="form-input"
                    value={tableForm.sectionId}
                    onChange={(e) => setTableForm({ ...tableForm, sectionId: e.target.value })}
                    required
                  >
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label">Kode Meja *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="M-01"
                    value={tableForm.code}
                    onChange={(e) => setTableForm({ ...tableForm, code: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Nama / Label Meja</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Meja Dekat Jendela 01"
                    value={tableForm.name}
                    onChange={(e) => setTableForm({ ...tableForm, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">Kapasitas Kursi (Pax) *</label>
                  <input
                    type="number"
                    min={1}
                    className="form-input"
                    value={tableForm.capacity}
                    onChange={(e) =>
                      setTableForm({ ...tableForm, capacity: Math.max(1, Number(e.target.value) || 1) })
                    }
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Bentuk Meja Visual</label>
                  <select
                    className="form-input"
                    value={tableForm.shape}
                    onChange={(e) => {
                      const shape = e.target.value as TableShape;
                      setTableForm({
                        ...tableForm,
                        shape,
                        width: shape === 'RECTANGLE' ? 140 : 96,
                        height: 96,
                      });
                    }}
                  >
                    <option value="SQUARE">◻️ Persegi (Square)</option>
                    <option value="RECTANGLE">▭ Persegi Panjang (Long Table)</option>
                    <option value="ROUND">⚪ Bundar (Round)</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Status Awal / Operasional</label>
                  <select
                    className="form-input"
                    value={tableForm.status}
                    onChange={(e) =>
                      setTableForm({ ...tableForm, status: e.target.value as TableStatus })
                    }
                  >
                    <option value="AVAILABLE">🟢 Tersedia (Available)</option>
                    <option value="RESERVED">📅 Reservasi (Reserved)</option>
                    <option value="CLEANING">🧹 Dibersihkan (Cleaning)</option>
                    <option value="BLOCKED">⛔ Ditutup (Blocked)</option>
                    {editingTable?.status === 'OCCUPIED' && (
                      <option value="OCCUPIED">🍽️ Terisi (Occupied)</option>
                    )}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                <div>
                  <label className="form-label">Posisi X (px)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={tableForm.posX}
                    onChange={(e) => setTableForm({ ...tableForm, posX: Number(e.target.value) || 0 })}
                  />
                </div>
                <div>
                  <label className="form-label">Posisi Y (px)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={tableForm.posY}
                    onChange={(e) => setTableForm({ ...tableForm, posY: Number(e.target.value) || 0 })}
                  />
                </div>
                <div>
                  <label className="form-label">Lebar (px)</label>
                  <input
                    type="number"
                    min={50}
                    className="form-input"
                    value={tableForm.width}
                    onChange={(e) =>
                      setTableForm({ ...tableForm, width: Math.max(50, Number(e.target.value) || 96) })
                    }
                  />
                </div>
                <div>
                  <label className="form-label">Tinggi (px)</label>
                  <input
                    type="number"
                    min={50}
                    className="form-input"
                    value={tableForm.height}
                    onChange={(e) =>
                      setTableForm({ ...tableForm, height: Math.max(50, Number(e.target.value) || 96) })
                    }
                  />
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={tableForm.isActive}
                  onChange={(e) => setTableForm({ ...tableForm, isActive: e.target.checked })}
                />
                Meja Aktif Digunakan
              </label>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setTableModalOpen(false)}
              >
                Batal
              </button>
              <button type="submit" className="btn btn-primary" disabled={savingTable}>
                {savingTable ? 'Menyimpan...' : 'Simpan Meja'}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* MODAL: TRANSFER TABLE (M12-020) */}
      <ModalPortal isOpen={transferModalOpen} onClose={() => setTransferModalOpen(false)}>
        <div
          className="modal-content"
          style={{ maxWidth: '480px', width: '100%' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
              🔀 Pindah Meja (Transfer Table)
            </h3>
            <button
              type="button"
              className="modal-close"
              onClick={() => setTransferModalOpen(false)}
            >
              ✕
            </button>
          </div>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label className="form-label">Meja Asal (Terisi) *</label>
              <select
                className="form-input"
                value={transferSourceTableId}
                onChange={(e) => setTransferSourceTableId(e.target.value)}
              >
                <option value="">-- Pilih Meja Asal --</option>
                {tables
                  .filter((t) => t.status === 'OCCUPIED' || t.currentOrderId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} {t.name ? `(${t.name})` : ''} - {t.section?.name || 'Area'} -{' '}
                      {t.currentOrder ? `Order #${t.currentOrder.orderNumber}` : 'Terisi'}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="form-label">Meja Tujuan (Tersedia / Kosong) *</label>
              <select
                className="form-input"
                value={transferTargetTableId}
                onChange={(e) => setTransferTargetTableId(e.target.value)}
              >
                <option value="">-- Pilih Meja Tujuan Kosong --</option>
                {tables
                  .filter(
                    (t) =>
                      t.id !== transferSourceTableId &&
                      (t.status === 'AVAILABLE' || t.status === 'CLEANING'),
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} {t.name ? `(${t.name})` : ''} - {t.section?.name || 'Area'} (Kapasitas:{' '}
                      {t.capacity} Pax)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="form-label">Alasan Kepindahan Meja (Opsional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="Contoh: Tamu ingin pindah ke smoking area / AC terlalu dingin"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
              />
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'rgba(59, 130, 246, 0.08)',
                border: '1px solid rgba(59, 130, 246, 0.25)',
                fontSize: '12px',
                color: 'var(--text-secondary)',
              }}
            >
              ℹ️ Seluruh pesanan aktif, keranjang kasir, dan tiket dapur yang sedang dimasak akan otomatis dipindahkan ke meja tujuan.
            </div>
          </div>
          <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setTransferModalOpen(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={transferLoading || !transferSourceTableId || !transferTargetTableId}
              onClick={handleTransferTable}
            >
              {transferLoading ? 'Memindahkan...' : 'Konfirmasi Pindah Meja'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* MODAL: MERGE TABLES (M12-021) */}
      <ModalPortal isOpen={mergeModalOpen} onClose={() => setMergeModalOpen(false)}>
        <div
          className="modal-content"
          style={{ maxWidth: '520px', width: '100%' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
              🔗 Gabung Meja (Merge Tables)
            </h3>
            <button
              type="button"
              className="modal-close"
              onClick={() => setMergeModalOpen(false)}
            >
              ✕
            </button>
          </div>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label className="form-label">Meja Tujuan Utama (Menampung Tagihan) *</label>
              <select
                className="form-input"
                value={mergeTargetTableId}
                onChange={(e) => {
                  setMergeTargetTableId(e.target.value);
                  setMergeSourceTableIds((prev) => prev.filter((id) => id !== e.target.value));
                }}
              >
                <option value="">-- Pilih Meja Tujuan --</option>
                {tables
                  .filter((t) => t.status === 'OCCUPIED' || t.currentOrderId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} {t.name ? `(${t.name})` : ''} - {t.section?.name || 'Area'} - Rp{' '}
                      {(t.currentOrder?.grandTotal || 0).toLocaleString('id-ID')}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="form-label">Pilih Meja-Meja yang Ingin Digabungkan ke Meja Ini *</label>
              <div
                style={{
                  maxHeight: '180px',
                  overflowY: 'auto',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                {tables
                  .filter(
                    (t) =>
                      t.id !== mergeTargetTableId &&
                      (t.status === 'OCCUPIED' || t.currentOrderId),
                  )
                  .map((st) => {
                    const isChecked = mergeSourceTableIds.includes(st.id);
                    return (
                      <label
                        key={st.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 10px',
                          borderRadius: '6px',
                          background: isChecked ? 'rgba(37, 141, 203, 0.12)' : 'var(--bg-surface)',
                          cursor: 'pointer',
                          fontSize: '13px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setMergeSourceTableIds([...mergeSourceTableIds, st.id]);
                              } else {
                                setMergeSourceTableIds(
                                  mergeSourceTableIds.filter((id) => id !== st.id),
                                );
                              }
                            }}
                          />
                          <span style={{ fontWeight: 700 }}>{st.code}</span>
                          <span style={{ color: 'var(--text-secondary)' }}>
                            ({st.section?.name || '-'})
                          </span>
                        </div>
                        <span style={{ fontWeight: 800, color: '#dc2626' }}>
                          Rp {(st.currentOrder?.grandTotal || 0).toLocaleString('id-ID')}
                        </span>
                      </label>
                    );
                  })}
                {tables.filter(
                  (t) =>
                    t.id !== mergeTargetTableId &&
                    (t.status === 'OCCUPIED' || t.currentOrderId),
                ).length === 0 && (
                  <div style={{ padding: '12px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '12px' }}>
                    Tidak ada meja terisi lainnya untuk digabungkan.
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="form-label">Alasan Penggabungan (Opsional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="Contoh: Tamu satu rombongan ingin bayar bersama"
                value={mergeReason}
                onChange={(e) => setMergeReason(e.target.value)}
              />
            </div>
          </div>
          <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setMergeModalOpen(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={mergeLoading || !mergeTargetTableId || mergeSourceTableIds.length === 0}
              onClick={handleMergeTables}
            >
              {mergeLoading ? 'Menggabungkan...' : `Gabungkan (${mergeSourceTableIds.length} Meja)`}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* MODAL: SPLIT BILL (M12-022) */}
      <ModalPortal isOpen={splitModalOpen} onClose={() => setSplitModalOpen(false)}>
        <div
          className="modal-content"
          style={{ maxWidth: '640px', width: '100%' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <div>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
                ✂️ Pisah Bon (Split Bill) — Meja {splitSourceTable?.code || ''}
              </h3>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Faktur #{splitSourceTable?.currentOrder?.orderNumber || '-'} • Total: Rp{' '}
                {(splitSourceTable?.currentOrder?.grandTotal || 0).toLocaleString('id-ID')}
              </div>
            </div>
            <button
              type="button"
              className="modal-close"
              onClick={() => setSplitModalOpen(false)}
            >
              ✕
            </button>
          </div>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Split Mode Selector Tabs */}
            <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
              <button
                type="button"
                className={`btn ${splitMode === 'BY_ITEM' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                onClick={() => setSplitMode('BY_ITEM')}
              >
                🥗 Pisah per Item Menu
              </button>
              <button
                type="button"
                className={`btn ${splitMode === 'EVENLY' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                onClick={() => setSplitMode('EVENLY')}
              >
                ➗ Bagi Rata Nominal
              </button>
            </div>

            {splitMode === 'EVENLY' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label className="form-label">Bagi Rata untuk Berapa Orang (Pax)? *</label>
                  <input
                    type="number"
                    min={2}
                    max={50}
                    className="form-input"
                    value={splitCount}
                    onChange={(e) => setSplitCount(Math.max(2, Number(e.target.value) || 2))}
                  />
                </div>

                <div
                  style={{
                    padding: '14px',
                    borderRadius: '8px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                    SIMULASI NILAI PER ORANG:
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                    Rp{' '}
                    {Math.round(
                      (splitSourceTable?.currentOrder?.grandTotal || 0) / Math.max(2, splitCount),
                    ).toLocaleString('id-ID')}{' '}
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                      / orang ({splitCount} pax)
                    </span>
                  </div>
                </div>

                {splitEvenlyResult && (
                  <div style={{ marginTop: '8px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '6px' }}>
                      Pecahan Pembayaran Kasir:
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {splitEvenlyResult.map((part) => (
                        <div
                          key={part.partNumber}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            borderRadius: '6px',
                            background: 'rgba(16, 185, 129, 0.08)',
                            border: '1px solid rgba(16, 185, 129, 0.25)',
                            fontSize: '13px',
                          }}
                        >
                          <span>
                            Bagian #{part.partNumber} dari {part.totalParts} ({part.customerName || `Tamu ${part.partNumber}`})
                          </span>
                          <span style={{ fontWeight: 800, color: '#059669' }}>
                            Rp {part.amount.toLocaleString('id-ID')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Pilih kuantitas menu yang ingin dipisahkan ke faktur baru:
                </div>

                {loadingSplitLines ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Memuat rincian pesanan...
                  </div>
                ) : splitItems.length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Tidak ada item pada pesanan ini atau pesanan belum disimpan.
                  </div>
                ) : (
                  <div
                    style={{
                      maxHeight: '220px',
                      overflowY: 'auto',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '8px',
                    }}
                  >
                    <table className="table" style={{ width: '100%', fontSize: '12px' }}>
                      <thead>
                        <tr>
                          <th>Menu Pesanan</th>
                          <th style={{ textAlign: 'center' }}>Qty Awal</th>
                          <th style={{ textAlign: 'center', width: '110px' }}>Pisahkan</th>
                          <th style={{ textAlign: 'right' }}>Harga</th>
                        </tr>
                      </thead>
                      <tbody>
                        {splitItems.map((item, idx) => (
                          <tr key={item.lineId}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{item.productName}</div>
                              {item.sku && (
                                <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                                  {item.sku}
                                </div>
                              )}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {item.originalQty} {item.uomName}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <input
                                type="number"
                                min={0}
                                max={item.originalQty}
                                className="form-input"
                                style={{ width: '80px', padding: '4px 6px', textAlign: 'center', margin: '0 auto' }}
                                value={item.splitQty}
                                onChange={(e) => {
                                  const val = Math.min(
                                    item.originalQty,
                                    Math.max(0, Number(e.target.value) || 0),
                                  );
                                  const updated = [...splitItems];
                                  updated[idx] = { ...item, splitQty: val };
                                  setSplitItems(updated);
                                }}
                              />
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>
                              Rp {item.unitPrice.toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label className="form-label">Pindahkan ke Meja Baru? (Opsional)</label>
                    <select
                      className="form-input"
                      value={splitTargetTableId}
                      onChange={(e) => setSplitTargetTableId(e.target.value)}
                    >
                      <option value="">-- Tetap di Meja Sama (Sub-Tagihan) --</option>
                      {tables
                        .filter(
                          (t) =>
                            t.id !== splitSourceTable?.id &&
                            (t.status === 'AVAILABLE' || t.status === 'CLEANING'),
                        )
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.code} {t.name ? `(${t.name})` : ''} ({t.section?.name || 'Area'})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Nama Tamu / Catatan Bon Baru</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Contoh: Tamu B / Bayar Sendiri"
                      value={splitGuestNote}
                      onChange={(e) => setSplitGuestNote(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setSplitModalOpen(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                splitLoading ||
                (splitMode === 'BY_ITEM' && splitItems.filter((i) => i.splitQty > 0).length === 0)
              }
              onClick={handleSplitBill}
            >
              {splitLoading
                ? 'Memproses...'
                : splitMode === 'EVENLY'
                ? 'Hitung Pembagian Rata'
                : 'Terbitkan Tagihan Baru'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* CONFIRM DELETE MODAL */}
      <ConfirmationModal
        isOpen={confirmDelete.open}
        title={
          confirmDelete.type === 'SECTION'
            ? `Hapus Area "${confirmDelete.label}"?`
            : `Hapus Meja "${confirmDelete.label}"?`
        }
        message={
          confirmDelete.type === 'SECTION'
            ? 'Area ini akan dihapus permanen. Pastikan tidak ada meja yang masih terdaftar di area ini.'
            : 'Meja akan dihapus permanen (atau dinonaktifkan apabila sudah memiliki histori transaksi).'
        }
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete({ open: false, type: 'TABLE', id: '', label: '' })}
      />
    </div>
  );
}
