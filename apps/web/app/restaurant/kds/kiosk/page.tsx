'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast-context';

interface KitchenStation {
  id: string;
  code: string;
  name: string;
  stationType: string;
  isChecker?: boolean;
}

interface KioskItem {
  id: string;
  salesOrderLineId: string;
  productName: string;
  variantName: string | null;
  parentLineId: string | null;
  quantity: number;
  notes: string | null;
  status: 'NEW' | 'COOKING' | 'DONE' | 'CHECKED' | 'VOIDED';
  isCheckerScreen?: boolean;
  stationName?: string;
  stationCode?: string;
}

interface KioskTicket {
  id: string;
  ticketNumber: string;
  roundNumber: number;
  isAdditional: boolean;
  isCheckerScreen?: boolean;
  createdAt: string;
  elapsedMinutes: number;
  isOverdue: boolean;
  isWarning: boolean;
  ticketStatus: 'NEW' | 'COOKING' | 'DONE' | 'COMPLETED';
  station: { id: string; code: string; name: string };
  order: {
    orderNumber: string;
    diningType: 'DINE_IN' | 'TAKE_AWAY' | 'DELIVERY';
    tableName: string | null;
    sectionName: string | null;
    guestCount: number;
    customerName: string;
    waiterName: string;
  };
  items: KioskItem[];
}

const REFRESH_MS = 5000;

export default function KdsKioskPage() {
  const { locale } = useI18n();
  const isId = locale === 'id';
  const { showToast } = useToast();

  const [outletId, setOutletId] = useState<string>('');
  const [outletName, setOutletName] = useState<string>('');
  const [stations, setStations] = useState<KitchenStation[]>([]);
  const [stationId, setStationId] = useState<string>('ALL');
  const [tickets, setTickets] = useState<KioskTicket[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [now, setNow] = useState<Date>(new Date());

  const knownTicketIds = useRef<Set<string>>(new Set());
  const firstLoadDone = useRef<boolean>(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Resolve outlet & station from query string / localStorage / first restaurant outlet
  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        const params = new URLSearchParams(window.location.search);
        const qOutlet = params.get('outletId');
        const qStation = params.get('stationId');

        const res: any = await api.get('/company/outlets');
        const list: any[] = Array.isArray(res) ? res : res?.items || [];
        const stored = localStorage.getItem('rjpos_active_outlet_id');
        const chosen =
          list.find((o) => o.id === qOutlet) ||
          list.find((o) => o.id === stored && o.outletType === 'RESTAURANT') ||
          list.find((o) => o.outletType === 'RESTAURANT') ||
          list[0];
        if (!mounted || !chosen) return;
        setOutletId(chosen.id);
        setOutletName(chosen.name);
        if (qStation) setStationId(qStation);
      } catch (err: any) {
        showToast(err?.message || (isId ? 'Gagal memuat cabang' : 'Failed to load outlet'), 'error');
      }
    }
    init();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!outletId) return;
    api
      .get<KitchenStation[]>(`/restaurant/stations?outletId=${encodeURIComponent(outletId)}`)
      .then((data) => setStations(Array.isArray(data) ? data : []))
      .catch(() => setStations([]));
  }, [outletId]);

  // Clock tick
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Fullscreen state tracking
  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const playBeep = useCallback(() => {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      const playTone = (freq: number, start: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + 0.3);
      };
      playTone(880, 0);
      playTone(1175, 0.18);
    } catch {
      // Audio may be blocked until first user interaction; ignore silently
    }
  }, []);

  const fetchTickets = useCallback(
    async (silent = true) => {
      if (!outletId) return;
      try {
        const params = new URLSearchParams({ outletId, viewMode: 'ACTIVE' });
        if (stationId !== 'ALL') params.set('stationId', stationId);
        const res = await api.get<{ tickets: KioskTicket[] }>(
          `/restaurant/kds/tickets?${params.toString()}`,
        );
        const list = res?.tickets || [];

        // Detect brand-new tickets for sound alert (skip first load)
        const incomingIds = new Set(list.map((t) => t.id));
        if (firstLoadDone.current) {
          const hasNew = list.some((t) => !knownTicketIds.current.has(t.id));
          if (hasNew && soundOn) playBeep();
        }
        knownTicketIds.current = incomingIds;
        firstLoadDone.current = true;

        setTickets(list);
      } catch (err: any) {
        if (!silent) {
          showToast(
            err?.message || (isId ? 'Gagal memuat tiket dapur' : 'Failed to load tickets'),
            'error',
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [outletId, stationId, soundOn, playBeep, isId, showToast],
  );

  // Reset known tickets when filter changes so we don't beep for a re-filtered list
  useEffect(() => {
    firstLoadDone.current = false;
    knownTicketIds.current = new Set();
    setLoading(true);
  }, [outletId, stationId]);

  useEffect(() => {
    if (!outletId) return;
    fetchTickets(false);
    const timer = setInterval(() => fetchTickets(true), REFRESH_MS);
    return () => clearInterval(timer);
  }, [outletId, fetchTickets]);

  const changeItemStatus = async (item: KioskItem, next: 'COOKING' | 'DONE' | 'CHECKED') => {
    setBusyId(item.id);
    try {
      await api.put(`/restaurant/kds/items/${item.id}/status`, { status: next });
      await fetchTickets(true);
    } catch (err: any) {
      showToast(
        err?.message || (isId ? 'Gagal memperbarui status item' : 'Failed to update item status'),
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const bumpTicket = async (ticket: KioskTicket, target: 'COOKING' | 'DONE' | 'CHECKED') => {
    setBusyId(ticket.id);
    try {
      await api.put(`/restaurant/kds/tickets/${ticket.id}/bump`, { targetStatus: target });
      await fetchTickets(true);
    } catch (err: any) {
      showToast(
        err?.message || (isId ? 'Gagal memperbarui tiket' : 'Failed to update ticket'),
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      showToast(
        isId ? 'Browser menolak mode layar penuh' : 'Browser blocked fullscreen mode',
        'warning',
      );
    }
  };

  const exitKiosk = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    if (window.opener) window.close();
    else window.location.href = '/restaurant/kds';
  };

  const counts = useMemo(
    () => ({
      newCount: tickets.filter((t) => t.ticketStatus === 'NEW').length,
      cooking: tickets.filter((t) => t.ticketStatus === 'COOKING').length,
      done: tickets.filter((t) => t.ticketStatus === 'DONE').length,
      overdue: tickets.filter((t) => t.isOverdue).length,
    }),
    [tickets],
  );

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas)',
        color: 'var(--text-main)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <style>{`
        @keyframes kdsPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.55); }
          50% { box-shadow: 0 0 0 10px rgba(239, 68, 68, 0); }
        }
        .kds-overdue { animation: kdsPulse 1.6s infinite; }
        .kds-kiosk-btn { min-height: 52px; font-size: 16px; padding: 12px 20px; }
      `}</style>

      {/* KIOSK TOP BAR */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-subtle)',
          padding: '12px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '20px', fontWeight: 800, fontFamily: 'var(--font-heading)' }}>
              👨‍🍳 {isId ? 'Layar Dapur (KDS)' : 'Kitchen Display (KDS)'}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{outletName || '-'}</div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span className="badge badge-primary" style={{ fontSize: '14px', padding: '6px 12px' }}>
              {isId ? 'Baru' : 'New'}: {counts.newCount}
            </span>
            <span className="badge badge-warning" style={{ fontSize: '14px', padding: '6px 12px' }}>
              {isId ? 'Dimasak' : 'Cooking'}: {counts.cooking}
            </span>
            <span className="badge badge-success" style={{ fontSize: '14px', padding: '6px 12px' }}>
              {isId ? 'Siap' : 'Ready'}: {counts.done}
            </span>
            {counts.overdue > 0 && (
              <span className="badge badge-danger" style={{ fontSize: '14px', padding: '6px 12px' }}>
                ⏰ {isId ? 'Terlambat' : 'Overdue'}: {counts.overdue}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '24px',
              fontWeight: 700,
              color: 'var(--brand-ocean)',
              minWidth: '110px',
              textAlign: 'right',
            }}
          >
            {now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>
          <button
            type="button"
            className={`btn ${soundOn ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setSoundOn((p) => !p);
              if (!soundOn) playBeep();
            }}
            title={isId ? 'Notifikasi suara pesanan baru' : 'New order sound alert'}
          >
            {soundOn ? '🔔' : '🔕'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={toggleFullscreen}>
            {isFullscreen ? '🗗' : '⛶'} {isId ? (isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh') : isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
          <button type="button" className="btn btn-danger" onClick={exitKiosk}>
            ✕ {isId ? 'Keluar Kios' : 'Exit Kiosk'}
          </button>
        </div>
      </header>

      {/* STATION FILTER */}
      <div
        style={{
          padding: '12px 20px',
          display: 'flex',
          gap: '8px',
          flexWrap: 'wrap',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-subtle)',
        }}
      >
        <button
          type="button"
          className={`btn kds-kiosk-btn ${stationId === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setStationId('ALL')}
        >
          🍳 {isId ? 'Semua Stasiun' : 'All Stations'}
        </button>
        {stations.map((st) => (
          <button
            key={st.id}
            type="button"
            className={`btn kds-kiosk-btn ${stationId === st.id ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setStationId(st.id)}
          >
            {st.name}
          </button>
        ))}
      </div>

      {/* TICKET BOARD */}
      <main style={{ flex: 1, padding: '20px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '80px', color: 'var(--text-muted)', fontSize: '18px' }}>
            ⏳ {isId ? 'Memuat antrean dapur...' : 'Loading kitchen queue...'}
          </div>
        ) : tickets.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '100px 20px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <div style={{ fontSize: '72px' }}>🍽️</div>
            <div style={{ fontSize: '26px', fontWeight: 800 }}>
              {isId ? 'Tidak ada antrean masakan' : 'No active kitchen orders'}
            </div>
            <div style={{ fontSize: '15px', color: 'var(--text-muted)' }}>
              {isId
                ? 'Pesanan baru dari kasir/waiter akan muncul otomatis di sini.'
                : 'New orders from cashier/waiter will appear here automatically.'}
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
              gap: '16px',
              alignItems: 'start',
            }}
          >
            {tickets.map((ticket) => {
              const mains = ticket.items.filter((i) => !i.parentLineId);
              const children = new Map<string, KioskItem[]>();
              ticket.items.forEach((i) => {
                if (i.parentLineId) {
                  const arr = children.get(i.parentLineId) || [];
                  arr.push(i);
                  children.set(i.parentLineId, arr);
                }
              });

              const borderColor = ticket.isOverdue
                ? 'var(--color-danger)'
                : ticket.isWarning
                ? 'var(--color-warning)'
                : ticket.ticketStatus === 'DONE'
                ? 'var(--color-success)'
                : 'var(--border-strong)';

              const activeStation = stations.find((s) => s.id === stationId);
              const isCheckerTicket = Boolean(ticket.isCheckerScreen || activeStation?.isChecker);

              const activeItems = ticket.items.filter((i) => i.status !== 'VOIDED' && i.status !== 'CHECKED');
              const nextBump: 'COOKING' | 'DONE' | 'CHECKED' =
                ticket.ticketStatus === 'NEW' ? 'COOKING' : ticket.ticketStatus === 'COOKING' ? 'DONE' : 'CHECKED';
              const bumpLabel =
                nextBump === 'COOKING'
                  ? isId
                    ? '🔥 MASAK SEMUA'
                    : '🔥 COOK ALL'
                  : nextBump === 'DONE'
                  ? isId
                    ? '🔔 MATANG SEMUA'
                    : '🔔 ALL DONE'
                  : isId
                  ? '✅ SAJIKAN SEMUA'
                  : '✅ SERVE ALL';

              return (
                <div
                  key={ticket.id}
                  className={`card ${ticket.isOverdue ? 'kds-overdue' : ''}`}
                  style={{
                    padding: 0,
                    overflow: 'hidden',
                    border: `3px solid ${borderColor}`,
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  {/* Header */}
                  <div
                    style={{
                      padding: '14px 16px',
                      background: 'var(--bg-subtle)',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <div style={{ fontSize: '24px', fontWeight: 800, fontFamily: 'var(--font-heading)' }}>
                        {ticket.order.diningType === 'DINE_IN'
                          ? `🍽️ ${ticket.order.tableName || 'DINE-IN'}`
                          : ticket.order.diningType === 'TAKE_AWAY'
                          ? '🛍️ TAKE-AWAY'
                          : '🛵 DELIVERY'}
                      </div>
                      <span
                        className={`badge ${
                          ticket.isOverdue ? 'badge-danger' : ticket.isWarning ? 'badge-warning' : 'badge-neutral'
                        }`}
                        style={{ fontSize: '18px', fontWeight: 800, padding: '6px 14px' }}
                      >
                        ⏱️ {ticket.elapsedMinutes}'
                      </span>
                    </div>
                    <div style={{ marginTop: '6px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                        {ticket.ticketNumber}
                      </span>
                      <span className="badge badge-neutral">{ticket.station.name}</span>
                      {isCheckerTicket && (
                        <span
                          className="badge"
                          style={{
                            fontWeight: 800,
                            fontSize: '12px',
                            background: 'rgba(139, 92, 246, 0.2)',
                            color: '#7c3aed',
                          }}
                        >
                          ✅ CHECKER
                        </span>
                      )}
                      {ticket.isAdditional && (
                        <span className="badge badge-danger" style={{ fontWeight: 800, fontSize: '13px' }}>
                          🔥 {isId ? `TAMBAHAN / ROUND #${ticket.roundNumber}` : `ADD-ON / ROUND #${ticket.roundNumber}`}
                        </span>
                      )}
                    </div>
                    <div style={{ marginTop: '4px', fontSize: '12px', color: 'var(--text-muted)' }}>
                      👤 {ticket.order.customerName} ({ticket.order.guestCount} pax) • {ticket.order.waiterName}
                    </div>
                  </div>

                  {/* Items */}
                  <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {mains.map((item) => {
                      const addons = children.get(item.salesOrderLineId) || [];
                      const voided = item.status === 'VOIDED';
                      const checked = item.status === 'CHECKED';
                      return (
                        <div
                          key={item.id}
                          style={{
                            padding: '12px',
                            borderRadius: '12px',
                            border: '1px solid var(--border-subtle)',
                            background: voided
                              ? 'var(--color-danger-bg)'
                              : checked
                              ? 'var(--color-success-bg)'
                              : 'var(--bg-card-subtle)',
                            opacity: voided ? 0.6 : 1,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: '20px', fontWeight: 800, textDecoration: voided ? 'line-through' : 'none' }}>
                                <span style={{ color: 'var(--brand-ocean)' }}>{item.quantity}x</span> {item.productName}
                              </div>
                              {item.variantName && (
                                <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{item.variantName}</div>
                              )}
                              {addons.length > 0 && (
                                <div
                                  style={{
                                    marginTop: '6px',
                                    paddingLeft: '12px',
                                    borderLeft: '3px solid var(--brand-ocean)',
                                  }}
                                >
                                  {addons.map((a) => (
                                    <div key={a.id} style={{ fontSize: '15px', fontWeight: 600 }}>
                                      ↳ + {a.quantity}x {a.productName}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {item.notes && (
                                <div
                                  style={{
                                    marginTop: '6px',
                                    padding: '6px 10px',
                                    borderRadius: '8px',
                                    background: 'var(--color-warning-bg)',
                                    color: 'var(--color-warning-text)',
                                    fontSize: '14px',
                                    fontWeight: 700,
                                  }}
                                >
                                  📝 {item.notes}
                                </div>
                              )}
                            </div>
                            <span
                              className={`badge ${
                                item.status === 'NEW'
                                  ? 'badge-primary'
                                  : item.status === 'COOKING'
                                  ? 'badge-warning'
                                  : item.status === 'DONE'
                                  ? 'badge-success'
                                  : item.status === 'CHECKED'
                                  ? 'badge-neutral'
                                  : 'badge-danger'
                              }`}
                              style={{ alignSelf: 'flex-start' }}
                            >
                              {item.status}
                            </span>
                          </div>

                          {!voided && !checked && (
                            <div style={{ marginTop: '10px' }}>
                              {isCheckerTicket ? (
                                <>
                                  {item.status === 'NEW' && (
                                    <div
                                      style={{
                                        padding: '8px 12px',
                                        borderRadius: '8px',
                                        background: 'var(--bg-subtle)',
                                        textAlign: 'center',
                                        fontSize: '13px',
                                        fontWeight: 700,
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      ⏳ {isId ? 'Menunggu Koki' : 'Waiting for Cook'}{' '}
                                      {item.stationName ? `(${item.stationName})` : ''}
                                    </div>
                                  )}
                                  {item.status === 'COOKING' && (
                                    <div
                                      style={{
                                        padding: '8px 12px',
                                        borderRadius: '8px',
                                        background: 'rgba(234, 88, 12, 0.12)',
                                        textAlign: 'center',
                                        fontSize: '13px',
                                        fontWeight: 800,
                                        color: '#ea580c',
                                      }}
                                    >
                                      🔥 {isId ? 'Sedang Dimasak' : 'Cooking in Progress'}{' '}
                                      {item.stationName ? `(${item.stationName})` : ''}
                                    </div>
                                  )}
                                  {item.status === 'DONE' && (
                                    <button
                                      type="button"
                                      className="btn btn-primary kds-kiosk-btn"
                                      style={{ width: '100%' }}
                                      disabled={busyId === item.id}
                                      onClick={() => changeItemStatus(item, 'CHECKED')}
                                    >
                                      🛎️ {isId ? 'CHECK / SAJIKAN' : 'CHECK / SERVE'}
                                    </button>
                                  )}
                                </>
                              ) : (
                                <>
                                  {item.status === 'NEW' && (
                                    <button
                                      type="button"
                                      className="btn btn-primary kds-kiosk-btn"
                                      style={{ width: '100%' }}
                                      disabled={busyId === item.id}
                                      onClick={() => changeItemStatus(item, 'COOKING')}
                                    >
                                      🔥 {isId ? 'MULAI MASAK' : 'START COOKING'}
                                    </button>
                                  )}
                                  {item.status === 'COOKING' && (
                                    <button
                                      type="button"
                                      className="btn btn-primary kds-kiosk-btn"
                                      style={{ width: '100%' }}
                                      disabled={busyId === item.id}
                                      onClick={() => changeItemStatus(item, 'DONE')}
                                    >
                                      🔔 {isId ? 'MATANG' : 'MARK DONE'}
                                    </button>
                                  )}
                                  {item.status === 'DONE' && (
                                    <button
                                      type="button"
                                      className="btn btn-primary kds-kiosk-btn"
                                      style={{ width: '100%' }}
                                      disabled={busyId === item.id}
                                      onClick={() => changeItemStatus(item, 'CHECKED')}
                                    >
                                      ✅ {isId ? 'SAJIKAN' : 'SERVE'}
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Footer bump */}
                  {activeItems.length > 1 && (
                    <div
                      style={{
                        padding: '12px 14px',
                        background: 'var(--bg-subtle)',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      {isCheckerTicket ? (
                        (() => {
                          const allDone = activeItems.every((i) => i.status === 'DONE');
                          return (
                            <button
                              type="button"
                              className="btn btn-primary kds-kiosk-btn"
                              style={{ width: '100%', fontWeight: 800 }}
                              disabled={busyId === ticket.id || !allDone}
                              onClick={() => bumpTicket(ticket, 'CHECKED')}
                            >
                              🛎️ {isId ? 'CHECK & SAJIKAN SEMUA' : 'CHECK & SERVE ALL'}
                            </button>
                          );
                        })()
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary kds-kiosk-btn"
                          style={{ width: '100%', fontWeight: 800 }}
                          disabled={busyId === ticket.id}
                          onClick={() => bumpTicket(ticket, nextBump)}
                        >
                          {bumpLabel}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

