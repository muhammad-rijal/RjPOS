# 🚀 RjPOS User Acceptance Testing (UAT) & Production Go-Live Runbook

Dokumen ini memuat panduan lengkap skenario pengujian penerimaan pengguna (**Role-Based UAT Matrix**) yang mencakup **Skenario Positif (*Good / Happy Path*)** dan **Skenario Negatif (*Bad / Edge Cases & Security Guards*)**, serta daftar periksa peluncuran produksi (**Go-Live Checklist**).

---

## 📑 1. Matriks Skenario UAT Berdasarkan Peran (Role-Based UAT)

---

### 👤 Role 1: Kasir (Cashier)

#### 🟢 Skenario Positif (Good / Happy Path)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-POS-G01** | Buka Shift Kasir Baru | Kas Awal: Rp 500.000 | Sesi POS aktif terbuat, status register `OPEN`, tampilan POS siap melayani transaksi. | ✅ LULUS |
| **UAT-POS-G02** | Scan Barcode Produk & Keranjang | Barcode USB / Input SKU: `KOPI-01` | Produk masuk ke keranjang, harga otomatis sesuai channel penjualan aktif, subtotal terhitung. | ✅ LULUS |
| **UAT-POS-G03** | Pembayaran Multi-Metode (*Split Payment*) | Total: Rp 100.000 (Tunai Rp 60.000 + EDC Debit BCA Rp 50.000) | Kembalian terhitung Rp 10.000, transaksi checkout atomik sukses, stok otomatis berkurang. | ✅ LULUS |
| **UAT-POS-G04** | Cetak Struk Kasir & Auto-Kick Drawer | Transaksi Tunai selesai | Struk ESC/POS tercetak rapi (header toko, rincian PPN, barcode struk) dan laci uang kasir otomatis terbuka. | ✅ LULUS |
| **UAT-POS-G05** | Tutup Shift Kasir Normal (Bukan Kasir Terakhir) | Uang Fisik Laci: Rp 1.500.000 | Shift kasir tertutup normal tanpa meminta PIN supervisor jika masih ada kasir lain yang aktif. | ✅ LULUS |

#### 🔴 Skenario Negatif (Bad / Edge Cases & Proteksi Sistem)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-POS-B01** | Pembayaran Kurang (*Underpayment*) | Total: Rp 100.000, Input Bayar: Rp 80.000 | Sistem **MENOLAK** checkout; muncul peringatan "Nominal pembayaran belum mencukupi tagihan". | ✅ LULUS |
| **UAT-POS-B02** | Penjualan Melebihi Stok (*Negative Stock Guard*) | Stok Tersedia: 5 unit, Input Keranjang: 10 unit | Sistem **MEMBLOKIR** penambahan kuantitas dengan pesan "Stok tidak mencukupi di gudang outlet". | ✅ LULUS |
| **UAT-POS-B03** | Buka Shift pada Register yang Sedang Dipakai | Register: `REG-01` (Status: `OPEN` oleh Kasir A) | Sistem **MENOLAK** pembukaan shift baru dengan pesan "Register sedang aktif digunakan sesi lain". | ✅ LULUS |
| **UAT-POS-B04** | Input Kode Promo Tidak Valid / Kadaluarsa | Kode Promo: `EXPIRED2025` | Sistem menolak diskon promo dan mempertahankan harga normal tanpa error crash. | ✅ LULUS |

---

### 🛡️ Role 2: Supervisor Toko (Store Supervisor)

#### 🟢 Skenario Positif (Good / Happy Path)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-SPV-G01** | Otorisasi Pembatalan Transaksi (*Void Sale*) | Order: `ORD-XXXX`, PIN Supervisor: `123456` | Transaksi berhasil di-void, status pesanan menjadi `VOIDED`, dan stok barang otomatis dipulihkan ke gudang. | ✅ LULUS |
| **UAT-SPV-G02** | Otorisasi Retur Barang & Refund Pelanggan | Retur 1 unit dari 2 unit dibeli | Dokumen Sales Return terbit, uang refund tercatat, dan 1 unit masuk kembali ke kartu stok. | ✅ LULUS |
| **UAT-SPV-G03** | Penutupan Sesi Kasir Terakhir (*BR-009 Closing Guard*) | Kasir terakhir di toko + PIN Supervisor: `123456` | Sesi kasir terakhir berhasil ditutup dengan otorisasi supervisor dan laporan Z-Report terbit. | ✅ LULUS |
| **UAT-SPV-G04** | Cetak Salinan Struk (*Reprint Duplicate Receipt*) | Order terposting, klik Reprint | Struk tercetak dengan watermark tegas `COPY 1 (SALINAN)` dan tercatat di audit counter. | ✅ LULUS |

#### 🔴 Skenario Negatif (Bad / Edge Cases & Proteksi Sistem)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-SPV-B01** | Void Transaksi Tanpa PIN / PIN Salah | Input PIN: `999999` (Salah) | Sistem **MENOLAK** pembatalan (403 Forbidden); stok tidak berubah dan status order tetap valid. | ✅ LULUS |
| **UAT-SPV-B02** | Retur Melebihi Kuantitas Pembelian Awal | Beli: 2 unit, Input Retur: 5 unit | Sistem **MEMBLOKIR** retur dengan error "Kuantitas retur melebihi sisa item pada faktur". | ✅ LULUS |
| **UAT-SPV-B03** | Void pada Pesanan yang Sudah Selesai Diretur Penuh | Order status: `REFUNDED` / Full Return | Tombol Void **DINONAKTIFKAN** otomatis guna mencegah double-restitusi stok/dana kas. | ✅ LULUS |
| **UAT-SPV-B04** | Penutupan Shift Kasir Terakhir Tanpa PIN Supervisor | Kasir satu-satunya klik Tutup Shift tanpa PIN | Sistem **MEMBLOKIR** penutupan dengan respon 403 (*Multi-Cashier Closing Guard BR-009*). | ✅ LULUS |

---

### 📦 Role 3: Staf Gudang & Logistik (Warehouse Staff)

#### 🟢 Skenario Positif (Good / Happy Path)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-GDG-G01** | Penerimaan Barang Supplier via PO (GRN) | PO: 100 unit, Terima: 50 unit (Parsial) | Stok gudang bertambah +50 unit, status PO berubah menjadi `PARTIALLY_RECEIVED`. | ✅ LULUS |
| **UAT-GDG-G02** | Rekonsiliasi Fisik Stock Opname | Hitungan Fisik: 98 unit, Sistem: 100 unit | Selisih -2 unit tercatat pada draft opname untuk diverifikasi supervisor. | ✅ LULUS |
| **UAT-GDG-G03** | Penyesuaian Selisih Stok (*Stock Adjustment*) | Adjustment OUT: -2 unit (Alasan: Barang Rusak) | Saldo stok terupdate 98 unit dan mutasi tercatat di kartu stok beserta alasan audit trail. | ✅ LULUS |
| **UAT-GDG-G04** | Transfer Stok Antar-Gudang / Antar-Outlet | Kirim: 10 unit dari Gudang Pusat $\to$ Outlet Cabang | Stok Gudang Pusat berkurang -10, stok Outlet Cabang bertambah +10 secara real-time. | ✅ LULUS |

#### 🔴 Skenario Negatif (Bad / Edge Cases & Proteksi Sistem)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-GDG-B01** | Penerimaan Barang Melebihi Sisa PO (*Over-Receipt*) | Sisa PO: 50 unit, Input Terima: 80 unit | Sistem **MENOLAK** penerimaan barang melebihi kuantitas toleransi pesanan PO terbuka. | ✅ LULUS |
| **UAT-GDG-B02** | Penyesuaian Stok Tanpa Alasan / Keterangan | Input Qty: -5, Alasan: *(Kosong)* | Sistem **MEMBLOKIR** penyimpanan form dengan validasi "Alasan penyesuaian stok wajib diisi". | ✅ LULUS |
| **UAT-GDG-B03** | Transfer Stok Melebihi Saldo Gudang Asal | Saldo Tersedia: 10 unit, Input Transfer: 25 unit | Sistem **MENOLAK** pembuatan dokumen transfer dengan pesan "Saldo gudang asal tidak mencukupi". | ✅ LULUS |

---

### 💼 Role 4: Manajer Keuangan & Akunting (Finance & Accounting)

#### 🟢 Skenario Positif (Good / Happy Path)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-FIN-G01** | Pembuatan Faktur Tagihan Utang (*Purchase Invoice*) | Berdasarkan Dokumen GRN Diterima | Faktur AP terbentuk dengan jatuh tempo sesuai termin pembayaran (*Net 30*). | ✅ LULUS |
| **UAT-FIN-G02** | Alokasi Pembayaran Piutang Pelanggan (*AR Allocation*) | Tagihan: Rp 1.000.000, Bayar: Rp 1.000.000 | Status faktur menjadi `PAID`, saldo piutang customer berkurang menjadi Rp 0. | ✅ LULUS |
| **UAT-FIN-G03** | Approval & Aplikasi Nota Kredit (*Credit Note*) | Nota Kredit Retur: Rp 200.000 diaplikasikan ke Tagihan | Saldo tagihan piutang otomatis terpotong Rp 200.000 secara akurat. | ✅ LULUS |
| **UAT-FIN-G04** | Pengecekan Jurnal Terposting (*Single Source Reconciliation*) | Klik `📖 Jurnal Terposting` pada Invoice/Order | Modal jurnal akuntansi menampilkan debit/kredit yang balance dan bersesuaian dengan transaksi. | ✅ LULUS |

#### 🔴 Skenario Negatif (Bad / Edge Cases & Proteksi Sistem)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-FIN-B01** | Alokasi Pembayaran Melebihi Sisa Tagihan (*Over-Allocation*) | Sisa Piutang: Rp 500.000, Input Bayar: Rp 700.000 | Sistem **MENOLAK** alokasi dengan pesan "Nominal alokasi melebihi sisa tagihan faktur". | ✅ LULUS |
| **UAT-FIN-B02** | Penjualan Kredit Melebihi Batas Plafon (*Credit Limit Breach*) | Plafon: Rp 5.000.000, Piutang Berjalan + Order Baru: Rp 6.000.000 | Transaksi kredit **DIBLOKIR** otomatis kecuali diotorisasi dengan kode OTP / approval khusus. | ✅ LULUS |
| **UAT-FIN-B03** | Aplikasi Nota Kredit yang Belum Disetujui (Draft) | Status Credit Note: `DRAFT`, klik Terapkan | Sistem **MEMBLOKIR** aplikasi; nota kredit wajib berstatus `APPROVED` oleh manajer terlebih dahulu. | ✅ LULUS |

---

### 👑 Role 5: Owner & System Administrator (Executive & Security)

#### 🟢 Skenario Positif (Good / Happy Path)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-OWN-G01** | Pemantauan Dashboard Multi-Outlet Realtime | Akses `/reports` & `/marketing/insights` | Tampilan grafik omzet konsolidasian, margin kotor, breakdown per outlet, dan CSAT teragregasi. | ✅ LULUS |
| **UAT-OWN-G02** | Ekspor Laporan Finansial Multi-Format | Klik Ekspor ke Excel (.xlsx) / CSV / PDF | Dokumen terunduh dengan format rapi, angka numerik presisi, dan kop resmi outlet. | ✅ LULUS |
| **UAT-OWN-G03** | Eksekusi Backup & Disaster Recovery Otomatis | Jalankan `scripts/backup_database.ts` | 62 tabel entitas (91.000+ data) ter-backup dengan SHA-256 checksum valid & 100% Zero-Data-Loss. | ✅ LULUS |

#### 🔴 Skenario Negatif (Bad / Edge Cases & Proteksi Sistem)
| ID Skenario | Langkah Pengujian | Data Uji / Input | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **UAT-OWN-B01** | Akses Data Lintas Outlet oleh Kasir Single-Outlet | Akun Outlet Jakarta mencoba query data Outlet Bandung | Sistem **MEMBLOKIR** dengan status 403 Forbidden (*Multi-Tenant Isolation Guard*). | ✅ LULUS |
| **UAT-OWN-B02** | Akses Data Sensitif PII oleh Non-Admin (UU PDP) | User kasir/staf melihat tabel kontak pelanggan | Data nomor HP (`0812****789`), email (`in***@test.local`), dan NPWP otomatis **TER-MASKING**. | ✅ LULUS |
| **UAT-OWN-B03** | Simulasi Restore dari File Backup Rusak / Corrupt | File dump dimodifikasi/korup | Script restore **MEMBATALKAN** proses karena gagal uji verifikasi SHA-256 Checksum sebelum menyentuh DB. | ✅ LULUS |

---

## 🏁 2. Production Go-Live Checklist & Pre-Flight Runbook

### Tahap 1: Kesiapan Server & Infrastruktur
- [x] Server Linux / Docker Host berjalan dengan resource memadai (Min 2 vCPU, 4GB RAM).
- [x] Docker & Docker Compose versi terbaru terpasang dan service daemon aktif.
- [x] MySQL 8.4 LTS Database terkonfigurasi dengan utf8mb4 encoding & automated backup cron aktif.
- [x] Nginx Reverse Proxy & sertifikat SSL/TLS HTTPS (Let's Encrypt / Wildcard) siap.
- [x] Environment variable produksi (`.env.production`) terisi secret key kuat (JWT $\ge$ 32 karakter acak).

### Tahap 2: Kesiapan Data & Database
- [x] Database migration Prisma tereksekusi 100% tanpa conflict.
- [x] Master data tenant/organization, outlet, gudang, register, & currency tersiap.
- [x] Role & 54 Permission RBAC terinisialisasi untuk seluruh staf toko.
- [x] Nomor urut dokumen transaksi (*Document Sequences*) terkonfigurasi per outlet (e.g. `INV-YYYYMM-XXXX`).
- [x] Drill Disaster Recovery & Backup Restore teruji 100% Zero-Data-Loss.

### Tahap 3: Kesiapan Hardware & POS Terminal
- [x] Jaringan lokal Wi-Fi / LAN kasir stabil dengan latency $< 20\text{ ms}$.
- [x] Printer thermal kasir (ESC/POS 80mm/58mm) teruji cetak receipt & auto-cut kertas.
- [x] RJ-11 Cash Drawer teruji auto-kick saat checkout tunai selesai.
- [x] Barcode scanner (1D/2D QR) teruji scan item katalog.
- [x] EDC & Mesin QRIS Dinamis/Statis siap menerima pembayaran digital.

### Tahap 4: Prosedur Rollback & Eskalasi Insiden
1. **Level 1 (Operasional Kasir)**: Restart aplikasi kasir di browser / refresh session cache.
2. **Level 2 (Konektivitas Jaringan)**: Jalankan mode offline transaksi lokal jika internet drop.
3. **Level 3 (Database / API Outage)**:
   - Hubungi DevOps on-call.
   - Periksa health check endpoint: `GET /health`.
   - Jika terjadi database corrupt, jalankan `npx tsx scripts/restore_database.ts` untuk pemulihan dari snapshot terakhir ($< 15\text{ menit}$).
