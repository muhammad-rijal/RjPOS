'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast-context';

interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  preferredLanguage: string;
  status: string;
  twoFactorEnabled: boolean;
  hasPin: boolean;
  organization?: { id: string; name: string; code: string };
  roles: Array<{ id: string; code: string; name: string }>;
  outlets: Array<{ id: string; code: string; name: string }>;
  createdAt: string;
}

export default function ProfilePage() {
  const { locale, setLocale } = useI18n();
  const { showToast } = useToast();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'info' | 'password' | 'pin'>('info');

  // Edit Profile Form
  const [displayName, setDisplayName] = useState('');
  const [language, setLanguage] = useState('id');
  const [savingProfile, setSavingProfile] = useState(false);

  // Change Password Form
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Change PIN Form
  const [currentPassOrPin, setCurrentPassOrPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  const fetchProfile = async () => {
    setLoading(true);
    try {
      const res = await api.get<UserProfile>('/auth/profile');
      if (res) {
        setProfile(res);
        setDisplayName(res.displayName || '');
        setLanguage(res.preferredLanguage || 'id');
      }
    } catch (err: any) {
      showToast('error', err?.message || (locale === 'id' ? 'Gagal memuat profil pengguna' : 'Failed to load user profile'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      showToast('error', locale === 'id' ? 'Nama lengkap tidak boleh kosong' : 'Display name cannot be empty');
      return;
    }

    setSavingProfile(true);
    try {
      await api.put('/auth/profile', {
        displayName: displayName.trim(),
        preferredLanguage: language,
      });
      setLocale(language as any);
      showToast('success', locale === 'id' ? 'Profil pengguna berhasil diperbarui' : 'User profile updated successfully');
      fetchProfile();
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || err?.message || (locale === 'id' ? 'Gagal memperbarui profil' : 'Failed to update profile'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword) {
      showToast('error', locale === 'id' ? 'Password saat ini wajib diisi' : 'Current password is required');
      return;
    }
    if (newPassword.length < 8) {
      showToast('error', locale === 'id' ? 'Password baru minimal harus 8 karakter' : 'New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('error', locale === 'id' ? 'Konfirmasi password baru tidak cocok' : 'New password confirmation does not match');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await api.post<{ message: string }>('/auth/change-password', {
        oldPassword,
        newPassword,
      });
      showToast('success', res?.message || (locale === 'id' ? 'Password berhasil diperbarui' : 'Password updated successfully'));
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || err?.message || (locale === 'id' ? 'Gagal mengubah password' : 'Failed to change password'));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(newPin)) {
      showToast('error', locale === 'id' ? 'PIN baru harus berupa 4 hingga 6 digit angka' : 'New PIN must be 4 to 6 numeric digits');
      return;
    }
    if (newPin !== confirmPin) {
      showToast('error', locale === 'id' ? 'Konfirmasi PIN baru tidak cocok' : 'New PIN confirmation does not match');
      return;
    }

    setSavingPin(true);
    try {
      const res = await api.post<{ message: string }>('/auth/change-pin', {
        currentPasswordOrPin: currentPassOrPin || undefined,
        newPin,
      });
      showToast('success', res?.message || (locale === 'id' ? 'PIN otorisasi berhasil diperbarui' : 'Authorization PIN updated successfully'));
      setCurrentPassOrPin('');
      setNewPin('');
      setConfirmPin('');
      fetchProfile();
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || err?.message || (locale === 'id' ? 'Gagal mengubah PIN' : 'Failed to change PIN'));
    } finally {
      setSavingPin(false);
    }
  };

  // Password strength calculation
  const getPasswordStrength = (pass: string) => {
    if (!pass) return { label: '', color: '', width: '0%' };
    let score = 0;
    if (pass.length >= 8) score++;
    if (/[A-Z]/.test(pass)) score++;
    if (/[0-9]/.test(pass)) score++;
    if (/[^A-Za-z0-9]/.test(pass)) score++;

    if (score <= 1) return { label: locale === 'id' ? 'Sangat Lemah' : 'Very Weak', color: 'var(--color-danger)', width: '25%' };
    if (score === 2) return { label: locale === 'id' ? 'Cukup' : 'Fair', color: 'var(--color-warning)', width: '50%' };
    if (score === 3) return { label: locale === 'id' ? 'Kuat' : 'Strong', color: 'var(--brand-ocean)', width: '75%' };
    return { label: locale === 'id' ? 'Sangat Kuat' : 'Very Strong', color: 'var(--color-success)', width: '100%' };
  };

  const passStrength = getPasswordStrength(newPassword);

  if (loading) {
    return (
      <div className="container" style={{ padding: '40px', textAlign: 'center' }}>
        <p style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Memuat data profil...' : 'Loading profile data...'}</p>
      </div>
    );
  }

  return (
    <div className="container" style={{ paddingBottom: '50px' }}>
      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span>👤</span> {locale === 'id' ? 'Profil Pengguna & Keamanan' : 'User Profile & Security'}
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
          {locale === 'id' ? 'Kelola data akun, kata sandi, preferensi bahasa, dan PIN otorisasi supervisor/kasir' : 'Manage your account details, password, language preferences, and supervisor PIN'}
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '24px', alignItems: 'flex-start' }}>
        {/* Left Column: Account Card */}
        <div className="card" style={{ padding: '24px', background: 'var(--bg-surface)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: '20px' }}>
            <div
              style={{
                width: '72px',
                height: '72px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--brand-ocean), var(--brand-sky))',
                color: '#fff',
                fontSize: '28px',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '12px',
                boxShadow: '0 4px 12px rgba(0, 114, 206, 0.25)',
              }}
            >
              {profile?.displayName ? profile.displayName.charAt(0).toUpperCase() : 'U'}
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 4px 0', color: 'var(--text-main)' }}>
              {profile?.displayName || (locale === 'id' ? 'Pengguna' : 'User')}
            </h3>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
              {profile?.email}
            </span>
            <div style={{ marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <span className={`badge ${profile?.status === 'ACTIVE' ? 'badge-success' : 'badge-danger'}`}>
                {profile?.status}
              </span>
              {profile?.hasPin && (
                <span className="badge badge-primary" title={locale === 'id' ? 'PIN supervisor aktif' : 'Supervisor PIN active'}>
                  🔑 {locale === 'id' ? 'PIN Aktif' : 'PIN Active'}
                </span>
              )}
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12px' }}>
            <div>
              <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '11px' }}>{locale === 'id' ? 'Organisasi / Perusahaan' : 'Organization / Company'}</span>
              <strong style={{ color: 'var(--text-main)' }}>{profile?.organization?.name || '-'}</strong>
            </div>

            <div>
              <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '11px' }}>{locale === 'id' ? 'Peran / Role' : 'Assigned Roles'}</span>
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
                {profile?.roles && profile.roles.length > 0 ? (
                  profile.roles.map((r) => (
                    <span key={r.id} className="badge badge-secondary" style={{ fontSize: '10px' }}>
                      {r.name || r.code}
                    </span>
                  ))
                ) : (
                  <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Tidak ada role' : 'No roles assigned'}</span>
                )}
              </div>
            </div>

            <div>
              <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '11px' }}>{locale === 'id' ? 'Akses Outlet' : 'Outlet Access'}</span>
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
                {profile?.outlets && profile.outlets.length > 0 ? (
                  profile.outlets.map((o) => (
                    <span key={o.id} className="badge badge-secondary" style={{ fontSize: '10px' }}>
                      🏪 {o.name}
                    </span>
                  ))
                ) : (
                  <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Semua Outlet (Admin Global)' : 'All Outlets (Global Admin)'}</span>
                )}
              </div>
            </div>

            <div>
              <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '11px' }}>{locale === 'id' ? 'Terdaftar Sejak' : 'Member Since'}</span>
              <span>{profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US') : '-'}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Setting Tabs */}
        <div className="card" style={{ padding: '24px', background: 'var(--bg-surface)' }}>
          {/* Navigation Tabs */}
          <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px', marginBottom: '24px' }}>
            <button
              type="button"
              onClick={() => setActiveTab('info')}
              className={`btn btn-sm ${activeTab === 'info' ? 'btn-primary' : 'btn-secondary'}`}
            >
              📝 {locale === 'id' ? 'Informasi Pribadi' : 'Personal Info'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('password')}
              className={`btn btn-sm ${activeTab === 'password' ? 'btn-primary' : 'btn-secondary'}`}
            >
              🔒 {locale === 'id' ? 'Ubah Kata Sandi' : 'Change Password'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pin')}
              className={`btn btn-sm ${activeTab === 'pin' ? 'btn-primary' : 'btn-secondary'}`}
            >
              🔑 {locale === 'id' ? 'PIN Supervisor / Kasir' : 'Supervisor PIN'}
            </button>
          </div>

          {/* TAB 1: Personal Info */}
          {activeTab === 'info' && (
            <form onSubmit={handleUpdateProfile} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Nama Lengkap Pengguna' : 'Display Name'}
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="form-control"
                  placeholder={locale === 'id' ? 'Masukkan nama lengkap Anda' : 'Enter your full name'}
                  required
                />
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Email Login (Hanya-baca)' : 'Login Email (Read-only)'}
                </label>
                <input
                  type="email"
                  value={profile?.email || ''}
                  disabled
                  className="form-control"
                  style={{ background: 'var(--bg-canvas)', opacity: 0.8 }}
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                  {locale === 'id' ? 'Perubahan email akun harus melalui administrator sistem.' : 'Email address changes must be handled by system administrator.'}
                </span>
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Bahasa Antarmuka (Language)' : 'Preferred Language'}
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="form-control"
                >
                  <option value="id">🇮🇩 Bahasa Indonesia</option>
                  <option value="en">🇺🇸 English (US)</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '12px' }}>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="btn btn-primary"
                >
                  {savingProfile
                    ? (locale === 'id' ? '💾 Menyimpan...' : '💾 Saving...')
                    : (locale === 'id' ? '💾 Simpan Perubahan Profil' : '💾 Save Profile Changes')}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: Change Password */}
          {activeTab === 'password' && (
            <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Kata Sandi Saat Ini (Lama)' : 'Current Password'}
                </label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  className="form-control"
                  placeholder={locale === 'id' ? 'Masukkan kata sandi lama Anda' : 'Enter your current password'}
                  required
                />
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Kata Sandi Baru (Min. 8 karakter)' : 'New Password (Min. 8 chars)'}
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="form-control"
                  placeholder={locale === 'id' ? 'Masukkan kata sandi baru' : 'Enter new password'}
                  required
                />

                {newPassword && (
                  <div style={{ marginTop: '8px' }}>
                    <div style={{ height: '4px', width: '100%', background: 'var(--bg-canvas)', borderRadius: '2px', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: passStrength.width, background: passStrength.color, transition: 'all 0.3s' }} />
                    </div>
                    <span style={{ fontSize: '11px', color: passStrength.color, fontWeight: 700, marginTop: '4px', display: 'block' }}>
                      {locale === 'id' ? 'Kekuatan:' : 'Strength:'} {passStrength.label}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Konfirmasi Kata Sandi Baru' : 'Confirm New Password'}
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="form-control"
                  placeholder={locale === 'id' ? 'Ketik ulang kata sandi baru' : 'Re-enter new password'}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '12px' }}>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="btn btn-primary"
                >
                  {savingPassword
                    ? (locale === 'id' ? '🔒 Memperbarui...' : '🔒 Updating...')
                    : (locale === 'id' ? '🔒 Perbarui Kata Sandi' : '🔒 Update Password')}
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: Change PIN */}
          {activeTab === 'pin' && (
            <form onSubmit={handleChangePin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: 'rgba(59, 130, 246, 0.08)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '14px', fontSize: '12px', color: 'var(--text-muted)' }}>
                ℹ️ <strong>{locale === 'id' ? 'PIN Supervisor / Kasir' : 'Supervisor / Cashier PIN'}</strong> {locale === 'id' ? 'digunakan untuk otorisasi cepat saat transaksi di layar POS (seperti pembatalan pesanan, diskon manual, void item, atau buka laci kas).' : 'is used for quick authorization during POS operations (such as voiding orders, manual discounts, item voids, or opening the cash drawer).'}
              </div>

              {profile?.hasPin && (
                <div>
                  <label className="form-label" style={{ fontWeight: 700 }}>
                    {locale === 'id' ? 'PIN Lama atau Password Akun Saat Ini' : 'Current PIN or Password'}
                  </label>
                  <input
                    type="password"
                    value={currentPassOrPin}
                    onChange={(e) => setCurrentPassOrPin(e.target.value)}
                    className="form-control"
                    placeholder={locale === 'id' ? 'Masukkan PIN lama atau kata sandi login Anda' : 'Enter your old PIN or account password'}
                  />
                </div>
              )}

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'PIN Baru (4-6 Digit Angka)' : 'New PIN (4-6 Digits)'}
                </label>
                <input
                  type="password"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                  className="form-control"
                  placeholder={locale === 'id' ? 'Contoh: 123456' : 'Example: 123456'}
                  required
                />
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Konfirmasi PIN Baru' : 'Confirm New PIN'}
                </label>
                <input
                  type="password"
                  maxLength={6}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                  className="form-control"
                  placeholder={locale === 'id' ? 'Ketik ulang PIN baru' : 'Re-enter new PIN'}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '12px' }}>
                <button
                  type="submit"
                  disabled={savingPin}
                  className="btn btn-primary"
                >
                  {savingPin
                    ? (locale === 'id' ? '🔑 Menyimpan PIN...' : '🔑 Saving PIN...')
                    : (locale === 'id' ? '🔑 Simpan PIN Otorisasi' : '🔑 Save Authorization PIN')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
