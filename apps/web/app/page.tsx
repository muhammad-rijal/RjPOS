'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';

interface DashboardStats {
  totalProducts: number;
  totalOutlets: number;
  totalCustomers: number;
  openSessionsCount: number;
  recentSalesTotal: number;
}

export default function DashboardPage() {
  const { user, activeOutlet, activeWarehouse } = useAuth();
  const { t, locale } = useI18n();
  const [stats, setStats] = useState<DashboardStats>({
    totalProducts: 0,
    totalOutlets: 0,
    totalCustomers: 0,
    openSessionsCount: 0,
    recentSalesTotal: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDashboardData() {
      try {
        setLoading(true);

        const [productsRes, outletsRes, customersRes, sessionsRes, pnlRes] =
          await Promise.allSettled([
            api.get<{ items: any[]; total: number }>('/catalog/products?limit=1'),
            api.get<any[]>('/company/outlets'),
            api.get<{ items: any[]; total: number }>('/contacts/customers?limit=1'),
            api.get<any[]>('/pos/sessions?status=OPEN'),
            api.get<any>('/finance/reports/profit-loss'),
          ]);

        setStats({
          totalProducts:
            productsRes.status === 'fulfilled'
              ? (productsRes.value as any)?.total || (productsRes.value as any)?.items?.length || 0
              : 0,
          totalOutlets:
            outletsRes.status === 'fulfilled' && Array.isArray(outletsRes.value)
              ? outletsRes.value.length
              : 0,
          totalCustomers:
            customersRes.status === 'fulfilled'
              ? (customersRes.value as any)?.total || (customersRes.value as any)?.items?.length || 0
              : 0,
          openSessionsCount:
            sessionsRes.status === 'fulfilled' && Array.isArray(sessionsRes.value)
              ? sessionsRes.value.length
              : 0,
          recentSalesTotal:
            pnlRes.status === 'fulfilled' ? pnlRes.value?.grossRevenue || 0 : 0,
        });
      } catch (err) {
        console.warn('Dashboard data fetch error:', err);
      } finally {
        setLoading(false);
      }
    }

    loadDashboardData();
  }, [activeOutlet]);

  useEffect(() => {
    const handleOutletChanged = () => {
      // Re-trigger load
      api.get<any>('/finance/reports/profit-loss').then((pnlRes) => {
        setStats((prev) => ({
          ...prev,
          recentSalesTotal: pnlRes?.grossRevenue || 0,
        }));
      }).catch(() => {});
      api.get<any[]>('/pos/sessions?status=OPEN').then((sessionsRes) => {
        setStats((prev) => ({
          ...prev,
          openSessionsCount: Array.isArray(sessionsRes) ? sessionsRes.length : 0,
        }));
      }).catch(() => {});
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Welcome Banner */}
      <div className="dashboard-banner">
        <div style={{ position: 'relative', zIndex: 2, maxWidth: '600px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 'var(--radius-full)',
                background: 'rgba(0, 210, 255, 0.2)',
                color: 'var(--brand-cyan)',
                fontSize: '12px',
                fontWeight: 700,
              }}
            >
              {t('dashboard.activeOutlet')}: {activeOutlet?.name || t('dashboard.allOutlets')}
            </span>
            {activeWarehouse && (
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: 'var(--radius-full)',
                  background: 'rgba(255, 255, 255, 0.1)',
                  color: '#CBD5E1',
                  fontSize: '12px',
                }}
              >
                {t('dashboard.warehouse')}: {activeWarehouse.name}
              </span>
            )}
          </div>

          <h1 style={{ fontSize: '32px', color: '#FFFFFF', marginBottom: '8px' }}>
            {t('dashboard.greeting')}, {user?.displayName || user?.email}! 👋
          </h1>
          <p style={{ color: '#94A3B8', fontSize: '14px', lineHeight: 1.5 }}>
            {t('dashboard.subtitle')}
          </p>
        </div>

        {/* Quick Launch POS Button */}
        <div style={{ position: 'relative', zIndex: 2 }}>
          <Link
            href="/pos"
            className="btn btn-primary btn-lg"
            style={{
              boxShadow: '0 8px 24px rgba(0, 82, 255, 0.5)',
              padding: '16px 28px',
              fontSize: '16px',
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
              <line x1="8" y1="21" x2="16" y2="21" />
              <line x1="12" y1="17" x2="12" y2="21" />
            </svg>
            <span>{t('dashboard.launchPos')}</span>
          </Link>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t('dashboard.kpiGrossSales')}</span>
            <span style={{ color: 'var(--brand-blue)' }}>💰</span>
          </div>
          <div className="kpi-value">
            {loading ? '...' : `Rp ${stats.recentSalesTotal.toLocaleString(currencyLocale)}`}
          </div>
          <div className="kpi-subtext">{t('dashboard.kpiGrossSalesDesc')}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t('dashboard.kpiActiveSessions')}</span>
            <span style={{ color: 'var(--color-success)' }}>⚡</span>
          </div>
          <div className="kpi-value" style={{ color: 'var(--color-success)' }}>
            {loading ? '...' : `${stats.openSessionsCount} Registers`}
          </div>
          <div className="kpi-subtext">{t('dashboard.kpiActiveSessionsDesc')}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t('dashboard.kpiProducts')}</span>
            <span style={{ color: 'var(--brand-cyan)' }}>📦</span>
          </div>
          <div className="kpi-value">
            {loading ? '...' : `${stats.totalProducts} Items`}
          </div>
          <div className="kpi-subtext">{t('dashboard.kpiProductsDesc')}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t('dashboard.kpiOutlets')}</span>
            <span style={{ color: '#8B5CF6' }}>🏬</span>
          </div>
          <div className="kpi-value">
            {loading ? '...' : `${stats.totalOutlets} Outlets`}
          </div>
          <div className="kpi-subtext">{t('dashboard.kpiOutletsDesc')}</div>
        </div>
      </div>

      {/* Quick Access Modules Navigation */}
      <div>
        <h3 style={{ fontSize: '18px', marginBottom: '16px' }}>{t('dashboard.quickAccess')}</h3>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '16px',
          }}
        >
          <Link href="/catalog/products" className="card" style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(0, 82, 255, 0.1)',
                color: 'var(--brand-blue)',
                display: 'grid',
                placeItems: 'center',
                fontSize: '22px',
              }}
            >
              🏷️
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px' }}>{t('nav.productCatalog')}</strong>
              <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {t('dashboard.catalogDesc')}
              </span>
            </div>
          </Link>

          <Link href="/inventory/stock-card" className="card" style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(16, 185, 129, 0.1)',
                color: 'var(--color-success)',
                display: 'grid',
                placeItems: 'center',
                fontSize: '22px',
              }}
            >
              📊
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px' }}>{t('nav.stockCard')}</strong>
              <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {t('dashboard.stockDesc')}
              </span>
            </div>
          </Link>

          <Link href="/promotions/simulator" className="card" style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(245, 158, 11, 0.1)',
                color: 'var(--color-warning)',
                display: 'grid',
                placeItems: 'center',
                fontSize: '22px',
              }}
            >
              🎯
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px' }}>{t('nav.promoSimulator')}</strong>
              <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {t('dashboard.promoDesc')}
              </span>
            </div>
          </Link>

          <Link href="/finance/profit-loss" className="card" style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(139, 92, 246, 0.1)',
                color: '#8B5CF6',
                display: 'grid',
                placeItems: 'center',
                fontSize: '22px',
              }}
            >
              📈
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px' }}>{t('nav.profitLoss')}</strong>
              <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {t('dashboard.pnlDesc')}
              </span>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
