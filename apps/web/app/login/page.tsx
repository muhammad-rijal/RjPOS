'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/theme-context';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 2FA OTP State
  const [isOtpStep, setIsOtpStep] = useState(false);
  const [tempToken, setTempToken] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [countdown, setCountdown] = useState(300);
  const [resendCooldown, setResendCooldown] = useState(0);

  const otpInputsRef = useRef<(HTMLInputElement | null)[]>([]);

  const { login, verifyLoginOtp, resendLoginOtp } = useAuth();
  const { locale, setLocale, t } = useI18n();
  const { theme, toggleTheme } = useTheme();

  // Countdown timer for OTP expiry
  useEffect(() => {
    let timer: any;
    if (isOtpStep && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [isOtpStep, countdown]);

  // Resend cooldown timer
  useEffect(() => {
    let timer: any;
    if (resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Focus first OTP input when step changes
  useEffect(() => {
    if (isOtpStep && otpInputsRef.current[0]) {
      setTimeout(() => {
        otpInputsRef.current[0]?.focus();
      }, 100);
    }
  }, [isOtpStep]);

  const getLocalizedErrorMessage = (rawError: any): string => {
    console.error('[RjPOS Login Error]', rawError);
    const msg = (
      typeof rawError === 'string'
        ? rawError
        : rawError?.message || rawError?.error || ''
    ).toLowerCase();

    if (
      msg.includes('invalid email or password') ||
      msg.includes('invalid credentials') ||
      msg.includes('unauthorized') ||
      msg.includes('401') ||
      msg.includes('password') ||
      msg.includes('email') ||
      msg.includes('not found') ||
      msg.includes('user')
    ) {
      return (
        t('login.invalidCredentials') ||
        (locale === 'id'
          ? 'Email atau kata sandi yang Anda masukkan salah. Silakan periksa kembali.'
          : 'Invalid email or password. Please check your credentials and try again.')
      );
    }
    if (msg.includes('too many') || msg.includes('rate limit') || msg.includes('429')) {
      return (
        t('login.tooManyAttempts') ||
        (locale === 'id'
          ? 'Terlalu banyak percobaan login gagal. Silakan tunggu beberapa menit.'
          : 'Too many failed login attempts. Please wait a few minutes before trying again.')
      );
    }
    if (msg.includes('deactivated') || msg.includes('inactive') || msg.includes('blocked')) {
      return (
        t('login.accountDeactivated') ||
        (locale === 'id'
          ? 'Akun Anda telah dinonaktifkan. Silakan hubungi Administrator sistem.'
          : 'Your account has been deactivated. Please contact system administrator.')
      );
    }
    if (
      msg.includes('network') ||
      msg.includes('fetch') ||
      msg.includes('failed to fetch') ||
      msg.includes('connection error') ||
      msg.includes('refused')
    ) {
      return (
        t('login.networkError') ||
        (locale === 'id'
          ? 'Gagal terhubung ke server backend API. Pastikan server API sedang berjalan.'
          : 'Unable to connect to the backend API server. Please check your network connection.')
      );
    }
    return (
      rawError?.message ||
      t('login.invalidCredentials') ||
      (locale === 'id'
        ? 'Email atau kata sandi yang Anda masukkan salah. Silakan periksa kembali.'
        : 'Invalid email or password. Please check your credentials and try again.')
    );
  };

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const errors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = t('login.emailRequired') || (locale === 'id' ? 'Alamat email wajib diisi.' : 'Email address is required.');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = t('login.emailInvalid') || (locale === 'id' ? 'Format alamat email tidak valid.' : 'Please enter a valid email address.');
    }

    if (!password) {
      errors.password = t('login.passwordRequired') || (locale === 'id' ? 'Kata sandi wajib diisi.' : 'Password is required.');
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError(t('login.emptyFields') || (locale === 'id' ? 'Harap masukkan email dan kata sandi.' : 'Please enter both email and password.'));
      return;
    }

    setFieldErrors({});
    setError(null);
    setInfoMessage(null);
    setIsSubmitting(true);

    try {
      const result = await login(trimmedEmail, password);
      if (result.requireOtp) {
        setIsOtpStep(true);
        setTempToken(result.tempToken);
        setMaskedEmail(result.maskedEmail);
        setCountdown(result.expiresInSeconds || 300);
        setResendCooldown(30);
        setOtpDigits(['', '', '', '', '', '']);
      }
    } catch (err: any) {
      setError(getLocalizedErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOtpDigitChange = (index: number, value: string) => {
    // Handle paste of full 6 digit string
    if (value.length > 1) {
      const cleaned = value.replace(/\D/g, '').slice(0, 6);
      if (cleaned.length > 0) {
        const newDigits = [...otpDigits];
        for (let i = 0; i < 6; i++) {
          newDigits[i] = cleaned[i] || '';
        }
        setOtpDigits(newDigits);
        const nextFocus = Math.min(cleaned.length, 5);
        otpInputsRef.current[nextFocus]?.focus();
        return;
      }
    }

    const digit = value.replace(/\D/g, '').slice(-1);
    const newDigits = [...otpDigits];
    newDigits[index] = digit;
    setOtpDigits(newDigits);

    // Auto move focus to next input
    if (digit && index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const fullOtp = otpDigits.join('');
    if (fullOtp.length !== 6) {
      setError((locale === 'id' ? 'Silakan masukkan 6-digit kode OTP lengkap.' : "Please enter the complete 6-digit OTP code."));
      return;
    }

    setError(null);
    setInfoMessage(null);
    setIsSubmitting(true);

    try {
      await verifyLoginOtp({
        tempToken,
        otpCode: fullOtp,
        rememberDevice,
        deviceName: navigator.userAgent.includes('Windows')
          ? 'Windows PC'
          : navigator.userAgent.includes('Mac')
          ? 'Mac'
          : 'Mobile Device',
      });
    } catch (err: any) {
      setError(err.message || 'Verifikasi kode OTP gagal.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setError(null);
    setInfoMessage(null);
    setIsSubmitting(true);

    try {
      const res = await resendLoginOtp(tempToken);
      setInfoMessage(res.message || (locale === 'id' ? 'Kode OTP baru telah dikirimkan ke email Anda.' : 'A new OTP code has been sent to your email.'));
      setResendCooldown(45);
      setCountdown(300);
      setOtpDigits(['', '', '', '', '', '']);
      otpInputsRef.current[0]?.focus();
    } catch (err: any) {
      setError(err.message || (locale === 'id' ? 'Gagal mengirim ulang OTP.' : 'Failed to resend OTP.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBackToLogin = () => {
    setIsOtpStep(false);
    setError(null);
    setInfoMessage(null);
    setOtpDigits(['', '', '', '', '', '']);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="login-page-container">
      {/* Left Panel: Brand Experience & Visual Showcase (Desktop/Tablet) */}
      <div className="login-hero-panel">
        {/* Glow backdrop decorative circle */}
        <div
          style={{
            position: 'absolute',
            width: '400px',
            height: '400px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(0, 210, 255, 0.25) 0%, transparent 70%)',
            top: '-100px',
            right: '-100px',
            filter: 'blur(40px)',
          }}
        />

        {/* Brand Logo Header */}
        <div style={{ position: 'relative', zIndex: 2 }}>
          <img
            src="/logo-rjpos.png"
            alt="RjPOS"
            style={{ height: '48px', maxWidth: '200px', width: 'auto', objectFit: 'contain', display: 'block' }}
          />
        </div>

        {/* Center Copy */}
        <div style={{ position: 'relative', zIndex: 2, maxWidth: '480px' }}>
          <span
            style={{
              display: 'inline-block',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              background: 'rgba(255, 255, 255, 0.12)',
              fontSize: '12px',
              fontWeight: 700,
              color: 'var(--brand-cyan)',
              marginBottom: '20px',
              letterSpacing: '0.05em',
            }}
          >
            {t('login.tagline')}
          </span>

          <h1 style={{ fontSize: '38px', lineHeight: 1.15, color: '#FFFFFF', marginBottom: '18px' }}>
            {t('login.heroTitle')}
          </h1>

          <p style={{ fontSize: '15px', color: '#CBD5E1', lineHeight: 1.6, marginBottom: '32px' }}>
            {t('login.heroDesc')}
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div
              style={{
                padding: '16px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <span style={{ fontSize: '20px', fontWeight: 700, color: 'var(--brand-cyan)' }}>
                {t('login.feature1Title')}
              </span>
              <p style={{ fontSize: '12px', color: '#94A3B8', marginTop: '4px' }}>
                {t('login.feature1Desc')}
              </p>
            </div>

            <div
              style={{
                padding: '16px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <span style={{ fontSize: '20px', fontWeight: 700, color: 'var(--brand-cyan)' }}>
                {t('login.feature2Title')}
              </span>
              <p style={{ fontSize: '12px', color: '#94A3B8', marginTop: '4px' }}>
                {t('login.feature2Desc')}
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{ position: 'relative', zIndex: 2, fontSize: '12px', color: '#94A3B8' }}>
          {t('login.copyright')}
        </div>
      </div>

      {/* Right Panel: Login & 2FA Verification Form */}
      <div className="login-form-panel">
        {/* Top Right Controls: Theme Toggle & Language Switcher */}
        <div
          style={{
            position: 'absolute',
            top: '20px',
            right: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            className="btn btn-ghost btn-sm"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            style={{
              padding: '6px 10px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-subtle)',
              color: 'var(--text-main)',
              fontSize: '14px',
              lineHeight: 1,
            }}
          >
            {theme === 'dark' ? '🌙' : '☀️'}
          </button>

          {/* Language Switcher */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              background: 'var(--bg-subtle)',
              borderRadius: 'var(--radius-full)',
              padding: '2px',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setLocale('en')}
              style={{
                border: 'none',
                background: locale === 'en' ? 'var(--brand-blue)' : 'transparent',
                color: locale === 'en' ? '#FFFFFF' : 'var(--text-muted)',
                borderRadius: 'var(--radius-full)',
                padding: '3px 9px',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLocale('id')}
              style={{
                border: 'none',
                background: locale === 'id' ? 'var(--brand-blue)' : 'transparent',
                color: locale === 'id' ? '#FFFFFF' : 'var(--text-muted)',
                borderRadius: 'var(--radius-full)',
                padding: '3px 9px',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              ID
            </button>
          </div>
        </div>

        <div className="login-form-card">
          {/* Mobile-only logo */}
          <div className="login-mobile-logo" style={{ marginBottom: '24px', textAlign: 'center' }}>
            <img
              src="/logo-rjpos.png"
              alt="RjPOS"
              style={{ height: '42px', maxWidth: '180px', width: 'auto', display: 'inline-block' }}
            />
          </div>

          {!isOtpStep ? (
            /* STEP 1: Email & Password Form */
            <>
              <div style={{ marginBottom: '28px' }}>
                <h2 style={{ fontSize: '26px', color: 'var(--text-main)', marginBottom: '6px' }}>
                  {t('login.welcomeBack')}
                </h2>
                <p style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
                  {t('login.prompt')}
                </p>
              </div>

              {/* Error Banner */}
              {error && (
                <div
                  role="alert"
                  style={{
                    padding: '12px 16px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'rgba(239, 68, 68, 0.12)',
                    border: '1px solid rgba(239, 68, 68, 0.4)',
                    color: '#EF4444',
                    fontSize: '13px',
                    fontWeight: 600,
                    marginBottom: '20px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    boxShadow: '0 2px 8px rgba(239, 68, 68, 0.15)',
                    animation: 'shake 0.3s ease-in-out',
                  }}
                >
                  <div style={{ flex: 1, lineHeight: 1.4 }}>{error}</div>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#EF4444',
                      cursor: 'pointer',
                      fontSize: '14px',
                      padding: '0 4px',
                      opacity: 0.8,
                    }}
                    title={locale === 'id' ? 'Tutup pesan' : 'Dismiss'}
                  >
                    ✕
                  </button>
                </div>
              )}

              <form noValidate onSubmit={handleLogin}>
                <div className="form-group" style={{ marginBottom: '16px' }}>
                  <label className="form-label" htmlFor="email">
                    {t('login.emailLabel')} <span style={{ color: '#EF4444' }}>*</span>
                  </label>
                  <input
                    id="email"
                    type="email"
                    className={`form-input ${fieldErrors.email ? 'is-invalid' : ''}`}
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                      if (error) setError(null);
                    }}
                    autoComplete="email"
                    aria-invalid={!!fieldErrors.email}
                    aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  />
                  {fieldErrors.email && (
                    <p
                      id="email-error"
                      role="alert"
                      style={{
                        fontSize: '12px',
                        color: '#EF4444',
                        fontWeight: 600,
                        margin: '6px 0 0',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        animation: 'fadeIn 0.2s ease-in-out',
                      }}
                    >
                      <span aria-hidden="true">⚠️</span>
                      <span>{fieldErrors.email}</span>
                    </p>
                  )}
                </div>

                <div className="form-group" style={{ marginBottom: '20px' }}>
                  <label className="form-label" htmlFor="password">
                    {t('login.passwordLabel')} <span style={{ color: '#EF4444' }}>*</span>
                  </label>
                  <input
                    id="password"
                    type="password"
                    className={`form-input ${fieldErrors.password ? 'is-invalid' : ''}`}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
                      if (error) setError(null);
                    }}
                    autoComplete="current-password"
                    aria-invalid={!!fieldErrors.password}
                    aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                  />
                  {fieldErrors.password && (
                    <p
                      id="password-error"
                      role="alert"
                      style={{
                        fontSize: '12px',
                        color: '#EF4444',
                        fontWeight: 600,
                        margin: '6px 0 0',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        animation: 'fadeIn 0.2s ease-in-out',
                      }}
                    >
                      <span aria-hidden="true">⚠️</span>
                      <span>{fieldErrors.password}</span>
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-lg"
                  disabled={isSubmitting}
                  style={{ width: '100%', marginTop: '4px' }}
                >
                  {isSubmitting ? t('login.verifying') : t('login.signInBtn')}
                </button>
              </form>
            </>
          ) : (
            /* STEP 2: 2FA Email OTP Verification */
            <>
              <div style={{ marginBottom: '24px' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: 'var(--radius-full)', background: 'rgba(2, 132, 199, 0.1)', color: '#0284C7', fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>
                  Autentikasi 2 Faktor (2FA)
                </div>
                <h2 style={{ fontSize: '24px', color: 'var(--text-main)', marginBottom: '6px' }}>
                  Masukkan Kode OTP
                </h2>
                <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Kode verifikasi 6-digit telah dikirimkan ke email <strong style={{ color: 'var(--text-main)' }}>{maskedEmail}</strong>.
                </p>
              </div>

              {/* Info / Success banner */}
              {infoMessage && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid #10B981',
                    color: '#059669',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    marginBottom: '16px',
                  }}
                >
                  {infoMessage}
                </div>
              )}

              {/* Error Banner */}
              {error && (
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--color-danger-bg, #FEF2F2)',
                    border: '1px solid var(--color-danger, #EF4444)',
                    color: 'var(--color-danger, #EF4444)',
                    fontSize: '13px',
                    fontWeight: 600,
                    marginBottom: '20px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleVerifyOtp}>
                {/* 6-digit OTP Inputs */}
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginBottom: '20px' }}>
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpInputsRef.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={idx === 0 ? 6 : 1}
                      value={digit}
                      onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      style={{
                        width: '44px',
                        height: '52px',
                        textAlign: 'center',
                        fontSize: '22px',
                        fontWeight: 700,
                        fontFamily: 'monospace',
                        borderRadius: 'var(--radius-md)',
                        border: digit ? '2px solid var(--brand-blue, #0284C7)' : '1px solid var(--border-subtle)',
                        background: 'var(--bg-subtle)',
                        color: 'var(--text-main)',
                        outline: 'none',
                        transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                      }}
                    />
                  ))}
                </div>

                {/* Expiry Countdown & Resend Option */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', fontSize: '12.5px' }}>
                  <span style={{ color: countdown < 60 ? '#EF4444' : 'var(--text-muted)' }}>
                    Berlaku: <strong>{formatTime(countdown)}</strong>
                  </span>

                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={resendCooldown > 0 || isSubmitting}
                    style={{
                      border: 'none',
                      background: 'none',
                      color: resendCooldown > 0 ? 'var(--text-muted)' : 'var(--brand-blue)',
                      fontWeight: 700,
                      cursor: resendCooldown > 0 ? 'not-allowed' : 'pointer',
                      fontSize: '12.5px',
                    }}
                  >
                    {resendCooldown > 0 ? `Kirim Ulang (${resendCooldown}s)` : (locale === 'id' ? 'Kirim Ulang OTP' : 'Resend OTP')}
                  </button>
                </div>

                {/* Remember this Device (30 Days) */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '24px', padding: '10px 12px', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
                  <input
                    type="checkbox"
                    id="rememberDevice"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                  />
                  <label htmlFor="rememberDevice" style={{ fontSize: '13px', color: 'var(--text-main)', cursor: 'pointer', userSelect: 'none' }}>
                    Ingat perangkat ini (Bypass 2FA selama 30 hari)
                  </label>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-lg"
                  disabled={isSubmitting || otpDigits.join('').length !== 6}
                  style={{ width: '100%', marginBottom: '14px' }}
                >
                  {isSubmitting ? 'Memverifikasi...' : 'Verifikasi & Masuk'}
                </button>

                <button
                  type="button"
                  onClick={handleBackToLogin}
                  className="btn btn-ghost"
                  style={{ width: '100%', fontSize: '13px', color: 'var(--text-muted)' }}
                >
                  ← Kembali ke Login
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
