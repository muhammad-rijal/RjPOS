// Hardware Connection Manager: WebUSB, Web Bluetooth, Web Serial & Fallback Printer Drivers
import { EscPosEncoder, ReceiptData } from './escpos-encoder';
import { soundSynthesizer } from './sound-synthesizer';

export type PrinterConnectionType = 'WEB_USB' | 'WEB_BLUETOOTH' | 'WEB_SERIAL' | 'SYSTEM_DIALOG';

export interface HardwareSettings {
  connectionType: PrinterConnectionType;
  paperWidth: 58 | 80;
  autoKickDrawerOnCash: boolean;
  drawerPin: 2 | 5;
  soundFeedbackEnabled: boolean;
  pairedDeviceName?: string;
  // Barcode Scanner Specific Settings
  barcodeScannerEnabled: boolean;
  barcodeMinLength: number;
  barcodeMaxIntervalMs: number;
  barcodeAutoAddCart: boolean;
  barcodeBeepSound: boolean;
}

const DEFAULT_SETTINGS: HardwareSettings = {
  connectionType: 'SYSTEM_DIALOG',
  paperWidth: 80,
  autoKickDrawerOnCash: true,
  drawerPin: 2,
  soundFeedbackEnabled: true,
  barcodeScannerEnabled: true,
  barcodeMinLength: 3,
  barcodeMaxIntervalMs: 50,
  barcodeAutoAddCart: true,
  barcodeBeepSound: true,
};

const STORAGE_KEY = 'rjpos_hardware_settings';

// Bluetooth Service UUIDs for Thermal ESC/POS Printers
const BT_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb', // Standard Printer Service
  '0000ff00-0000-1000-8000-00805f9b34fb', // ESC/POS Vendor Service
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Nordic UART Service (Iware, Panda, PT-210)
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC Transparent UART
  '0000fee7-0000-1000-8000-00805f9b34fb', // Tencent / Chinese POS BT service
];

class HardwareManager {
  private settings: HardwareSettings = { ...DEFAULT_SETTINGS };
  private usbDevice: any = null;
  private usbEndpointOut: number = 1;
  private serialPort: any = null;
  private btDevice: any = null;
  private btCharacteristic: any = null;
  private isConnecting: boolean = false;

  public isConnectingDevice(): boolean {
    return this.isConnecting;
  }

  constructor() {
    this.loadSettings();
  }

  public getSettings(): HardwareSettings {
    return { ...this.settings };
  }

  public updateSettings(newSettings: Partial<HardwareSettings>): void {
    this.settings = { ...this.settings, ...newSettings };
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      } catch (e) {
        console.warn('Failed to save hardware settings:', e);
      }
    }
  }

  public loadSettings(): HardwareSettings {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.settings = { ...DEFAULT_SETTINGS, ...parsed };
        }
      } catch (e) {
        console.warn('Failed to load hardware settings:', e);
      }
    }
    return this.settings;
  }

  public isWebUsbSupported(): boolean {
    return typeof navigator !== 'undefined' && 'usb' in navigator;
  }

  public isWebSerialSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  public isWebBluetoothSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  private isUserCancelled(err: any): boolean {
    if (!err) return false;
    const msg = (err.message || '').toLowerCase();
    const name = err.name || '';
    return (
      name === 'NotFoundError' ||
      name === 'AbortError' ||
      msg.includes('cancelled') ||
      msg.includes('canceled') ||
      msg.includes('no device selected') ||
      msg.includes('no port selected') ||
      msg.includes('user cancelled') ||
      msg.includes('user canceled')
    );
  }

  /**
   * Pair and connect via WebUSB
   */
  public async connectWebUsb(): Promise<{ success: boolean; deviceName?: string; error?: string; cancelled?: boolean }> {
    if (!this.isWebUsbSupported()) {
      return { success: false, error: 'Browser ini tidak mendukung WebUSB API. Gunakan Chrome atau Edge.' };
    }

    try {
      this.isConnecting = true;
      const navUsb = (navigator as any).usb;
      const device = await navUsb.requestDevice({
        filters: [{ classCode: 7 }],
      }).catch(async (firstErr: any) => {
        if (this.isUserCancelled(firstErr)) {
          throw firstErr;
        }
        // Fallback without classCode filter if user has custom USB-to-Parallel chip
        return await navUsb.requestDevice({ filters: [] });
      });

      if (!device) {
        return { success: false, cancelled: true };
      }

      await device.open();
      if (device.configuration === null) {
        await device.selectConfiguration(1);
      }

      // Find interface with OUT bulk endpoint
      let interfaceNumber = 0;
      let endpointOutNumber = 1;

      if (device.configuration && device.configuration.interfaces) {
        for (const iface of device.configuration.interfaces) {
          for (const alt of iface.alternates) {
            for (const ep of alt.endpoints) {
              if (ep.direction === 'out' && (ep.type === 'bulk' || ep.type === 'interrupt')) {
                interfaceNumber = iface.interfaceNumber;
                endpointOutNumber = ep.endpointNumber;
                break;
              }
            }
          }
        }
      }

      await device.claimInterface(interfaceNumber);
      this.usbDevice = device;
      this.usbEndpointOut = endpointOutNumber;

      const deviceName = device.productName || `USB Printer (Vendor ID: ${device.vendorId.toString(16)})`;
      this.updateSettings({
        connectionType: 'WEB_USB',
        pairedDeviceName: deviceName,
      });

      return { success: true, deviceName };
    } catch (err: any) {
      if (this.isUserCancelled(err)) {
        return { success: false, cancelled: true };
      }
      console.warn('WebUSB connect error:', err);
      return { success: false, error: err.message || 'Gagal menyambungkan perangkat WebUSB.' };
    } finally {
      this.isConnecting = false;
    }
  }

  /**
   * Pair and connect via Web Serial Port
   */
  public async connectWebSerial(baudRate: number = 9600): Promise<{ success: boolean; deviceName?: string; error?: string; cancelled?: boolean }> {
    if (!this.isWebSerialSupported()) {
      return { success: false, error: 'Browser ini tidak mendukung Web Serial API. Gunakan Chrome atau Edge.' };
    }

    try {
      this.isConnecting = true;
      const navSerial = (navigator as any).serial;
      const port = await navSerial.requestPort();
      if (!port) {
        return { success: false, cancelled: true };
      }

      await port.open({ baudRate });
      this.serialPort = port;

      const deviceName = `Serial COM Port (${baudRate} baud)`;
      this.updateSettings({
        connectionType: 'WEB_SERIAL',
        pairedDeviceName: deviceName,
      });

      return { success: true, deviceName };
    } catch (err: any) {
      if (this.isUserCancelled(err)) {
        return { success: false, cancelled: true };
      }
      console.warn('WebSerial connect error:', err);
      return { success: false, error: err.message || 'Gagal menyambungkan port serial.' };
    } finally {
      this.isConnecting = false;
    }
  }

  /**
   * Pair and connect via Web Bluetooth API (GATT ESC/POS / UART)
   */
  public async connectWebBluetooth(showAllDevices: boolean = false): Promise<{ success: boolean; deviceName?: string; error?: string; cancelled?: boolean }> {
    if (!this.isWebBluetoothSupported()) {
      return { success: false, error: 'Browser ini tidak mendukung Web Bluetooth API. Gunakan Chrome atau Edge.' };
    }

    try {
      this.isConnecting = true;
      const navBt = (navigator as any).bluetooth;

      // Filter specifically for Thermal POS Printers first to avoid "Unknown" smartwatches/TVs spam
      const PRINTER_NAME_PREFIXES = [
        'POS', 'pos', 'RPP', 'rpp', 'PT-', 'pt-', 'MPT', 'mpt', 'MTP', 'mtp',
        'Panda', 'panda', 'Iware', 'iware', 'ZJiang', 'zjiang', 'Thermal', 'thermal',
        'Printer', 'printer', 'Sunmi', 'sunmi', 'EPSON', 'epson', 'XP-', 'xp-',
        '58', '80', 'BT', 'InnerPrinter', 'BlueTooth', 'MPrint'
      ];

      let device: any = null;
      if (showAllDevices) {
        // Direct full scan for unbranded / custom named printers
        device = await navBt.requestDevice({
          acceptAllDevices: true,
          optionalServices: BT_SERVICE_UUIDS,
        });
      } else {
        try {
          // Attempt 1: Targeted filter by name prefixes + printer services (Clean list without unknown devices)
          device = await navBt.requestDevice({
            filters: [
              ...PRINTER_NAME_PREFIXES.map((prefix) => ({ namePrefix: prefix })),
              ...BT_SERVICE_UUIDS.map((uuid) => ({ services: [uuid] })),
            ],
            optionalServices: BT_SERVICE_UUIDS,
          });
        } catch (filterErr: any) {
          if (this.isUserCancelled(filterErr)) {
            return { success: false, cancelled: true };
          }
          // Attempt 2: Fallback to acceptAllDevices if user printer has completely unbranded name
          device = await navBt.requestDevice({
            acceptAllDevices: true,
            optionalServices: BT_SERVICE_UUIDS,
          });
        }
      }

      if (!device) {
        return { success: false, cancelled: true };
      }

      const server = await device.gatt.connect();
      let targetCharacteristic: any = null;

      // Search matching primary service
      for (const uuid of BT_SERVICE_UUIDS) {
        try {
          const service = await server.getPrimaryService(uuid);
          const characteristics = await service.getCharacteristics();
          for (const char of characteristics) {
            if (char.properties.write || char.properties.writeWithoutResponse) {
              targetCharacteristic = char;
              break;
            }
          }
          if (targetCharacteristic) break;
        } catch {
          // Continue to next UUID candidate
        }
      }

      if (!targetCharacteristic) {
        // Try discover any primary service if known UUIDs failed
        try {
          const services = await server.getPrimaryServices();
          for (const s of services) {
            const chars = await s.getCharacteristics();
            for (const c of chars) {
              if (c.properties.write || c.properties.writeWithoutResponse) {
                targetCharacteristic = c;
                break;
              }
            }
            if (targetCharacteristic) break;
          }
        } catch (discErr) {
          console.warn('Generic service discovery error:', discErr);
        }
      }

      if (!targetCharacteristic) {
        return { success: false, error: 'Karakteristik penulisan ESC/POS tidak ditemukan pada perangkat Bluetooth ini.' };
      }

      this.btDevice = device;
      this.btCharacteristic = targetCharacteristic;

      const deviceName = device.name || 'Bluetooth Thermal Printer';
      this.updateSettings({
        connectionType: 'WEB_BLUETOOTH',
        pairedDeviceName: deviceName,
      });

      return { success: true, deviceName };
    } catch (err: any) {
      if (this.isUserCancelled(err)) {
        return { success: false, cancelled: true };
      }
      console.warn('WebBluetooth connect error:', err);
      return { success: false, error: err.message || 'Gagal menyambungkan printer Bluetooth.' };
    } finally {
      this.isConnecting = false;
    }
  }

  /**
   * Send Raw Bytes to Connected Direct Hardware (USB / BT / Serial)
   */
  public async sendRawBytes(bytes: Uint8Array): Promise<{ success: boolean; error?: string; usedFallback?: boolean }> {
    const { connectionType } = this.settings;

    // 1. WebUSB Transmission
    if (connectionType === 'WEB_USB' && this.usbDevice) {
      try {
        if (!this.usbDevice.opened) {
          await this.usbDevice.open();
        }
        await this.usbDevice.transferOut(this.usbEndpointOut, bytes);
        return { success: true };
      } catch (usbErr: any) {
        console.error('WebUSB send error:', usbErr);
        return { success: false, error: `WebUSB Error: ${usbErr.message}` };
      }
    }

    // 2. Web Bluetooth Transmission with GATT MTU Chunking
    if (connectionType === 'WEB_BLUETOOTH' && this.btCharacteristic) {
      try {
        if (this.btDevice && !this.btDevice.gatt.connected) {
          await this.btDevice.gatt.connect();
        }

        // Chunking buffer (120 bytes chunks with 25ms delay to prevent buffer drop on portable BT printers)
        const chunkSize = 120;
        for (let offset = 0; offset < bytes.length; offset += chunkSize) {
          const chunk = bytes.slice(offset, offset + chunkSize);
          if (this.btCharacteristic.writeValueWithoutResponse) {
            await this.btCharacteristic.writeValueWithoutResponse(chunk);
          } else {
            await this.btCharacteristic.writeValue(chunk);
          }
          if (offset + chunkSize < bytes.length) {
            await new Promise((resolve) => setTimeout(resolve, 25));
          }
        }
        return { success: true };
      } catch (btErr: any) {
        console.error('WebBluetooth send error:', btErr);
        return { success: false, error: `Bluetooth Error: ${btErr.message}` };
      }
    }

    // 3. Web Serial Transmission
    if (connectionType === 'WEB_SERIAL' && this.serialPort) {
      try {
        if (!this.serialPort.writable) {
          await this.serialPort.open({ baudRate: 9600 });
        }
        const writer = this.serialPort.writable.getWriter();
        await writer.write(bytes);
        writer.releaseLock();
        return { success: true };
      } catch (serialErr: any) {
        console.error('WebSerial send error:', serialErr);
        return { success: false, error: `WebSerial Error: ${serialErr.message}` };
      }
    }

    // 4. If connectionType is SYSTEM_DIALOG or device is not active, fallback to browser print dialog
    return { success: true, usedFallback: true };
  }

  /**
   * Print Receipt Data (Direct Hardware with Fallback)
   */
  public async printReceipt(data: ReceiptData, isCashPayment: boolean = false): Promise<{ success: boolean; usedFallback?: boolean; error?: string }> {
    const shouldKickDrawer = isCashPayment && this.settings.autoKickDrawerOnCash;

    if (this.settings.soundFeedbackEnabled && shouldKickDrawer) {
      soundSynthesizer.playCashDrawerChime();
    }

    if (this.settings.connectionType === 'SYSTEM_DIALOG') {
      // Browser print
      if (typeof window !== 'undefined') {
        window.print();
      }
      return { success: true, usedFallback: true };
    }

    // Build binary ESC/POS payload
    const encoder = new EscPosEncoder(this.settings.paperWidth);
    encoder.buildReceipt(data, shouldKickDrawer);
    const bytes = encoder.getBytes();

    const result = await this.sendRawBytes(bytes);
    if (!result.success || result.usedFallback) {
      // Fallback to browser print if hardware communication was unavailable
      if (typeof window !== 'undefined') {
        window.print();
      }
      return { success: true, usedFallback: true, error: result.error };
    }

    return { success: true, usedFallback: false };
  }

  /**
   * Test Print directly to thermal printer
   */
  public async testPrint(): Promise<{ success: boolean; error?: string; usedFallback?: boolean }> {
    const encoder = new EscPosEncoder(this.settings.paperWidth);
    encoder.buildTestReceipt(this.settings.paperWidth);
    const bytes = encoder.getBytes();
    return await this.sendRawBytes(bytes);
  }

  /**
   * Kick Cash Drawer independently
   */
  public async kickCashDrawer(): Promise<{ success: boolean; error?: string }> {
    if (this.settings.soundFeedbackEnabled) {
      soundSynthesizer.playCashDrawerChime();
    }

    const encoder = new EscPosEncoder(this.settings.paperWidth);
    encoder.init().kickCashDrawer(this.settings.drawerPin);
    const bytes = encoder.getBytes();
    const result = await this.sendRawBytes(bytes);

    if (result.usedFallback) {
      return { success: false, error: 'Hubungkan printer WebUSB / Bluetooth / Serial terlebih dahulu untuk mengirimkan sinyal pulsa laci kasir.' };
    }

    return result;
  }
}

export const hardwareManager = new HardwareManager();
