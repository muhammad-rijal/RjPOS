'use client';

import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';
import { Pagination } from '@/components/common/Pagination';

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
    waiter?: { displayName: string };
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
  const { locale } = useI18n();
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

  // Drag & Resize state on Floor Plan canvas
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [draggingTableId, setDraggingTableId] = useState<string | null>(null);
  const dragOffsetRef = useRef<{ offsetX: number; offsetY: number }>({ offsetX: 0, offsetY: 0 });
  const [resizingTableId, setResizingTableId] = useState<string | null>(null);
  const resizeStartRef = useRef<{ startX: number; startY: number; initialWidth: number; initialHeight: number }>({
    startX: 0,
    startY: 0,
    initialWidth: 96,
    initialHeight: 96,
  });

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
    capacity: number | '';
    shape: TableShape;
    posX: number | '';
    posY: number | '';
    width: number | '';
    height: number | '';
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
  // DRAG & DROP & RESIZE HANDLERS ON FLOOR PLAN CANVAS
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

  const handleResizePointerDown = (e: React.MouseEvent, table: RestaurantTable) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedTable(table);

    if (!canManage) return;
    if (!isLayoutEditMode) {
      setIsLayoutEditMode(true);
    }

    const currentPos = dirtyPositions[table.id] || table;
    resizeStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialWidth: currentPos.width || 96,
      initialHeight: currentPos.height || 96,
    };
    setResizingTableId(table.id);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent | MouseEvent) => {
    // 1. Resize table
    if (resizingTableId) {
      const table = tables.find((t) => t.id === resizingTableId);
      if (!table) return;

      const current = dirtyPositions[table.id] || {
        posX: table.posX,
        posY: table.posY,
        width: table.width,
        height: table.height,
        shape: table.shape,
      };

      const deltaX = e.clientX - resizeStartRef.current.startX;
      const deltaY = e.clientY - resizeStartRef.current.startY;

      let newWidth = Math.max(50, Math.min(600, Math.round((resizeStartRef.current.initialWidth + deltaX) / 10) * 10));
      let newHeight = Math.max(50, Math.min(600, Math.round((resizeStartRef.current.initialHeight + deltaY) / 10) * 10));

      if (current.shape === 'ROUND' || current.shape === 'SQUARE') {
        const uniform = Math.max(newWidth, newHeight);
        newWidth = uniform;
        newHeight = uniform;
      }

      setDirtyPositions((prev) => ({
        ...prev,
        [table.id]: {
          ...current,
          width: newWidth,
          height: newHeight,
        },
      }));
      return;
    }

    // 2. Drag table position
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
    if (resizingTableId) {
      setResizingTableId(null);
    }
  };

  // Window listeners so fast dragging or resizing does not detach outside canvas
  useEffect(() => {
    if (!draggingTableId && !resizingTableId) return;

    const onWindowMove = (e: MouseEvent) => {
      handleCanvasMouseMove(e);
    };
    const onWindowUp = () => {
      handleCanvasMouseUp();
    };

    window.addEventListener('mousemove', onWindowMove);
    window.addEventListener('mouseup', onWindowUp);
    return () => {
      window.removeEventListener('mousemove', onWindowMove);
      window.removeEventListener('mouseup', onWindowUp);
    };
  }, [draggingTableId, resizingTableId, dirtyPositions]);

  const updateTableDimensions = (tableId: string, width: number, height: number) => {
    const table = tables.find((t) => t.id === tableId);
    if (!table) return;

    const current = dirtyPositions[tableId] || {
      posX: table.posX,
      posY: table.posY,
      width: table.width,
      height: table.height,
      shape: table.shape,
    };

    let newW = Math.max(40, Math.min(600, Math.round(width)));
    let newH = Math.max(40, Math.min(600, Math.round(height)));

    if (current.shape === 'ROUND' || current.shape === 'SQUARE') {
      const uniform = Math.max(newW, newH);
      newW = uniform;
      newH = uniform;
    }

    setDirtyPositions((prev) => ({
      ...prev,
      [tableId]: {
        ...current,
        width: newW,
        height: newH,
      },
    }));

    if (!isLayoutEditMode) {
      setIsLayoutEditMode(true);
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

    const payload = {
      ...tableForm,
      capacity: Math.max(1, Number(tableForm.capacity) || 4),
      posX: Math.max(0, Number(tableForm.posX) || 0),
      posY: Math.max(0, Number(tableForm.posY) || 0),
      width: Math.max(40, Number(tableForm.width) || 96),
      height: Math.max(40, Number(tableForm.height) || 96),
    };

    setSavingTable(true);
    try {
      if (editingTable) {
        await api.put(`/restaurant/tables/${editingTable.id}`, payload);
        showToast(`Meja ${payload.code} berhasil diperbarui`, 'success');
        setDirtyPositions((prev) => {
          const next = { ...prev };
          delete next[editingTable.id];
          return next;
        });
      } else {
        await api.post('/restaurant/tables', {
          outletId: selectedOutletId,
          ...payload,
        });
        showToast(`Meja ${payload.code} berhasil ditambahkan`, 'success');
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
            <h1 style={{ fontSize: '22px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              {locale === 'id'
                ? '🪑 Manajemen Meja & Denah Visual (Floor Plan)'
                : '🪑 Table Management & Visual Floor Plan'}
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
                  ? (locale === 'id' ? '🍽️ Outlet Mode Restoran' : '🍽️ Restaurant Mode Outlet')
                  : (locale === 'id' ? '🏪 Outlet Mode Retail' : '🏪 Retail Mode Outlet')}
              </span>
            )}
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id'
              ? 'Atur pembagian area/lantai, kapasitas kursi (pax), bentuk meja, dan tata letak koordinat X/Y secara drag-and-drop.'
              : 'Configure areas/sections, seating capacity (pax), table shapes, and drag-and-drop visual floor plans.'}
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
              {locale === 'id' ? '⚡ Buat Template Denah Standar' : '⚡ Create Starter Floor Plan'}
            </button>
          )}

          {canManage && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => router.push('/restaurant/reservations')}
                title={locale === 'id' ? 'Buka Buku Reservasi Meja' : 'Open Table Reservations'}
              >
                {locale === 'id' ? '📅 Buku Reservasi' : '📅 Reservations'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={openCreateSectionModal}
              >
                {locale === 'id' ? '+ Tambah Area / Lantai' : '+ Add Area / Floor'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={openCreateTableModal}
              >
                {locale === 'id' ? '+ Tambah Meja' : '+ Add Table'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '12px',
        }}
      >
        <div
          className="card"
          style={{
            padding: '16px 18px',
            borderRadius: '14px',
            border: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)',
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
              {locale === 'id' ? 'TOTAL MEJA & KURSI' : 'TOTAL TABLES & SEATS'}
            </span>
            <span style={{ fontSize: '18px' }}>🏢</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, marginTop: '6px', color: 'var(--text-main)' }}>
            {kpi.totalTables}{' '}
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>
              {locale === 'id' ? 'Meja' : 'Tables'} ({kpi.totalSeats} Pax)
            </span>
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '16px 18px',
            borderRadius: '14px',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            background: 'linear-gradient(180deg, rgba(16, 185, 129, 0.05) 0%, var(--bg-surface) 100%)',
            boxShadow: '0 2px 10px rgba(16, 185, 129, 0.06)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#10b981', letterSpacing: '0.04em' }}>
              {locale === 'id' ? 'TERSEDIA' : 'AVAILABLE'}
            </span>
            <span style={{ fontSize: '18px' }}>🟢</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, marginTop: '6px', color: '#10b981' }}>
            {kpi.available}{' '}
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              ({kpi.totalTables > 0 ? Math.round((kpi.available / kpi.totalTables) * 100) : 0}%)
            </span>
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '16px 18px',
            borderRadius: '14px',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            background: 'linear-gradient(180deg, rgba(239, 68, 68, 0.05) 0%, var(--bg-surface) 100%)',
            boxShadow: '0 2px 10px rgba(239, 68, 68, 0.06)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#ef4444', letterSpacing: '0.04em' }}>
              {locale === 'id' ? 'TERISI / MAKAN' : 'OCCUPIED'}
            </span>
            <span style={{ fontSize: '18px' }}>🍽️</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, marginTop: '6px', color: '#ef4444' }}>
            {kpi.occupied}{' '}
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              ({kpi.totalTables > 0 ? Math.round((kpi.occupied / kpi.totalTables) * 100) : 0}%)
            </span>
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '16px 18px',
            borderRadius: '14px',
            border: '1px solid rgba(245, 158, 11, 0.25)',
            background: 'linear-gradient(180deg, rgba(245, 158, 11, 0.05) 0%, var(--bg-surface) 100%)',
            boxShadow: '0 2px 10px rgba(245, 158, 11, 0.06)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#f59e0b', letterSpacing: '0.04em' }}>
              {locale === 'id' ? 'RESERVASI' : 'RESERVED'}
            </span>
            <span style={{ fontSize: '18px' }}>📅</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, marginTop: '6px', color: '#f59e0b' }}>
            {kpi.reserved}
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '16px 18px',
            borderRadius: '14px',
            border: '1px solid rgba(59, 130, 246, 0.25)',
            background: 'linear-gradient(180deg, rgba(59, 130, 246, 0.05) 0%, var(--bg-surface) 100%)',
            boxShadow: '0 2px 10px rgba(59, 130, 246, 0.06)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#3b82f6', letterSpacing: '0.04em' }}>
              {locale === 'id' ? 'DIBERSIHKAN / BLOKIR' : 'CLEANING / BLOCKED'}
            </span>
            <span style={{ fontSize: '18px' }}>🧹</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, marginTop: '6px', color: '#3b82f6' }}>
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
                    color: isSelected ? 'var(--brand-ocean)' : 'var(--text-main)',
                    cursor: 'pointer',
                  }}
                >
                  📍 {sec.name} ({secCount})
                </button>
                {canManage && (
                  <button
                    type="button"
                    title={locale === 'id' ? 'Edit Area' : 'Edit Area'}
                    onClick={() => openEditSectionModal(sec)}
                    style={{
                      border: 'none',
                      borderLeft: '1px solid var(--border-subtle)',
                      background: 'transparent',
                      padding: '7px 8px',
                      cursor: 'pointer',
                      fontSize: '12px',
                      color: 'var(--text-muted)',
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
                color: selectedSectionId === 'ALL' ? 'var(--brand-ocean)' : 'var(--text-main)',
              }}
            >
              {locale === 'id' ? 'Semua Area' : 'All Areas'} ({tables.length})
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
            <option value="ALL">{locale === 'id' ? 'Semua Status' : 'All Statuses'}</option>
            <option value="AVAILABLE">🟢 {locale === 'id' ? 'Tersedia' : 'Available'}</option>
            <option value="OCCUPIED">🍽️ {locale === 'id' ? 'Terisi' : 'Occupied'}</option>
            <option value="RESERVED">📅 {locale === 'id' ? 'Reservasi' : 'Reserved'}</option>
            <option value="CLEANING">🧹 {locale === 'id' ? 'Dibersihkan' : 'Cleaning'}</option>
            <option value="BLOCKED">⛔ {locale === 'id' ? 'Ditutup' : 'Blocked'}</option>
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
                color: viewMode === 'FLOOR_PLAN' ? '#fff' : 'var(--text-main)',
              }}
            >
              🗺️ {locale === 'id' ? 'Denah Visual' : 'Visual Plan'}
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
                color: viewMode === 'LIST' ? '#fff' : 'var(--text-main)',
              }}
            >
              📋 {locale === 'id' ? 'Daftar Tabel' : 'Table List'}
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
                  ✋ {locale === 'id' ? 'Atur Posisi (Drag & Drop)' : 'Arrange Layout (Drag & Drop)'}
                </button>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleAutoArrangeGrid}
                    title={locale === 'id' ? 'Susun meja ke dalam barisan rapi' : 'Arrange tables into a neat grid'}
                  >
                    📐 {locale === 'id' ? 'Susun Rapi Otomatis' : 'Auto Arrange Grid'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setDirtyPositions({});
                      setIsLayoutEditMode(false);
                    }}
                  >
                    {locale === 'id' ? 'Batal' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={savingLayout}
                    onClick={handleSaveLayoutBatch}
                  >
                    {savingLayout
                      ? (locale === 'id' ? 'Menyimpan...' : 'Saving...')
                      : (locale === 'id' ? '💾 Simpan Denah' : '💾 Save Floor Plan')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* MAIN CONTENT: FLOOR PLAN OR LIST */}
      {loading ? (
        <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
          {locale === 'id' ? 'Memuat denah meja restoran...' : 'Loading restaurant floor plan...'}
        </div>
      ) : sections.length === 0 ? (
        <div className="card" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <div style={{ fontSize: '42px', marginBottom: '12px' }}>🪑</div>
          <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800, color: 'var(--text-main)' }}>
            {locale === 'id'
              ? 'Belum Ada Area & Denah Meja di Cabang Ini'
              : 'No Areas or Table Layouts Yet for this Outlet'}
          </h3>
          <p style={{ margin: '0 auto 20px', maxWidth: '520px', fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id'
              ? 'Mulai dengan membuat area makan (seperti Lantai 1 Indoor, Teras Outdoor, atau VIP Room) atau gunakan tombol template standar di bawah untuk langsung membuat contoh denah lengkap.'
              : 'Start by creating dining areas (e.g. 1st Floor Indoor, Outdoor Terrace, VIP Room) or click starter template to quickly generate layout sample.'}
          </p>
          {canManage && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={handleSeedStarter}>
                {locale === 'id'
                  ? '⚡ Buat Template Denah Standar (3 Area + 11 Meja)'
                  : '⚡ Create Starter Layout (3 Areas + 11 Tables)'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={openCreateSectionModal}>
                {locale === 'id' ? '+ Buat Area Manual' : '+ Add Area Manually'}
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
                  {locale === 'id'
                    ? '✋ MODE EDITOR TATA LETAK AKTIF: Geser meja untuk posisi, atau tarik handle sudut ⤡ untuk ubah ukuran (otomatis snap ke grid 10px).'
                    : '✋ LAYOUT EDITOR ACTIVE: Drag tables to reposition, or pull corner handle ⤡ to resize (auto-snaps to 10px grid).'}
                </span>
                <span>
                  {Object.keys(dirtyPositions).length}{' '}
                  {locale === 'id' ? 'meja diubah' : 'tables modified'}
                </span>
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
                    color: 'var(--text-muted)',
                  }}
                >
                  {locale === 'id'
                    ? 'Tidak ada meja pada filter/area ini. Klik + Tambah Meja untuk menambahkan.'
                    : 'No tables found in this section/filter. Click + Add Table to create one.'}
                </div>
              ) : (
                filteredTables.map((table) => {
                  const pos = dirtyPositions[table.id] || table;
                  const meta = STATUS_META[table.status] || STATUS_META.AVAILABLE;
                  const isSelected = selectedTable?.id === table.id;
                  const isRound = pos.shape === 'ROUND';
                  const isResizing = resizingTableId === table.id;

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
                          ? '0 0 0 4px rgba(37, 141, 203, 0.35)'
                          : table.status === 'AVAILABLE'
                          ? '0 4px 14px rgba(16, 185, 129, 0.18)'
                          : table.status === 'OCCUPIED'
                          ? '0 4px 14px rgba(239, 68, 68, 0.22)'
                          : table.status === 'RESERVED'
                          ? '0 4px 14px rgba(245, 158, 11, 0.18)'
                          : '0 4px 12px rgba(0,0,0,0.06)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        alignItems: 'center',
                        padding: '6px',
                        cursor: isLayoutEditMode ? 'grab' : 'pointer',
                        transition: (draggingTableId === table.id || isResizing) ? 'none' : 'box-shadow 0.2s ease, transform 0.2s ease',
                        opacity: table.isActive ? 1 : 0.45,
                        zIndex: isSelected || draggingTableId === table.id || isResizing ? 25 : 5,
                      }}
                    >
                      {/* Live Resize Badge */}
                      {isResizing && (
                        <div
                          style={{
                            position: 'absolute',
                            top: '-28px',
                            background: 'rgba(15, 23, 42, 0.92)',
                            color: '#ffffff',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 800,
                            whiteSpace: 'nowrap',
                            zIndex: 50,
                            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                            pointerEvents: 'none',
                            border: '1px solid rgba(255,255,255,0.2)',
                          }}
                        >
                          📏 {pos.width} × {pos.height} px
                        </div>
                      )}

                      <div
                        style={{
                          fontSize: '13px',
                          fontWeight: 800,
                          color: 'var(--text-main)',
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
                          padding: '2px 8px',
                          borderRadius: '999px',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                          color: meta.text,
                        }}
                      >
                        {meta.icon} {locale === 'id' ? meta.label : (table.status === 'AVAILABLE' ? 'Available' : table.status === 'OCCUPIED' ? 'Occupied' : table.status === 'RESERVED' ? 'Reserved' : table.status === 'CLEANING' ? 'Cleaning' : 'Blocked')}
                      </div>

                      {/* Direct Canvas Resize Handle */}
                      {canManage && (isSelected || isLayoutEditMode) && (
                        <div
                          onMouseDown={(e) => handleResizePointerDown(e, table)}
                          title={locale === 'id' ? 'Tarik sudut ini untuk mengubah ukuran meja (Snap 10px)' : 'Drag corner to resize table (10px snap)'}
                          style={{
                            position: 'absolute',
                            right: '-7px',
                            bottom: '-7px',
                            width: '22px',
                            height: '22px',
                            borderRadius: isRound ? '50%' : '6px',
                            backgroundColor: 'var(--brand-ocean, #258dcb)',
                            color: '#ffffff',
                            border: '2px solid #ffffff',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
                            cursor: 'nwse-resize',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '12px',
                            lineHeight: 1,
                            fontWeight: 900,
                            zIndex: 35,
                            userSelect: 'none',
                            transition: 'transform 0.15s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.25)')}
                          onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                        >
                          ⤡
                        </div>
                      )}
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
                    {locale === 'id' ? STATUS_META[selectedTable.status].label : (selectedTable.status === 'AVAILABLE' ? 'Available' : selectedTable.status === 'OCCUPIED' ? 'Occupied' : selectedTable.status === 'RESERVED' ? 'Reserved' : selectedTable.status === 'CLEANING' ? 'Cleaning' : 'Blocked')}
                  </span>
                  <h3 style={{ margin: '8px 0 2px', fontSize: '18px', fontWeight: 800, color: 'var(--text-main)' }}>
                    {selectedTable.code} {selectedTable.name ? `— ${selectedTable.name}` : ''}
                  </h3>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    📍 {locale === 'id' ? 'Area:' : 'Area:'} <strong>{selectedTable.section?.name || '-'}</strong> • 👥 {locale === 'id' ? 'Kapasitas:' : 'Capacity:'}{' '}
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
                    color: 'var(--text-muted)',
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Occupied Table Quick Actions */}
              {selectedTable.status === 'OCCUPIED' && (
                <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ width: '100%', fontWeight: 800, padding: '10px 14px' }}
                    onClick={() => router.push('/pos')}
                  >
                    🍽️ {locale === 'id' ? 'Buka Meja di Kasir POS' : 'Open Table in POS Terminal'}
                  </button>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ fontWeight: 700 }}
                      onClick={() => handleQuickStatusChange(selectedTable, 'CLEANING')}
                    >
                      🧹 {locale === 'id' ? 'Set Dibersihkan' : 'Set Cleaning'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ fontWeight: 700 }}
                      onClick={() => handleQuickStatusChange(selectedTable, 'AVAILABLE')}
                    >
                      🟢 {locale === 'id' ? 'Set Tersedia' : 'Set Available'}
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
                    style={{ width: '100%', background: '#10b981', borderColor: '#10b981', fontWeight: 800, padding: '10px 14px' }}
                    onClick={() => handleQuickStatusChange(selectedTable, 'AVAILABLE')}
                  >
                    {locale === 'id' ? '🧹 Selesai Bersih (Ubah ke Tersedia)' : '🧹 Mark Cleaned (Set to Available)'}
                  </button>
                </div>
              )}

              {/* Reserved Table Quick Actions */}
              {selectedTable.status === 'RESERVED' && (
                <div style={{ marginTop: '14px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: '100%', borderColor: '#f59e0b', color: '#d97706', fontWeight: 800, padding: '10px 14px' }}
                    onClick={() => router.push('/restaurant/reservations')}
                  >
                    {locale === 'id' ? '📅 Buka Buku Reservasi / Check-in Tamu' : '📅 Open Reservations / Check-in Guest'}
                  </button>
                </div>
              )}

              {/* Available Table Booking Shortcut */}
              {selectedTable.status === 'AVAILABLE' && (
                <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ width: '100%', fontWeight: 800, padding: '10px 14px' }}
                    onClick={() => router.push('/pos')}
                  >
                    🛒 {locale === 'id' ? 'Buka Kasir / Pesan Meja Ini' : 'Open POS / Order for Table'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%', fontWeight: 700 }}
                    onClick={() => router.push('/restaurant/reservations')}
                  >
                    {locale === 'id' ? '📅 Booking Reservasi Tamu' : '📅 Book Reservation'}
                  </button>
                </div>
              )}

              {/* Quick Status Buttons */}
              <div style={{ marginTop: '16px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '8px' }}>
                  {locale === 'id' ? 'UBAH STATUS CEPAT' : 'QUICK STATUS UPDATE'}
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
                          color: active ? m.text : 'var(--text-main)',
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
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'KOORDINAT & DIMENSI MEJA' : 'COORDINATES & DIMENSIONS'}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Posisi:' : 'Position:'} X={(dirtyPositions[selectedTable.id] || selectedTable).posX}px, Y={' '}
                    {(dirtyPositions[selectedTable.id] || selectedTable).posY}px • {locale === 'id' ? 'Ukuran:' : 'Size:'}{' '}
                    <strong style={{ color: 'var(--brand-ocean)' }}>
                      {(dirtyPositions[selectedTable.id] || selectedTable).width}×
                      {(dirtyPositions[selectedTable.id] || selectedTable).height}px
                    </strong>{' '}
                    ({(dirtyPositions[selectedTable.id] || selectedTable).shape})
                  </div>

                  {/* Preset Buttons & Direct Resize Controls */}
                  <div
                    style={{
                      background: 'var(--bg-canvas)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '8px',
                      padding: '10px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ fontSize: '10.5px', fontWeight: 800, color: 'var(--text-muted)' }}>
                      {locale === 'id' ? 'PRESET UKURAN CEPAT:' : 'QUICK SIZE PRESETS:'}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '10px', padding: '3px 4px', fontWeight: 700 }}
                        onClick={() => updateTableDimensions(selectedTable.id, 80, 80)}
                        title="Compact 80x80"
                      >
                        80×80
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '10px', padding: '3px 4px', fontWeight: 700 }}
                        onClick={() => updateTableDimensions(selectedTable.id, 96, 96)}
                        title="Standard 96x96"
                      >
                        96×96
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '10px', padding: '3px 4px', fontWeight: 700 }}
                        onClick={() => updateTableDimensions(selectedTable.id, 140, 96)}
                        title="Rectangle 140x96"
                      >
                        140×96
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '10px', padding: '3px 4px', fontWeight: 700 }}
                        onClick={() => updateTableDimensions(selectedTable.id, 180, 100)}
                        title="Large 180x100"
                      >
                        180×100
                      </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '2px' }}>
                      <div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '3px', fontWeight: 600 }}>
                          {locale === 'id' ? 'Lebar (Width):' : 'Width:'}
                        </div>
                        <div style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 6px', fontWeight: 900, minWidth: '24px' }}
                            onClick={() => {
                              const curW = (dirtyPositions[selectedTable.id] || selectedTable).width;
                              const curH = (dirtyPositions[selectedTable.id] || selectedTable).height;
                              updateTableDimensions(selectedTable.id, curW - 10, curH);
                            }}
                          >
                            -
                          </button>
                          <input
                            type="number"
                            className="form-input"
                            style={{ height: '26px', fontSize: '11px', textAlign: 'center', padding: '2px 4px' }}
                            value={(dirtyPositions[selectedTable.id] || selectedTable).width}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 40;
                              const curH = (dirtyPositions[selectedTable.id] || selectedTable).height;
                              updateTableDimensions(selectedTable.id, val, curH);
                            }}
                            onFocus={(e) => e.target.select()}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 6px', fontWeight: 900, minWidth: '24px' }}
                            onClick={() => {
                              const curW = (dirtyPositions[selectedTable.id] || selectedTable).width;
                              const curH = (dirtyPositions[selectedTable.id] || selectedTable).height;
                              updateTableDimensions(selectedTable.id, curW + 10, curH);
                            }}
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '3px', fontWeight: 600 }}>
                          {locale === 'id' ? 'Tinggi (Height):' : 'Height:'}
                        </div>
                        <div style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 6px', fontWeight: 900, minWidth: '24px' }}
                            onClick={() => {
                              const curW = (dirtyPositions[selectedTable.id] || selectedTable).width;
                              const curH = (dirtyPositions[selectedTable.id] || selectedTable).height;
                              updateTableDimensions(selectedTable.id, curW, curH - 10);
                            }}
                          >
                            -
                          </button>
                          <input
                            type="number"
                            className="form-input"
                            style={{ height: '26px', fontSize: '11px', textAlign: 'center', padding: '2px 4px' }}
                            value={(dirtyPositions[selectedTable.id] || selectedTable).height}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 40;
                              const curW = (dirtyPositions[selectedTable.id] || selectedTable).width;
                              updateTableDimensions(selectedTable.id, curW, val);
                            }}
                            onFocus={(e) => e.target.select()}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 6px', fontWeight: 900, minWidth: '24px' }}
                            onClick={() => {
                              const curW = (dirtyPositions[selectedTable.id] || selectedTable).width;
                              const curH = (dirtyPositions[selectedTable.id] || selectedTable).height;
                              updateTableDimensions(selectedTable.id, curW, curH + 10);
                            }}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontStyle: 'italic', marginTop: '2px' }}>
                      💡 {locale === 'id' ? 'Atau tarik sudut handle ⤡ langsung pada denah meja.' : 'Or drag the ⤡ corner handle directly on the floor plan.'}
                    </div>

                    {isLayoutEditMode && Object.keys(dirtyPositions).length > 0 && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ marginTop: '4px', width: '100%', fontWeight: 700 }}
                        disabled={savingLayout}
                        onClick={handleSaveLayoutBatch}
                      >
                        {savingLayout
                          ? (locale === 'id' ? 'Menyimpan...' : 'Saving...')
                          : (locale === 'id' ? '💾 Simpan Ukuran & Denah' : '💾 Save Dimensions & Plan')}
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1 }}
                      onClick={() => openEditTableModal(selectedTable)}
                    >
                      {locale === 'id' ? '✏️ Edit Detail Meja' : '✏️ Edit Table'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ color: '#dc2626' }}
                      title={locale === 'id' ? 'Hapus Meja' : 'Delete Table'}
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
              placeholder={locale === 'id' ? 'Cari kode meja, nama meja, atau area...' : 'Search table code, name, or area...'}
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
                  <th>{locale === 'id' ? 'Kode Meja' : 'Table Code'}</th>
                  <th>{locale === 'id' ? 'Nama / Keterangan' : 'Name / Label'}</th>
                  <th>{locale === 'id' ? 'Area / Lantai' : 'Area / Floor'}</th>
                  <th>{locale === 'id' ? 'Kapasitas' : 'Capacity'}</th>
                  <th>{locale === 'id' ? 'Bentuk & Koordinat' : 'Shape & Coords'}</th>
                  <th>{locale === 'id' ? 'Status Saat Ini' : 'Current Status'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedTables.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? 'Tidak ada data meja ditemukan.' : 'No table data found.'}
                    </td>
                  </tr>
                ) : (
                  paginatedTables.map((t) => {
                    const meta = STATUS_META[t.status] || STATUS_META.AVAILABLE;
                    const actionItems = [
                      ...(t.status !== 'AVAILABLE' && t.status !== 'OCCUPIED'
                        ? [
                            {
                              label: locale === 'id' ? '🟢 Set Tersedia' : '🟢 Set Available',
                              onClick: () => handleQuickStatusChange(t, 'AVAILABLE'),
                            },
                          ]
                        : []),
                      ...(t.status === 'AVAILABLE'
                        ? [
                            {
                              label: locale === 'id' ? '📅 Booking Reservasi' : '📅 Book Reservation',
                              onClick: () => router.push('/restaurant/reservations'),
                            },
                          ]
                        : []),
                      ...(canManage
                        ? [
                            {
                              label: locale === 'id' ? '✏️ Edit Meja' : '✏️ Edit Table',
                              onClick: () => openEditTableModal(t),
                            },
                            {
                              label: locale === 'id' ? '🗑️ Hapus Meja' : '🗑️ Delete Table',
                              onClick: () =>
                                setConfirmDelete({
                                  open: true,
                                  type: 'TABLE',
                                  id: t.id,
                                  label: t.code,
                                }),
                              variant: 'danger' as const,
                            },
                          ]
                        : []),
                    ];

                    return (
                      <tr key={t.id}>
                        <td style={{ fontWeight: 800 }}>{t.code}</td>
                        <td>{t.name || '-'}</td>
                        <td>{t.section?.name || '-'}</td>
                        <td style={{ fontWeight: 700 }}>👥 {t.capacity} Pax</td>
                        <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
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
                          <ActionMenu items={actionItems} />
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
          className="modal-card modal-card-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: 'var(--text-main)' }}>
              {editingSection
                ? (locale === 'id' ? '✏️ Edit Area / Lantai' : '✏️ Edit Area / Floor')
                : (locale === 'id' ? '📍 Tambah Area / Lantai Baru' : '📍 Add New Area / Floor')}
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
                <label className="form-label">{locale === 'id' ? 'Nama Area / Ruangan *' : 'Area / Room Name *'}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? 'Contoh: Lantai 1 - Indoor AC, Teras Outdoor, VIP Room' : 'e.g. 1st Floor Indoor, Outdoor Terrace, VIP Room'}
                  value={sectionForm.name}
                  onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="form-label">{locale === 'id' ? 'Urutan Tampil (Sort Order)' : 'Sort Order'}</label>
                <input
                  type="number"
                  className="form-input"
                  value={sectionForm.sortOrder}
                  onChange={(e) =>
                    setSectionForm({ ...sectionForm, sortOrder: Number(e.target.value) || 0 })
                  }
                  onFocus={(e) => e.target.select()}
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={sectionForm.isActive}
                  onChange={(e) => setSectionForm({ ...sectionForm, isActive: e.target.checked })}
                />
                {locale === 'id' ? 'Area Aktif Digunakan' : 'Area is Active'}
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
                  {locale === 'id' ? '🗑️ Hapus Area' : '🗑️ Delete Area'}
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
                  {locale === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingSection}>
                  {savingSection
                    ? (locale === 'id' ? 'Menyimpan...' : 'Saving...')
                    : (locale === 'id' ? 'Simpan Area' : 'Save Area')}
                </button>
              </div>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* MODAL: CREATE / EDIT TABLE */}
      <ModalPortal isOpen={tableModalOpen} onClose={() => setTableModalOpen(false)}>
        <div
          className="modal-card modal-card-md"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: 'var(--text-main)' }}>
              {editingTable
                ? `${locale === 'id' ? '✏️ Edit Meja' : '✏️ Edit Table'} ${editingTable.code}`
                : (locale === 'id' ? '🪑 Tambah Meja Restoran' : '🪑 Add Restaurant Table')}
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
                  <label className="form-label">{locale === 'id' ? 'Area / Lantai *' : 'Area / Floor *'}</label>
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
                  <label className="form-label">{locale === 'id' ? 'Kode Meja *' : 'Table Code *'}</label>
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
                  <label className="form-label">{locale === 'id' ? 'Nama / Label Meja' : 'Table Name / Label'}</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={locale === 'id' ? 'Meja Dekat Jendela 01' : 'Window Table 01'}
                    value={tableForm.name}
                    onChange={(e) => setTableForm({ ...tableForm, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Kapasitas Kursi (Pax) *' : 'Capacity (Pax) *'}</label>
                  <input
                    type="number"
                    min={1}
                    className="form-input"
                    value={tableForm.capacity}
                    onChange={(e) =>
                      setTableForm({ ...tableForm, capacity: e.target.value === '' ? '' : Number(e.target.value) })
                    }
                    onBlur={() => {
                      const num = Number(tableForm.capacity);
                      if (!num || num < 1) {
                        setTableForm((prev) => ({ ...prev, capacity: 4 }));
                      }
                    }}
                    onFocus={(e) => e.target.select()}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Bentuk Meja Visual' : 'Visual Table Shape'}</label>
                  <select
                    className="form-input"
                    value={tableForm.shape}
                    onChange={(e) => {
                      const shape = e.target.value as TableShape;
                      setTableForm((prev) => {
                        let w = prev.width;
                        let h = prev.height;
                        if ((w === 96 || w === '') && shape === 'RECTANGLE') w = 140;
                        else if (w === 140 && (shape === 'SQUARE' || shape === 'ROUND')) w = 96;
                        return { ...prev, shape, width: w, height: h };
                      });
                    }}
                  >
                    <option value="SQUARE">◻️ {locale === 'id' ? 'Persegi (Square)' : 'Square'}</option>
                    <option value="RECTANGLE">▭ {locale === 'id' ? 'Persegi Panjang (Long Table)' : 'Rectangle'}</option>
                    <option value="ROUND">⚪ {locale === 'id' ? 'Bundar (Round)' : 'Round'}</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Status Awal / Operasional' : 'Status'}</label>
                  <select
                    className="form-input"
                    value={tableForm.status}
                    onChange={(e) =>
                      setTableForm({ ...tableForm, status: e.target.value as TableStatus })
                    }
                  >
                    <option value="AVAILABLE">🟢 {locale === 'id' ? 'Tersedia (Available)' : 'Available'}</option>
                    <option value="RESERVED">📅 {locale === 'id' ? 'Reservasi (Reserved)' : 'Reserved'}</option>
                    <option value="CLEANING">🧹 {locale === 'id' ? 'Dibersihkan (Cleaning)' : 'Cleaning'}</option>
                    <option value="BLOCKED">⛔ {locale === 'id' ? 'Ditutup (Blocked)' : 'Blocked'}</option>
                    {editingTable?.status === 'OCCUPIED' && (
                      <option value="OCCUPIED">🍽️ {locale === 'id' ? 'Terisi (Occupied)' : 'Occupied'}</option>
                    )}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Posisi X (px)' : 'Position X'}</label>
                  <input
                    type="number"
                    className="form-input"
                    value={tableForm.posX}
                    onChange={(e) => setTableForm({ ...tableForm, posX: e.target.value === '' ? '' : Number(e.target.value) })}
                    onBlur={() => {
                      if (tableForm.posX === '' || isNaN(Number(tableForm.posX))) {
                        setTableForm((prev) => ({ ...prev, posX: 0 }));
                      }
                    }}
                    onFocus={(e) => e.target.select()}
                  />
                </div>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Posisi Y (px)' : 'Position Y'}</label>
                  <input
                    type="number"
                    className="form-input"
                    value={tableForm.posY}
                    onChange={(e) => setTableForm({ ...tableForm, posY: e.target.value === '' ? '' : Number(e.target.value) })}
                    onBlur={() => {
                      if (tableForm.posY === '' || isNaN(Number(tableForm.posY))) {
                        setTableForm((prev) => ({ ...prev, posY: 0 }));
                      }
                    }}
                    onFocus={(e) => e.target.select()}
                  />
                </div>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Lebar (px)' : 'Width (px)'}</label>
                  <input
                    type="number"
                    min={40}
                    max={600}
                    className="form-input"
                    value={tableForm.width}
                    onChange={(e) => setTableForm({ ...tableForm, width: e.target.value === '' ? '' : Number(e.target.value) })}
                    onBlur={() => {
                      const num = Number(tableForm.width);
                      if (!num || num < 40) {
                        setTableForm((prev) => ({ ...prev, width: 96 }));
                      }
                    }}
                    onFocus={(e) => e.target.select()}
                  />
                </div>
                <div>
                  <label className="form-label">{locale === 'id' ? 'Tinggi (px)' : 'Height (px)'}</label>
                  <input
                    type="number"
                    min={40}
                    max={600}
                    className="form-input"
                    value={tableForm.height}
                    onChange={(e) => setTableForm({ ...tableForm, height: e.target.value === '' ? '' : Number(e.target.value) })}
                    onBlur={() => {
                      const num = Number(tableForm.height);
                      if (!num || num < 40) {
                        setTableForm((prev) => ({ ...prev, height: 96 }));
                      }
                    }}
                    onFocus={(e) => e.target.select()}
                  />
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={tableForm.isActive}
                  onChange={(e) => setTableForm({ ...tableForm, isActive: e.target.checked })}
                />
                {locale === 'id' ? 'Meja Aktif Digunakan' : 'Table is Active'}
              </label>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setTableModalOpen(false)}
              >
                {locale === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={savingTable}>
                {savingTable
                  ? (locale === 'id' ? 'Menyimpan...' : 'Saving...')
                  : (locale === 'id' ? 'Simpan Meja' : 'Save Table')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* CONFIRM DELETE MODAL */}
      <ConfirmationModal
        isOpen={confirmDelete.open}
        title={
          confirmDelete.type === 'SECTION'
            ? (locale === 'id' ? `Hapus Area "${confirmDelete.label}"?` : `Delete Area "${confirmDelete.label}"?`)
            : (locale === 'id' ? `Hapus Meja "${confirmDelete.label}"?` : `Delete Table "${confirmDelete.label}"?`)
        }
        message={
          confirmDelete.type === 'SECTION'
            ? (locale === 'id'
                ? 'Area ini akan dihapus permanen. Pastikan tidak ada meja yang masih terdaftar di area ini.'
                : 'This area will be permanently removed. Ensure no tables are still registered in it.')
            : (locale === 'id'
                ? 'Meja akan dihapus permanen (atau dinonaktifkan apabila sudah memiliki histori transaksi).'
                : 'This table will be removed (or deactivated if it has transaction history).')
        }
        confirmLabel={locale === 'id' ? 'Ya, Hapus' : 'Yes, Delete'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete({ open: false, type: 'TABLE', id: '', label: '' })}
      />
    </div>
  );
}
