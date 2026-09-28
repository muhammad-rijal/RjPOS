'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { useI18n } from '@/lib/i18n';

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
    const headers = ['ID', 'Timestamp', 'Actor Name', 'Actor Email', 'Action', 'Entity Type', 'Entity ID', 'Metadata'];
    const rows = logs.map((log) => [
      log.id,
      new Date(log.createdAt).toLocaleString('id-ID'),
      log.actor?.displayName || 'System / Anonymous',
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
    link.setAttribute('href', url);
    link.setAttribute('download', `Audit_Logs_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Color badge helper based on action severity/category
  const getActionBadgeClass = (action: string) => {
    const act = action.toUpperCase();
    if (act.includes('LOGIN') || act.includes('AUTH') || act.includes('SESSION')) {
      return 'badge badge-blue';
    }
    if (act.includes('VOID') || act.includes('DELETE') || act.includes('CANCEL') || act.includes('REVOKE')) {
      return 'badge badge-rose';
    }
    if (act.includes('OVERRIDE') || act.includes('SUPERVISOR') || act.includes('PIN') || act.includes('ALERT')) {
      return 'badge badge-amber';
    }
    if (act.includes('REFUND') || act.includes('RETURN') || act.includes('CREDIT_NOTE')) {
      return 'badge badge-purple';
    }
    if (act.includes('CREATE') || act.includes('POST') || act.includes('APPROVE') || act.includes('RECEIPT')) {
      return 'badge badge-green';
    }
    return 'badge badge-slate';
  };

  return (
    <div className="page-container">
      {/* Page Header */}
      <div className="page-header-container">
        <div className="page-header">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold text-lg">
              🛡️
            </div>
            <div>
              <h1 className="page-title">{t('audit.title')}</h1>
              <p className="page-subtitle">{t('audit.subtitle')}</p>
            </div>
          </div>
        </div>

        <div className="page-actions">
          <button
            onClick={fetchLogs}
            disabled={loading}
            className="btn btn-secondary"
          >
            <span className={loading ? 'animate-spin inline-block' : ''}>🔄</span>
            {t('common.loading') === 'Loading...' ? 'Refresh' : 'Muat Ulang'}
          </button>
          <button
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            className="btn btn-primary"
          >
            📥 {t('audit.exportCsv')}
          </button>
        </div>
      </div>

      {/* Filter Card */}
      <div className="card">
        <div className="card-body p-4 space-y-4">
          {/* Top Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                className="form-input w-full"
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
                className="form-select w-full"
              >
                <option value="">{t('audit.allActions')}</option>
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
                className="form-select w-full"
              >
                <option value="">{t('audit.allEntities')}</option>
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
                className="form-select w-full"
              >
                <option value="">{t('audit.allActors')}</option>
                {filterOptions.actors.map((usr) => (
                  <option key={usr.id} value={usr.id}>
                    {usr.displayName} ({usr.email})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date Filter & Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border)]">
            <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)]">
              {(['ALL', 'TODAY', '7D', '30D'] as const).map((preset) => (
                <button
                  key={preset}
                  onClick={() => handleDatePreset(preset)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    datePreset === preset
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {preset === 'ALL' && t('audit.quickDateAll')}
                  {preset === 'TODAY' && t('audit.quickDateToday')}
                  {preset === '7D' && t('audit.quickDate7d')}
                  {preset === '30D' && t('audit.quickDate30d')}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-muted)] font-medium">Custom:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDatePreset('ALL');
                  setPage(1);
                }}
                className="form-input text-xs py-1 px-2.5"
              />
              <span className="text-[var(--text-muted)] text-xs">-</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDatePreset('ALL');
                  setPage(1);
                }}
                className="form-input text-xs py-1 px-2.5"
              />
              {(startDate || endDate || search || selectedAction || selectedEntityType || selectedActor) && (
                <button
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
                  className="text-xs text-rose-500 hover:text-rose-600 font-medium ml-2 underline"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Logs Table */}
      <div className="data-table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th className="w-48">{t('audit.timestamp')}</th>
              <th className="w-56">{t('audit.actor')}</th>
              <th className="w-48">{t('audit.action')}</th>
              <th className="w-48">{t('audit.entity')}</th>
              <th>{t('audit.payloadPreview')}</th>
              <th className="text-right w-28">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="text-center py-12 text-[var(--text-muted)]">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    <span>{t('common.loading')}</span>
                  </div>
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-12 text-[var(--text-muted)]">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <span className="text-3xl">📭</span>
                    <span className="font-medium">{t('audit.noLogs')}</span>
                  </div>
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const logDate = new Date(log.createdAt);
                return (
                  <tr key={log.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                    {/* Timestamp */}
                    <td className="whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-[var(--text-main)]">
                        {logDate.toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--text-muted)]">
                        {logDate.toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </div>
                    </td>

                    {/* Actor */}
                    <td className="whitespace-nowrap">
                      {log.actor ? (
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs uppercase">
                            {log.actor.displayName.charAt(0)}
                          </div>
                          <div>
                            <div className="font-medium text-xs text-[var(--text-main)]">
                              {log.actor.displayName}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">{log.actor.email}</div>
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] italic">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)]" />
                          System / Auto
                        </span>
                      )}
                    </td>

                    {/* Action */}
                    <td className="whitespace-nowrap">
                      <span className={getActionBadgeClass(log.action)}>
                        {log.action}
                      </span>
                    </td>

                    {/* Entity */}
                    <td className="whitespace-nowrap">
                      <div className="text-xs font-semibold text-[var(--text-main)]">
                        {log.entityType}
                      </div>
                      {log.entityId && (
                        <div className="font-mono text-[11px] text-primary truncate max-w-[150px]">
                          {log.entityId}
                        </div>
                      )}
                    </td>

                    {/* Preview Metadata */}
                    <td className="max-w-xs truncate text-xs text-[var(--text-muted)]">
                      {log.metadata && Object.keys(log.metadata).length > 0 ? (
                        <span className="font-mono text-[11px] bg-[var(--bg-secondary)] border border-[var(--border)] px-2 py-0.5 rounded text-[var(--text-main)]">
                          {JSON.stringify(log.metadata).slice(0, 45)}...
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)] italic">-</span>
                      )}
                    </td>

                    {/* View Action */}
                    <td className="text-right whitespace-nowrap">
                      <button
                        onClick={() => {
                          setActiveLog(log);
                          setViewRawJson(false);
                        }}
                        className="btn btn-secondary btn-sm text-xs py-1 px-2.5"
                      >
                        {t('audit.viewDetail')}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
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
          <div className="modal-backdrop">
            <div className="modal-card max-w-2xl w-full max-h-[90vh] flex flex-col">
              {/* Modal Header */}
              <div className="modal-header">
                <div className="flex items-center gap-2.5">
                  <span className={getActionBadgeClass(activeLog.action)}>
                    {activeLog.action}
                  </span>
                  <h3 className="modal-title">
                    {t('audit.detailTitle')}
                  </h3>
                </div>
                <button
                  onClick={() => setActiveLog(null)}
                  className="modal-close-btn"
                >
                  ✕
                </button>
              </div>

              {/* Modal Body */}
              <div className="modal-body space-y-4 overflow-y-auto">
                {/* General Info Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 bg-[var(--bg-secondary)] rounded-xl border border-[var(--border)] text-xs">
                  <div>
                    <span className="text-[var(--text-muted)] font-medium block">Log ID</span>
                    <span className="font-mono text-[var(--text-main)] font-semibold">{activeLog.id}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] font-medium block">{t('audit.timestamp')}</span>
                    <span className="text-[var(--text-main)] font-medium">
                      {new Date(activeLog.createdAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] font-medium block">{t('audit.actor')}</span>
                    <span className="text-[var(--text-main)] font-medium">
                      {activeLog.actor?.displayName || (locale === 'id' ? 'Sistem / Auto' : 'System / Auto')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] font-medium block">Email</span>
                    <span className="text-[var(--text-main)] font-medium">
                      {activeLog.actor?.email || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] font-medium block">{t('audit.entity')}</span>
                    <span className="font-semibold text-primary">{activeLog.entityType}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] font-medium block">Entity ID</span>
                    <span className="font-mono text-[var(--text-main)]">{activeLog.entityId || '-'}</span>
                  </div>
                </div>

                {/* Metadata Payload Section */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      {t('audit.payloadPreview')}
                    </span>
                    <div className="flex items-center gap-1 bg-[var(--bg-secondary)] border border-[var(--border)] p-0.5 rounded-lg text-xs">
                      <button
                        onClick={() => setViewRawJson(false)}
                        className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                          !viewRawJson
                            ? 'bg-primary text-white shadow-sm'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        {t('audit.visualTable')}
                      </button>
                      <button
                        onClick={() => setViewRawJson(true)}
                        className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                          viewRawJson
                            ? 'bg-primary text-white shadow-sm'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        {t('audit.rawJson')}
                      </button>
                    </div>
                  </div>

                  {activeLog.metadata && Object.keys(activeLog.metadata).length > 0 ? (
                    viewRawJson ? (
                      <pre className="p-3.5 rounded-xl bg-slate-950 text-emerald-400 font-mono text-xs overflow-x-auto max-h-60 border border-slate-800">
                        {JSON.stringify(activeLog.metadata, null, 2)}
                      </pre>
                    ) : (
                      <div className="data-table-container">
                        <table className="data-table text-xs">
                          <thead>
                            <tr>
                              <th className="w-1/3">{t('audit.key')}</th>
                              <th>{t('audit.value')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Object.entries(activeLog.metadata).map(([key, val]) => (
                              <tr key={key}>
                                <td className="font-mono font-medium text-[var(--text-main)]">
                                  {key}
                                </td>
                                <td className="font-mono text-[var(--text-muted)] break-all">
                                  {typeof val === 'object' ? JSON.stringify(val) : String(val)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  ) : (
                    <div className="p-6 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-secondary)] rounded-xl border border-dashed border-[var(--border)]">
                      {locale === 'id' ? 'Tidak ada metadata tambahan untuk catatan log ini.' : 'No additional metadata available for this log entry.'}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="modal-footer">
                <button
                  onClick={() => setActiveLog(null)}
                  className="btn btn-secondary"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
