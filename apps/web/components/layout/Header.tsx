'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/theme-context';

export function Header() {
  const {
    user,
    activeOutlet,
    outlets,
    selectedOutletIds,
    setSelectedOutletIds,
    toggleSelectedOutlet,
    setActiveOutlet,
    logout,
    getBrandLogo,
  } = useAuth();
  const { locale, setLocale, t } = useI18n();
  const { theme, toggleTheme, toggleSidebar, sidebarOpen } = useTheme();

  const currentLogo = getBrandLogo(activeOutlet?.logoUrl);

  return (
    <header className="app-header">
      {/* Left Controls: Sidebar toggle, Brand Logo (Desktop only), Outlet Switcher */}
      <div className="header-left-section">
        {/* Sidebar Toggle (Hamburger Button) */}
        <button
          type="button"
          onClick={toggleSidebar}
          className="btn btn-ghost btn-sm header-toggle-btn"
          title={sidebarOpen ? 'Hide Menu' : 'Show Menu'}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        {/* Brand Logo (Shown when Sidebar is closed/collapsed) */}
        {!sidebarOpen && (
          <div className="header-logo-container">
            <img
              src={currentLogo}
              alt="Brand Logo"
              className="header-brand-img"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/logo-rjpos.png';
              }}
            />
          </div>
        )}

        {/* Outlet Switcher Popover */}
        {outlets.length > 0 && (
          <OutletSwitcherPopover
            outlets={outlets}
            activeOutlet={activeOutlet}
            selectedOutletIds={selectedOutletIds}
            onSelectOutlet={setActiveOutlet}
            onToggleOutlet={toggleSelectedOutlet}
            onSelectAllOutlets={() => setSelectedOutletIds(outlets.map((o) => o.id))}
            onSelectOnlyActive={() => activeOutlet && setSelectedOutletIds([activeOutlet.id])}
            t={t}
          />
        )}
      </div>

      {/* Right Controls: Theme Toggle, Language Switcher, Status Dot, User Profile & Logout */}
      <div className="header-right-section">
        {/* Theme Toggle (Light / Dark) */}
        <button
          type="button"
          onClick={toggleTheme}
          className="btn btn-ghost btn-sm header-icon-btn"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? '🌙' : '☀️'}
        </button>

        {/* Language Switcher (EN / ID) */}
        <div className="header-lang-switcher">
          <button
            type="button"
            onClick={() => setLocale('en')}
            className={`header-lang-btn ${locale === 'en' ? 'active' : ''}`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => setLocale('id')}
            className={`header-lang-btn ${locale === 'id' ? 'active' : ''}`}
          >
            ID
          </button>
        </div>

        {/* Connection status indicator */}
        <div className="header-status-indicator" title="System Online">
          <span className="header-status-dot" />
          <span className="header-hide-mobile" style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500 }}>
            {t('header.online')}
          </span>
        </div>

        <div className="header-hide-mobile" style={{ height: '20px', width: '1px', backgroundColor: 'var(--border-subtle)', margin: '0 2px' }} />

        {/* Collapsible User Profile Dropdown */}
        {user && (
          <UserProfileDropdown
            user={user}
            logout={logout}
            locale={locale}
          />
        )}
      </div>
    </header>
  );
}

interface UserProfileDropdownProps {
  user: any;
  logout: () => void;
  locale: string;
}

function UserProfileDropdown({ user, logout, locale }: UserProfileDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={dropdownRef} style={{ position: 'relative' }}>
      {/* Profile Badge Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="header-user-profile"
        style={{
          cursor: 'pointer',
          background: isOpen ? 'var(--bg-canvas)' : 'var(--bg-subtle)',
          borderColor: isOpen ? 'var(--brand-ocean)' : 'var(--border-subtle)',
          border: '1px solid',
          padding: '3px 10px 3px 4px',
          borderRadius: '24px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          outline: 'none',
        }}
        title="Klik untuk membuka menu akun & profil"
      >
        <div className="header-user-avatar">
          {user.displayName ? user.displayName.charAt(0).toUpperCase() : 'U'}
        </div>
        <div className="header-hide-mobile header-user-info" style={{ textAlign: 'left' }}>
          <span className="header-user-name">
            {user.displayName || user.email}
          </span>
          <span className="header-user-role">
            {user.roles?.[0]?.name || user.roles?.[0]?.code || 'User'}
          </span>
        </div>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            color: 'var(--text-muted)',
            transition: 'transform 0.2s ease',
            transform: isOpen ? 'rotate(180deg)' : 'none',
            marginLeft: '2px',
          }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {/* Collapsible Dropdown Popover */}
      {isOpen && (
        <div
          className="animate-scale-in"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: '260px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.16)',
            zIndex: 1000,
            overflow: 'hidden',
          }}
        >
          {/* Header Card */}
          <div
            style={{
              padding: '16px',
              background: 'linear-gradient(135deg, rgba(0, 114, 206, 0.08), rgba(0, 195, 227, 0.04))',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, var(--brand-ocean), var(--brand-sky))',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 8px rgba(0, 114, 206, 0.25)',
                  flexShrink: 0,
                }}
              >
                {user.displayName ? user.displayName.charAt(0).toUpperCase() : 'U'}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user.displayName || 'Pengguna'}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user.email}
                </div>
                <div style={{ marginTop: '4px' }}>
                  <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>
                    {user.roles?.[0]?.name || user.roles?.[0]?.code || 'Operator'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Action Links */}
          <div style={{ padding: '6px' }}>
            <Link
              href="/profile"
              onClick={() => setIsOpen(false)}
              className="dropdown-item"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 12px',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                color: 'var(--text-main)',
                textDecoration: 'none',
                fontWeight: 500,
                transition: 'background 0.15s ease',
              }}
            >
              <span>👤</span> {locale === 'id' ? 'Profil Saya & Pengaturan' : 'My Profile & Settings'}
            </Link>

            <Link
              href="/profile"
              onClick={() => setIsOpen(false)}
              className="dropdown-item"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 12px',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                color: 'var(--text-main)',
                textDecoration: 'none',
                fontWeight: 500,
                transition: 'background 0.15s ease',
              }}
            >
              <span>🔒</span> {locale === 'id' ? 'Ubah Kata Sandi' : 'Change Password'}
            </Link>

            <Link
              href="/profile"
              onClick={() => setIsOpen(false)}
              className="dropdown-item"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 12px',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                color: 'var(--text-main)',
                textDecoration: 'none',
                fontWeight: 500,
                transition: 'background 0.15s ease',
              }}
            >
              <span>🔑</span> {locale === 'id' ? 'PIN Supervisor / Kasir' : 'Supervisor PIN'}
            </Link>

            <Link
              href="/guide"
              onClick={() => setIsOpen(false)}
              className="dropdown-item"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 12px',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                color: 'var(--text-main)',
                textDecoration: 'none',
                fontWeight: 500,
                transition: 'background 0.15s ease',
              }}
            >
              <span>📖</span> {locale === 'id' ? 'Buku Panduan Sistem' : 'System Manual'}
            </Link>

            <div style={{ height: '1px', background: 'var(--border-subtle)', margin: '4px 6px' }} />

            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                logout();
              }}
              className="dropdown-item"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 12px',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                color: 'var(--color-danger)',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
                textAlign: 'left',
                transition: 'background 0.15s ease',
              }}
            >
              <span>🚪</span> {locale === 'id' ? 'Keluar Akun (Sign Out)' : 'Sign Out'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface OutletSwitcherPopoverProps {
  outlets: any[];
  activeOutlet: any;
  selectedOutletIds: string[];
  onSelectOutlet: (outlet: any) => void;
  onToggleOutlet: (outletId: string) => void;
  onSelectAllOutlets: () => void;
  onSelectOnlyActive: () => void;
  t: (key: any, params?: any) => string;
}

function OutletSwitcherPopover({
  outlets,
  activeOutlet,
  selectedOutletIds,
  onSelectOutlet,
  onToggleOutlet,
  onSelectAllOutlets,
  onSelectOnlyActive,
  t,
}: OutletSwitcherPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const debounceTimerRef = useRef<any>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleSelectActive = (ot: any) => {
    if (isSwitching || activeOutlet?.id === ot.id) return;
    setIsSwitching(true);
    onSelectOutlet(ot);
    setIsOpen(false);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      setIsSwitching(false);
    }, 300);
  };

  const handleToggle = (outletId: string) => {
    if (isSwitching) return;
    setIsSwitching(true);
    onToggleOutlet(outletId);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      setIsSwitching(false);
    }, 200);
  };

  const allSelected = outlets.length > 0 && selectedOutletIds.length === outlets.length;
  const multiCount = selectedOutletIds.length;

  return (
    <div
      className="header-outlet-wrapper"
      ref={popoverRef}
      style={{ position: 'relative', zIndex: isOpen ? 9999 : 10 }}
    >
      <button
        type="button"
        onClick={() => !isSwitching && setIsOpen(!isOpen)}
        disabled={isSwitching}
        className="btn btn-ghost btn-sm"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          height: '36px',
          padding: '0 12px',
          borderRadius: 'var(--radius-md)',
          backgroundColor: isOpen ? 'var(--bg-canvas)' : 'var(--bg-subtle)',
          border: '1px solid var(--border-subtle)',
          fontWeight: 600,
          fontSize: '13px',
          color: 'var(--text-main)',
          opacity: isSwitching ? 0.7 : 1,
          transition: 'all 0.15s ease',
        }}
        title="Klik untuk memilih outlet aktif dan mengatur filter tampilan cabang"
      >
        {isSwitching ? (
          <span
            style={{
              width: '14px',
              height: '14px',
              border: '2px solid var(--color-primary)',
              borderTopColor: 'transparent',
              borderRadius: '50%',
              display: 'inline-block',
              animation: 'spin 0.6s linear infinite',
            }}
          />
        ) : (
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ flexShrink: 0 }}
          >
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <polyline points="9 22 9 12 15 12 15 22" />
          </svg>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'nowrap' }}>
          <span className="header-hide-mobile" style={{ color: 'var(--text-muted)', fontSize: '11.5px', fontWeight: 500 }}>
            {t('header.outlet') || 'Outlet'}:
          </span>
          <span style={{ color: 'var(--text-main)', fontWeight: 700 }}>
            {activeOutlet?.name || 'Pilih Outlet'}
          </span>
          <span
            style={{
              fontSize: '10px',
              padding: '1px 6px',
              borderRadius: '4px',
              backgroundColor: 'rgba(37, 99, 235, 0.12)',
              color: 'var(--color-primary)',
              fontWeight: 700,
            }}
            title="Outlet aktif untuk transaksi baru"
          >
            ● Aktif
          </span>
          {multiCount > 1 && (
            <span
              style={{
                fontSize: '10px',
                padding: '1px 6px',
                borderRadius: '4px',
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                color: 'var(--color-success)',
                fontWeight: 700,
              }}
              title={`Melihat data dari ${multiCount} cabang yang dicentang`}
            >
              ☑ {allSelected ? 'Semua' : `${multiCount} Cabang`}
            </span>
          )}
        </div>

        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.15s ease' }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 99999,
            width: '380px',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--border-subtle)',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3), 0 10px 10px -5px rgba(0, 0, 0, 0.2)',
            padding: '14px',
            animation: 'fadeIn 0.15s ease-out',
            whiteSpace: 'normal',
          }}
        >
          {/* Header Controls */}
          <div style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '10px', marginBottom: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>
                  🏬 Pilihan Outlet & Cabang
                </strong>
                <span style={{ fontSize: '10.5px', padding: '1px 6px', borderRadius: '10px', backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>
                  {outlets.length} Diizinkan
                </span>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => {
                    if (!isSwitching) {
                      onSelectAllOutlets();
                    }
                  }}
                  style={{ fontSize: '11px', padding: '2px 6px' }}
                  title="Centang semua outlet yang diizinkan untuk melihat seluruh data"
                >
                  ☑ Pilih Semua
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => {
                    if (!isSwitching) {
                      onSelectOnlyActive();
                    }
                  }}
                  style={{ fontSize: '11px', padding: '2px 6px' }}
                  title="Hanya centang outlet aktif saat ini"
                >
                  ● Hanya Aktif
                </button>
              </div>
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', lineHeight: 1.4 }}>
              Gunakan <strong>centang ☑</strong> untuk memilih outlet yang ditampilkan di laporan/data, dan pilih <strong>radio ●</strong> untuk outlet transaksi aktif.
            </div>
          </div>

          {/* List of Outlets with Checkboxes (Filter/Allowed) and Radio (Active Default) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '280px', overflowY: 'auto', paddingRight: '2px' }}>
            {outlets.map((ot) => {
              const isActive = activeOutlet?.id === ot.id;
              const isChecked = selectedOutletIds.includes(ot.id) || isActive;

              return (
                <div
                  key={ot.id}
                  onClick={() => handleSelectActive(ot)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-md)',
                    border: isActive
                      ? '1.5px solid var(--color-primary)'
                      : isChecked
                      ? '1px solid var(--border-subtle)'
                      : '1px dashed var(--border-subtle)',
                    backgroundColor: isActive
                      ? 'rgba(37, 99, 235, 0.08)'
                      : isChecked
                      ? 'var(--bg-subtle)'
                      : 'transparent',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                  title="Klik untuk memilih outlet transaksi aktif"
                >
                  {/* Left: Checkbox (Multi-Outlet Filter) + Info */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      flex: 1,
                      margin: 0,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => {
                        e.stopPropagation();
                        handleToggle(ot.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        width: '16px',
                        height: '16px',
                        cursor: 'pointer',
                        accentColor: 'var(--color-primary)',
                      }}
                      title={isChecked ? 'Klik untuk sembunyikan outlet ini dari filter data' : 'Klik untuk tampilkan data outlet ini'}
                    />
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontSize: '13px',
                          fontWeight: isActive ? 700 : (isChecked ? 600 : 400),
                          color: isChecked ? 'var(--text-main)' : 'var(--text-muted)',
                        }}
                      >
                        {ot.name}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        Kode: {ot.code}
                      </div>
                    </div>
                  </div>

                  {/* Right: Radio Button (Active / Default Transaction Context) */}
                  <div style={{ marginLeft: '10px' }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        cursor: 'pointer',
                        fontSize: '11.5px',
                        fontWeight: isActive ? 700 : 500,
                        color: isActive ? 'var(--color-primary)' : 'var(--text-muted)',
                        padding: '4px 8px',
                        borderRadius: '6px',
                        backgroundColor: isActive ? 'rgba(37, 99, 235, 0.12)' : 'transparent',
                        border: isActive ? '1px solid rgba(37, 99, 235, 0.25)' : '1px solid transparent',
                        margin: 0,
                      }}
                      title="Outlet transaksi aktif"
                    >
                      <input
                        type="radio"
                        name="headerActiveOutletRadio"
                        checked={isActive}
                        onChange={() => handleSelectActive(ot)}
                        style={{ cursor: 'pointer', accentColor: 'var(--color-primary)' }}
                      />
                      <span>{isActive ? '● Aktif' : 'Pilih'}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Explanatory Footer / Legend */}
          <div
            style={{
              marginTop: '10px',
              paddingTop: '8px',
              borderTop: '1px solid var(--border-subtle)',
              fontSize: '11px',
              color: 'var(--text-muted)',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ color: 'var(--color-success)', fontWeight: 700 }}>☑ Centang:</span>
              <span>Filter / tampilkan data & laporan dari cabang terpilih</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ color: 'var(--color-primary)', fontWeight: 700 }}>● Radio:</span>
              <span>Konteks outlet saat membuat transaksi baru (POS, Sales, Mutasi)</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


