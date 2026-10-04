'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast-context';

interface AuditActor {
  id: string;
  displayName: string;
  email: string;
}

interface AuditLogItem {
  id: string;
  organizationId: string;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, any> | null;
  createdAt: string;
  actor?: AuditActor | null;
}

interface FilterOptions {
  actions: string[];
  entityTypes: string[];
  actors: AuditActor[];
}

export default function AuditLogsPage() {
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    actions: [],
    entityTypes: [],
    actors: [],
  });

  // Query state
  const [search, setSearch] = useState('');
  const [selectedAction, setSelectedAction] = useState('');
  const [selectedEntityType, setSelectedEntityType] = useState('');
  const [selectedActor, setSelectedActor] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [datePreset, setDatePreset] = useState<'ALL' | 'TODAY' | '7D' | '30D'>('ALL');

  // Pagination
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [total, setTotal] = useState(0);

  // Metadata Modal
  const [activeLog, setActiveLog] = useState<AuditLogItem | null>(null);
  const [viewRawJson, setViewRawJson] = useState(false);
  const [copied, setCopied] = useState(false);

  // Retention & Purge Modal
  const [showRetentionModal, setShowRetentionModal] = useState(false);
  const [retentionStats, setRetentionStats] = useState<{
    totalCount: number;
    oldestLogDate: string | null;
    breakdown: {
      olderThan30Days: number;
      olderThan90Days: number;
      olderThan180Days: number;
      olderThan365Days: number;
    };
  } | null>(null);
  const [purgeDays, setPurgeDays] = useState(90);
  const [isPurging, setIsPurging] = useState(false);

  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);

  const fetchRetentionStats = async () => {
    try {
      const res = await api.get<any>('/audit-logs/retention-stats');
      if (res) setRetentionStats(res);
    } catch (err) {
      console.warn('Failed to load retention stats:', err);
    }
  };

  const handleOpenRetentionModal = () => {
    setShowRetentionModal(true);
    fetchRetentionStats();
  };

  const handleTriggerPurge = () => {
    setShowPurgeConfirm(true);
  };

  const handleConfirmPurge = async () => {
    setIsPurging(true);
    try {
      const res = await api.post<{ message: string; purgedCount: number }>('/audit-logs/purge', {
        retentionDays: purgeDays,
      });
      showToast('success', res?.message || (locale === 'id' ? 'Audit log berhasil dibersihkan' : 'Audit logs purged successfully'));
      setShowPurgeConfirm(false);
      fetchRetentionStats();
      fetchLogs();
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || err?.message || (locale === 'id' ? 'Gagal membersihkan audit log' : 'Failed to purge audit logs'));
    } finally {
      setIsPurging(false);
    }
  };

  // Fetch filter dropdown options
  const fetchFilterOptions = useCallback(async () => {
    try {
      const res = await api.get<FilterOptions>('/audit-logs/filters');
      if (res) {
        setFilterOptions({
          actions: res.actions || [],
          entityTypes: res.entityTypes || [],
          actors: res.actors || [],
        });
      }
    } catch (err) {
      console.warn('Failed to load audit filter options:', err);
    }
  }, []);

  // Fetch audit logs with current filters
  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(limit));
      if (search.trim()) params.set('search', search.trim());
      if (selectedAction) params.set('action', selectedAction);
      if (selectedEntityType) params.set('entityType', selectedEntityType);
      if (selectedActor) params.set('actorUserId', selectedActor);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const res = await api.get<{
        data: AuditLogItem[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
      }>(`/audit-logs?${params.toString()}`);

      if (res) {
        setLogs(res.data || []);
        setTotal(res.total || 0);
      }
    } catch (err) {
      console.error('Failed to load audit logs:', err);
      showToast('error', 'Gagal memuat jejak audit log');
    } finally {
      setLoading(false);
    }
  }, [page, limit, search, selectedAction, selectedEntityType, selectedActor, startDate, endDate]);

  useEffect(() => {
    fetchFilterOptions();
  }, [fetchFilterOptions]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Handle Quick Date Presets
  const handleDatePreset = (preset: 'ALL' | 'TODAY' | '7D' | '30D') => {
    setDatePreset(preset);
    setPage(1);

    const today = new Date();
    const formatDate = (d: Date): string => d.toISOString().slice(0, 10);

    if (preset === 'ALL') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'TODAY') {
      const s = formatDate(today);
      setStartDate(s);
      setEndDate(s);
    } else if (preset === '7D') {
      const past = new Date(today.getTime() - 7 * 86400000);
      setStartDate(formatDate(past));
      setEndDate(formatDate(today));
    } else if (preset === '30D') {
      const past = new Date(today.getTime() - 30 * 86400000);
      setStartDate(formatDate(past));
      setEndDate(formatDate(today));
    }
  };

  // Export CSV
  const handleExportCsv = () => {
    if (logs.length === 0) return;
    const headers = ['Log ID', 'Waktu', 'Operator (Nama)', 'Operator (Email)', 'Aksi', 'Tipe Entitas', 'Entity ID', 'Metadata JSON'];
    const rows = logs.map((log) => [
      log.id,
      new Date(log.createdAt).toLocaleString('id-ID'),
      log.actor?.displayName || 'System / Auto',
      log.actor?.email || '-',
      log.action,
      log.entityType,
      log.entityId || '-',
      log.metadata ? JSON.stringify(log.metadata).replace(/"/g, '""') : '',
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.map((f) => `"${f}"`).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Jejak_Audit_Log_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('success', 'File CSV jejak audit berhasil diekspor');
  };

  const handleCopyJson = () => {
    if (!activeLog?.metadata) return;
    navigator.clipboard.writeText(JSON.stringify(activeLog.metadata, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showToast('success', 'Metadata JSON berhasil disalin ke clipboard');
  };

  // Badge class helper
  const getActionBadge = (action: string) => {
    const act = action.toUpperCase();
    if (act.includes('VOID') || act.includes('DELETE') || act.includes('CANCEL') || act.includes('PURGE')) {
      return { className: 'badge badge-danger', icon: '🚨', label: action };
    }
    if (act.includes('OVERRIDE') || act.includes('SUPERVISOR') || act.includes('PIN') || act.includes('ALERT')) {
      return { className: 'badge badge-warning', icon: '⚡', label: action };
    }
    if (act.includes('LOGIN') || act.includes('AUTH') || act.includes('SESSION')) {
      return { className: 'badge badge-primary', icon: '🔐', label: action };
    }
    if (act.includes('PAY') || act.includes('CHECKOUT') || act.includes('CREDIT') || act.includes('ALLOCATE')) {
      return { className: 'badge badge-success', icon: '💰', label: action };
    }
    if (act.includes('STOCK') || act.includes('MOVEMENT') || act.includes('OPNAME') || act.includes('RECEIPT')) {
      return { className: 'badge badge-secondary', icon: '📦', label: action };
    }
    return { className: 'badge badge-secondary', icon: '📝', label: action };
  };

  // Compute summary stats from current logs
  const stats = useMemo(() => {
    const totalCount = total;
    let criticalCount = 0;
    let overrideCount = 0;
    let posCount = 0;

    logs.forEach((l) => {
      const act = l.action.toUpperCase();
      if (act.includes('VOID') || act.includes('DELETE') || act.includes('CANCEL')) criticalCount++;
      if (act.includes('OVERRIDE') || act.includes('SUPERVISOR') || act.includes('PIN')) overrideCount++;
      if (act.includes('POS') || act.includes('CHECKOUT') || act.includes('SESSION')) posCount++;
    });

    return { totalCount, criticalCount, overrideCount, posCount };
  }, [logs, total]);

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>🛡️</span> {t('audit.title')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {t('audit.subtitle')} • Immutable Append-Only Trail (UU PDP &amp; ISO 27001 Compliance)
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleOpenRetentionModal}
            className="btn btn-secondary"
            title="Kelola masa retensi dan pembersihan data jejak audit"
          >
            ⚙️ {locale === 'id' ? 'Retensi & Pembersihan' : 'Retention & Purge'}
          </button>
          <button
            type="button"
            onClick={fetchLogs}
            disabled={loading}
            className="btn btn-secondary"
          >
            🔄 {locale === 'id' ? 'Muat Ulang' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            className="btn btn-primary"
          >
            📥 {t('audit.exportCsv')}
          </button>
        </div>
      </div>

      {/* KPI Cards: Audit Statistics */}
      <div className="grid-4" style={{ gap: '14px', marginBottom: '16px' }}>
        <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--brand-ocean)', background: 'var(--bg-surface)' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
            Total Catatan Jejak Audit
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
            {stats.totalCount.toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Aktivitas tersimpan append-only
          </div>
        </div>

        <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--color-success)', background: 'var(--bg-surface)' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
            Transaksi &amp; Shift POS
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
            {stats.posCount} Event
          </div>
          <div style={{ fontSize: '11px', color: 'var(--color-success)', fontWeight: 600, marginTop: '4px' }}>
            Checkout, shift buka &amp; tutup
          </div>
        </div>

        <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--color-warning)', background: 'var(--bg-surface)' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
            Supervisor Override / PIN
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-warning)', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
            {stats.overrideCount} Event
          </div>
          <div style={{ fontSize: '11px', color: 'var(--color-warning)', fontWeight: 600, marginTop: '4px' }}>
            Otorisasi tindakan supervisor
          </div>
        </div>

        <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--color-danger)', background: 'var(--bg-surface)' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
            Tindakan Kritis &amp; Void
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
            {stats.criticalCount} Event
          </div>
          <div style={{ fontSize: '11px', color: 'var(--color-danger)', fontWeight: 700, marginTop: '4px' }}>
            Pembatalan struk &amp; hapus master
          </div>
        </div>
      </div>

      {/* Filter Card */}
      <div className="card" style={{ padding: '16px', marginBottom: '20px', background: 'var(--bg-surface)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Top Dropdowns Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
            {/* Search */}
            <div>
              <input
                type="text"
                placeholder={t('audit.searchPlaceholder')}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="form-input"
                style={{ height: '36px', fontSize: '12px' }}
              />
            </div>

            {/* Action Filter */}
            <div>
              <select
                value={selectedAction}
                onChange={(e) => {
                  setSelectedAction(e.target.value);
                  setPage(1);
                }}
                className="form-input"
                style={{ height: '36px', fontSize: '12px' }}
              >
                <option value="">{t('audit.allActions')} (Semua Aksi)</option>
                {filterOptions.actions.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>
            </div>

            {/* Entity Type Filter */}
            <div>
              <select
                value={selectedEntityType}
                onChange={(e) => {
                  setSelectedEntityType(e.target.value);
                  setPage(1);
                }}
                className="form-input"
                style={{ height: '36px', fontSize: '12px' }}
              >
                <option value="">{t('audit.allEntities')} (Semua Entitas)</option>
                {filterOptions.entityTypes.map((ent) => (
                  <option key={ent} value={ent}>
                    {ent}
                  </option>
                ))}
              </select>
            </div>

            {/* Actor User Filter */}
            <div>
              <select
                value={selectedActor}
                onChange={(e) => {
                  setSelectedActor(e.target.value);
                  setPage(1);
                }}
                className="form-input"
                style={{ height: '36px', fontSize: '12px' }}
              >
                <option value="">{t('audit.allActors')} (Semua Operator)</option>
                {filterOptions.actors.map((usr) => (
                  <option key={usr.id} value={usr.id}>
                    {usr.displayName} ({usr.email})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date Filter & Quick Presets */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-subtle)', paddingTop: '10px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '2px' }}>
              {(['ALL', 'TODAY', '7D', '30D'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleDatePreset(preset)}
                  className={`btn btn-xs ${datePreset === preset ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ fontWeight: datePreset === preset ? 700 : 500, borderRadius: '6px' }}
                >
                  {preset === 'ALL' && t('audit.quickDateAll')}
                  {preset === 'TODAY' && t('audit.quickDateToday')}
                  {preset === '7D' && t('audit.quickDate7d')}
                  {preset === '30D' && t('audit.quickDate30d')}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>Rentang:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDatePreset('ALL');
                  setPage(1);
                }}
                className="form-input"
                style={{ height: '32px', width: '140px', fontSize: '12px' }}
              />
              <span style={{ color: 'var(--text-muted)' }}>-</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDatePreset('ALL');
                  setPage(1);
                }}
                className="form-input"
                style={{ height: '32px', width: '140px', fontSize: '12px' }}
              />
              {(startDate || endDate || search || selectedAction || selectedEntityType || selectedActor) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSelectedAction('');
                    setSelectedEntityType('');
                    setSelectedActor('');
                    setStartDate('');
                    setEndDate('');
                    setDatePreset('ALL');
                    setPage(1);
                  }}
                  className="btn btn-ghost btn-xs"
                  style={{ color: 'var(--color-danger)', fontWeight: 600 }}
                >
                  ✕ Reset Filter
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Logs Table */}
      <div className="card" style={{ background: 'var(--bg-surface)' }}>
        <div className="table-responsive" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ minWidth: '980px', fontSize: '12px' }}>
            <thead>
              <tr>
                <th style={{ width: '170px' }}>{t('audit.timestamp')}</th>
                <th style={{ width: '220px' }}>{t('audit.actor')}</th>
                <th style={{ width: '200px' }}>{t('audit.action')}</th>
                <th style={{ width: '180px' }}>{t('audit.entity')}</th>
                <th>{t('audit.payloadPreview')}</th>
                <th style={{ textAlign: 'right', width: '100px' }}>{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    Memuat catatan jejak audit...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    Tidak ada catatan log aktivitas yang cocok dengan kriteria filter.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const logDate = new Date(log.createdAt);
                  const badge = getActionBadge(log.action);

                  return (
                    <tr key={log.id}>
                      {/* Timestamp */}
                      <td>
                        <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '12px', color: 'var(--text-main)' }}>
                          {logDate.toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                          🕒 {logDate.toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US')}
                        </div>
                      </td>

                      {/* Actor */}
                      <td>
                        {log.actor ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(37,141,203,0.12)', color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '11px', textTransform: 'uppercase' }}>
                              {log.actor.displayName.charAt(0)}
                            </div>
                            <div>
                              <strong style={{ fontSize: '12px', color: 'var(--text-main)' }}>
                                {log.actor.displayName}
                              </strong>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{log.actor.email}</div>
                            </div>
                          </div>
                        ) : (
                          <span style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                            ⚙️ Sistem / Auto
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td>
                        <span className={badge.className} style={{ fontSize: '11px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <span>{badge.icon}</span>
                          <span>{badge.label}</span>
                        </span>
                      </td>

                      {/* Entity */}
                      <td>
                        <strong style={{ fontSize: '12px', color: 'var(--text-main)' }}>
                          {log.entityType}
                        </strong>
                        {log.entityId && (
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--brand-ocean)', marginTop: '2px', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={log.entityId}>
                            #{log.entityId}
                          </div>
                        )}
                      </td>

                      {/* Preview Metadata */}
                      <td>
                        {log.metadata && Object.keys(log.metadata).length > 0 ? (
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', padding: '2px 8px', borderRadius: '4px', color: 'var(--text-main)', display: 'inline-block', maxWidth: '320px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {JSON.stringify(log.metadata).slice(0, 50)}...
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontSize: '11px' }}>-</span>
                        )}
                      </td>

                      {/* View Action */}
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveLog(log);
                            setViewRawJson(false);
                          }}
                          className="btn btn-secondary btn-xs"
                          style={{ fontWeight: 600 }}
                        >
                          🔍 Detail
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      <Pagination
        currentPage={page}
        totalItems={total}
        pageSize={limit}
        onPageChange={setPage}
        onPageSizeChange={(newSize) => {
          setLimit(newSize);
          setPage(1);
        }}
        itemLabel={locale === 'id' ? 'log aktivitas' : 'activity logs'}
      />

      {/* Metadata Detail Modal */}
      {activeLog && (
        <ModalPortal isOpen={!!activeLog} onClose={() => setActiveLog(null)}>
          <div className="modal-card" style={{ maxWidth: '720px', width: '94vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)', maxHeight: '92vh', overflowY: 'auto' }}>
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span className={getActionBadge(activeLog.action).className} style={{ fontSize: '12px', fontWeight: 700 }}>
                  {getActionBadge(activeLog.action).icon} {activeLog.action}
                </span>
                <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>
                  {t('audit.detailTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveLog(null)}
                className="btn btn-ghost btn-sm"
              >
                ✕
              </button>
            </div>

            {/* General Info Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', background: 'var(--bg-canvas)', padding: '12px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', marginBottom: '16px', fontSize: '12px' }}>
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '11px', display: 'block' }}>Log Event ID</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{activeLog.id}</span>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '11px', display: 'block' }}>{t('audit.timestamp')}</span>
                <span style={{ fontWeight: 600 }}>
                  {new Date(activeLog.createdAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}
                </span>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '11px', display: 'block' }}>{t('audit.actor')}</span>
                <strong>{activeLog.actor?.displayName || (locale === 'id' ? 'Sistem / Auto' : 'System / Auto')}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '11px', display: 'block' }}>Email Operator</span>
                <span>{activeLog.actor?.email || '-'}</span>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '11px', display: 'block' }}>{t('audit.entity')}</span>
                <strong style={{ color: 'var(--brand-ocean)' }}>{activeLog.entityType}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '11px', display: 'block' }}>Entity Reference ID</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>{activeLog.entityId || '-'}</span>
              </div>
            </div>

            {/* Metadata Payload Section */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  📦 Payload &amp; Parameter Event
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="btn btn-secondary btn-xs"
                    disabled={!activeLog.metadata}
                  >
                    {copied ? '✓ Disalin' : '📋 Copy JSON'}
                  </button>
                  <div style={{ display: 'flex', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '2px' }}>
                    <button
                      type="button"
                      onClick={() => setViewRawJson(false)}
                      className={`btn btn-xs ${!viewRawJson ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ borderRadius: '4px', fontSize: '11px', padding: '2px 8px' }}
                    >
                      {t('audit.visualTable')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewRawJson(true)}
                      className={`btn btn-xs ${viewRawJson ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ borderRadius: '4px', fontSize: '11px', padding: '2px 8px' }}
                    >
                      {t('audit.rawJson')}
                    </button>
                  </div>
                </div>
              </div>

              {activeLog.metadata && Object.keys(activeLog.metadata).length > 0 ? (
                viewRawJson ? (
                  <pre style={{ padding: '14px', borderRadius: '8px', background: 'var(--bg-canvas)', color: 'var(--text-main)', fontFamily: 'var(--font-mono)', fontSize: '11px', overflowX: 'auto', maxHeight: '260px', border: '1px solid var(--border-subtle)', margin: 0 }}>
                    {JSON.stringify(activeLog.metadata, null, 2)}
                  </pre>
                ) : (
                  <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '8px', overflow: 'hidden', maxHeight: '260px', overflowY: 'auto' }}>
                    <table className="data-table" style={{ margin: 0, fontSize: '11px' }}>
                      <thead>
                        <tr style={{ background: 'var(--bg-canvas)' }}>
                          <th style={{ width: '35%' }}>{t('audit.key')}</th>
                          <th>{t('audit.value')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(activeLog.metadata).map(([key, val]) => (
                          <tr key={key}>
                            <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{key}</td>
                            <td style={{ fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>
                              {typeof val === 'object' ? JSON.stringify(val) : String(val)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : (
                <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: '8px', border: '1px dashed var(--border-subtle)' }}>
                  {locale === 'id' ? 'Tidak ada metadata tambahan untuk catatan log ini.' : 'No additional metadata available for this log entry.'}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
              <button
                type="button"
                onClick={() => setActiveLog(null)}
                className="btn btn-primary"
              >
                {t('common.cancel') === 'Cancel' ? 'Tutup' : t('common.cancel')}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Retention & Purging Modal */}
      {showRetentionModal && (
        <ModalPortal isOpen={showRetentionModal} onClose={() => setShowRetentionModal(false)}>
          <div className="modal-card" style={{ maxWidth: '640px', width: '94vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)', maxHeight: '92vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                ⚙️ Kebijakan Retensi &amp; Pembersihan Audit Log
              </h3>
            </div>
            <div style={{ background: 'rgba(59, 130, 246, 0.08)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '16px', marginBottom: '16px' }}>
              <h4 style={{ margin: '0 0 8px 0', fontSize: '14px', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                ℹ️ Kebijakan Kepatuhan &amp; Penyimpanan Data
              </h4>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                Sesuai standar kepatuhan regulasi (UU Perlindungan Data Pribadi &amp; ISO 27001), catatan audit disimpan secara append-only. Anda dapat membersihkan data historis lama untuk efisiensi penyimpanan database.
              </p>
            </div>

            {/* Retention Statistics Grid */}
            <div>
              <div style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', marginBottom: '10px', letterSpacing: '0.5px' }}>
                📊 Status Penyimpanan Audit Log
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
                <div style={{ background: 'var(--bg-canvas)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>Total Log</span>
                  <strong style={{ fontSize: '18px', color: 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
                    {retentionStats ? retentionStats.totalCount.toLocaleString('id-ID') : '...'}
                  </strong>
                </div>
                <div style={{ background: 'var(--bg-canvas)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>&gt; 30 Hari</span>
                  <strong style={{ fontSize: '18px', color: 'var(--color-warning)', fontFamily: 'var(--font-mono)' }}>
                    {retentionStats ? retentionStats.breakdown.olderThan30Days.toLocaleString('id-ID') : '...'}
                  </strong>
                </div>
                <div style={{ background: 'var(--bg-canvas)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>&gt; 90 Hari</span>
                  <strong style={{ fontSize: '18px', color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                    {retentionStats ? retentionStats.breakdown.olderThan90Days.toLocaleString('id-ID') : '...'}
                  </strong>
                </div>
                <div style={{ background: 'var(--bg-canvas)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>&gt; 180 Hari</span>
                  <strong style={{ fontSize: '18px', color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                    {retentionStats ? retentionStats.breakdown.olderThan180Days.toLocaleString('id-ID') : '...'}
                  </strong>
                </div>
              </div>
            </div>

            {/* Purge Action Section */}
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px', color: 'var(--color-danger)' }}>
                🗑️ Bersihkan Data Log Lama
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                Pilih batasan umur log yang ingin dibersihkan secara permanen:
              </p>

              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  value={purgeDays}
                  onChange={(e) => setPurgeDays(Number(e.target.value))}
                  className="form-control"
                  style={{ width: 'auto', minWidth: '220px' }}
                >
                  <option value={30}>Lebih lama dari 30 Hari (~1 Bulan)</option>
                  <option value={60}>Lebih lama dari 60 Hari (~2 Bulan)</option>
                  <option value={90}>Lebih lama dari 90 Hari (~3 Bulan) [Direkomendasikan]</option>
                  <option value={180}>Lebih lama dari 180 Hari (~6 Bulan)</option>
                  <option value={365}>Lebih lama dari 365 Hari (~1 Tahun)</option>
                </select>

                <button
                  type="button"
                  onClick={handleTriggerPurge}
                  disabled={isPurging}
                  className="btn btn-danger"
                >
                  {isPurging ? (locale === 'id' ? '⏳ Membersihkan...' : '⏳ Purging...') : (locale === 'id' ? '🧹 Jalankan Pembersihan Log' : '🧹 Run Log Purge')}
                </button>
              </div>
            </div>

            {/* Modal Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', marginTop: '10px' }}>
              <button
                type="button"
                onClick={() => setShowRetentionModal(false)}
                className="btn btn-secondary"
              >
                {t('common.cancel') === 'Cancel' ? 'Tutup' : t('common.cancel')}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Standardized Confirmation Modal for Purge */}
      <ConfirmationModal
        isOpen={showPurgeConfirm}
        title={locale === 'id' ? 'Konfirmasi Pembersihan Audit Log' : 'Confirm Audit Log Purge'}
        message={
          locale === 'id'
            ? `PERINGATAN KRITIKAL: Apakah Anda yakin ingin MENGHAPUS PERMANEN seluruh catatan audit log yang lebih lama dari ${purgeDays} hari? Tindakan ini tidak dapat dibatalkan.`
            : `CRITICAL WARNING: Are you sure you want to PERMANENTLY DELETE all audit log records older than ${purgeDays} days? This action cannot be undone.`
        }
        confirmLabel={locale === 'id' ? 'Ya, Bersihkan Log Permanen' : 'Yes, Permanently Purge'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="danger"
        isLoading={isPurging}
        onConfirm={handleConfirmPurge}
        onCancel={() => setShowPurgeConfirm(false)}
      />
    </div>
  );
}

