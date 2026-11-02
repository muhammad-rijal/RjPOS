import * as net from 'net';

export interface NetworkPrintOptions {
  ip: string;
  port?: number;
  timeoutMs?: number;
}

export interface NetworkPrintResult {
  success: boolean;
  bytesWritten?: number;
  error?: string;
  durationMs?: number;
}

/**
 * Sends a raw binary buffer of ESC/POS commands directly to a network thermal printer via TCP socket.
 */
export async function sendEscPosToNetworkPrinter(
  options: NetworkPrintOptions,
  buffer: Buffer,
): Promise<NetworkPrintResult> {
  const { ip, port = 9100, timeoutMs = 3500 } = options;
  const startTime = Date.now();

  return new Promise<NetworkPrintResult>((resolve) => {
    let finished = false;
    const socket = new net.Socket();

    const finish = (result: NetworkPrintResult) => {
      if (!finished) {
        finished = true;
        try {
          socket.destroy();
        } catch {
          // Ignore socket destruction errors
        }
        resolve({
          ...result,
          durationMs: Date.now() - startTime,
        });
      }
    };

    socket.setTimeout(timeoutMs);

    socket.on('timeout', () => {
      finish({
        success: false,
        error: `Waktu koneksi habis (Timeout ${timeoutMs}ms) saat mencoba menghubungi printer di ${ip}:${port}. Pastikan printer menyala dan terhubung ke jaringan WiFi/LAN yang sama.`,
      });
    });

    socket.on('error', (err: any) => {
      let msg = err?.message || 'Gagal membuka koneksi TCP ke printer.';
      if (err?.code === 'ECONNREFUSED') {
        msg = `Koneksi ditolak (Connection Refused) oleh ${ip}:${port}. Periksa kembali alamat IP dan port printer.`;
      } else if (err?.code === 'EHOSTUNREACH' || err?.code === 'ENETUNREACH') {
        msg = `Printer di ${ip} tidak dapat dijangkau oleh server (Host Unreachable). Periksa subnet/jaringan.`;
      }
      finish({
        success: false,
        error: msg,
      });
    });

    try {
      socket.connect(port, ip, () => {
        socket.write(buffer, (writeErr) => {
          if (writeErr) {
            finish({
              success: false,
              error: `Gagal mengirim byte ESC/POS: ${writeErr.message}`,
            });
          } else {
            // Give printer a tiny delay to flush buffer before closing socket
            setTimeout(() => {
              finish({
                success: true,
                bytesWritten: buffer.length,
              });
            }, 80);
          }
        });
      });
    } catch (connectErr: any) {
      finish({
        success: false,
        error: `Kesalahan inisialisasi socket printer: ${connectErr?.message || connectErr}`,
      });
    }
  });
}

/**
 * Probes TCP connectivity to a network thermal printer without sending any print job (zero paper waste).
 */
export async function pingNetworkPrinter(
  options: NetworkPrintOptions,
): Promise<NetworkPrintResult> {
  const { ip, port = 9100, timeoutMs = 2500 } = options;
  const startTime = Date.now();

  return new Promise<NetworkPrintResult>((resolve) => {
    let finished = false;
    const socket = new net.Socket();

    const finish = (result: NetworkPrintResult) => {
      if (!finished) {
        finished = true;
        try {
          socket.destroy();
        } catch {
          // ignore
        }
        resolve({
          ...result,
          durationMs: Date.now() - startTime,
        });
      }
    };

    socket.setTimeout(timeoutMs);

    socket.on('timeout', () => {
      finish({
        success: false,
        error: `Waktu koneksi habis (Timeout ${timeoutMs}ms) ke ${ip}:${port}. Printer offline atau IP tidak dapat dijangkau.`,
      });
    });

    socket.on('error', (err: any) => {
      let msg = err?.message || 'Gagal membuka koneksi TCP ke printer.';
      if (err?.code === 'ECONNREFUSED') {
        msg = `Koneksi ditolak oleh printer di ${ip}:${port}. Periksa kembali alamat IP dan port.`;
      } else if (err?.code === 'EHOSTUNREACH' || err?.code === 'ENETUNREACH') {
        msg = `Host tidak dapat dijangkau (${ip}). Pastikan berada di jaringan/subnet yang sama.`;
      }
      finish({
        success: false,
        error: msg,
      });
    });

    try {
      socket.connect(port, ip, () => {
        finish({
          success: true,
        });
      });
    } catch (connectErr: any) {
      finish({
        success: false,
        error: `Kesalahan inisialisasi socket printer: ${connectErr?.message || connectErr}`,
      });
    }
  });
}

/**
 * Builds a standardized ESC/POS Test Slip buffer for thermal receipt printers.
 */
export function buildTestSlipEscPos(params: {
  title?: string;
  sourceLabel?: string;
  ip: string;
  port: number;
  paperWidth?: number;
  autoCut?: boolean;
  beep?: boolean;
  feedLines?: number;
}): Buffer {
  const {
    title = 'UJI CETAK PRINTER NETWORK',
    sourceLabel = 'RjPOS Restaurant Station',
    ip,
    port,
    paperWidth = 80,
    autoCut = true,
    beep = true,
    feedLines = 3,
  } = params;

  const is58 = paperWidth === 58;
  const colWidth = is58 ? 32 : 48;
  const lineSeparator = '-'.repeat(colWidth);

  const chunks: Buffer[] = [];

  // 1. Initialize ESC/POS
  chunks.push(Buffer.from([0x1b, 0x40])); // ESC @ (Initialize)

  // 2. Beep buzzer if enabled
  if (beep) {
    chunks.push(Buffer.from([0x1b, 0x42, 0x02, 0x02])); // ESC B 2 2 (Beep 2 times)
  }

  // 3. Align Center for Header
  chunks.push(Buffer.from([0x1b, 0x61, 0x01])); // ESC a 1 (Center)
  chunks.push(Buffer.from([0x1b, 0x45, 0x01])); // ESC E 1 (Bold ON)
  chunks.push(Buffer.from([0x1d, 0x21, 0x11])); // GS ! 0x11 (Double height & width)
  chunks.push(Buffer.from(`*** RJPOS ***\n`, 'utf8'));

  chunks.push(Buffer.from([0x1d, 0x21, 0x00])); // GS ! 0x00 (Normal font)
  chunks.push(Buffer.from(`${title.toUpperCase()}\n`, 'utf8'));
  chunks.push(Buffer.from([0x1b, 0x45, 0x00])); // ESC E 0 (Bold OFF)

  // 4. Align Left for Details
  chunks.push(Buffer.from([0x1b, 0x61, 0x00])); // ESC a 0 (Left)
  chunks.push(Buffer.from(`${lineSeparator}\n`, 'utf8'));

  chunks.push(Buffer.from(`Sumber     : ${sourceLabel}\n`, 'utf8'));
  chunks.push(Buffer.from(`IP Printer : ${ip}:${port}\n`, 'utf8'));
  chunks.push(Buffer.from(`Tipe       : [ DINE IN ]\n`, 'utf8'));
  chunks.push(Buffer.from(`Channel    : POS KASIR\n`, 'utf8'));
  chunks.push(Buffer.from(`Pramusaji  : Waiter Sample\n`, 'utf8'));
  chunks.push(Buffer.from(`Lebar Kts  : ${paperWidth}mm (${colWidth} kolom)\n`, 'utf8'));
  chunks.push(Buffer.from(`Waktu      : ${new Date().toLocaleString('id-ID')}\n`, 'utf8'));
  chunks.push(Buffer.from(`${lineSeparator}\n`, 'utf8'));

  // Sample Items (No real product names or real prices)
  chunks.push(Buffer.from([0x1b, 0x45, 0x01])); // Bold ON
  chunks.push(Buffer.from(`1x Product Sample A (Goreng)\n`, 'utf8'));
  chunks.push(Buffer.from([0x1b, 0x45, 0x00])); // Bold OFF
  chunks.push(Buffer.from(`   * Catatan: Sample Pedas Level XX\n`, 'utf8'));
  chunks.push(Buffer.from([0x1b, 0x45, 0x01])); // Bold ON
  chunks.push(Buffer.from(`2x Kit Sample B (Rebus)\n`, 'utf8'));
  chunks.push(Buffer.from([0x1b, 0x45, 0x00])); // Bold OFF
  chunks.push(Buffer.from(`   * Catatan: Sample Tanpa Bawang\n`, 'utf8'));
  chunks.push(Buffer.from(`${lineSeparator}\n`, 'utf8'));

  // 5. Test Confirmation Message
  chunks.push(Buffer.from([0x1b, 0x61, 0x01])); // ESC a 1 (Center)
  chunks.push(Buffer.from([0x1b, 0x45, 0x01])); // ESC E 1 (Bold ON)
  chunks.push(Buffer.from(`✓ KONEKSI NETWORK PRINTER BERHASIL\n`, 'utf8'));
  chunks.push(Buffer.from([0x1b, 0x45, 0x00])); // ESC E 0 (Bold OFF)
  chunks.push(Buffer.from(`Thermal ESC/POS Network Driver Siap Digunakan\n`, 'utf8'));
  chunks.push(Buffer.from(`${lineSeparator}\n`, 'utf8'));

  // 6. Feed Lines
  const feeds = Math.max(1, Math.min(10, feedLines));
  chunks.push(Buffer.from('\n'.repeat(feeds), 'utf8'));

  // 7. Auto Cut if enabled
  if (autoCut) {
    chunks.push(Buffer.from([0x1d, 0x56, 0x42, 0x00])); // GS V 66 0 (Partial/Full cut)
  }

  return Buffer.concat(chunks);
}

