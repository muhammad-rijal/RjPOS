'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useI18n } from '@/lib/i18n';
import { hardwareManager, HardwareSettings, soundSynthesizer } from '@/lib/hardware';
import { useToast } from '@/lib/toast-context';
import { useAuth } from '@/lib/auth-context';
import { ModalPortal } from '@/components/common/Modal';
import { generateBarcode128Svg } from '@/lib/barcode-svg';

interface HardwareSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  locale?: 'id' | 'en';
  isRestaurantOutlet?: boolean;
}

export function HardwareSettingsModal({ isOpen, onClose, locale: propLocale, isRestaurantOutlet: propIsRestaurant }: HardwareSettingsModalProps) {
  const { locale: contextLocale } = useI18n();
  const locale = propLocale || contextLocale || 'id';
  const { showToast } = useToast();
  const { activeOutlet } = useAuth();
  const isRestaurantOutlet = propIsRestaurant !== undefined ? Boolean(propIsRestaurant) : ((activeOutlet as any)?.outletType === 'RESTAURANT');
  const [settings, setSettings] = useState<HardwareSettings>(hardwareManager.getSettings());
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [isSampleReceiptOpen, setIsSampleReceiptOpen] = useState(false);

  // Barcode Test Sandbox State
  const [testBarcodeValue, setTestBarcodeValue] = useState('');
  const [scannedHistory, setScannedHistory] = useState<Array<{ code: string; time: string; speedMs?: number }>>([]);
  const lastKeyTimeRef = useRef<number>(0);
  const testInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setSettings(hardwareManager.getSettings());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUpdate = (updates: Partial<HardwareSettings>) => {
    const updated = { ...settings, ...updates };
    setSettings(updated);
    hardwareManager.updateSettings(updates);
  };

  const handleConnectUsb = async () => {
    setLoadingAction('usb');
    try {
      const res = await hardwareManager.connectWebUsb();
      if (res.success) {
        setSettings(hardwareManager.getSettings());
        showToast(
          locale === 'id'
            ? `Thermal Printer USB berhasil terhubung: ${res.deviceName}`
            : `USB Thermal Printer connected: ${res.deviceName}`,
          'success'
        );
      } else if (!res.cancelled) {
        showToast(res.error || (locale === 'id' ? 'Gagal menghubungkan USB printer' : 'Failed to connect USB printer'), 'error');
      }
    } catch (e: any) {
      if (!hardwareManager.isWebUsbSupported()) {
        showToast(e.message || 'Error koneksi USB', 'error');
      }
    } finally {
      setLoadingAction(null);
    }
  };

  const handleConnectBluetooth = async (showAll: boolean = false) => {
    setLoadingAction(showAll ? 'bt_all' : 'bt');
    try {
      const res = await hardwareManager.connectWebBluetooth(showAll);
      if (res.success) {
        setSettings(hardwareManager.getSettings());
        showToast(
          locale === 'id'
            ? `Thermal Printer Bluetooth berhasil terhubung: ${res.deviceName}`
            : `Bluetooth Thermal Printer connected: ${res.deviceName}`,
          'success'
        );
      } else if (!res.cancelled) {
        showToast(res.error || (locale === 'id' ? 'Gagal menghubungkan Bluetooth printer' : 'Failed to connect Bluetooth printer'), 'error');
      }
    } catch (e: any) {
      if (!hardwareManager.isWebBluetoothSupported()) {
        showToast(e.message || 'Error koneksi Bluetooth', 'error');
      }
    } finally {
      setLoadingAction(null);
    }
  };

  const handleConnectSerial = async () => {
    setLoadingAction('serial');
    try {
      const res = await hardwareManager.connectWebSerial();
      if (res.success) {
        setSettings(hardwareManager.getSettings());
        showToast(
          locale === 'id'
            ? `Thermal Printer Serial COM berhasil terhubung: ${res.deviceName}`
            : `Serial COM Printer connected: ${res.deviceName}`,
          'success'
        );
      } else if (!res.cancelled) {
        showToast(res.error || (locale === 'id' ? 'Gagal menghubungkan Serial COM printer' : 'Failed to connect Serial COM printer'), 'error');
      }
    } catch (e: any) {
      if (!hardwareManager.isWebSerialSupported()) {
        showToast(e.message || 'Error koneksi Serial COM', 'error');
      }
    } finally {
      setLoadingAction(null);
    }
  };

  const handleResetToSystem = () => {
    handleUpdate({
      connectionType: 'SYSTEM_DIALOG',
      pairedDeviceName: undefined,
    });
    showToast(
      locale === 'id'
        ? 'Mode cetak direset ke Dialog Browser Standar (window.print)'
        : 'Print mode reset to Standard Browser Dialog',
      'info'
    );
  };

  const handleTestConnection = async () => {
    setLoadingAction('test_connection');
    try {
      const res = await hardwareManager.testConnection();
      if (res.success) {
        showToast(
          res.message || (locale === 'id' ? 'Printer berhasil terhubung!' : 'Printer connected successfully!'),
          'success'
        );
      } else {
        showToast(res.error || (locale === 'id' ? 'Koneksi printer gagal' : 'Printer connection failed'), 'error');
      }
    } catch (e: any) {
      showToast(e.message || 'Error uji koneksi', 'error');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleTestPrint = async () => {
    // Open sample receipt preview modal so user can inspect sample data & print cleanly without blank screen
    setIsSampleReceiptOpen(true);

    if (settings.connectionType !== 'SYSTEM_DIALOG') {
      setLoadingAction('test_print');
      try {
        const res = await hardwareManager.testPrint(isRestaurantOutlet);
        if (res.success) {
          showToast(
            locale === 'id' ? 'Struk uji cetak ESC/POS berhasil dikirim ke printer!' : 'Test print sent successfully!',
            'success'
          );
        } else {
          showToast(res.error || (locale === 'id' ? 'Gagal mengirim uji cetak ke printer fisik' : 'Failed to send test print to physical printer'), 'error');
        }
      } catch (e: any) {
        showToast(e.message || 'Error uji cetak', 'error');
      } finally {
        setLoadingAction(null);
      }
    }
  };

  const handleTestDrawer = async () => {
    setLoadingAction('test_drawer');
    try {
      const res = await hardwareManager.kickCashDrawer();
      if (res.success) {
        showToast(
          locale === 'id' ? 'Sinyal buka laci kasir berhasil dikirim!' : 'Cash drawer kick signal sent!',
          'success'
        );
      } else {
        showToast(res.error || (locale === 'id' ? 'Gagal membuka laci kasir' : 'Failed to open cash drawer'), 'error');
      }
    } catch (e: any) {
      showToast(e.message || 'Error sinyal laci kasir', 'error');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleTestAudio = () => {
    soundSynthesizer.playScanSuccess();
    setTimeout(() => {
      soundSynthesizer.playCashDrawerChime();
    }, 200);
    showToast(locale === 'id' ? 'Suara audio synthesizer diuji' : 'Audio synthesizer tested', 'info');
  };

  const handleOpenCfd = () => {
    if (typeof window !== 'undefined') {
      window.open('/pos/display', 'rjpos_customer_display', 'width=1024,height=768');
    }
  };

  // Barcode Test Sandbox Handler
  const handleTestBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const now = performance.now();
    const interval = now - lastKeyTimeRef.current;
    lastKeyTimeRef.current = now;

    if (e.key === 'Enter') {
      e.preventDefault();
      const code = testBarcodeValue.trim();
      if (code) {
        if (settings.barcodeBeepSound) {
          soundSynthesizer.playScanSuccess();
        }
        setScannedHistory((prev) => [
          {
            code,
            time: new Date().toLocaleTimeString('id-ID'),
            speedMs: Math.round(interval),
          },
          ...prev.slice(0, 4),
        ]);
        setTestBarcodeValue('');
      }
    }
  };

  const isUsbSupported = hardwareManager.isWebUsbSupported();
  const isBtSupported = hardwareManager.isWebBluetoothSupported();
  const isSerialSupported = hardwareManager.isWebSerialSupported();

  return (
    <>
      <ModalPortal isOpen={isOpen} onClose={onClose}>
        <div
          className="modal-card modal-card-lg"
          style={{
            maxWidth: '780px',
            width: '100%',
            maxHeight: '92vh',
            overflowY: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
        {/* Modal Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '20px',
            borderBottom: '1px solid var(--border-subtle, #e2e8f0)',
            paddingBottom: '14px',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.3rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              {locale === 'id' ? 'Pengaturan Perangkat Keras Terminal (Hardware)' : 'Terminal Hardware Settings'}
            </h2>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: 'var(--text-muted, #64748b)' }}>
              {locale === 'id'
                ? 'Konfigurasi tersimpan lokal pada laptop/device ini (tidak mempengaruhi device kasir lain).'
                : 'Configuration is saved locally on this device (isolated from other cashier devices).'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="btn btn-ghost"
            style={{ fontSize: '1.25rem', padding: '6px 12px', cursor: 'pointer', border: 'none', background: 'transparent' }}
          >
            ✕
          </button>
        </div>

        {/* ========================================================================= */}
        {/* CARD 1: THERMAL RECEIPT PRINTER */}
        {/* ========================================================================= */}
        <div
          className="card"
          style={{
            background: 'var(--bg-card, #f8fafc)',
            border: '1px solid var(--border-subtle, #e2e8f0)',
            borderRadius: '12px',
            padding: '18px',
            marginBottom: '18px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>{locale === 'id' ? 'Printer Struk Thermal (ESC/POS)' : 'Thermal Receipt Printer'}</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)', marginTop: '2px' }}>
                {locale === 'id'
                  ? 'Koneksi langsung tanpa pop-up dialog cetak via USB, Bluetooth, atau Serial.'
                  : 'Direct raw byte streaming via USB, Bluetooth, or Serial port.'}
              </div>
            </div>

            {/* Status Pill */}
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                padding: '4px 10px',
                borderRadius: '20px',
                backgroundColor: settings.connectionType === 'SYSTEM_DIALOG' ? 'rgba(100, 116, 139, 0.15)' : 'var(--color-success-bg)',
                color: settings.connectionType === 'SYSTEM_DIALOG' ? 'var(--text-muted)' : 'var(--color-success-text)',
                border: `1px solid ${settings.connectionType === 'SYSTEM_DIALOG' ? 'var(--border-strong)' : 'var(--color-success)'}`,
              }}
            >
              {settings.connectionType === 'WEB_USB' && `USB: ${settings.pairedDeviceName || 'Connected'}`}
              {settings.connectionType === 'WEB_BLUETOOTH' && `Bluetooth: ${settings.pairedDeviceName || 'Connected'}`}
              {settings.connectionType === 'WEB_SERIAL' && `Serial: ${settings.pairedDeviceName || 'Connected'}`}
              {settings.connectionType === 'NETWORK_WIFI' && `WiFi/LAN: ${settings.networkPrinterIp || (locale === 'id' ? 'Belum diisi' : 'Not set')}`}
              {settings.connectionType === 'SYSTEM_DIALOG' && (locale === 'id' ? 'Dialog Sistem Browser' : 'Browser Dialog')}
            </span>
          </div>

          {/* Connection Mode Buttons */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '8px' }}>
              {locale === 'id' ? 'Pilih Jalur Koneksi Printer:' : 'Select Printer Interface:'}
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '8px' }}>
              <button
                type="button"
                onClick={handleConnectUsb}
                disabled={loadingAction === 'usb'}
                className={`btn ${settings.connectionType === 'WEB_USB' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '10px 8px', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <span style={{ fontWeight: 600 }}>WebUSB (Kabel)</span>
                <span style={{ fontSize: '0.68rem', opacity: 0.8 }}>{isUsbSupported ? 'Siap (Chrome/Edge)' : (locale === 'id' ? 'Tidak Didukung' : 'Not Supported')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleConnectBluetooth(false)}
                disabled={loadingAction === 'bt' || loadingAction === 'bt_all'}
                className={`btn ${settings.connectionType === 'WEB_BLUETOOTH' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '10px 8px', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <span style={{ fontWeight: 600 }}>Bluetooth (BLE)</span>
                <span style={{ fontSize: '0.68rem', opacity: 0.8 }}>{isBtSupported ? 'Panda/Iware/PT210' : (locale === 'id' ? 'Tidak Didukung' : 'Not Supported')}</span>
              </button>

              <button
                type="button"
                onClick={handleConnectSerial}
                disabled={loadingAction === 'serial'}
                className={`btn ${settings.connectionType === 'WEB_SERIAL' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '10px 8px', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <span style={{ fontWeight: 600 }}>Serial COM</span>
                <span style={{ fontSize: '0.68rem', opacity: 0.8 }}>{isSerialSupported ? 'Virtual COM' : (locale === 'id' ? 'Tidak Didukung' : 'Not Supported')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleUpdate({ connectionType: 'NETWORK_WIFI', pairedDeviceName: settings.networkPrinterIp || 'WiFi Printer' })}
                className={`btn ${settings.connectionType === 'NETWORK_WIFI' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '10px 8px', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <span style={{ fontWeight: 600 }}>WiFi / LAN IP</span>
                <span style={{ fontSize: '0.68rem', opacity: 0.8 }}>Network ESC/POS</span>
              </button>

              <button
                type="button"
                onClick={handleResetToSystem}
                className={`btn ${settings.connectionType === 'SYSTEM_DIALOG' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '10px 8px', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <span style={{ fontWeight: 600 }}>Dialog Standar</span>
                <span style={{ fontSize: '0.68rem', opacity: 0.8 }}>Universal</span>
              </button>
            </div>

            {/* WiFi / Network IP Configuration Box */}
            {settings.connectionType === 'NETWORK_WIFI' && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-subtle, #e2e8f0)',
                  background: 'var(--bg-surface, #ffffff)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  {locale === 'id' ? 'Konfigurasi Printer Thermal WiFi / LAN' : 'WiFi / LAN Printer Configuration'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                      {locale === 'id' ? "Alamat IP Printer WiFi / LAN" : "WiFi / LAN Printer IP Address"}
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      style={{ fontSize: '0.85rem', padding: '6px 10px' }}
                      placeholder={locale === 'id' ? "Contoh: 192.168.1.200" : "Example: 192.168.1.200"}
                      value={settings.networkPrinterIp || ''}
                      onChange={(e) =>
                        handleUpdate({
                          networkPrinterIp: e.target.value.trim(),
                          pairedDeviceName: e.target.value.trim() ? `WiFi: ${e.target.value.trim()}` : undefined,
                        })
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                      Port RAW (Default: 9100)
                    </label>
                    <input
                      type="number"
                      className="form-input"
                      style={{ fontSize: '0.85rem', padding: '6px 10px' }}
                      placeholder="9100"
                      value={settings.networkPrinterPort || 9100}
                      onChange={(e) =>
                        handleUpdate({
                          networkPrinterPort: Number(e.target.value) || 9100,
                        })
                      }
                    />
                  </div>
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Pastikan tablet/komputer kasir berada pada jaringan WiFi atau switch LAN yang sama dengan printer thermal." : "Make sure the cashier tablet/computer is on the same WiFi network or LAN switch as the thermal printer."}
                </div>
              </div>
            )}

            {/* Helper Action for Unbranded / Custom Named Bluetooth Printers */}
            <div style={{ marginTop: '8px', fontSize: '0.75rem', color: 'var(--text-muted, #64748b)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
              <span>{locale === 'id' ? "Filter pintar aktif untuk printer thermal standar." : "Smart filter active for standard thermal printers."}</span>
              <button
                type="button"
                onClick={() => handleConnectBluetooth(true)}
                disabled={loadingAction === 'bt_all'}
                style={{ background: 'transparent', border: 'none', color: 'var(--brand-ocean, #0284c7)', cursor: 'pointer', padding: 0, textDecoration: 'underline', fontSize: '0.75rem', fontWeight: 600 }}
              >
                {locale === 'id' ? 'Printer merk lain / Unbranded? Pindai Semua Sinyal' : 'Unbranded printer? Scan all signals'}
              </button>
            </div>
          </div>

          {/* Paper Width & Actions */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', borderTop: '1px dashed var(--border-subtle, #e2e8f0)', paddingTop: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{locale === 'id' ? 'Lebar Kertas:' : 'Paper Width:'}</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => handleUpdate({ paperWidth: 58 })}
                  className={`btn btn-sm ${settings.paperWidth === 58 ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ fontSize: '0.78rem', padding: '4px 10px' }}
                >
                  58 mm (32 Kolom)
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdate({ paperWidth: 80 })}
                  className={`btn btn-sm ${settings.paperWidth === 80 ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ fontSize: '0.78rem', padding: '4px 10px' }}
                >
                  80 mm (48 Kolom)
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={loadingAction === 'test_connection'}
                className="btn btn-secondary btn-sm"
                style={{ fontSize: '0.8rem', padding: '6px 14px', fontWeight: 600 }}
              >
                {loadingAction === 'test_connection'
                  ? (locale === 'id' ? 'Menguji...' : 'Testing...')
                  : (locale === 'id' ? 'Uji Koneksi (Test Connection)' : 'Test Connection')}
              </button>
              <button
                type="button"
                onClick={handleTestPrint}
                disabled={loadingAction === 'test_print'}
                className="btn btn-secondary btn-sm"
                style={{ fontSize: '0.8rem', padding: '6px 14px', fontWeight: 600 }}
              >
                {loadingAction === 'test_print'
                  ? (locale === 'id' ? 'Mencetak...' : 'Printing...')
                  : (locale === 'id' ? 'Uji Cetak (Test Print)' : 'Test Print')}
              </button>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* CARD 2: CASH DRAWER (LACI UANG) */}
        {/* ========================================================================= */}
        <div
          className="card"
          style={{
            background: 'var(--bg-card, #f8fafc)',
            border: '1px solid var(--border-subtle, #e2e8f0)',
            borderRadius: '12px',
            padding: '18px',
            marginBottom: '18px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <div>
              <div style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>{locale === 'id' ? 'Laci Uang Kasir (Cash Drawer Kick)' : 'Cash Drawer Auto-Kick'}</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)', marginTop: '2px' }}>
                {locale === 'id'
                  ? 'Kirim sinyal pulsa RJ11/RJ12 melalui printer thermal saat pembayaran tunai selesai.'
                  : 'Send pulse signal via thermal printer RJ11 port upon cash payment completion.'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleTestDrawer}
              disabled={loadingAction === 'test_drawer'}
              className="btn btn-secondary btn-sm"
              style={{ fontSize: '0.8rem', padding: '6px 14px', fontWeight: 600 }}
            >
              {locale === 'id' ? 'Uji Buka Laci' : 'Test Kick'}
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', background: 'var(--bg-surface, #ffffff)', padding: '12px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle, #e2e8f0)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={settings.autoKickDrawerOnCash}
                onChange={(e) => handleUpdate({ autoKickDrawerOnCash: e.target.checked })}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              <span>{locale === 'id' ? 'Otomatis Buka Laci saat Pembayaran Tunai (Cash / Split Cash)' : 'Auto-kick drawer on Cash payments'}</span>
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)' }}>Sinyal Pulsa:</span>
              <button
                type="button"
                onClick={() => handleUpdate({ drawerPin: 2 })}
                className={`btn btn-xs ${settings.drawerPin === 2 ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '0.75rem', padding: '3px 8px' }}
              >
                Pin 2 (Standar Epson)
              </button>
              <button
                type="button"
                onClick={() => handleUpdate({ drawerPin: 5 })}
                className={`btn btn-xs ${settings.drawerPin === 5 ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '0.75rem', padding: '3px 8px' }}
              >
                Pin 5
              </button>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* CARD 3: BARCODE SCANNER (PEMINDAI BARCODE) */}
        {/* ========================================================================= */}
        <div
          className="card"
          style={{
            background: 'var(--bg-card, #f8fafc)',
            border: '1px solid var(--border-subtle, #e2e8f0)',
            borderRadius: '12px',
            padding: '18px',
            marginBottom: '18px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>{locale === 'id' ? 'Pemindai Barcode (USB / Bluetooth Barcode Scanner)' : 'Barcode Scanner (HID Wedge)'}</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)', marginTop: '2px' }}>
                {locale === 'id'
                  ? 'Mendeteksi tembakan barcode laser/optik secara global tanpa perlu mengklik kolom pencarian.'
                  : 'Captures fast optical/laser scanner keystrokes globally from anywhere in the POS screen.'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleTestAudio}
              className="btn btn-secondary btn-sm"
              style={{ fontSize: '0.8rem', padding: '5px 12px' }}
            >
              {locale === 'id' ? 'Uji Suara Beep' : 'Test Audio'}
            </button>
          </div>

          {/* Barcode Configuration Options */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '16px' }}>
            {/* Toggle Global Listener */}
            <div style={{ background: 'var(--bg-surface, #ffffff)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle, #e2e8f0)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={settings.barcodeScannerEnabled}
                  onChange={(e) => handleUpdate({ barcodeScannerEnabled: e.target.checked })}
                  style={{ width: '16px', height: '16px' }}
                />
                <span>{locale === 'id' ? 'Aktifkan Listener Global' : 'Enable Global Scanner'}</span>
              </label>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted, #64748b)', marginTop: '4px', paddingLeft: '24px' }}>
                {locale === 'id' ? 'Bisa scan langsung tanpa klik kotak pencarian' : 'Scan directly without focusing input'}
              </div>
            </div>

            {/* Toggle Sound */}
            <div style={{ background: 'var(--bg-surface, #ffffff)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle, #e2e8f0)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={settings.barcodeBeepSound}
                  onChange={(e) => handleUpdate({ barcodeBeepSound: e.target.checked })}
                  style={{ width: '16px', height: '16px' }}
                />
                <span>{locale === 'id' ? 'Suara Beep Konfirmasi' : 'Beep Audio Feedback'}</span>
              </label>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted, #64748b)', marginTop: '4px', paddingLeft: '24px' }}>
                {locale === 'id' ? 'Bunyi nada 1800Hz saat barcode terbaca' : 'Crisp synthesizer tone on scan'}
              </div>
            </div>

            {/* Burst Timing Interval */}
            <div style={{ background: 'var(--bg-surface, #ffffff)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle, #e2e8f0)' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px' }}>
                {locale === 'id' ? 'Batas Kecepatan Burst' : 'Burst Rate Threshold'}
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                {[35, 50, 75].map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    onClick={() => handleUpdate({ barcodeMaxIntervalMs: ms })}
                    className={`btn btn-xs ${settings.barcodeMaxIntervalMs === ms ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ flex: 1, fontSize: '0.75rem', padding: '4px 6px' }}
                  >
                    {ms}ms {ms === 35 ? '(Fast)' : ms === 50 ? '(Normal)' : '(Relax)'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Live Barcode Test Sandbox */}
          <div
            style={{
              background: 'var(--bg-surface, #ffffff)',
              border: '1.5px dashed var(--brand-ocean, #0284c7)',
              borderRadius: '10px',
              padding: '14px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--brand-ocean, #0284c7)' }}>
                {locale === 'id' ? 'Area Uji Coba Pemindai Barcode (Live Sandbox)' : 'Live Barcode Test Sandbox'}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted, #64748b)' }}>
                {locale === 'id' ? 'Arahkan scanner atau ketik & tekan Enter' : 'Aim scanner or type & press Enter'}
              </span>
            </div>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
              <input
                ref={testInputRef}
                type="text"
                className="form-control"
                style={{ height: '38px', fontSize: '14px', fontFamily: 'var(--font-mono, monospace)' }}
                placeholder={locale === 'id' ? 'Tembakkan scanner barcode ke sini...' : 'Scan barcode here to test...'}
                value={testBarcodeValue}
                onChange={(e) => setTestBarcodeValue(e.target.value)}
                onKeyDown={handleTestBarcodeKeyDown}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  if (testBarcodeValue.trim()) {
                    if (settings.barcodeBeepSound) soundSynthesizer.playScanSuccess();
                    setScannedHistory((prev) => [
                      { code: testBarcodeValue.trim(), time: new Date().toLocaleTimeString('id-ID'), speedMs: 40 },
                      ...prev.slice(0, 4),
                    ]);
                    setTestBarcodeValue('');
                  }
                }}
              >
                Uji
              </button>
            </div>

            {/* Scanned Log History */}
            {scannedHistory.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted, #64748b)', fontWeight: 600 }}>
                  {locale === 'id' ? 'Hasil Barcode Terbaca:' : 'Scanned Barcode Results:'}
                </span>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {scannedHistory.map((item, idx) => (
                    <span
                      key={idx}
                      style={{
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono, monospace)',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: 'var(--color-success-bg)',
                        color: '#065f46',
                        border: '1px solid #10b981',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <span>✓ {item.code}</span>
                      <span style={{ fontSize: '0.68rem', opacity: 0.75 }}>({item.time})</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* CARD 4: CUSTOMER FACING DISPLAY (CFD / LAYAR KEDUA) */}
        {/* ========================================================================= */}
        <div
          className="card"
          style={{
            background: 'var(--bg-card, #f8fafc)',
            border: '1px solid var(--border-subtle, #e2e8f0)',
            borderRadius: '12px',
            padding: '18px',
            marginBottom: '20px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>{locale === 'id' ? 'Layar Monitor Kedua Pelanggan (Customer Display / CFD)' : 'Customer Facing Display (CFD)'}</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)', marginTop: '2px' }}>
                {locale === 'id'
                  ? 'Sinkronisasi realtime 0ms via BroadcastChannel untuk monitor menghadap pembeli (QRIS dinamis & live keranjang).'
                  : 'Realtime 0ms screen sync via BroadcastChannel for secondary pole display / monitor.'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenCfd}
              className="btn btn-secondary btn-sm"
              style={{ fontSize: '0.8rem', padding: '6px 14px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <span>{locale === 'id' ? 'Buka Layar CFD (Window Baru)' : 'Launch CFD Window'}</span>
            </button>
          </div>
        </div>

        {/* Modal Footer */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid var(--border-subtle, #e2e8f0)', paddingTop: '16px' }}>
          <button onClick={onClose} className="btn btn-primary" style={{ padding: '8px 28px', fontWeight: 700 }}>
            {locale === 'id' ? 'Tutup & Simpan Pengaturan' : 'Save & Close'}
          </button>
        </div>
      </div>
    </ModalPortal>

    {/* =====================================================================
        MODAL PREVIEW STRUK SAMPLE TEST PRINT (ELIMINATES BLANK WHITE SCREEN)
       ===================================================================== */}
    <ModalPortal isOpen={isSampleReceiptOpen} onClose={() => setIsSampleReceiptOpen(false)}>
        <div
          className="modal-card"
          style={{
            maxWidth: '460px',
            width: '100%',
            maxHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            background: 'var(--bg-surface)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header (No-Print) */}
          <div
            className="card-header no-print"
            style={{
              padding: '14px 18px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700 }}>
                  {locale === 'id' ? 'Uji Cetak Struk (Data Sample)' : 'Test Print Receipt (Sample Data)'}
                </h4>
                <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? 'Format contoh struk thermal dengan data dummy (bukan produk asli)' : 'Sample dummy receipt with mock values'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsSampleReceiptOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ width: '28px', height: '28px', padding: 0 }}
            >
              ✕
            </button>
          </div>

          {/* Body: Thermal Printable Container */}
          <div style={{ padding: '16px', overflowY: 'auto', flex: 1, background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'center' }}>
            <div
              id="test-receipt-printable"
              className="printable-thermal"
              style={{
                width: settings.paperWidth === 58 ? '220px' : '300px',
                background: '#ffffff', /* printable thermal paper */
                color: '#000000',
                padding: '16px 14px',
                borderRadius: '6px',
                boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                fontFamily: 'monospace, "Courier New", Courier',
                fontSize: settings.paperWidth === 58 ? '10px' : '11px',
                lineHeight: 1.4,
              }}
            >
              {/* Kop Outlet Sample */}
              <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                <div style={{ fontWeight: 700, fontSize: '14px', letterSpacing: '0.5px' }}>OUTLET SAMPLE RJPOS</div>
                <div style={{ fontSize: '9px', color: 'var(--text-muted)' }}>Jl. Sample No. XX, Kota Sample</div>
                <div style={{ fontSize: '9px', color: 'var(--text-muted)' }}>Telp: 08XX-XXXX-XXXX</div>
              </div>

              <div style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />

              {/* Transaction Metadata */}
              <div style={{ fontSize: '9.5px', marginBottom: '6px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Waktu:</span>
                  <span>{new Date().toLocaleString('id-ID')}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>No. Struk:</span>
                  <span style={{ fontWeight: 700 }}>SAMPLE-STRUK-#001</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Kasir:</span>
                  <span>Kasir Sample</span>
                </div>
                {isRestaurantOutlet && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Waiter / Pramusaji:</span>
                      <span>Waiter Sample</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Tipe Layanan:</span>
                      <span>Dine In (Makan di Tempat)</span>
                    </div>
                  </>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Channel:</span>
                  <span>POS Kasir</span>
                </div>
                {isRestaurantOutlet && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Meja / Tamu:</span>
                    <span>Meja Sample #XX</span>
                  </div>
                )}
              </div>

              <div style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />

              {/* Sample Items Table (Only sample names & Rp. XX.XXX) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '6px' }}>
                {/* Item 1: Promo item with Normal Price & Promo Price per line */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>Product Sample A [PROMO]</span>
                    <span>Rp. XX.XXX</span>
                  </div>
                  <div style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
                    1 x Rp. XX.XXX <span style={{ textDecoration: 'line-through', color: 'var(--text-subtle)' }}>(Normal: Rp. XX.XXX)</span>
                  </div>
                  <div style={{ fontSize: '8.5px', color: 'var(--text-main)', paddingLeft: '8px' }}>
                    ↳ + Add-on Sample (Rp. XX.XXX)
                  </div>
                </div>

                {/* Item 2: Kit Sample -> BoM kit does NOT display raw ingredients to customer */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>Kit Sample B</span>
                    <span>Rp. XX.XXX</span>
                  </div>
                  <div style={{ fontSize: '9px', color: 'var(--text-muted)' }}>1 x Rp. XX.XXX</div>
                </div>

                {/* Item 3: Combo Sample -> Combo bundle displays child menu package components */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>Combo Paket Sample C</span>
                    <span>Rp. XX.XXX</span>
                  </div>
                  <div style={{ fontSize: '9px', color: 'var(--text-muted)' }}>1 x Rp. XX.XXX</div>
                  <div style={{ fontSize: '8.5px', color: 'var(--text-main)', paddingLeft: '8px' }}>
                    ↳ Isi Combo: 1x Sample Ayam Goreng
                  </div>
                  <div style={{ fontSize: '8.5px', color: 'var(--text-main)', paddingLeft: '8px' }}>
                    ↳ Isi Combo: 1x Sample Nasi Putih
                  </div>
                  <div style={{ fontSize: '8.5px', color: 'var(--text-main)', paddingLeft: '8px' }}>
                    ↳ Isi Combo: 1x Sample Es Teh Manis
                  </div>
                </div>
              </div>

              <div style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />

              {/* Financial Breakdown */}
              <div style={{ fontSize: '9.5px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal:</span>
                  <span>Rp. XX.XXX</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Diskon Sample:</span>
                  <span>-Rp. XX.XXX</span>
                </div>
                {isRestaurantOutlet && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Biaya Kemasan Sample:</span>
                      <span>Rp. XX.XXX</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Service Charge Sample:</span>
                      <span>Rp. XX.XXX</span>
                    </div>
                  </>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{isRestaurantOutlet ? 'Pajak PB1 Sample (10%):' : 'Pajak PPN Sample (11%):'}</span>
                  <span>Rp. XX.XXX</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Pembulatan Sample:</span>
                  <span>Rp. XX.XXX</span>
                </div>

                <div style={{ borderBottom: '1.5px solid #000', margin: '4px 0' }} />

                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '12px' }}>
                  <span>TOTAL TAGIHAN:</span>
                  <span>Rp. XX.XXX</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Bayar Tunai:</span>
                  <span>Rp. XX.XXX</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Kembalian:</span>
                  <span>Rp. XX.XXX</span>
                </div>
              </div>

              <div style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />

              {/* Barcode & Footer */}
              <div style={{ textAlign: 'center', marginTop: '6px' }}>
                <div
                  style={{ width: '85%', margin: '0 auto 4px auto' }}
                  dangerouslySetInnerHTML={{ __html: generateBarcode128Svg('SAMPLE-12345', 30) }}
                />
                <div style={{ fontSize: '8.5px', letterSpacing: '1px' }}>SAMPLE-12345</div>
                <div style={{ marginTop: '6px', fontWeight: 700, fontSize: '10px' }}>
                  *** UJI CETAK STRUK BERHASIL ***
                </div>
                <div style={{ fontSize: '8px', color: 'var(--text-muted)' }}>
                  Thermal Printer {settings.paperWidth}mm Normal
                </div>
              </div>
            </div>
          </div>

          {/* Footer (No-Print) */}
          <div
            className="card-footer no-print"
            style={{
              padding: '12px 18px',
              borderTop: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <button
              type="button"
              onClick={() => setIsSampleReceiptOpen(false)}
              className="btn btn-secondary btn-sm"
            >
              {locale === 'id' ? 'Tutup' : 'Close'}
            </button>
            <button
              type="button"
              onClick={() => {
                window.print();
                hardwareManager.testPrint(isRestaurantOutlet);
              }}
              className="btn btn-primary btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
            >
              {locale === 'id' ? 'Cetak Fisik Sekarang' : 'Print Physical Now'}
            </button>
          </div>
        </div>
      </ModalPortal>
    </>
  );
}
