'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { useTheme } from '@/lib/theme-context';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { token, isLoading } = useAuth();
  const { sidebarOpen, setSidebarOpen } = useTheme();
  const pathname = usePathname();
  const router = useRouter();

  const isDisplayPage =
    pathname.startsWith('/pos/display') ||
    pathname.startsWith('/pos/customer-display');

  const isPublicPage = pathname === '/login' || isDisplayPage;

  useEffect(() => {
    if (!isLoading && !token && !isPublicPage) {
      router.push('/login');
    }
  }, [isLoading, token, isPublicPage, router]);

  // Public views & Customer Display (100% clean standalone viewport)
  if (isPublicPage) {
    return <>{children}</>;
  }

  if (isLoading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--bg-canvas)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
          <img
            src="/logo-rjpos.png"
            alt="RjPOS"
            style={{ height: '52px', maxWidth: '200px', width: 'auto', display: 'block', animation: 'pulse 1.5s infinite' }}
          />
          <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 600 }}>
            Memuat Sistem RjPOS...
          </span>
        </div>
      </div>
    );
  }

  if (!token) {
    return <>{children}</>;
  }

  // KDS Kiosk Mode: authenticated but 100% clean full-screen viewport (no sidebar/header)
  if (pathname.startsWith('/restaurant/kds/kiosk')) {
    return <>{children}</>;
  }

  const isPosTerminal = pathname === '/pos';

  // Main authenticated application shell
  return (
    <div className="app-shell">
      <Sidebar />
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <div className={`app-main ${sidebarOpen ? '' : 'expanded'} ${isPosTerminal ? 'app-main-pos' : ''}`}>
        <Header />
        <main className={isPosTerminal ? 'app-content-pos' : 'app-content animate-fade'}>
          {children}
        </main>
      </div>
    </div>
  );
}
