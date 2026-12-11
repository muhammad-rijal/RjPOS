# 🧪 RjPOS — Skenario UAT Lengkap & Analisis Gap Fungsional

| Item | Keterangan |
|---|---|
| Versi dokumen | 1.0 — 11 Desember 2026 |
| Basis kode | branch `main`, commit `520c9cb` |
| Cakupan | 14 modul backend (± 394 endpoint) dan 55 halaman web |
| Jumlah skenario | 793 skenario uji + 11 alur end-to-end · log anomali: [uat-hasil-anomali-proses.md](uat-hasil-anomali-proses.md) |
| Jumlah gap | 157 temuan (🔴 High 57 · 🟠 Medium 76 · 🟢 Low 24) |
| Pelengkap | [`docs/uat-and-golive-runbook.md`](../uat-and-golive-runbook.md) (runbook ringkas & go-live checklist) |

> **Cara membaca kolom "Hasil yang Diharapkan"**
> - Kolom ini ditulis sebagai **perilaku yang benar menurut bisnis**.
> - Bila kode saat ini berperilaku lain, ditandai **tebal** dengan catatan `Kode: …` dan rujukan ke ID gap. Skenario seperti itu diperkirakan **GAGAL** sampai gap-nya diperbaiki.
> - Status: ☐ belum diuji · ✅ lulus · ❌ gagal · ⏭️ dilewati (tulis alasannya).

---

## Daftar Isi
0. [Persiapan UAT](#0-persiapan-uat)
1. [Keamanan, Akses (RBAC) & Setup Perusahaan](#1-keamanan-akses-rbac--setup-perusahaan)
2. [Master Data & Marketing](#2-master-data--marketing-katalog-promosi-loyalti-kontak)
3. [POS & Penjualan (Retail)](#3-pos--penjualan-alur-retail)
4. [Inventori, Pengadaan, BoM & Manufaktur](#4-inventori-pengadaan-bom--manufaktur)
5. [Keuangan, Laporan & Analitik](#5-keuangan-laporan--analitik)
6. [Modul Restoran](#6-modul-restoran-meja-pos-restoran-kds-stasiun-reservasi)
7. [Alur End-to-End Lintas Modul](#7-alur-end-to-end-lintas-modul)
8. [Ringkasan Gap & Rekomendasi Prioritas](#8-ringkasan-gap--rekomendasi-prioritas)
9. [Konsistensi Atribut Master Produk di Setiap Proses](#9-konsistensi-atribut-master-produk-di-setiap-proses)
- [Lampiran A — Matriks Role × Menu](#lampiran-a--matriks-role--menu)
- [Lampiran B — Klaim Runbook yang Perlu Dikoreksi](#lampiran-b--klaim-runbook-yang-perlu-dikoreksi)

---

## 0. Persiapan UAT

### 0.1 Lingkungan
- Gunakan **staging** (`docker-compose.staging.yml`) dengan database hasil seed bersih. Jangan uji di produksi.
- Siapkan **2 browser / profil** untuk menguji 2 user secara bersamaan (skenario race & multi-kasir).
- Siapkan alat API (Postman / Swagger `/docs`) untuk skenario bertanda "(API)". Banyak validasi hanya ada di UI, sehingga uji API wajib dilakukan.
- Perangkat keras: printer thermal ESC/POS, laci kas RJ-11, scanner barcode, printer jaringan dapur (untuk restoran).

### 0.2 Data Uji Minimum
| Data | Isi |
|---|---|
| Outlet | **OUT-R** (RETAIL), **OUT-F** (RESTAURANT, service charge 10%, pajak AFTER_SERVICE_CHARGE), **DC** (gudang pusat / HQ) |
| Gudang | 1 gudang penjualan per outlet + 1 gudang DC + 1 gudang dapur (OUT-F) |
| Register | REG-01 & REG-02 di OUT-R, REG-F1 di OUT-F |
| User | 1 user per role seed (13 role) + 1 role kustom **"KASIR-UJI"** hanya dengan `pos.view`, `pos.cart.manage`, `pos.checkout`, `pos.session.*` (role bypass seperti ADMIN/MANAGER melewati semua cek izin, jadi tidak bisa dipakai untuk uji izin negatif) |
| PIN | Supervisor dengan PIN `123456`; kasir tanpa PIN |
| Produk | STORABLE biasa · produk ber-lot + expiry (2 lot, 1 kedaluwarsa) · produk bervarian (S/M × Merah/Biru) · produk UoM BOX=12 · combo · menu BoM KIT (restoran) · BoM MANUFACTURE multi-output · CONSUMABLE · SERVICE |
| Pelanggan | Walk-in · member Silver & Gold · pelanggan TOP (limit 5 jt, termin NET_30) · pelanggan BLOCKED · pelanggan diarsip |
| Pemasok | 1 aktif, 1 diarsip |
| Promo | Header 10% maks 20 rb · BXGY · tiered · bundling · voucher SINGLE_CODE · voucher UNIQUE_SERIALS (kuota 100) · promo kedaluwarsa |
| Policy | Catat nilai awal `approval-settings` & `pos-authorization`, karena keduanya bisa berubah kembali ke default (GAP-SEC-08) |

### 0.3 Aturan Pencatatan
1. Setiap ❌ wajib disertai: langkah, data, hasil aktual, screenshot/log, dan ID gap bila sudah ada.
2. Skenario bertanda **(API)** dijalankan oleh QA teknis. Skenario lainnya dijalankan oleh user bisnis.
3. Setelah setiap skenario stok/keuangan, cocokkan **kartu stok** dan **saldo** (lihat bagian 7, rekonsiliasi).
4. Jalankan seluruh skenario **RST-ISO** dan **POS-*** setiap kali ada perubahan pada modul restoran (aturan `.agents/rules/restaurant_retail_boundary.md`).

---
## 1. Keamanan, Akses (RBAC) & Setup Perusahaan

> Ref kode: `auth/auth.service.ts`, `auth/jwt-auth.guard.ts`, `auth/permissions.guard.ts`, `access/access.service.ts`, `audit/audit.service.ts`, `company/company.service.ts`, `mail/mail.service.ts`, `main.ts`, `apps/web/lib/api.ts`, `apps/web/lib/auth-context.tsx`.
> Seed: 75 kode permission dan 13 role (ADMIN, ADMIN_HEAD, ADMIN_OUTLET, SUPERVISOR, CASHIER, WAITER, KITCHEN_STAFF, KITCHEN_PRODUCTION, KITCHEN_SUPERVISOR, WAREHOUSE, PROCUREMENT, FINANCE, ACCOUNTING). Role **OWNER/MANAGER/STORE_MANAGER tidak di-seed** tetapi di-hardcode sebagai role yang melewati semua permission & outlet.

### 1.1 Ringkasan Fungsi
| Sub-area | Endpoint / Halaman | Permission | Aturan kunci |
|---|---|---|---|
| Login | `POST auth/login` · `/login` | publik | Lockout 5× gagal per IP+email selama 15 mnt (in-memory); pesan error generik |
| 2FA OTP | `auth/login/verify-otp`, `resend-otp` | publik | Mode DISABLED/OPTIONAL/ENFORCED_ADMIN/ENFORCED_ALL; OTP 6 digit sekali pakai; resend cooldown 30 dtk; trusted device |
| Token | `auth/refresh`, `auth/logout` | publik | Access 15 mnt, refresh 30 hari dengan rotasi |
| Profil | `auth/profile`, `change-password`, `change-pin` · `/profile` | JWT | Password ≥8; PIN 4-6 digit |
| PIN supervisor | `auth/verify-supervisor-pin` + `verifyRolePin` (dipakai void/retur/adjust/PO/CN) | JWT | Cocokkan PIN ke supervisor aktif |
| User | `access/users` · `/company/users` | `user.view` / `user.manage` | Email unik; tidak bisa hapus diri sendiri / user bertransaksi; tidak bisa nonaktifkan kasir dengan sesi OPEN |
| Role | `access/roles` · `/company/roles` | `role.manage` | Kode unik; role ADMIN tak bisa dihapus; role terpakai → 409 |
| Audit log | `audit-logs`, `access/audit` · `/company/audit-logs` | `audit.view` / `audit.purge` / `audit.manage` | Filter; retensi; auto-purge 365 hari |
| Profil perusahaan | `company/profile` | `company.view/manage` | Nama, mata uang, timezone |
| Outlet | `company/outlets` · `/company/outlets` | `outlet.manage` | Kode unik; RETAIL/RESTAURANT; default & HQ eksklusif; auto 8 nomor dokumen |
| Gudang | `company/warehouses` | `warehouse.manage` | Tidak bisa nonaktif/hapus bila stok > 0 atau default |
| Register | `company/registers` | `register.manage` | Kode unik per outlet; terkunci bila sesi aktif |
| Penomoran dokumen | `company/numbering-sequences` | `numbering.manage` | Prefix/suffix/panjang/reset |
| Pajak, termin, metode bayar, channel, order type | `company/*` (alias `contacts/*`) · `/company/settings` | `*.manage` | Pajak default tak bisa dihapus |
| Approval & otorisasi POS | `company/approval-settings`, `pos-authorization` | `company.view/manage` | Threshold PO, PIN per aksi |
| SMTP | `company/smtp-config(/test)` | `company.view/manage` | Password dimask saat GET |
| Menu sidebar | `components/layout/Sidebar.tsx` | per permission | Menu restoran digate RBAC, bukan `outletType` |
| Bahasa & tema | Header, `/profile` | — | ID/EN, Dark/Light di localStorage |

### 1.2 Skenario UAT

#### A. Login & Sesi
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-AUTH-01 | Login valid (2FA DISABLED) | Akun admin | 200; masuk dashboard; audit `auth.login.success` | ☐ |
| SEC-AUTH-02 | Password salah | — | 401 "Invalid email or password"; audit `auth.login.failed` | ☐ |
| SEC-AUTH-03 | Email tidak terdaftar | x@none.com | 401 pesan sama (tidak bisa enumerasi) | ☐ |
| SEC-AUTH-04 | Login user INACTIVE | — | 401 generik | ☐ |
| SEC-AUTH-05 | Gagal 5×, coba ke-6 dalam 15 mnt | IP + email sama | 429 "Too many login attempts" | ☐ |
| SEC-AUTH-06 | Lanjut brute-force dari IP lain | Email sama | **Harus tetap terkunci.** Kode: bisa login (kunci per IP+email) → GAP-SEC-04 | ☐ |
| SEC-AUTH-07 | Restart API setelah lockout | — | **Lockout tetap.** Kode: hilang (in-memory) | ☐ |
| SEC-AUTH-08 | Email format salah / field tambahan | "abc" / `role:"ADMIN"` | 400 validasi | ☐ |
| SEC-AUTH-09 | Biarkan aplikasi diam > 15 menit lalu klik menu | — | **Sesi diperpanjang otomatis via refresh token.** Kode: logout paksa (web tidak pernah refresh) → GAP-SEC-05 | ☐ |
| SEC-AUTH-10 | Pakai access token kedaluwarsa / signature rusak | — | 401 | ☐ |
| SEC-AUTH-11 | `POST auth/refresh` token valid | — | Token baru; token lama di-revoke | ☐ |
| SEC-AUTH-12 | Pakai ulang refresh token lama | — | 401 **dan** seluruh turunan token di-revoke. Kode: hanya 401 | ☐ |
| SEC-AUTH-13 | Logout dari UI lalu pakai refresh token lama | — | 401. **Kode: UI kirim `{}` → 400, token tetap aktif 30 hari** → GAP-SEC-05 | ☐ |
| SEC-AUTH-14 | Admin nonaktifkan user yang sedang login | — | Request berikutnya 401 | ☐ |
| SEC-AUTH-15 | Ganti password, cek sesi di perangkat lain | — | **Sesi lain di-revoke.** Kode: masih berlaku | ☐ |

#### B. 2FA / OTP
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-OTP-01 | ENFORCED_ALL, login benar | — | Diminta OTP; email OTP terkirim | ☐ |
| SEC-OTP-02 | OTP benar + "Ingat perangkat" | — | Masuk; device token tersimpan | ☐ |
| SEC-OTP-03 | Login ulang di perangkat tepercaya | — | Tanpa OTP | ☐ |
| SEC-OTP-04 | OTP salah / kedaluwarsa / dipakai ulang | — | 401 | ☐ |
| SEC-OTP-05 | Resend 2× dalam 30 detik | — | 429 "Mohon tunggu 30 detik" | ☐ |
| SEC-OTP-06 | Resend lalu pakai OTP lama | — | 401 | ☐ |
| SEC-OTP-07 | Coba OTP > 20× | Script | **Harus diblokir.** Kode: tanpa batas → GAP-SEC-04 | ☐ |
| SEC-OTP-08 | Pakai `tempToken` sebagai Bearer ke `GET auth/profile` sebelum OTP | — | **Harus 401.** Kode: 200 → **GAP-SEC-02 (2FA bypass)** | ☐ |
| SEC-OTP-09 | ENFORCED_ADMIN: login CASHIER vs ADMIN | — | CASHIER tanpa OTP; ADMIN dengan OTP | ☐ |
| SEC-OTP-10 | SMTP salah konfigurasi, login 2FA | — | **Pesan error ramah.** Kode: layar OTP tanpa email; OTP tercetak di log server | ☐ |
| SEC-OTP-11 | Ubah masa berlaku OTP jadi 10 mnt | — | Timer layar ikut 10:00. Kode: selalu 5:00 | ☐ |

#### C. Profil, Password & PIN
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-PRF-01 | Ubah nama & bahasa | — | Tersimpan; audit | ☐ |
| SEC-PRF-02 | Ganti password valid | Baru ≥ 8 | Berhasil | ☐ |
| SEC-PRF-03 | Password baru 7 karakter | — | Ditolak dengan pesan validasi | ☐ |
| SEC-PRF-04 | Password lama salah | — | **Pesan error, tetap login.** Kode: 401 → frontend me-logout → GAP-SEC-16 | ☐ |
| SEC-PRF-05 | Set PIN pertama kali | 123456 | Berhasil | ☐ |
| SEC-PRF-06 | PIN 3 digit / huruf | 12a | Ditolak | ☐ |
| SEC-PRF-07 | Ganti PIN tanpa PIN/password lama (API) | `{newPin:"9999"}` | **Harus ditolak.** Kode: diterima | ☐ |
| SEC-PRF-08 | Dua supervisor memakai PIN sama | — | **Harus ditolak** (PIN unik). Kode: diizinkan, audit bisa salah orang | ☐ |

#### D. Otorisasi Supervisor
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-SPV-01 | Void dengan PIN supervisor benar | — | Berhasil; supervisor tercatat | ☐ |
| SEC-SPV-02 | Void dengan PIN salah | — | 403 | ☐ |
| SEC-SPV-03 | Void hanya dengan `supervisorUserId` (dari `GET company/supervisors`) tanpa PIN | — | **Harus 403.** Kode: authorized → **GAP-SEC-01** | ☐ |
| SEC-SPV-04 | Isi password supervisor di kolom PIN | — | **Harus ditolak.** Kode: diterima | ☐ |
| SEC-SPV-05 | Brute-force `auth/verify-supervisor-pin` 0000-9999 | Akun kasir | **Harus terkunci.** Kode: tanpa limit | ☐ |
| SEC-SPV-06 | Kasir memanggil `GET company/supervisors` | — | **Harus 403.** Kode: 200 berisi email supervisor | ☐ |

#### E. User & Role
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-USR-01 | Buat user CASHIER + outlet A | Email baru | 201; audit `access.user.create` | ☐ |
| SEC-USR-02 | Email duplikat | — | 409 | ☐ |
| SEC-USR-03 | Password awal 5 karakter | — | Ditolak UI. **API harus menolak juga (min 8).** Kode: 1 karakter diterima | ☐ |
| SEC-USR-04 | `defaultOutletId` acak | — | 404 | ☐ |
| SEC-USR-05 | `roleIds`/`outletIds` milik org lain (API) | — | **Harus 400.** Kode: diterima/500 | ☐ |
| SEC-USR-06 | Nonaktifkan kasir yang sesinya OPEN | — | 400 "wajib closing shift" | ☐ |
| SEC-USR-07 | Hapus akun sendiri | — | 400 | ☐ |
| SEC-USR-08 | Hapus user yang pernah bertransaksi | — | 400 "silakan nonaktifkan" | ☐ |
| SEC-USR-09 | Hapus user tanpa transaksi | — | Terhapus; audit | ☐ |
| SEC-USR-10 | Admin menonaktifkan admin terakhir / dirinya | — | **Harus ditolak.** Kode: diizinkan | ☐ |
| SEC-USR-11 | User `user.manage` memberi dirinya role ADMIN | — | **Harus 403.** Kode: berhasil → GAP-SEC-03 | ☐ |
| SEC-USR-12 | User `user.view` tanpa `role.manage` membuka `/company/users` | — | Halaman tampil (read-only). Kode: gagal total (Promise.all) | ☐ |
| SEC-USR-13 | Kasir memanggil `GET access/users` | — | 403 | ☐ |
| SEC-ROL-01 | Buat role kustom dengan 3 permission | — | 201; audit | ☐ |
| SEC-ROL-02 | Kode role duplikat | — | 409 | ☐ |
| SEC-ROL-03 | Hapus role yang masih dipakai | — | 409 | ☐ |
| SEC-ROL-04 | Hapus role ADMIN | — | 400 | ☐ |
| SEC-ROL-05 | Cabut `pos.view` dari CASHIER, kasir refresh | — | Menu POS hilang; API 403 | ☐ |
| SEC-ROL-06 | Buat role berkode "OWNER"/"MANAGER" tanpa permission, assign ke user | — | **User hanya punya izin yang dicentang.** Kode: bypass semua permission & outlet → **GAP-SEC-03** | ☐ |
| SEC-ROL-07 | Audit log perubahan role | — | Mencatat permission yang ditambah/dicabut. Kode: hanya `fieldsUpdated` | ☐ |

#### F. Isolasi Outlet & Multi-tenant
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-ISO-01 | Kasir outlet A: `GET pos/sessions?outletId=B` | — | 403 | ☐ |
| SEC-ISO-02 | Kasir A kirim header `X-Outlet-Id=B` | — | Diabaikan (sebaiknya 403) | ☐ |
| SEC-ISO-03 | Kasir A: `GET pos/orders/{id order B}` | — | **Harus 403/404.** Kode: 200 → GAP-SEC-10 | ☐ |
| SEC-ISO-04 | Kasir A menambah item ke cart outlet B | — | **Harus 403.** Kode: diterima (perlu verifikasi) | ☐ |
| SEC-ISO-05 | User role MANAGER (akses 1 outlet) query `?outletId=B` | — | **Harus 403.** Kode: diizinkan → GAP-SEC-03 | ☐ |
| SEC-ISO-06 | `GET company/registers?outletId=B` oleh staf A | — | **Harus 403.** Kode: 200 | ☐ |
| SEC-ISO-07 | Finance `?outletId=B` oleh user A | — | 403 | ☐ |
| SEC-ISO-08 | Header `X-Warehouse-Id` gudang outlet lain | — | **Harus ditolak.** Kode: dipakai tanpa validasi | ☐ |
| SEC-ISO-09 | Daftar pelanggan oleh kasir tanpa `customer.view_sensitive` | — | Telepon/email ter-masking | ☐ |
| SEC-ISO-10 | `POST pos/hardware/network-print` ke `127.0.0.1:3306` | — | **Harus ditolak.** Kode: server membuka koneksi (SSRF) → GAP-SEC-07 | ☐ |

#### G. Perusahaan, Outlet, Gudang, Register
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-CMP-01 | Update profil perusahaan | Nama, mata uang, timezone | Tersimpan; audit | ☐ |
| SEC-CMP-02 | User `company.view` saja PUT profil | — | 403 | ☐ |
| SEC-OUT-01 | Buat outlet RETAIL | OUT02 | 201 + 8 nomor dokumen otomatis | ☐ |
| SEC-OUT-02 | Buat outlet RESTAURANT + service charge 5% | — | POS outlet ini tampil mode restoran | ☐ |
| SEC-OUT-03 | Kode outlet duplikat | — | 409 | ☐ |
| SEC-OUT-04 | Set `isDefault` outlet baru | — | Outlet lain jadi non-default | ☐ |
| SEC-OUT-05 | Nonaktifkan outlet dengan sesi aktif | — | 400 | ☐ |
| SEC-OUT-06 | Ubah RESTAURANT → RETAIL saat ada open bill/meja terisi | — | **Harus ditolak.** Kode: diterima | ☐ |
| SEC-OUT-07 | Hapus outlet default | — | 403 | ☐ |
| SEC-OUT-08 | Hapus outlet yang punya gudang/register | — | 400 | ☐ |
| SEC-OUT-09 | Hapus outlet bertransaksi tanpa gudang/register (API) | — | **400 ramah, tidak ada data terhapus.** Kode: 500; nomor dokumen sudah terhapus | ☐ |
| SEC-OUT-10 | Ubah kode outlet | — | Ditolak dengan pesan (kode: diabaikan diam-diam) | ☐ |
| SEC-WH-01 | Buat gudang terhubung outlet | — | 201 | ☐ |
| SEC-WH-02 | Nonaktifkan/hapus gudang berstok | — | 400 menyebut jumlah unit | ☐ |
| SEC-WH-03 | Hapus gudang default | — | 403 | ☐ |
| SEC-WH-04 | Gudang dengan `outletId` org lain (API) | — | **Harus 400.** Kode: diterima | ☐ |
| SEC-REG-01 | Buat register; kode sama di outlet lain | — | Keduanya diizinkan | ☐ |
| SEC-REG-02 | Nonaktifkan/hapus register dengan sesi aktif | — | 400 | ☐ |

#### H. Penomoran Dokumen, Master Transaksi, Approval, SMTP
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-NUM-01 | Ubah prefix INV outlet A ke `FAK/{YYYY}/`, lalu checkout POS | — | **Nomor faktur memakai prefix baru.** Kode: tetap `INV-YYYYMMDD-####` → GAP-SEC-12 | ☐ |
| SEC-NUM-02 | `numbering-sequences/next` 2× | — | Berurutan, padding sesuai | ☐ |
| SEC-NUM-03 | 10 request `next` paralel | — | **Tidak ada duplikat.** Kode: risiko duplikat | ☐ |
| SEC-NUM-04 | Turunkan `currentSeq` di bawah nomor terakhir | — | **Harus ditolak.** Kode: diterima | ☐ |
| SEC-NUM-05 | Reset MONTHLY saat ganti bulan | — | Seq = 1 sesuai timezone outlet (kode: jam server) | ☐ |
| SEC-NUM-06 | `currentSeq` negatif / `seqLength` 0 | — | 400 | ☐ |
| SEC-MST-01 | Hapus pajak default / pajak dipakai channel | — | 400 | ☐ |
| SEC-MST-02 | Hapus metode bayar / channel / termin yang sudah dipakai | — | **400 ramah.** Kode: 500 FK atau terhapus | ☐ |
| SEC-MST-03 | User ADMIN_OUTLET (`company.view` tanpa `tax.manage`) buka `/company/settings` | — | Halaman tampil sebagian. Kode: gagal total | ☐ |
| SEC-APR-01 | Ubah threshold approval PO, restart API | — | Nilai bertahan | ☐ |
| SEC-APR-02 | Ubah approval, purge audit log, restart | — | **Nilai bertahan.** Kode: kembali default (disimpan di memori + audit log) → GAP-SEC-08 | ☐ |
| SEC-APR-03 | Kirim payload approval salah tipe | — | **Harus 400.** Kode: diterima | ☐ |
| SEC-SMTP-01 | Simpan SMTP valid, tes kirim | — | Email uji diterima; audit | ☐ |
| SEC-SMTP-02 | GET konfigurasi SMTP | — | Password tampil `••••` | ☐ |
| SEC-SMTP-03 | Simpan ulang tanpa ubah password | — | Password lama dipertahankan | ☐ |
| SEC-SMTP-04 | Kredensial salah / belum dikonfigurasi, tes kirim | — | **400 ramah.** Kode: 500 | ☐ |
| SEC-SMTP-05 | `fromEmail` kosong / port bukan angka | — | 400 | ☐ |

#### I. Audit Log
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-AUD-01 | Filter audit per aksi, aktor, tanggal | — | Data sesuai; pagination | ☐ |
| SEC-AUD-02 | Kasir buka `/company/audit-logs` | — | Menu tersembunyi; API 403 | ☐ |
| SEC-AUD-03 | Purge retensi 3 hari dari UI | — | **400 ramah (min 7 hari).** Kode: 500; role non-bypass 403 (`audit.manage` tidak di-seed) | ☐ |
| SEC-AUD-04 | Purge via `access/audit/purge` retensi 1 hari | — | **Harus ditolak** (audit append-only). Kode: diterima | ☐ |
| SEC-AUD-05 | Cek audit untuk login gagal (email tak dikenal), OTP salah, PIN salah, 403 | — | **Tercatat.** Kode: tidak tercatat | ☐ |

#### J. Menu, Bahasa & Tema
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| SEC-UI-01 | Login tiap role seed, catat menu sidebar | 13 role | Menu sesuai matriks permission (lihat Lampiran A) | ☐ |
| SEC-UI-02 | Buka URL halaman tanpa izin langsung | Kasir → `/company/users` | **Halaman menampilkan "akses ditolak".** Kode: AppLayout hanya cek token | ☐ |
| SEC-UI-03 | Menu restoran untuk role restoran di outlet RETAIL | — | Menu tampil (RBAC), POS tetap mode retail | ☐ |
| SEC-UI-04 | Toggle ID/EN di header | — | Semua label berubah; tersimpan | ☐ |
| SEC-UI-05 | Simpan bahasa di Profil, login di browser lain | — | Bahasa mengikuti preferensi server (perlu verifikasi; default UI 'en' vs server 'id') | ☐ |
| SEC-UI-06 | Toggle Dark/Light lalu refresh | — | Tema bertahan; kontras baik di modal, OTP, halaman company | ☐ |
| SEC-UI-07 | Buka pertama kali dengan OS mode gelap | — | Otomatis dark | ☐ |
| SEC-UI-08 | Halaman roles & outlets dengan data banyak | > 20 baris | Ada `Pagination` (kode: belum) | ☐ |

### 1.3 Gap & Kondisi yang Belum Tersedia — Keamanan & Setup
| ID | Prioritas | Temuan | Bukti |
|---|:---:|---|---|
| GAP-SEC-01 | 🔴 High | **Bypass PIN supervisor** dengan `supervisorUserId` tanpa PIN (terverifikasi); ID supervisor tersedia di `GET company/supervisors` tanpa permission; password diterima sebagai PIN | `company.service.ts:1331-1362` |
| GAP-SEC-02 | 🔴 High | **Bypass 2FA**: `tempToken` ditandatangani dengan secret yang sama; `JwtAuthGuard` tidak cek `purpose` (terverifikasi) | `auth.service.ts:162-170`; `jwt-auth.guard.ts:44` |
| GAP-SEC-03 | 🔴 High | **Eskalasi privilege via kode role**: kode role bebas ("OWNER"/"MANAGER"); role tersebut bypass permission & outlet; `user.manage` bisa memberi dirinya role apa pun | `permissions.guard.ts:43-49`; `jwt-auth.guard.ts:86-89` |
| GAP-SEC-04 | 🔴 High | **Tidak ada rate limit global** (`@nestjs/throttler` terpasang tapi tidak dipakai — terverifikasi); OTP & PIN bisa di-brute-force; lockout login in-memory per IP+email | `apps/api/package.json:26` |
| GAP-SEC-05 | 🔴 High | **Manajemen sesi rusak**: web tidak pernah refresh (logout paksa tiap 15 mnt); logout tidak revoke; ganti password tidak revoke; token di localStorage | `apps/web/lib/api.ts:152-161`; `auth-context.tsx:399-417` |
| GAP-SEC-06 | 🔴 High | Endpoint restoran yang mengubah data tanpa permission & cek outlet (status meja, status/bump/void KDS) | `restaurant.controller.ts` (lihat GAP-RST-07) |
| GAP-SEC-07 | 🔴 High | **SSRF**: `pos/hardware/network-ping` & `network-print` menerima IP/port/payload bebas tanpa permission | `pos.controller.ts:843-905` |
| GAP-SEC-08 | 🔴 High | Approval & otorisasi POS hanya di memori + dipulihkan dari audit log; hilang saat purge/multi-instance; body tanpa validasi | `company.service.ts:896-930, 1244-1266, 1409-1430` |
| GAP-SEC-09 | 🔴 High | **Secret di repo**: password admin & PIN per environment di seed; JWT secret fallback hardcoded; OTP di-log plaintext; password SMTP & OTP disimpan plaintext | `prisma/seeds/01_settings.seed.ts:408-419`; `auth.module.ts:14`; `mail.service.ts:116` |
| GAP-SEC-10 | 🟠 Medium | IDOR antar-outlet: lookup by-id POS hanya filter org; catalog/contacts/promo/loyalty/bom/restaurant tanpa cek outlet; `?outletId` & `X-Warehouse-Id` tidak divalidasi | `pos-cart.service.ts:160-162`; `sales.service.ts:2060-2062` |
| GAP-SEC-11 | 🟠 Medium | Multi-tenant: roleIds/outletIds/permissionIds & `outletId` gudang tidak divalidasi milik org | `access.service.ts:271-276, 616, 655`; `company.service.ts:416, 470` |
| GAP-SEC-12 | 🟠 Medium | **Setting penomoran dokumen tidak dipakai transaksi** (POS/PO pakai count+1); generator tidak atomik; `currentSeq` bisa diturunkan | `sales.service.ts:2495`; `procurement.service.ts:66, 1634` |
| GAP-SEC-13 | 🟠 Medium | Audit tidak append-only: 2 endpoint purge (min 1 vs 7 hari); auto-purge lintas org; hapus user men-null-kan aktor; `audit.manage` tidak di-seed | `audit.service.ts:41-58, 219-221` |
| GAP-SEC-14 | 🟠 Medium | Coverage audit kurang: login gagal email tak dikenal, OTP/PIN gagal, 403, refresh tidak tercatat | — |
| GAP-SEC-15 | 🟠 Medium | Kebijakan password/PIN lemah & tidak konsisten (API admin tanpa min, UI 6, self 8); PIN duplikat; ganti PIN tanpa verifikasi | `auth.service.ts:669` |
| GAP-SEC-16 | 🟠 Medium | "Password/PIN lama salah" mengembalikan 401 → frontend me-logout user | `api.ts:152-161` |
| GAP-SEC-17 | 🟠 Medium | SMTP gagal ditelan (user terjebak di layar OTP); tes SMTP → 500; `recipientName` tidak di-escape di HTML | `mail.service.ts:70-73, 118-122` |
| GAP-SEC-18 | 🟠 Medium | CORS `startsWith('http://localhost')` cocok dengan `localhost.evil.com`; request tanpa origin diizinkan; Swagger `/docs` terbuka di production | `main.ts:88-120` |
| GAP-SEC-19 | 🟠 Medium | Hapus outlet tidak transaksional; FK P2003 → 500 (tidak dipetakan global filter); ubah `outletType` tanpa guard | `company.service.ts:308-349`; `global-exception.filter.ts:46-63` |
| GAP-SEC-20 | 🟠 Medium | Halaman users/settings gagal total untuk user ber-izin terbatas (`Promise.all`); `/company/roles` (404) dipanggil | `users/page.tsx:132-136`; `settings/page.tsx:444-456` |
| GAP-SEC-21 | 🟠 Medium | Permission di-seed tapi tidak pernah dicek: `pos.void`, `pos.return`, `pos.supervisor_override`, `reports.export`, `sensitive_data.export`, `variant.*`, `attribute.*`, dll. Halaman hanya cek token, bukan permission | `pos.controller.ts:634, 643, 716, 793`; `AppLayout.tsx:23` |
| GAP-SEC-22 | 🟢 Low | Endpoint baca tanpa permission (outlets, payment-methods, order-types); body limit 25 MB; CSP mati di non-prod | — |
| GAP-SEC-23 | 🟢 Low | Default bahasa UI 'en' vs backend 'id'; toggle header tidak tersimpan ke server; roles & outlets tanpa `Pagination` | `lib/i18n.tsx:1490` |
| GAP-SEC-24 | 🟢 Low | Endpoint OTP transaksional tidak terikat aksi & tidak dipakai web | `auth.service.ts:362-442` |

---

## 2. Master Data & Marketing (Katalog, Promosi, Loyalti, Kontak)

> Ref kode: `catalog/catalog.service.ts` (CAT), `catalog/pricing.service.ts`, `promotions/promotions.service.ts` (PRM), `promotions/domain-evaluator.service.ts`, `loyalty/loyalty.service.ts` (LOY), `contacts/contacts.service.ts` (CON), `common/security/sensitive-data.interceptor.ts`.
> Catatan global: validasi body ketat (`forbidNonWhitelisted`) → field tak dikenal = 400. Error Prisma P2002 → 409, P2025 → 404, **P2003 (FK) → 500**. Pencarian teks bersifat **case-sensitive** (tanpa `mode:'insensitive'`).

### 2.1 Ringkasan Fungsi
| Sub-area | Endpoint / Halaman | Permission | Aturan kunci |
|---|---|---|---|
| Kategori | `catalog/categories` · `/catalog/categories` | `product.view` / `category.manage` | Kode unik; tidak bisa jadi induk dirinya; hapus ditolak bila ada produk/sub |
| Merek | `catalog/brands` · `/catalog/brands` | `brand.manage` | Kode unik; hapus ditolak bila dipakai produk |
| Satuan (UoM) | `catalog/uoms` · `/catalog/uoms` | `uom.manage` | Kode unik; hapus ditolak bila jadi UoM dasar |
| Produk | `catalog/products` · `/catalog/products` | `product.view/manage` | SKU/kode/barcode unik; harga ≥ 0; combo; varian kartesian; arsip; hapus ditolak bila ada riwayat |
| Lookup barcode | `catalog/products/by-barcode/:barcode` | `product.view` | Fallback ke barcode varian aktif |
| Harga per outlet & gudang | `products/:id/outlet-prices`, `warehouses` | `product.manage` | Upsert; salin field ke semua outlet; sold-out |
| Valuasi HPP | `outlet-prices/:outletId/adjust-valuation` | `product.manage` | Movement ADJUSTMENT_IN qty 0 |
| Konversi UoM | `products/:id/uom-conversions` | `product.manage` | from ≠ to; rasio ≥ 0.0001 |
| Kalkulasi harga & pembulatan | `catalog/pricing/*` | `product.view` | Produk → UoM → gudang → outlet → markup channel → pajak |
| Ekspor/Impor produk | `products-export`, `products-import` | `product.view/manage` | Impor all-or-nothing dalam transaksi |
| Atribut & varian | `catalog/attributes`, `catalog/variants` · halaman masing-masing | `product.view/manage` | Nilai terpakai tak bisa dihapus; varian dinonaktifkan, bukan dihapus |
| Promosi | `promotions` · `/promotions` | `promotion.view/manage` | Kode unik; voucher single/unique serials; kuota; stacking & prioritas |
| Simulator promo | `promotions/simulate` · `/promotions/simulator` | `promotion.view` | Evaluasi tanpa transaksi |
| Loyalti | `loyalty/*` · `/loyalty` | `loyalty.view/manage` | Rate earn/redeem; tier & evaluasi siklus; ledger |
| Member level | `contacts/member-levels` | `member-level.manage` | Hanya 1 default |
| Pelanggan | `contacts/customers` · `/contacts/customers` | `customer.view/manage` | Kode unik; arsip; cek kredit; masking PII |
| Pemasok | `contacts/suppliers` · `/contacts/suppliers` | `supplier.view/manage` | Kode unik; hapus ditolak bila ada PO/GRN/bill |

### 2.2 Skenario UAT

#### A. Kategori, Merek, UoM
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MD-CAT-01 | Buat kategori | CAT-01 "Minuman" | 201, tampil di list | ☐ |
| MD-CAT-02 | Kode kategori duplikat | CAT-01 | 409 | ☐ |
| MD-CAT-03 | Buat sub-kategori | parent = CAT-01 | Induk tertaut | ☐ |
| MD-CAT-04 | Parent tidak dikenal | id acak | 404 | ☐ |
| MD-CAT-05 | Kategori jadi induk dirinya | — | 400 | ☐ |
| MD-CAT-06 | Siklus tidak langsung | A.parent=B lalu B.parent=A | **Harus 400.** Kode: diterima → GAP-MD-13 | ☐ |
| MD-CAT-07 | Hapus kategori berisi produk (termasuk arsip) | — | 400 | ☐ |
| MD-CAT-08 | Hapus kategori kosong | — | Terhapus | ☐ |
| MD-CAT-09 | Kode merek duplikat / hapus merek terpakai | — | 409 / 400 | ☐ |
| MD-CAT-10 | Buat UoM tanpa simbol | BOX | Simbol = "BOX" | ☐ |
| MD-CAT-11 | Hapus UoM dasar produk | — | 400 | ☐ |
| MD-CAT-12 | Hapus UoM yang hanya dipakai di konversi/transaksi | — | **400 ramah.** Kode: 500 (P2003) | ☐ |
| MD-CAT-13 | Kasir membuat kategori | Role CASHIER | 403 | ☐ |
| MD-CAT-14 | Halaman kategori dengan > 20 data | — | Ada `Pagination` (kode: belum) | ☐ |

#### B. Produk
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MD-PRD-01 | Buat produk STORABLE lengkap | Kode, SKU, nama, UoM dasar | 201; harga outlet dibuat untuk semua outlet; audit | ☐ |
| MD-PRD-02 | SKU / kode / barcode duplikat | — | 409 dengan pesan sesuai | ☐ |
| MD-PRD-03 | UoM dasar tidak dikenal | — | 404 | ☐ |
| MD-PRD-04 | Harga jual negatif | −1 | 400 | ☐ |
| MD-PRD-05 | Barcode produk = barcode varian lain | — | **Harus 409.** Kode: diterima → GAP-MD-10 | ☐ |
| MD-PRD-06 | Combo berisi dirinya / combo lain | — | 400; **produk tidak boleh tersimpan setengah.** Kode: produk sudah tercipta → GAP-MD-09 | ☐ |
| MD-PRD-07 | Combo dengan komponen valid | 2 × produk A | Stok combo = floor(stok A / 2) | ☐ |
| MD-PRD-08 | Konversi UoM rasio 0 / from = base saat buat produk | — | **Pesan error.** Kode: dilewati diam-diam | ☐ |
| MD-PRD-09 | Ubah SKU ke SKU terpakai | — | 409 | ☐ |
| MD-PRD-10 | Ubah harga jual produk bervarian | 10.000 → 12.000 | `finalPrice` varian = harga baru + extra | ☐ |
| MD-PRD-11 | Arsip produk | — | Hilang dari list & lookup barcode; tampil dengan `includeArchived` | ☐ |
| MD-PRD-12 | Buka arsip | — | Tampil lagi | ☐ |
| MD-PRD-13 | Arsip produk yang masih ada stok / PO terbuka | — | **Peringatan / ditolak.** Kode: tanpa cek | ☐ |
| MD-PRD-14 | Hapus produk dengan mutasi stok / baris penjualan / PO | — | 400 pesan ramah | ☐ |
| MD-PRD-15 | Hapus produk baru tanpa riwayat | — | Terhapus | ☐ |
| MD-PRD-16 | Hapus produk yang jadi komponen BoM / ada di cart | — | **400 tanpa data terhapus.** Kode: 500 setelah harga & saldo terhapus → GAP-MD-06 | ☐ |
| MD-PRD-17 | Lookup barcode dengan harga outlet | outletId | Harga = harga outlet | ☐ |
| MD-PRD-18 | Lookup barcode varian | — | Varian terpilih; harga = dasar + extra (min 0) | ☐ |
| MD-PRD-19 | Lookup barcode tidak ada / diarsip | — | 404 | ☐ |
| MD-PRD-20 | Cari "indomie" vs "Indomie" | — | **Hasil sama.** Kode: berbeda (case-sensitive) → GAP-MD-24 | ☐ |
| MD-PRD-21 | List produk `limit=500` | — | Dibatasi 100 | ☐ |
| MD-PRD-22 | User tanpa izin melihat HPP produk | Role CASHIER | **HPP tersembunyi** (plan.md:53). Kode: `basePurchasePrice` terbuka → GAP-MD-22 | ☐ |

#### C. Harga, Valuasi, Konversi, Kalkulasi
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MD-PRC-01 | Set harga outlet | 15.000 | List & lookup outlet itu = 15.000 | ☐ |
| MD-PRC-02 | Harga outlet dengan outlet org lain | — | 404 | ☐ |
| MD-PRC-03 | Tandai sold-out di outlet | — | `isSoldOut: true`; POS menolak | ☐ |
| MD-PRC-04 | Salin field ke semua outlet | `sellingPrice` dari outlet A | Semua outlet sama | ☐ |
| MD-PRC-05 | Salin dengan `fieldName` tidak valid | "foo" | **400.** Kode: kemungkinan 500 | ☐ |
| MD-PRC-06 | Penyesuaian valuasi | 3.000, alasan "Revaluasi" | `valuationCost` berubah; movement ADJUSTMENT_IN qty 0 | ☐ |
| MD-PRC-07 | Penyesuaian valuasi di outlet tanpa gudang | — | **Ditolak.** Kode: menulis ke gudang outlet lain → GAP-MD-14 | ☐ |
| MD-PRC-08 | Harga khusus gudang | 3.800 | calculate-line dengan gudang tsb = 3.800 | ☐ |
| MD-PRC-09 | Konversi from = to | — | 400 | ☐ |
| MD-PRC-10 | Konversi bolak-balik tidak konsisten | BOX→PCS 24 lalu PCS→BOX 0.5 | **Ditolak/peringatan.** Kode: keduanya diterima | ☐ |
| MD-PRC-11 | Kalkulasi dengan markup channel | +10% + Rp 500, pajak eksklusif 11% | Harga = dasar × 1,1 + 500; pajak 11% | ☐ |
| MD-PRC-12 | Kalkulasi pajak inklusif | 11% | Pajak = grand − grand/1,11 | ☐ |
| MD-PRC-13 | Kalkulasi dengan `uomId`/`customPrice`/`taxId` | — | **Diterima.** Kode: 400 (field tidak ada di DTO) | ☐ |
| MD-PRC-14 | Pembulatan ke Rp 100 | 15.340 NEAREST | 15.300. **Kode: presisi tidak bisa dikirim, hasil 15.340** | ☐ |
| MD-PRC-15 | Pajak khusus produk (`salesTaxIds`) | — | **Pajak produk dipakai.** Kode: hanya pajak channel/default | ☐ |

#### D. Ekspor / Impor Produk
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MD-IMP-01 | Ekspor CSV | — | CSV dengan BOM; produk aktif saja | ☐ |
| MD-IMP-02 | Impor CSV valid dari UI | 2 baris baru | **Berhasil.** Kode: 400 "property code should not exist" → **GAP-MD-01** | ☐ |
| MD-IMP-03 | Ekspor lalu impor ulang file yang sama | — | Round-trip berhasil (kode: gagal) | ☐ |
| MD-IMP-04 | Impor via API tanpa `code` | — | 201; kategori/UoM/merek otomatis dibuat | ☐ |
| MD-IMP-05 | Nama/SKU/UoM kosong, harga negatif | — | 400 dengan **daftar error per baris** (kode: detail hilang → GAP-MD-11) | ☐ |
| MD-IMP-06 | SKU duplikat dalam file / sudah ada di DB | — | 400 dengan baris yang salah | ☐ |
| MD-IMP-07 | SKU beda huruf besar-kecil / barcode sudah ada | "abc" vs "ABC" | 400 jelas. Kode: 409 generik, batch rollback | ☐ |
| MD-IMP-08 | CSV dengan kolom kosong tanpa tanda kutip | `SKU1,,Nama` | Kolom tidak bergeser (perlu verifikasi) | ☐ |

#### E. Atribut & Varian
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MD-VAR-01 | Buat atribut "Warna" + nilai Merah, Biru | — | Kode WARNA, MERAH, BIRU | ☐ |
| MD-VAR-02 | Kode atribut duplikat | — | 409 | ☐ |
| MD-VAR-03 | Hapus nilai yang dipakai varian / atribut yang dipakai produk | — | 400 | ☐ |
| MD-VAR-04 | Produk bervarian Ukuran S/M × Warna Merah/Biru, M extra +2.000 | — | 4 varian; SKU `BASE-S-MERAH`; harga M = dasar + 2.000 | ☐ |
| MD-VAR-05 | Hapus nilai S dari produk | — | Varian S nonaktif (tidak terhapus) | ☐ |
| MD-VAR-06 | Edit SKU/barcode varian ke duplikat | — | 409 | ☐ |
| MD-VAR-07 | Kosongkan barcode varian | "" | Barcode dibuat ulang otomatis | ☐ |
| MD-VAR-08 | Harga & valuasi varian per outlet | 5.000 | Tersimpan; movement qty 0 | ☐ |

#### F. Promosi & Voucher
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MD-PRM-01 | Promo header 10% maks Rp 20.000 | Subtotal 300.000 | Diskon 20.000 | ☐ |
| MD-PRM-02 | Kode promo duplikat | — | 409 (kode: 400) | ☐ |
| MD-PRM-03 | Voucher SINGLE_CODE sama dengan voucher aktif lain | — | 400 | ☐ |
| MD-PRM-04 | Voucher huruf kecil | "hemat10" | Diterima (dibandingkan uppercase) | ☐ |
| MD-PRM-05 | Generate 50 serial unik | — | 50 kode AVAILABLE; mode UNIQUE_SERIALS | ☐ |
| MD-PRM-06 | Generate melebihi kuota | Kuota 100, terbit 80, minta 30 | 400 "melebihi sisa kuota (20)" | ☐ |
| MD-PRM-07 | Generate serial untuk promo non-voucher | — | 400 | ☐ |
| MD-PRM-08 | Hapus serial REDEEMED vs AVAILABLE | — | 400 vs terhapus | ☐ |
| MD-PRM-09 | Promo kedaluwarsa | endDate kemarin | Tidak berlaku | ☐ |
| MD-PRM-10 | Promo berakhir 31-12 dipilih di UI | — | **Berlaku sampai 31-12 23:59 WIB.** Kode: berakhir 31-12 07:00 WIB → GAP-MD-17 | ☐ |
| MD-PRM-11 | Tanggal mulai > tanggal akhir | — | **Harus 400.** Kode: diterima | ☐ |
| MD-PRM-12 | Persentase > 100% | 150% | **Harus 400.** Kode: diterima | ☐ |
| MD-PRM-13 | Minimal belanja tidak terpenuhi | Min 100.000, cart 90.000 | Tidak berlaku (MIN_SPEND_NOT_MET) | ☐ |
| MD-PRM-14 | Kuota global habis | Limit 1, sudah dipakai | Tidak berlaku | ☐ |
| MD-PRM-15 | Batas per pelanggan untuk walk-in | — | **Harus dibatasi/ditolak.** Kode: tidak dicek | ☐ |
| MD-PRM-16 | Promo eksklusif outlet di outlet lain | — | Tidak berlaku | ☐ |
| MD-PRM-17 | Promo tier member, pelanggan tier lain | — | Tidak berlaku | ☐ |
| MD-PRM-18 | Dua promo baris pada produk sama | 10% vs Rp 5.000, harga 100.000 | Yang lebih besar (10.000) menang | ☐ |
| MD-PRM-19 | Promo `ignoreOtherPromo` | — | Hanya promo itu berlaku | ☐ |
| MD-PRM-20 | Header BEST_BENEFIT vs STACKABLE | — | BEST_BENEFIT berhenti setelah yang pertama | ☐ |
| MD-PRM-21 | Beli 2 gratis 1 | 3 item @10.000 | Diskon 10.000; `isMultiple=false` dengan 6 item tetap 10.000 | ☐ |
| MD-PRM-22 | BXGY produk hadiah tidak ada di cart | — | Tidak berlaku (tidak ditambah otomatis) | ☐ |
| MD-PRM-23 | Tiered ≥5 = 10%, ≥10 = 15% | 10 item | 15% | ☐ |
| MD-PRM-24 | Tiered bertipe nominal | 5.000 | **Diskon Rp 5.000.** Kode: diperlakukan 5000% → GAP-MD-08 | ☐ |
| MD-PRM-25 | Bundling Rp 20.000 untuk cart 10 item senilai 100.000 | — | Konfirmasi aturan bisnis (kode: diskon 80.000) | ☐ |
| MD-PRM-26 | Header nominal Rp 10.000 dengan produk A, cart tanpa A | — | **Tidak berlaku.** Kode: tetap diskon → GAP-MD-08 | ☐ |
| MD-PRM-27 | Header 10% dengan kategori dikecualikan | — | Kategori dikecualikan tidak dihitung. Kode: tetap dihitung | ☐ |
| MD-PRM-28 | Dua baris varian dari produk sama + 1 promo baris | — | Diskon tidak dobel (perlu verifikasi) | ☐ |
| MD-PRM-29 | Jalankan simulator dari UI | Cart apa pun | **Hasil tampil.** Kode: kemungkinan 400 (DTO tanpa decorator) → GAP-MD-07 | ☐ |
| MD-PRM-30 | Nonaktifkan promo | — | INACTIVE; hilang dari daftar aktif | ☐ |
| MD-PRM-31 | Edit promo: kosongkan kuota / tanggal akhir | — | **Tersimpan kosong (tak terbatas).** Kode: tidak berubah | ☐ |
| MD-PRM-32 | Prioritas & `stackGroup` | 2 promo prioritas berbeda | Sesuai prioritas/grup (plan M5-005). Kode: urut nominal; `stackGroup` tidak dipakai | ☐ |
| MD-PRM-33 | Audit log buat/ubah/nonaktifkan promo | — | **Tercatat.** Kode: tidak ada audit | ☐ |

#### G. Loyalti
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MD-LOY-01 | Buka konfigurasi pertama kali | — | Default: Rp 10.000 = 1 poin, 1 poin = Rp 100, min tukar 10 | ☐ |
| MD-LOY-02 | `maxRedeemPercent` 150 | — | 400 | ☐ |
| MD-LOY-03 | Tanggal akhir periode tidak valid | 31 Februari | **Harus 400.** Kode: diterima | ☐ |
| MD-LOY-04 | Penyesuaian +100 poin | — | Saldo +100; ledger +100 | ☐ |
| MD-LOY-05 | Penyesuaian −500 dengan saldo 100 | — | **Ditolak atau ledger −100.** Kode: saldo 0, ledger −500 → GAP-MD-20 | ☐ |
| MD-LOY-06 | Evaluasi siklus: Gold, maintain 500, poin 300 | — | Turun tier; poin periode reset 0 | ☐ |
| MD-LOY-07 | Evaluasi siklus 2× berturut-turut | — | **Idempoten.** Kode: reset & ledger ganda | ☐ |
| MD-LOY-08 | Evaluasi siklus pelanggan yang memenuhi tier lebih tinggi | — | **Naik tier** (plan M5-007). Kode: hanya turun | ☐ |
| MD-LOY-09 | Poin kedaluwarsa | Poin > masa berlaku | **Poin hangus otomatis.** Kode: belum ada | ☐ |
| MD-LOY-10 | Tombol "Adjust Points" di halaman pelanggan | +50 | **Berhasil.** Kode: 404 (endpoint tidak ada) → **GAP-MD-03** | ☐ |
| MD-LOY-11 | Ringkasan poin pelanggan org lain | — | 404 | ☐ |
| MD-LOY-12 | Ledger `limit=100000` | — | Dibatasi | ☐ |

#### H. Pelanggan, Pemasok, Member Level
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MD-CUS-01 | Buat pelanggan tanpa member level | Ada level default | Level default terpasang | ☐ |
| MD-CUS-02 | Kode pelanggan duplikat | — | 409 | ☐ |
| MD-CUS-03 | Telepon/email duplikat | — | **Peringatan/ditolak.** Kode: diterima | ☐ |
| MD-CUS-04 | Email tidak valid | "abc" | **400.** Kode: diterima | ☐ |
| MD-CUS-05 | Hapus pelanggan bertransaksi | — | 400 menyarankan arsip | ☐ |
| MD-CUS-06 | Arsip lalu list | — | Tersembunyi; tampil dengan filter arsip | ☐ |
| MD-CUS-07 | Kasir tanpa `customer.view_sensitive` buka list | — | Telepon `0812****789`, email `ab***@…` | ☐ |
| MD-CUS-08 | Kasir tanpa view_sensitive edit nama pelanggan lalu simpan | — | **Telepon & limit kredit tidak berubah.** Kode: tertimpa nilai masking & limit 0 → **GAP-MD-02** | ☐ |
| MD-CUS-09 | Role dengan view_sensitive buka list | — | Data asli; audit `SENSITIVE_DATA_ACCESSED` | ☐ |
| MD-CUS-10 | Alamat pelanggan & rekening pemasok untuk user tanpa view_sensitive | — | **Ter-masking.** Kode: tidak | ☐ |
| MD-CUS-11 | Cek kredit melebihi limit | Limit 1 jt, piutang 800 rb, order 300 rb | EXCEEDS_CREDIT_LIMIT, kelebihan 100.000 | ☐ |
| MD-CUS-12 | Cek kredit dengan PIN supervisor valid | — | SUPERVISOR_OVERRIDE | ☐ |
| MD-CUS-13 | Cek kredit pelanggan BLOCKED / `allowTop=false` | — | Ditolak dengan alasan sesuai | ☐ |
| MD-SUP-01 | Buat pemasok; kode duplikat | — | 201 / 409 | ☐ |
| MD-SUP-02 | Hapus pemasok yang punya PO | — | 400 | ☐ |
| MD-SUP-03 | Arsip pemasok lalu buat PO | — | PO ditolak "telah diarsipkan" | ☐ |
| MD-LVL-01 | Buat member level default kedua | — | Default lama otomatis dilepas | ☐ |
| MD-LVL-02 | Hapus level yang punya pelanggan | — | 400 | ☐ |

### 2.3 Gap & Kondisi yang Belum Tersedia — Master Data & Marketing
| ID | Prioritas | Temuan | Bukti |
|---|:---:|---|---|
| GAP-MD-01 | 🔴 High | **Impor produk dari UI selalu gagal**: UI mengirim `code`, DTO impor tidak punya `code`; ekspor → impor tidak bisa round-trip | `catalog/products/page.tsx:1882-1886`; `catalog.dto.ts:1134-1190` |
| GAP-MD-02 | 🔴 High | **Data masking menimpa data asli**: form edit pelanggan memuat telepon/email ter-masking & limit kredit 0, lalu menyimpannya kembali | `data-classification.ts:40-45`; `customers/page.tsx:176-209` |
| GAP-MD-03 | 🔴 High | Tombol "Adjust Points" memanggil endpoint yang tidak ada (`/loyalty/points/adjust`) | `customers/page.tsx:355` |
| GAP-MD-04 | 🔴 High | Dua saldo poin tidak sinkron: `contacts/customers/:id/loyalty` mengubah `loyaltyPoints` tanpa ledger; POS memakai `redeemablePoints` | CON:518-548 |
| GAP-MD-05 | 🔴 High | **Penukaran voucher tidak atomik**: serial bisa dipakai 2× bersamaan; kuota global tidak dicek saat increment | `sales.service.ts:511-539` |
| GAP-MD-06 | 🔴 High | Hapus produk tanpa transaksi & cek relasi lengkap → 500 setelah sebagian data terhapus | CAT:1524-1531 |
| GAP-MD-07 | 🔴 High | Simulator promo kemungkinan rusak (DTO tanpa decorator + `forbidNonWhitelisted`) — perlu verifikasi runtime | `promotions.dto.ts:407-423` |
| GAP-MD-08 | 🔴 High | Salah hitung promo: header nominal abaikan scope produk; header % abaikan kategori dikecualikan; tiered selalu %; kemungkinan dobel di varian | PRM:1104-1106, 1349, 1380-1383, 1479 |
| GAP-MD-09 | 🟠 Medium | Buat produk tidak transaksional (produk setengah jadi bila validasi combo gagal) | CAT:967-1135 |
| GAP-MD-10 | 🟠 Medium | SKU/barcode produk vs varian tidak saling dicek | CAT:949-959, 2602-2647 |
| GAP-MD-11 | 🟠 Medium | Daftar error impor per baris hilang di global filter; cek SKU case-insensitive tidak cocok dengan DB | CAT:2010-2043; `global-exception.filter.ts:36-41` |
| GAP-MD-12 | 🟠 Medium | Hapus master terpakai → 500 (P2003): metode bayar, channel, termin (cek hanya pemasok), UoM di konversi | CON:633-637, 959, 1199; CAT:328 |
| GAP-MD-13 | 🟠 Medium | Siklus kategori A→B→A diizinkan; `parentId` tidak dicek milik org | CAT:107-109 |
| GAP-MD-14 | 🟠 Medium | Penyesuaian valuasi bisa menulis ke gudang outlet lain | CAT:1844-1848, 3042-3046 |
| GAP-MD-15 | 🟠 Medium | Pricing: rasio UoM tertimpa harga gudang/outlet; `uomId`/`customPrice`/`taxId`/`precision` tidak bisa dikirim; pajak produk tidak dipakai | `pricing.service.ts:42-96` |
| GAP-MD-16 | 🟠 Medium | Prioritas promo hampir tak berpengaruh; `stackGroup` tidak dipakai (plan M5-005); header EXCLUSIVE tidak memblok promo baris | PRM:1166-1178 |
| GAP-MD-17 | 🟠 Medium | Tanggal promo jadi UTC tengah malam (mulai/berakhir 07:00 WIB); tanpa validasi mulai < akhir; tanggal akhir & kuota tak bisa dikosongkan; status EXPIRED tidak pernah di-set | `promotions/page.tsx:382-383`; PRM:80-106, 388-389 |
| GAP-MD-18 | 🟠 Medium | Scope outlet/channel dilewati bila konteks tanpa outletId; batas per pelanggan dilewati untuk walk-in; field domain tak dikenal = cocok | PRM:713, 727, 927 |
| GAP-MD-19 | 🟠 Medium | Tidak ada audit log untuk promo & penyesuaian loyalti | — |
| GAP-MD-20 | 🟠 Medium | Loyalti: saldo di-clamp 0 tapi ledger mencatat nilai diminta; `maxRedeemPercent` tidak ditegakkan; **poin kedaluwarsa belum ada**; evaluasi siklus tidak idempoten & tidak naik tier | LOY:258-268; `pos-cart.service.ts:1715` |
| GAP-MD-21 | 🟠 Medium | Masking PII tidak lengkap (alamat, rekening, telepon di daftar voucher & loyalti); `sensitive_data.export` tidak ditegakkan | PRM:549 |
| GAP-MD-22 | 🟠 Medium | HPP (`basePurchasePrice`) terbuka untuk pemegang `product.view` | CAT:1984-1985 |
| GAP-MD-23 | 🟠 Medium | Endpoint ganda `contacts/*` vs `company/*`; GET butuh `*.manage` sehingga halaman produk 403 untuk user tanpa `tax.manage` | `company.controller.ts:268-506` |
| GAP-MD-24 | 🟠 Medium | Pencarian case-sensitive (produk, pelanggan, pemasok, promo, voucher) | — |
| GAP-MD-25 | 🟢 Low | Arsip produk/pelanggan tanpa cek stok, PO terbuka, piutang | CAT:1443-1493 |
| GAP-MD-26 | 🟢 Low | Telepon/email pelanggan tanpa cek duplikat & `@IsEmail` | `contacts.dto.ts:125-176` |
| GAP-MD-27 | 🟢 Low | Filter list promo salah (search + channel saling menimpa); voucher batch legacy 1 promo per voucher tanpa transaksi | PRM:190-267 |
| GAP-MD-28 | 🟢 Low | Uang disimpan sebagai Float (plan.md:176 mensyaratkan decimal) | `prisma/schema.prisma` |
| GAP-MD-29 | 🟢 Low | GET harga outlet ikut menulis data | CAT:1631-1651 |

---

## 3. POS & Penjualan (Alur Retail)

> Ref kode: `pos/sales.service.ts` (SS), `pos/pos-cart.service.ts` (CS), `pos/pos-session.service.ts` (PS), `pos/pos.controller.ts` (CTL), `apps/web/app/pos/page.tsx`.
> ⚠️ `PermissionsGuard` meloloskan semua izin untuk role SUPER_ADMIN/ADMIN/OWNER/STORE_MANAGER/MANAGER. **Uji izin negatif wajib memakai role CASHIER / role kustom.**

### 3.1 Ringkasan Fungsi
| Sub-area | Endpoint / Halaman | Permission | Aturan kunci |
|---|---|---|---|
| Buka shift | `POST pos/sessions(/open)` · `/pos`, `/pos/sessions` | `pos.session.open` | Outlet ACTIVE & dalam akses user; gudang penjualan ACTIVE; register milik outlet; 1 sesi OPEN per kasir & per register; PIN opsional per policy |
| Ganti gudang sesi | `PUT pos/sessions/:id/warehouse` | `pos.session.open` | Hanya pemilik; keranjang dikosongkan |
| X-Report / detail sesi | `GET pos/sessions/*` | `pos.session.view` | Kas diharapkan = awal + tunai − refund + kas masuk − kas keluar |
| Tutup shift (Z-Report) | `POST pos/sessions/:id/close` | `pos.session.close` | PIN bila: policy, ada selisih, ada cart HOLD, kasir terakhir (BR-009) |
| Kas masuk/keluar | `POST pos/sessions/:id/cash-adjust` | `pos.cash.adjust` | CASH_IN/CASH_OUT, nominal ≥ 0.01, alasan wajib |
| Keranjang | `pos/carts/*` | `pos.cart.manage` | Scan barcode/SKU/varian; sold-out, arsip, varian wajib, konversi UoM, reservasi stok FEFO/FIFO, merge baris |
| Hold / Restore | `carts/:id/hold`, `restore`, `carts/held` | `pos.cart.manage` | Reservasi tetap dipegang |
| Pelanggan, channel | `carts/:id/customer`, `sales-channel` | `pos.cart.manage` | Pelanggan BLOCKED/arsip ditolak; ganti channel = hitung ulang harga |
| Voucher, promo, poin, diskon manual | `carts/:id/voucher`, `promotions/*`, `redeem-points`, `manual-discount` | `pos.cart.manage` | 1 voucher per cart; serial REDEEMED/VOID ditolak; poin ≥ minimum |
| Checkout | `POST pos/checkout` | `pos.checkout` | Satu `$transaction`: Order, Invoice, Payment, StockMovement `POS_SALE`, PromotionUsage, poin |
| Void | `POST pos/orders/void` | `pos.checkout` + PIN | Restock `POS_VOID` (retail), balik promo/voucher/poin |
| Retur | `POST pos/orders/return` | `pos.checkout` + PIN | Qty ≤ sisa; refund tunai atau Credit Note |
| Cetak ulang | `POST pos/orders/reprint` | `pos.reprint` | Label "COPY n", audit |
| Faktur & SO back-office | `pos/invoices*`, `orders/create` · `/sales/*` | `pos.checkout` | Termin NET_x, faktur dari SO, bayar/void faktur & pembayaran |
| Layar pelanggan | `GET pos/customer-display/:registerId` · `/pos/display` | `pos.view` | BroadcastChannel + polling |
| Rating & printer | `transactions/:orderId/rating`, `hardware/*` | `pos.view` / **tanpa** | Skor 1-5; ping/print printer jaringan |

### 3.2 Skenario UAT

#### A. Sesi Kasir
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| POS-SES-01 | Buka shift | Outlet ACTIVE, gudang penjualan, REG-01, kas awal 500.000 | Sesi `SES-yyyymmdd-0001` OPEN; audit `pos_session.open` | ☐ |
| POS-SES-02 | Buka shift di outlet berstatus Renovasi | — | 400 "Tidak dapat membuka sesi kasir karena status outlet…" | ☐ |
| POS-SES-03 | Buka shift dengan gudang non-penjualan | — | 400 "Hanya gudang penjualan…" | ☐ |
| POS-SES-04 | Buka shift dengan register outlet lain | — | 404 "Register not found for this outlet" | ☐ |
| POS-SES-05 | Buka shift di outlet di luar akses user | — | 403 | ☐ |
| POS-SES-06 | Kasir A membuka sesi kedua | A sudah OPEN | 400 "Kasir sudah memiliki sesi aktif" | ☐ |
| POS-SES-07 | Kasir B membuka sesi di register yang dipakai A | REG-01 | 400 "Register … sedang digunakan oleh kasir …" | ☐ |
| POS-SES-08 | Kas awal negatif | −1.000 | 400 validasi | ☐ |
| POS-SES-09 | Policy `openSession.required` aktif, PIN salah | — | 403 | ☐ |
| POS-SES-10 | Policy `openSession.required` aktif, buka dari halaman `/pos/sessions` | PIN benar | **Harus berhasil.** Kode: halaman tidak mengirim PIN → selalu 403 | ☐ |
| POS-SES-11 | Ganti gudang sesi, keranjang berisi | Gudang penjualan lain, outlet sama | Keranjang dikosongkan; **`qtyReserved` harus kembali** (GAP-POS-03) | ☐ |
| POS-SES-12 | Ganti gudang ke gudang outlet lain | — | 400 | ☐ |
| POS-SES-13 | User lain mengganti gudang sesi A | — | 403 | ☐ |
| POS-SES-14 | Kas Masuk dari halaman Sesi | CASH_IN 100.000, alasan | Sukses; X-Report cashIn +100.000 | ☐ |
| POS-SES-15 | Kas Keluar dari modal di layar POS | 50.000 | **Harus sukses.** Kode: 400 (UI kirim "IN"/"OUT") → GAP-POS-06 | ☐ |
| POS-SES-16 | Kas Keluar melebihi saldo laci | 10 juta | **Harus ditolak/peringatan.** Kode: diterima | ☐ |
| POS-SES-17 | X-Report setelah 2 transaksi tunai uang pas | — | Kas diharapkan = awal + penjualan | ☐ |
| POS-SES-18 | X-Report setelah transaksi dengan kembalian | Tagihan 85.000, bayar 100.000 | Kas diharapkan +85.000. **Kode: +100.000** → GAP-POS-02 | ☐ |
| POS-SES-19 | X-Report setelah retur tunai | Refund 20.000 | Refund dikurangi **sekali**, di sesi saat ini. Kode: dihitung ganda di sesi order asal → GAP-POS-02 | ☐ |
| POS-SES-20 | X-Report setelah payment di-void | — | Payment VOIDED tidak dihitung | ☐ |
| POS-SES-21 | Tutup shift, masih ada kasir lain, tanpa selisih | — | CLOSED tanpa PIN | ☐ |
| POS-SES-22 | Tutup shift kasir terakhir tanpa PIN | Role CASHIER | 403 "Multi-Cashier Closing Guard (BR-009)" | ☐ |
| POS-SES-23 | Tutup shift kasir terakhir dengan PIN supervisor | — | CLOSED; `supervisorApprovedById` terisi | ☐ |
| POS-SES-24 | Tutup shift dengan selisih tanpa PIN | Selisih 50.000 | 403 "Terdapat selisih kas fisik…" | ☐ |
| POS-SES-25 | Tutup shift: pilih supervisor, PIN dikosongkan | — | **Harus ditolak.** Kode: lolos → GAP-POS-01 | ☐ |
| POS-SES-26 | Tutup shift dengan cart HOLD tanpa PIN | — | 403 "Terdapat N pesanan tertahan" | ☐ |
| POS-SES-27 | Tutup shift yang sudah CLOSED | — | 400 | ☐ |
| POS-SES-28 | Setelah tutup shift, cek stok tersedia produk yang ada di cart ACTIVE/HOLD | — | `qtyAvailable` kembali. Kode: reservasi tidak dikembalikan → GAP-POS-03 | ☐ |
| POS-SES-29 | Tutup shift dengan selisih tanpa catatan | — | **Catatan selisih harus wajib** (plan M3-009). Kode: opsional | ☐ |
| POS-SES-30 | Manager menutup sesi milik kasir lain | — | Diizinkan (konfirmasi kebijakan bisnis) | ☐ |

#### B. Keranjang
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| POS-CRT-01 | Scan barcode produk | Barcode valid | Baris masuk; harga sesuai override outlet/channel | ☐ |
| POS-CRT-02 | Scan barcode varian | Barcode varian | Varian terpilih, harga varian | ☐ |
| POS-CRT-03 | Tambah produk bervarian tanpa pilih varian | — | 400 "Pemilihan varian wajib" | ☐ |
| POS-CRT-04 | Tambah produk Sold Out (86) di outlet | — | 400 "sedang HABIS" | ☐ |
| POS-CRT-05 | Tambah produk diarsipkan | — | 404 | ☐ |
| POS-CRT-06 | Tambah tanpa productId/barcode/SKU | — | 400 | ☐ |
| POS-CRT-07 | UoM BOX tanpa konversi | — | 400 "Satuan yang dipilih tidak valid" | ☐ |
| POS-CRT-08 | UoM BOX (isi 12), produk non-lot | Qty 1 | Harga × 12; reservasi 12 pcs | ☐ |
| POS-CRT-09 | UoM BOX untuk produk ber-lot | Qty 1 | Harga × 12. **Kode: rasio tidak dikali** (perlu verifikasi, GAP-POS-14) | ☐ |
| POS-CRT-10 | Stok 5, minta 10, blok stok minus aktif | — | 400 "Insufficient available stock…" (pesan masih bahasa Inggris) | ☐ |
| POS-CRT-11 | Stok 5, minta 10, blok stok minus nonaktif | — | Diterima, stok tersedia minus | ☐ |
| POS-CRT-12 | FEFO | Lot A exp Jan (3), lot B exp Mar (10), qty 5 | Alokasi A3 + B2 | ☐ |
| POS-CRT-13 | FEFO dengan lot kedaluwarsa | Lot exp kemarin | **Lot kedaluwarsa dilewati.** Kode: tetap dialokasikan → GAP-POS-08 | ☐ |
| POS-CRT-14 | Pilih lot manual | lotId | Reservasi pada lot tersebut | ☐ |
| POS-CRT-15 | Tambah produk sama dua kali | — | Qty di-merge di satu baris | ☐ |
| POS-CRT-16 | Diskon baris melebihi harga | 999.999 | **Harus ditolak.** Kode: subtotal 0 | ☐ |
| POS-CRT-17 | Qty 0 via API | 0 | 400 | ☐ |
| POS-CRT-18 | Hapus baris / kosongkan keranjang | — | Reservasi dilepas; stok tersedia naik | ☐ |
| POS-CRT-19 | Kasir B memakai `cartId` milik kasir A via API | — | **Harus 403.** Kode: diterima → GAP-POS-16 | ☐ |
| POS-CRT-20 | Hold dengan catatan | "pelanggan ambil dompet" | HOLD; keranjang baru ACTIVE; audit | ☐ |
| POS-CRT-21 | Restore keranjang held | — | Kembali ACTIVE; cart aktif berisi di-HOLD | ☐ |
| POS-CRT-22 | Restore keranjang non-HOLD | — | 404 | ☐ |
| POS-CRT-23 | Pilih pelanggan BLOCKED / diarsipkan | — | 400 "DIBLOKIR" / "DIARSIPKAN" | ☐ |
| POS-CRT-24 | Ganti channel dengan markup 10% | — | Harga dihitung ulang; **harga override outlet/varian & rasio UoM tetap dihormati** (GAP-POS-15) | ☐ |
| POS-CRT-25 | Cari produk di POS | Nama/kategori | Hasil sesuai gudang sesi | ☐ |

#### C. Voucher, Promo, Poin, Diskon Manual
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| POS-PRM-01 | Pasang voucher serial valid | `VCH-001` | Diskon muncul | ☐ |
| POS-PRM-02 | Voucher sudah REDEEMED | — | 400 "sudah pernah digunakan" | ☐ |
| POS-PRM-03 | Voucher VOID | — | 400 "sudah dibatalkan" | ☐ |
| POS-PRM-04 | Kode voucher tidak dikenal | `EXPIRED2025` | 400 "tidak valid atau sudah kadaluarsa" | ☐ |
| POS-PRM-05 | Voucher promo ACTIVE tapi `endDate` lewat | — | **Harus 400.** Kode: diterima, diskon 0 → GAP-POS-17 | ☐ |
| POS-PRM-06 | Voucher kedua di cart yang sama | — | 400 "sudah memiliki voucher aktif" | ☐ |
| POS-PRM-07 | Promo otomatis tampil & dikecualikan kasir, lalu reset | — | Promo hilang lalu berlaku lagi; audit | ☐ |
| POS-PRM-08 | Tukar poin melebihi saldo | 100 poin, saldo 50 | 400 | ☐ |
| POS-PRM-09 | Tukar poin tanpa pelanggan | — | 400 | ☐ |
| POS-PRM-10 | Tukar poin di bawah minimum | — | 400 "Minimum points to redeem is X" | ☐ |
| POS-PRM-11 | Tukar poin melebihi `maxRedeemPercent` | Max 50%, poin = 80% total | **Harus dibatasi.** Kode: tidak ditegakkan (GAP-MKT-20) | ☐ |
| POS-PRM-12 | Diskon manual 10% | — | Total turun; audit `pos_cart.apply_manual_discount` | ☐ |
| POS-PRM-13 | Diskon manual 100% oleh kasir biasa | — | **Harus minta PIN/izin.** Kode: diterima → GAP-POS-09 | ☐ |
| POS-PRM-14 | Diskon manual, lalu API restart sebelum checkout | — | **Diskon tetap ada.** Kode: hilang (Map memori) → GAP-POS-09 | ☐ |

#### D. Checkout
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| POS-CHK-01 | Bayar tunai uang pas | 100.000 | Order, invoice, payment terbuat; StockMovement `POS_SALE`; cart CHECKED_OUT | ☐ |
| POS-CHK-02 | Split payment | Tunai 60.000 + EDC 50.000, tagihan 100.000 | Kembalian 10.000; PAID | ☐ |
| POS-CHK-03 | Kurang bayar via UI | 80.000 / 100.000 | Tombol Bayar nonaktif | ☐ |
| POS-CHK-04 | Kurang bayar via API | 80.000 / 100.000, walk-in | **Harus 400.** Kode: COMPLETED + PARTIALLY_PAID tanpa piutang → GAP-POS-04 | ☐ |
| POS-CHK-05 | Pembayaran kosong, pelanggan non-TOP | `payments: []` | 400 | ☐ |
| POS-CHK-06 | Pembayaran kosong, pelanggan TOP | — | UNPAID; CustomerDebt OPEN | ☐ |
| POS-CHK-07 | Pembayaran kosong, pelanggan TOP melebihi plafon | Limit 5 jt, piutang 4,5 jt, order 1 jt | **Harus diblokir/OTP.** Kode: lolos → GAP-FIN-02 | ☐ |
| POS-CHK-08 | Checkout keranjang kosong | — | 400 | ☐ |
| POS-CHK-09 | Checkout setelah sesi ditutup | — | 400 | ☐ |
| POS-CHK-10 | Checkout oleh role WAITER | — | 403 | ☐ |
| POS-CHK-11 | Checkout cart milik sesi kasir lain | — | 400 "Sesi POS aktif ini milik pengguna lain" | ☐ |
| POS-CHK-12 | Klik Bayar ganda / 2 request paralel | — | **Hanya 1 order.** Uji race → GAP-POS-05 | ☐ |
| POS-CHK-13 | Checkout dengan voucher serial | — | Voucher REDEEMED; `PromotionUsage` tercatat | ☐ |
| POS-CHK-14 | Dua kasir memakai voucher serial yang sama bersamaan | — | **Hanya 1 berhasil.** Kode: risiko keduanya lolos → GAP-MKT-05 | ☐ |
| POS-CHK-15 | Checkout member dengan tukar poin | — | Ledger REDEEM & EARN; saldo poin benar; auto-upgrade tier bila memenuhi | ☐ |
| POS-CHK-16 | Produk combo | — | Stok komponen terpotong | ☐ |
| POS-CHK-17 | Pembulatan | Presisi 100, NEAREST, 123.456 | Total 123.500; `roundingAmount` tercatat | ☐ |
| POS-CHK-18 | Manipulasi pembulatan via API | `roundingMode=DOWN`, presisi besar | **Pembulatan harus dari setting server.** Kode: dari body → GAP-POS-18 | ☐ |
| POS-CHK-19 | Checkout saat stok sudah habis (tanpa reservasi) | — | Ledger = selisih saldo. **Kode: sisa dipotong tanpa StockMovement** → GAP-POS-07 | ☐ |
| POS-CHK-20 | Cetak struk & auto-kick laci | Tunai | Struk ESC/POS rapi; laci terbuka | ☐ |
| POS-CHK-21 | Layar pelanggan | Register aktif | Item & total tampil real-time | ☐ |
| POS-CHK-22 | Cek HPP baris order | avgCost ≠ harga beli master | **HPP = avgCost.** Kode: `basePurchasePrice` → GAP-FIN-06 | ☐ |

#### E. Void, Retur, Cetak Ulang
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| POS-VOD-01 | Void dengan PIN supervisor benar | — | VOIDED; stok IN `POS_VOID`; poin/voucher/promo dibalik; audit | ☐ |
| POS-VOD-02 | Void dengan PIN salah | 999999 | 403 | ☐ |
| POS-VOD-03 | Void via API dengan `supervisorUserId` tanpa PIN | — | **Harus 403.** Kode: lolos → GAP-POS-01 | ☐ |
| POS-VOD-04 | Void order outlet lain | — | 400 | ☐ |
| POS-VOD-05 | Void order yang sudah VOIDED | — | 400 | ☐ |
| POS-VOD-06 | Void order yang sudah punya retur | — | 400 | ☐ |
| POS-VOD-07 | Void order dari shift yang sudah ditutup | — | **Harus ditolak / izin khusus.** Kode: diizinkan, Z-Report lama berubah → GAP-POS-19 | ☐ |
| POS-VOD-08 | Coba brute-force PIN (10× salah) | — | **Harus terkunci.** Kode: tanpa lockout → GAP-SEC | ☐ |
| POS-RET-01 | Retur 1 dari 2 unit, refund tunai | — | RET terbit; stok +1 `POS_RETURN`; payment refund | ☐ |
| POS-RET-02 | Retur melebihi qty beli | 5 dari 2 | 400 "melebihi sisa Qty" | ☐ |
| POS-RET-03 | Retur kedua melebihi sisa | Sudah 1, retur 2 | 400 | ☐ |
| POS-RET-04 | Retur order VOIDED | — | 404 | ☐ |
| POS-RET-05 | Retur penuh | — | Order REFUNDED, invoice VOIDED, debt CANCELLED | ☐ |
| POS-RET-06 | Retur sebagai Credit Note untuk member | — | CN APPROVED, tanpa refund tunai | ☐ |
| POS-RET-07 | Retur sebagai Credit Note untuk walk-in | — | **Harus ditolak atau refund tunai.** Kode: tidak ada CN & tidak ada refund → GAP-POS-20 | ☐ |
| POS-RET-08 | Retur order yang memakai diskon keranjang/poin/voucher | Diskon 20% header | **Refund diprorata diskon.** Kode: refund = harga penuh → GAP-POS-10 | ☐ |
| POS-RET-09 | Retur dengan `lines: []` | — | **Harus 400.** Kode: RET bernilai 0 terbit | ☐ |
| POS-RET-10 | Retur order kemarin di shift hari ini | — | Refund tercatat di sesi **hari ini**. Kode: sesi kemarin → GAP-POS-02 | ☐ |
| POS-RET-11 | Retur order TOP yang belum dibayar | — | Hanya mengurangi piutang, tanpa refund tunai. Kode: keduanya → GAP-POS-10 | ☐ |
| POS-RPT-01 | Cetak ulang struk | — | "COPY 1", lalu "COPY 2"; audit | ☐ |
| POS-RPT-02 | Cetak ulang tanpa izin `pos.reprint` | Role kustom | 403 (catatan: `GET orders/:id/receipt` masih bisa → GAP-POS-21) | ☐ |
| POS-RPT-03 | Struk order VOIDED | — | Header "VOIDED / DIBATALKAN" | ☐ |

#### F. Faktur, SO TOP & Pembayaran Back-office (`/sales/*`)
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| POS-INV-01 | Buat SO TOP | Pelanggan TOP | SO COMPLETED; **stok terpotong**. Kode: tanpa StockMovement → GAP-POS-11 | ☐ |
| POS-INV-02 | Buat SO TOP melebihi plafon kredit | — | **Harus ditolak/OTP.** Kode: tanpa cek | ☐ |
| POS-INV-03 | Faktur gabungan dari 2 SO | — | 1 invoice + debt | ☐ |
| POS-INV-04 | Faktur gabungan dengan SO yang sudah difaktur | — | 400 "sudah memiliki Faktur" | ☐ |
| POS-INV-05 | Faktur gabungan dengan SO pelanggan lain / VOIDED / REFUNDED | — | 400 | ☐ |
| POS-INV-06 | Faktur langsung NET_30 | — | `dueDate` +30 hari; stok OUT | ☐ |
| POS-INV-07 | Faktur langsung melebihi stok, blok minus aktif | — | 400 | ☐ |
| POS-INV-08 | Bayar faktur sebagian | 500.000 dari 1 jt | PARTIALLY_PAID, sisa 500.000 | ☐ |
| POS-INV-09 | Bayar melebihi sisa | — | 400 "melebihi sisa tagihan" | ☐ |
| POS-INV-10 | Bayar faktur lunas | — | 400 "sudah lunas" | ☐ |
| POS-INV-11 | Bayar faktur outlet lain | — | 400 | ☐ |
| POS-INV-12 | Bayar dengan metode bayar org lain | — | 404 | ☐ |
| POS-INV-13 | Dua pembayaran dengan no. referensi bank sama | — | **Pesan ramah.** Kode: 500 unique | ☐ |
| POS-INV-14 | Bayar faktur saat tidak ada sesi kasir OPEN | — | Pembayaran tercatat tanpa membuat sesi palsu. Kode: membuat sesi `SES-AR-…` → GAP-POS-12 | ☐ |
| POS-INV-15 | Void faktur yang punya pembayaran aktif | — | 400 | ☐ |
| POS-INV-16 | Void pembayaran dengan PIN benar | — | VOIDED; sisa tagihan kembali | ☐ |
| POS-INV-17 | Void pembayaran yang sudah VOIDED | — | 400 | ☐ |
| POS-INV-18 | List order/faktur/retur/payment > 100 data | 150 data | **Pagination sampai data ke-150.** Kode: hanya 100 → GAP-POS-22 | ☐ |

#### G. Lain-lain
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| POS-OTH-01 | Layar pelanggan dengan register org lain | — | 404 | ☐ |
| POS-OTH-02 | Kirim rating teks / 0 | `"abc"` / 0 | **Harus 400.** Kode: tersimpan sebagai 5 / 1 | ☐ |
| POS-OTH-03 | Rating untuk order org lain | — | **Harus 404.** Kode: berhasil → GAP-POS-12 | ☐ |
| POS-OTH-04 | Ping printer tanpa IP / offline | — | 400 dengan pesan ramah | ☐ |
| POS-OTH-05 | Ping printer ke IP:port sembarang oleh user tanpa izin hardware | — | **Harus 403.** Kode: tanpa permission → GAP-POS-23 | ☐ |
| POS-OTH-06 | Buka detail order/faktur/sesi outlet lain via ID langsung | — | **Harus 403/404.** Kode: data tampil → GAP-POS-13 | ☐ |
| POS-OTH-07 | Halaman POS & `/sales/*` di Dark/Light dan ID/EN | — | Tidak ada warna hardcode; semua label terjemah | ☐ |
| POS-OTH-08 | Konfirmasi aksi destruktif di `/sales/*` | Void faktur/pembayaran | Muncul `ConfirmationModal` (perlu verifikasi; 0 pemakaian ditemukan) | ☐ |

### 3.3 Gap & Kondisi yang Belum Tersedia — POS & Penjualan
| ID | Prioritas | Temuan | Bukti |
|---|:---:|---|---|
| GAP-POS-01 | 🔴 High | **PIN supervisor bisa dilewati**: `verifyRolePin` → `authorized:true` bila hanya `supervisorUserId` dikirim. Berlaku untuk void, retur, tutup shift, void faktur/pembayaran, buka shift, adjustment stok, retur pembelian. UI tutup shift memungkinkan PIN kosong | `company.service.ts:1331-1361`; `pos/page.tsx:1574-1586`; `pos/sessions/page.tsx:405-417` |
| GAP-POS-02 | 🔴 High | **Rekonsiliasi kas Z-Report salah**: payment menyimpan uang diterima (termasuk kembalian); refund masuk sesi order asal & dihitung ganda; payment VOIDED ikut dihitung; hanya 1 metode CASH | PS:512-572; SS:578, 1637, 1960 |
| GAP-POS-03 | 🔴 High | **Reservasi stok bocor**: tutup sesi & ganti gudang tidak mengurangi `qtyReserved`; tidak ada job kedaluwarsa reservasi 15 menit | PS:361-362, 936-939 |
| GAP-POS-04 | 🔴 High | **Kurang bayar diterima API**; walk-in jadi COMPLETED tanpa piutang. Pesan runbook UAT-POS-B01 tidak ada di kode | SS:253, 1050 |
| GAP-POS-05 | 🔴 High | **Checkout tanpa idempotency key / lock** (plan.md:179 mewajibkan) → order ganda | SS:80-113, 1034 |
| GAP-POS-06 | 🔴 High | **Kas Masuk/Keluar dari layar POS selalu gagal** (UI "IN"/"OUT" vs DTO CASH_IN/CASH_OUT) | `pos/page.tsx:437, 2265`; `pos.dto.ts:124-128` |
| GAP-POS-07 | 🔴 High | **Drift ledger**: sisa pemotongan dikurangkan dari saldo tanpa StockMovement (melanggar Immutable Ledger) | SS:~937-948 |
| GAP-POS-08 | 🔴 High | **FEFO mengalokasikan lot kedaluwarsa**; checkout tidak cek expiry | `inventory.service.ts:684-713` |
| GAP-POS-09 | 🔴 High | **Diskon manual/baris tanpa batas, izin, atau PIN**; state diskon/exclude/override promo di Map memori (hilang saat restart, tidak sinkron antar instance) | CS:1776-1834; CTL:471-487 |
| GAP-POS-10 | 🔴 High | **Refund retur berlebih**: diskon level keranjang tidak diprorata; retur TOP belum bayar menghasilkan refund tunai + pengurangan piutang | SS:1679-1682, 1890-1968 |
| GAP-POS-11 | 🔴 High | **SO TOP & faktur dari SO tidak memotong stok** | SS:3019-3435 |
| GAP-POS-12 | 🔴 High | **Kebocoran lintas organisasi**: rating tanpa filter org; fallback gudang/produk/sesi `findFirst()` tanpa filter; bayar faktur membuat sesi palsu `SES-AR-…` | CS:2118-2128; SS:2417-2432, 3040-3062, ~3812-3845 |
| GAP-POS-13 | 🟠 Medium | Endpoint detail (sesi, order, struk, faktur) hanya difilter organisasi, bukan outlet; void faktur/pembayaran tanpa cek outlet | CTL:163-168, 612-624, 679-684 |
| GAP-POS-14 | 🟠 Medium | Harga UoM non-dasar pada produk ber-lot tidak dikali rasio (perlu verifikasi) | CS:503-511 vs 398-405 |
| GAP-POS-15 | 🟠 Medium | Ganti channel menimpa harga override outlet/varian & rasio UoM; `salesChannelId` tidak divalidasi | CS:1336-1366 |
| GAP-POS-16 | 🟠 Medium | Tidak ada cek kepemilikan cart pada add/update/remove/hold/restore/voucher/diskon | CS:199-204 dst |
| GAP-POS-17 | 🟠 Medium | Voucher tidak dicek tanggal berlaku saat dipasang | CS:1424-1436 |
| GAP-POS-18 | 🟠 Medium | Pembulatan dikendalikan client (body request) | SS:241-250 |
| GAP-POS-19 | 🟠 Medium | Void/retur tanpa cek sesi/tanggal; void & retur memakai izin `pos.checkout` (tidak ada `pos.void`/`pos.refund`) | SS:1245-1290; CTL:634-648 |
| GAP-POS-20 | 🟠 Medium | Retur `refundAsCreditNote` untuk walk-in tidak menghasilkan CN maupun refund | SS:1937, 1972 |
| GAP-POS-21 | 🟠 Medium | Kontrol cetak ulang bisa dihindari via `GET orders/:id/receipt` (tanpa counter & audit) | `receipt.service.ts:122-128` |
| GAP-POS-22 | 🟠 Medium | List order/faktur/retur/payment `take:100` tanpa paging | SS:2199, 2267, 2958, 3010 |
| GAP-POS-23 | 🟠 Medium | Endpoint printer jaringan tanpa permission (risiko SSRF/port scan) | CTL:843-905 |
| GAP-POS-24 | 🟠 Medium | Buka/tutup sesi tidak atomik; tidak ada unique "1 sesi OPEN per kasir/register"; nomor SES/CART/RET/CN berbasis count | PS:749-990 |
| GAP-POS-25 | 🟠 Medium | Pajak dihitung dari subtotal sebelum diskon keranjang (konfirmasi aturan PPN) | CS:2441, 2488 |
| GAP-POS-26 | 🟠 Medium | Kas masuk/keluar hanya di AuditLog (yang bisa di-purge), tanpa dokumen kas & batas saldo | PS:993-1027 |
| GAP-POS-27 | 🟢 Low | Poin pecahan; retur dicocokkan per produk bukan per baris; checkout tidak validasi `paymentMethodId`; kembalian dari metode non-tunai | SS:1658-1668 |
| GAP-POS-28 | 🟢 Low | Rating bisa ditimpa & untuk order VOIDED; policy otorisasi POS di Map statis (perlu verifikasi setelah restart) | `company.service.ts:1395-1411` |
| GAP-POS-29 | 🟢 Low | Buka sesi tidak cek gudang milik outlet & status register; tidak ada suspend/resume sesi (plan M3-001) | PS:52-57 |

---

## 4. Inventori, Pengadaan, BoM & Manufaktur

> Ref kode: `inventory/inventory.service.ts` (INV), `inventory/procurement.service.ts` (PRC), `inventory/logistics.service.ts` (LOG), `inventory/inventory.controller.ts` (CTL), `bom/bom.service.ts` (BOM).
> Permission: `inventory.view/manage`, `purchase.view/manage`, `inventory.bom.view/manage`. **Tidak ada permission khusus approve/void/opname.**
> ⚠️ Kode memakai daftar role default PURCHASING, WAREHOUSE_STAFF, STORE_MANAGER, MANAGER, OWNER — **tidak ada di seed** (seed: PROCUREMENT, WAREHOUSE, ADMIN_OUTLET). Konfigurasikan policy approval sebelum UAT.

### 4.1 Ringkasan Fungsi
| Sub-area | Endpoint / Halaman | Aturan kunci / Status |
|---|---|---|
| Saldo & kartu stok | `inventory/balances`, `stock`, `stock-card`, `stock-summary-by-product` · `/inventory/stock`, `/inventory/stock-card` | Running balance dari ledger |
| Mutasi manual | `POST inventory/movements` (+ `/import` API) · `/inventory/movements` | STORABLE saja; varian & lot wajib; UoM terdaftar; blok stok minus (Outlet > Produk > Org); PIN untuk ADJUSTMENT; moving average |
| Recalculate | `inventory/recalculate(-all)` | Rekonstruksi saldo dari ledger |
| Alokasi & reservasi | `inventory/allocate`, `reserve`, `reservations` | FEFO/FIFO/LIFO; TTL 15 mnt |
| Lot | `inventory/lots`, `products/:id/lots` | Idempoten per nomor lot |
| Purchase Order | `procurement/purchase-orders` · `/procurement/orders` | DRAFT → SUBMITTED (+approvedById) → PARTIALLY_RECEIVED/RECEIVED → CLOSED; CANCELLED |
| GRN | `procurement/purchase-receipts` · `/procurement/receipts` | Langsung POSTED; movement `PO_RECEIPT` |
| Retur pembelian | `procurement/returns` · `/procurement/returns` | Qty ≤ diterima − diretur; stok fisik cukup; PIN per policy |
| Bill & hutang (AP) | `procurement/purchase-invoices` · `/procurement/bills`, `/procurement/payments` | RECEIVED_QTY/ORDERED_QTY; UNPAID → PARTIALLY_PAID → PAID; void bill/pembayaran dengan PIN |
| Stock opname | `inventory/opnames` · `/inventory/opname` | DRAFT/IN_PROGRESS → COMPLETED; PIN bila ada selisih (BR-009) |
| Permintaan barang | `inventory/requisitions` · `/inventory/requisitions` | DRAFT → WAITING_REQUESTER → WAITING_SENDER → APPROVED → FULFILLED; REJECTED/CANCELLED |
| Transfer | `inventory/transfers` · `/inventory/transfers` | TRF-OUT READY → IN_TRANSIT → RECEIVED/PARTIAL/CANCELLED; retur antar cabang |
| Delivery batch | `inventory/delivery-batches` · `/inventory/delivery-batches` | DRAFT → IN_TRANSIT → COMPLETED |
| BoM | `bom` · `/inventory/bom` | KIT (1 per produk) / MANUFACTURE (alokasi biaya output 100%) |
| Manufacturing Order | `bom/manufacturing-orders` · `/inventory/manufacturing` | Eksekusi langsung; `MANUFACTURE_OUT`/`MANUFACTURE_IN`; lot output otomatis |

### 4.2 Skenario UAT

#### A. Stok & Ledger
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-STK-01 | Mutasi IN | Gudang A, produk X 10 @5.000 | Saldo +10; avgCost dihitung; tampil di kartu stok | ☐ |
| INV-STK-02 | Mutasi IN kedua harga beda | 10 @7.000 | avgCost 6.000 | ☐ |
| INV-STK-03 | OUT melebihi saldo, mode BLOCK | Saldo 5, OUT 10 | 400 "Insufficient stock" | ☐ |
| INV-STK-04 | OUT melebihi saldo, outlet ALLOW | — | Sukses, saldo −5 | ☐ |
| INV-STK-05 | IN saat saldo negatif | Saldo −5, IN 10 @8.000 | avgCost = 8.000 | ☐ |
| INV-STK-06 | Produk bervarian tanpa varian | — | 400 | ☐ |
| INV-STK-07 | Produk lot-tracked tanpa lot | — | 400 "wajib memilih nomor lot" | ☐ |
| INV-STK-08 | Lot baru dengan `lotNumber` + expiry | B01 | Lot dibuat & ditautkan | ☐ |
| INV-STK-09 | IN ke lot kedaluwarsa | — | 400 | ☐ |
| INV-STK-10 | OUT dari lot kedaluwarsa | — | **Ditolak / peringatan.** Kode: sukses → GAP-INV-09 | ☐ |
| INV-STK-11 | UoM tanpa konversi | BOX | 400 | ☐ |
| INV-STK-12 | UoM dengan konversi | BOX=12, 2 @24.000 | Ledger 24 pcs @2.000 | ☐ |
| INV-STK-13 | ADJUSTMENT, PIN salah | 0000 | 403 | ☐ |
| INV-STK-14 | ADJUSTMENT hanya `supervisorUserId` tanpa PIN | — | **Harus 403.** Kode: diterima → GAP-SEC-01 | ☐ |
| INV-STK-15 | ADJUSTMENT tanpa alasan | Qty −5, alasan kosong | **Harus 400** (runbook GDG-B02). Kode: `notes` opsional di API | ☐ |
| INV-STK-16 | Mutasi manual tipe IN/OUT tanpa dokumen sumber | — | **Butuh PIN/izin khusus.** Kode: bebas → GAP-INV-01 | ☐ |
| INV-STK-17 | Mutasi IN dengan qty negatif (API) | −5 | **400.** Kode: mengurangi stok berlabel IN | ☐ |
| INV-STK-18 | Produk CONSUMABLE/SERVICE | IN 5 | `{skipped:true}`, tanpa ledger | ☐ |
| INV-STK-19 | Impor mutasi massal (API) | 3 valid + 1 SKU salah | 3 sukses; 1 di `errors` | ☐ |
| INV-STK-20 | Kartu stok rentang tanggal | — | Awal + masuk − keluar = akhir | ☐ |
| INV-STK-21 | Recalculate-all | — | Saldo direkonstruksi dari ledger; **tanpa perubahan di luar ledger** (kode: auto-reconcile FEFO tanpa baris ledger → GAP-INV-16) | ☐ |
| INV-STK-22 | Lihat saldo gudang outlet lain via `?warehouseId=` | User outlet A | **Harus 403.** Kode: tampil → GAP-INV-08 | ☐ |
| INV-STK-23 | Edit / hapus baris StockMovement | — | Tidak ada fitur/endpoint (Immutable Ledger) | ☐ |
| INV-STK-24 | 2 mutasi OUT paralel pada saldo yang sama | — | Saldo akhir benar. Uji race → GAP-INV-06 | ☐ |

#### B. Alokasi & Reservasi
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-RSV-01 | FEFO | Lot A exp Jan (10), lot B exp Mar, butuh 15 | A10 + B5 | ☐ |
| INV-RSV-02 | FIFO (policy produk) | — | Urut `lot.createdAt` | ☐ |
| INV-RSV-03 | Alokasi kurang, BLOCK | Tersedia 5, butuh 8 | 400 | ☐ |
| INV-RSV-04 | Reservasi | Qty 3 dari 5 | Reserved +3, tersedia 2 | ☐ |
| INV-RSV-05 | Reservasi melebihi stok, BLOCK | — | 400 | ☐ |
| INV-RSV-06 | Release reservasi | — | RELEASED; stok tersedia pulih | ☐ |
| INV-RSV-07 | Release yang sudah RELEASED | — | 404 | ☐ |
| INV-RSV-08 | Reservasi lewat TTL 15 menit | — | **Otomatis EXPIRED & stok kembali.** Kode: tidak ada job → GAP-INV-16 | ☐ |

#### C. Purchase Order
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-PO-01 | Buat PO | Supplier aktif, 2 baris, PPN 11% | DRAFT; total termasuk pajak | ☐ |
| INV-PO-02 | PO supplier diarsip | — | 400 | ☐ |
| INV-PO-03 | PO produk varian tanpa varian / UoM tak terdaftar | — | 400 | ☐ |
| INV-PO-04 | PO untuk outlet tanpa akses | — | 403 | ☐ |
| INV-PO-05 | PO qty 0 / negatif / tanpa baris | — | **400.** Kode: diterima → GAP-INV-17 | ☐ |
| INV-PO-06 | Confirm PO DRAFT | — | SUBMITTED | ☐ |
| INV-PO-07 | Confirm PO yang sudah SUBMITTED | — | **400 ramah.** Kode: 500 | ☐ |
| INV-PO-08 | Approve oleh role tidak diizinkan, total ≥ threshold | — | 403 | ☐ |
| INV-PO-09 | Approve, total < threshold | — | Sukses tanpa cek role | ☐ |
| INV-PO-10 | Approve oleh pembuat PO sendiri | — | **Ditolak (segregation of duties).** Kode: sukses | ☐ |
| INV-PO-11 | GRN untuk PO SUBMITTED yang belum di-approve | — | **Ditolak.** Kode: sukses → GAP-INV-07 | ☐ |
| INV-PO-12 | Cancel PO yang punya bill aktif | — | 400 | ☐ |
| INV-PO-13 | Cancel PO RECEIVED | — | 400 | ☐ |
| INV-PO-14 | Cancel PO PARTIALLY_RECEIVED tanpa bill | — | Sukses; stok yang diterima tetap | ☐ |
| INV-PO-15 | Close PO dengan catatan | "sisa tidak dikirim" | CLOSED; catatan tersimpan | ☐ |
| INV-PO-16 | Close PO CANCELLED | — | **400 ramah.** Kode: 500 | ☐ |
| INV-PO-17 | Detail PO menampilkan qty diterima, bill & retur | — | Angka sesuai | ☐ |

#### D. Penerimaan Barang (GRN)
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-GRN-01 | GRN parsial | PO 100, terima 50 | Stok +50; PO PARTIALLY_RECEIVED | ☐ |
| INV-GRN-02 | GRN sisa | 50 | PO RECEIVED | ☐ |
| INV-GRN-03 | GRN untuk PO DRAFT / CLOSED / CANCELLED | — | 400 | ☐ |
| INV-GRN-04 | GRN ke gudang outlet lain | — | 400 | ☐ |
| INV-GRN-05 | Over-receipt via UI | Sisa 50, input 80 | Ditolak UI | ☐ |
| INV-GRN-06 | Over-receipt via API | Sisa 50, kirim 80 | **Harus 400.** Kode: stok +80 → GAP-INV-04 | ☐ |
| INV-GRN-07 | GRN untuk PO yang sudah RECEIVED (API) | — | **Harus 400.** Kode: diterima | ☐ |
| INV-GRN-08 | GRN lot-tracked tanpa nomor lot | — | Lot otomatis `LOT-<timestamp>` | ☐ |
| INV-GRN-09 | GRN expiry-tracked tanpa tanggal expiry (API) | — | **Harus 400.** Kode: diterima | ☐ |
| INV-GRN-10 | GRN dengan lot kedaluwarsa | — | 400 | ☐ |
| INV-GRN-11 | GRN tanpa PO (direct) | Supplier + gudang | Stok bertambah | ☐ |
| INV-GRN-12 | GRN dengan UoM BOX | 2 × 12 | Ledger 24 pcs | ☐ |
| INV-GRN-13 | GRN 2 baris, baris ke-2 gagal validasi | — | **Seluruh GRN batal (atomik).** Kode: ledger baris 1 tertinggal → GAP-INV-06 | ☐ |

#### E. Retur Pembelian
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-PRT-01 | Retur sebagian | GRN 50, retur 10 | Stok −10; PRET dibuat | ☐ |
| INV-PRT-02 | Retur melebihi sisa | — | 400 | ☐ |
| INV-PRT-03 | Retur saat stok fisik kurang | Stok 3, retur 5 | 400 | ☐ |
| INV-PRT-04 | Retur tanpa GRN / GRN outlet lain | — | 400 | ☐ |
| INV-PRT-05 | Retur dengan policy PIN, PIN salah | — | 403 | ☐ |
| INV-PRT-06 | Retur setelah bill UNPAID | Bill 1 jt, retur 200 rb | Outstanding 800 rb; hutang berkurang | ☐ |
| INV-PRT-07 | Retur setelah bill PAID | — | **Debit note / kredit supplier terbentuk.** Kode: hanya pesan → GAP-INV-11 | ☐ |

#### F. Bill & Pembayaran Hutang
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-AP-01 | Bill dari GRN (RECEIVED_QTY) | Terima 50 | Bill 50 × harga; UNPAID; hutang OPEN | ☐ |
| INV-AP-02 | Bill melebihi qty diterima | 60 | 400 | ☐ |
| INV-AP-03 | Bill sebelum GRN (RECEIVED_QTY) | — | 400 | ☐ |
| INV-AP-04 | Bill ORDERED_QTY sebelum GRN | PO 100 | Sukses 100 | ☐ |
| INV-AP-05 | Bill tanpa PO & GRN | — | 400 | ☐ |
| INV-AP-06 | Bill otomatis dari PO ber-PPN | PO PPN 11% | **Pajak ikut.** Kode: pajak hanya manual → GAP-INV-11 | ☐ |
| INV-AP-07 | Harga bill berbeda dari harga PO | +10% | **Peringatan / toleransi (3-way matching).** Kode: tanpa cek | ☐ |
| INV-AP-08 | Jatuh tempo otomatis dari termin supplier | Net 30 | **Otomatis +30 hari.** Kode: manual | ☐ |
| INV-AP-09 | Bill untuk PO CLOSED via API | — | Konsisten dengan endpoint billable (yang menolak) | ☐ |
| INV-AP-10 | Bayar sebagian | 400 rb dari 1 jt | PARTIALLY_PAID; sisa 600 rb | ☐ |
| INV-AP-11 | Bayar lebih dari sisa / bill lunas / bill outlet lain | — | 400 | ☐ |
| INV-AP-12 | Void pembayaran dengan PIN | — | Outstanding kembali; **baris alokasi tetap ada berstatus VOID**. Kode: dihapus permanen | ☐ |
| INV-AP-13 | Void pembayaran tanpa PIN | — | 400 | ☐ |
| INV-AP-14 | Void bill yang punya pembayaran | — | 400 | ☐ |
| INV-AP-15 | Void bill tanpa pembayaran | PIN + alasan | CANCELLED; PO bisa ditagih ulang | ☐ |
| INV-AP-16 | Void bill setelah ada retur | — | **Bisa void.** Kode: ditolak (`outstanding < total`) | ☐ |
| INV-AP-17 | Role FINANCE membayar bill | — | **Berhasil.** Kode: FINANCE hanya `purchase.view` → 403 | ☐ |

#### G. Stock Opname
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-OPN-01 | Buat sesi opname IN_PROGRESS | 3 baris | Expected dari saldo; varians tercatat | ☐ |
| INV-OPN-02 | Reconcile ada selisih tanpa PIN | — | 400 "PIN Supervisor wajib (BR-009)" | ☐ |
| INV-OPN-03 | Reconcile dengan PIN | Aktual 98, sistem 100 | ADJUSTMENT_OUT 2; COMPLETED | ☐ |
| INV-OPN-04 | Reconcile tanpa selisih | — | COMPLETED tanpa PIN | ☐ |
| INV-OPN-05 | Edit / hapus sesi COMPLETED | — | 400 | ☐ |
| INV-OPN-06 | Hapus sesi IN_PROGRESS | — | Terhapus | ☐ |
| INV-OPN-07 | Impor opname dengan SKU tak dikenal | — | 400, tidak ada yang tersimpan | ☐ |
| INV-OPN-08 | Impor mode ADJUSTMENT_QTY keluar | Saldo 10, OUT 3 | Aktual 7 | ☐ |
| INV-OPN-09 | Penjualan terjadi selama opname | Expected 100 → terjual 5 → hitung 95 → reconcile | **Stok akhir 95.** Kode: 90 (varians lama diposting) → GAP-INV-05 | ☐ |
| INV-OPN-10 | `expectedQty` dikirim client berbeda dari saldo (API) | — | **Diabaikan, pakai saldo server.** Kode: dipakai | ☐ |
| INV-OPN-11 | Dua sesi opname paralel di gudang yang sama | — | **Ditolak.** Kode: diizinkan | ☐ |
| INV-OPN-12 | Pembekuan stok selama opname (plan M8.4.1-005) | — | Transaksi gudang terblokir/diberi tanda. Kode: belum ada | ☐ |

#### H. Permintaan Barang (Requisition)
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-REQ-01 | Buat requisition | DC → toko, 2 item | WAITING_REQUESTER_APPROVAL (atau DRAFT) | ☐ |
| INV-REQ-02 | Gudang sumber = tujuan | — | 400 | ☐ |
| INV-REQ-03 | Approve L1 oleh role tak diizinkan | CASHIER | 403 | ☐ |
| INV-REQ-04 | Approve L1 oleh ADMIN_OUTLET (role seed) | — | **Berhasil.** Kode: 403 (role default tidak cocok) → GAP-INV-12 | ☐ |
| INV-REQ-05 | Approve L2 sebagian | Minta 10, setuju 6 | TRF-OUT 6 (READY) + TRF-IN (DRAFT) | ☐ |
| INV-REQ-06 | Approve L2 semua 0 | — | 400 | ☐ |
| INV-REQ-07 | Approve L2 melebihi permintaan | Minta 10, setuju 50 | **400.** Kode: diterima | ☐ |
| INV-REQ-08 | Approve L2 melebihi stok DC | — | **Peringatan/ditolak.** Kode: tanpa cek | ☐ |
| INV-REQ-09 | Reject tanpa alasan | — | 400 | ☐ |
| INV-REQ-10 | Reject requisition APPROVED | — | REJECTED **dan transfer ikut batal.** Kode: transfer tetap aktif | ☐ |
| INV-REQ-11 | Cancel requisition dengan transfer IN_TRANSIT | — | 400 | ☐ |
| INV-REQ-12 | Cancel dari UI | — | Tombol tersedia (kode: tidak ada UI) | ☐ |
| INV-REQ-13 | Staf DC melihat requisition masuk | — | Tampil (perlu verifikasi filter `toOutletId`) | ☐ |

#### I. Transfer & Delivery Batch
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-TRF-01 | Transfer manual | 10 unit A → B | OUT READY + IN DRAFT | ☐ |
| INV-TRF-02 | Transfer melebihi saldo asal | Saldo 10, transfer 25 | **Ditolak saat dibuat** (runbook GDG-B03). Kode: hanya peringatan UI, blok saat dispatch | ☐ |
| INV-TRF-03 | Dispatch | — | Stok A −10; IN_TRANSIT | ☐ |
| INV-TRF-04 | Dispatch stok kurang, BLOCK | — | 400; rollback | ☐ |
| INV-TRF-05 | Dispatch lot-tracked tanpa lot | — | Alokasi FEFO otomatis; **semua lot tercatat** (kode: hanya lot utama → GAP-INV-09) | ☐ |
| INV-TRF-06 | Nilai HPP transfer | avgCost sumber 6.000, harga beli master 5.000 | **Pakai 6.000.** Kode: 5.000 → GAP-INV-10 | ☐ |
| INV-TRF-07 | Laporan barang dalam perjalanan | — | Stok IN_TRANSIT terlihat (plan M2-012). Kode: tidak ada | ☐ |
| INV-TRF-08 | Receive penuh | — | Stok B +10; RECEIVED; requisition FULFILLED | ☐ |
| INV-TRF-09 | Receive parsial | Terima 7, gagal 3 | B +7, A +3; PARTIALLY_RECEIVED | ☐ |
| INV-TRF-10 | Receive dokumen PARTIALLY_RECEIVED kedua kali | — | **Hanya sisa yang diproses.** Kode: diproses ulang → stok ganda → GAP-INV-03 | ☐ |
| INV-TRF-11 | Qty gagal > qty dikirim | — | **400.** Kode: tidak dibatasi | ☐ |
| INV-TRF-12 | Receive dokumen OUT | — | 400 | ☐ |
| INV-TRF-13 | Lapor gagal kirim penuh | "truk mogok" | Stok A pulih; kedua dokumen CANCELLED | ☐ |
| INV-TRF-14 | Lapor gagal parsial lalu receive tanpa input baris | Gagal 3 | **B +7.** Kode: A +3 lalu B +10 (selisih 3) → GAP-INV-02 | ☐ |
| INV-TRF-15 | Lapor gagal pada status bukan IN_TRANSIT | — | 400 | ☐ |
| INV-TRF-16 | Batalkan transfer READY | — | **Bisa dibatalkan** (plan M2-011). Kode: tidak ada endpoint | ☐ |
| INV-TRF-17 | Retur antar cabang (validate out → in) | 5 unit | Toko −5 → DC +5 | ☐ |
| INV-TRF-18 | Validate-in sebelum validate-out | — | 400 | ☐ |
| INV-TRF-19 | `/receive` dipakai untuk RET-IN | — | **Ditolak** (harus validate-in). Kode: diterima | ☐ |
| INV-TRF-20 | Retur antar cabang gudang asal = tujuan | — | **400.** Kode: tanpa cek | ☐ |
| INV-DLV-01 | Buat batch + assign 2 TRF-OUT | — | DRAFT dengan 2 transfer | ☐ |
| INV-DLV-02 | Dispatch batch kosong | — | 400 | ☐ |
| INV-DLV-03 | Dispatch batch, transfer ke-2 stok kurang | — | **Seluruh batch batal.** Kode: transfer 1 terkirim, batch tetap DRAFT | ☐ |
| INV-DLV-04 | Complete batch belum IN_TRANSIT | — | 400 | ☐ |
| INV-DLV-05 | Lepas transfer IN_TRANSIT dari batch | — | 400 | ☐ |
| INV-DLV-06 | Assign transfer dengan ID tidak valid | — | **400.** Kode: diabaikan diam-diam | ☐ |

#### J. BoM & Manufacturing Order
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| INV-BOM-01 | BoM KIT tanpa produk | — | 400 | ☐ |
| INV-BOM-02 | BoM kedua untuk produk yang sama | — | 409 | ☐ |
| INV-BOM-03 | MANUFACTURE multi-output total 90% | — | 400 "harus 100%" | ☐ |
| INV-BOM-04 | Kode BoM duplikat | — | 409 | ☐ |
| INV-BOM-05 | BoM sirkular / bahan = output | A butuh B, B butuh A | **400.** Kode: tanpa cek | ☐ |
| INV-BOM-06 | Hapus BoM yang pernah dipakai MO | — | Dinonaktifkan; audit tercatat (kode: tanpa audit) | ☐ |
| INV-MO-01 | MO eksekusi langsung | Batch 2 | Bahan −(qty × 2) @avgCost; output +; HPP dibagi sesuai % | ☐ |
| INV-MO-02 | MO saat bahan kurang, BLOCK | — | 400; MO terhapus; stok tidak berubah | ☐ |
| INV-MO-03 | MO gagal di tahap output | — | **Tidak ada ledger yatim.** Kode: `MANUFACTURE_OUT` tertinggal → GAP-INV-06 | ☐ |
| INV-MO-04 | Output lot-tracked, shelf life 3 hari | — | Lot LOT-MFG-… expiry +3 hari | ☐ |
| INV-MO-05 | MO `expenseOnCompletion` | — | Bahan berkurang; tanpa stok output | ☐ |
| INV-MO-06 | MO dengan gudang outlet lain | — | 400 | ☐ |
| INV-MO-07 | Complete MO 2× / paralel | — | 400; **bahan tidak terpotong ganda** | ☐ |
| INV-MO-08 | Cancel MO COMPLETED | — | 400 | ☐ |
| INV-MO-09 | MO dari BoM nonaktif atau BoM KIT | — | **400.** Kode: diterima → GAP-INV-15 | ☐ |
| INV-MO-10 | Input hasil aktual (yield) berbeda dari target | Target 10, hasil 9 | **Dapat dicatat.** Kode: aktual = target | ☐ |

### 4.3 Gap & Kondisi yang Belum Tersedia — Inventori & Pengadaan
| ID | Prioritas | Temuan | Bukti |
|---|:---:|---|---|
| GAP-INV-01 | 🔴 High | Mutasi manual IN/OUT/PO_RECEIPT/POS_SALE/TRANSFER_* tanpa PIN maupun dokumen sumber; adjustment bisa diotorisasi dengan `supervisorUserId` saja | INV:307-330; `movements/page.tsx:844-852` |
| GAP-INV-02 | 🔴 High | **Gagal kirim parsial dihitung ganda** (baris OUT diperbarui, baris IN tidak) | LOG:1520-1526 |
| GAP-INV-03 | 🔴 High | **Receive ulang transfer** PARTIALLY_RECEIVED memproses semua baris lagi; qty gagal tak dibatasi; `/receive` bisa dipakai untuk RET-IN | LOG:1200, 1223-1225 |
| GAP-INV-04 | 🔴 High | Over-receipt GRN hanya dicegah di UI; `poLineId` tidak divalidasi milik PO | PRC:541-551 |
| GAP-INV-05 | 🔴 High | **Opname tanpa pembekuan**: varians disimpan saat sesi dibuat; `expectedQty` dari client; sesi paralel diizinkan | INV:2384, 2866-2916 |
| GAP-INV-06 | 🔴 High | Konkurensi & atomisitas: `recordMovement` baca-lalu-tulis tanpa lock; GRN, retur, bill, complete MO, reservasi tanpa `$transaction`; nomor dokumen count+1 | INV:261-394; PRC:558-731; BOM:777-985 |
| GAP-INV-07 | 🔴 High | Approval PO bisa dilewati (GRN/bill untuk PO belum approve); tanpa segregation of duties & permission approve | PRC:431, 536, 1490 |
| GAP-INV-08 | 🔴 High | Isolasi outlet lemah pada operasi tulis & baca (`warehouseId` tidak dicek; detail by-id tanpa scope; `recalculate-all` & reservasi se-org) | INV:1098, 1141, 2017; CTL:322, 563, 658 |
| GAP-INV-09 | 🟠 Medium | Lot & expiry: keluar dari lot kedaluwarsa diizinkan; FEFO tidak melewati lot expired; expiry tidak wajib di API; transfer multi-lot hanya simpan lot utama | INV:251-252, 684-701; LOG:1094-1115 |
| GAP-INV-10 | 🟠 Medium | Valuasi transfer pakai `basePurchasePrice` bukan avgCost; tidak ada gudang/akun in-transit | LOG:1077-1131 |
| GAP-INV-11 | 🟠 Medium | AP: retur atas bill PAID tanpa debit note; void pembayaran hapus permanen; pajak PO tidak ikut bill; tanpa 3-way price matching; due date manual | PRC:1185-1188, 1614, 1982 |
| GAP-INV-12 | 🟠 Medium | Role default di kode tidak cocok dengan seed (PURCHASING vs PROCUREMENT, dll.); FINANCE tak bisa bayar bill | PRC:411; LOG:415, 500, 1422 |
| GAP-INV-13 | 🟠 Medium | Requisition: reject setelah approve tidak membatalkan transfer; `qtyApproved` > diminta; tanpa cek stok DC; tanpa UI cancel | LOG:654-668 |
| GAP-INV-14 | 🟠 Medium | Transfer manual tanpa approval & cek stok saat dibuat; tidak ada endpoint cancel; dispatch batch tidak atomik | LOG:904-1032, 2388-2392 |
| GAP-INV-15 | 🟠 Medium | Manufaktur: MO dari BoM nonaktif/KIT; tanpa input yield; tanpa deteksi BoM sirkular; update BoM tidak cek unik `productId` (500) | BOM:677-684, 755 |
| GAP-INV-16 | 🟠 Medium | Recalculate tunggal abaikan varian; auto-reconcile FEFO ubah saldo lot tanpa ledger; reservasi tak pernah EXPIRED | CTL:202-213; INV:1889-1928 |
| GAP-INV-17 | 🟠 Medium | Validasi input: qty/harga PO tanpa validasi; qty mutasi tanpa batas tanda; confirm/approve/close PO melempar `Error` → 500 | DTO:256-267; PRC:374, 398, 491 |
| GAP-INV-18 | 🟢 Low | Audit tidak dicatat saat BoM dinonaktifkan & requisition diedit; nomor opname/MO 4 digit acak | BOM:548-556 |
| GAP-INV-19 | 🟢 Low | Gagal recalculate di halaman stok hanya `console.warn` tanpa toast | `stock/page.tsx:403-404` |
| GAP-INV-20 | 🟢 Low | Endpoint tanpa UI: impor mutasi, `/reconcile`, confirm PO, cancel requisition, recalculate tunggal, allocate, buat lot | — |

---

## 5. Keuangan, Laporan & Analitik

> Ref kode: `finance/customer-credit.service.ts`, `finance/ar-ap.service.ts`, `finance/billing.service.ts`, `finance/statement-aging.service.ts`, `finance/reporting.service.ts` (REP), `finance/marketing-insights.service.ts`, `apps/web/app/reports/page.tsx`, `apps/web/lib/report-export.ts`, dashboard `apps/web/app/page.tsx`.
> ⚠️ **Tidak ada modul Jurnal/GL** di schema maupun kode (plan.md M8.3-001). Skenario runbook UAT-FIN-G04 "Jurnal Terposting" tidak bisa diuji.

### 5.1 Ringkasan Fungsi
| Sub-area | Endpoint / Halaman | Permission | Aturan / Rumus kunci |
|---|---|---|---|
| Cek kredit / TOP | `finance/credit-check` | `customer.view` | `proposed = piutang terbuka + order`; eligible bila ≤ limit atau PIN supervisor |
| OTP kredit | `finance/credit-otp/request`, `verify` | `customer.view` | 6 digit, 5 menit, sekali pakai, via email |
| Piutang (AR) | `finance/ar/debts` · `/finance/debts` | `finance.view` | Filter pelanggan, status, overdue, outlet |
| Alokasi pembayaran AR | `finance/ar/allocate-payment` | `finance.manage` | Eksplisit (Σ = total) atau FIFO per jatuh tempo; tolak bila melebihi outstanding |
| Nota kredit | `finance/credit-notes` · `/sales/credit-notes` | `finance.view/manage` | DRAFT → APPROVED → APPLIED; PIN → langsung APPROVED + auto-apply |
| Tagihan gabungan | `finance/consolidated-billings` | `finance.manage` | Invoice satu pelanggan & outlet; status ISSUED |
| Statement | `finance/statements/customer|supplier/:id` | `finance.view` | Saldo berjalan |
| Aging AR/AP | `finance/aging/ar|ap` · `/finance/ar-aging`, `/finance/ap-aging` | `finance.view` | Bucket ≤30, 31-60, 61-90, >90; ekspor CSV |
| 18 laporan | `finance/reports/*` · `/reports` | `reports.view` | Sales, sesi/Z, valuasi, margin/ABC, P&L, pajak-SC, diskon-void, kas kecil, waste, mutasi stok, rekonsiliasi bayar, okupansi meja, kecepatan dapur, manufaktur, promo, loyalti, kohort |
| Marketing insights | `finance/marketing/insights` · `/marketing/insights` | `reports.view` | 90 hari: RFM, basket, deadstock, ROI promo |
| Ekspor | `/reports` | — | XLSX & CSV (client-side), "PDF" = `window.print()` |
| Dashboard | `/` | — | Ringkasan omzet & laba |

**Rumus P&L (REP:989-1183):** `Pendapatan Bersih = Σ max(0, subtotal − diskon)`; `Omset = Pendapatan Bersih + SC + kemasan`; `HPP = Σ cost × qty`; `Biaya Penjualan = HPP + Food Waste`; `Laba Kotor = Omset − Biaya Penjualan`; `OPEX = Σ kas keluar`; `Laba Operasi = Laba Kotor − OPEX`.

### 5.2 Skenario UAT

#### A. Kredit Pelanggan & OTP
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| FIN-CRD-01 | Cek kredit dalam limit | Limit 5 jt, piutang 3 jt, order 1 jt | eligible; tersedia 2 jt; kelebihan 0 | ☐ |
| FIN-CRD-02 | Cek kredit melebihi limit | Piutang 4,5 jt, order 1,5 jt | Tidak eligible; EXCEEDS_CREDIT_LIMIT; kelebihan 1 jt | ☐ |
| FIN-CRD-03 | Override dengan PIN manager | Kasus 02 | eligible; SUPERVISOR_OVERRIDE | ☐ |
| FIN-CRD-04 | Override PIN salah | — | Tidak eligible | ☐ |
| FIN-CRD-05 | Pelanggan INACTIVE / `allowTop=false` | — | CUSTOMER_NOT_ACTIVE / TOP_NOT_AUTHORIZED | ☐ |
| FIN-CRD-06 | Pelanggan tanpa termin | — | Jatuh tempo = hari ini + 30 | ☐ |
| FIN-CRD-07 | Nominal negatif / pelanggan org lain | — | 400 / 404 | ☐ |
| FIN-CRD-08 | Minta OTP pelanggan ber-email | — | Email terkirim; berlaku 300 detik | ☐ |
| FIN-CRD-09 | Cek respons API minta OTP | — | **Kode OTP tidak boleh ada di respons.** Kode: `previewOtp` dikembalikan → GAP-FIN-03 | ☐ |
| FIN-CRD-10 | OTP benar lalu dipakai ulang | — | Pertama verified; kedua gagal | ☐ |
| FIN-CRD-11 | OTP salah berulang | 20× | **Terkunci setelah N kali.** Kode: tanpa batas | ☐ |
| FIN-CRD-12 | OTP setelah 5 menit | — | "telah kedaluwarsa" | ☐ |
| FIN-CRD-13 | OTP untuk pelanggan tanpa email | — | **Pesan jelas tidak bisa kirim.** Kode: klaim terkirim ke HP padahal tidak ada SMS | ☐ |
| FIN-CRD-14 | Restart API di antara minta & verifikasi OTP | — | OTP tetap valid (kode: hilang, Map memori) | ☐ |
| FIN-CRD-15 | Checkout POS kredit melebihi plafon (runbook FIN-B02) | Limit 5 jt, total 6 jt | **Diblokir kecuali OTP/approval.** Kode: lolos → GAP-FIN-02 | ☐ |

#### B. Piutang & Alokasi Pembayaran
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| FIN-AR-01 | List piutang filter outlet | Outlet A | Hanya piutang outlet A | ☐ |
| FIN-AR-02 | Filter overdue | Jatuh tempo kemarin | Tampil | ☐ |
| FIN-AR-03 | Bayar penuh 1 invoice | Sisa 1 jt, bayar 1 jt | Debt & invoice PAID; alokasi + SalesPayment terbentuk | ☐ |
| FIN-AR-04 | Auto-FIFO 3 invoice | Sisa 300/500/700 rb, bayar 900 rb | 2 tertua PAID; ketiga sisa 600 rb | ☐ |
| FIN-AR-05 | Bayar melebihi total outstanding (runbook FIN-B01) | Sisa 500 rb, bayar 700 rb | 400 | ☐ |
| FIN-AR-06 | Alokasi eksplisit melebihi sisa | — | 400 "melebihi sisa tagihan" | ☐ |
| FIN-AR-07 | Σ alokasi ≠ total | 1 jt vs 600 + 300 rb | 400 "tidak sama" | ☐ |
| FIN-AR-08 | Invoice outlet lain | — | 404 | ☐ |
| FIN-AR-09 | Pelanggan tanpa piutang terbuka | — | 400 | ☐ |
| FIN-AR-10 | Invoice yang sama 2× dalam satu request | Sisa 500 rb: [300 rb, 200 rb] | **Ditolak / digabung benar.** Kode: bayar tercatat 500 rb, piutang hanya berkurang 200 rb → GAP-FIN-07 | ☐ |
| FIN-AR-11 | Dua alokasi paralel ke piutang yang sama | 2 × 500 rb, sisa 500 rb | Satu ditolak. Uji race | ☐ |
| FIN-AR-12 | No. referensi sama 2× | "TRF123" | **Pesan ramah.** Kode: 500 unique | ☐ |
| FIN-AR-13 | Pembayaran AR saat ada kasir lain OPEN | — | **Tidak menempel ke sesi kasir lain.** Kode: menempel / membuat sesi CLOSED palsu → GAP-FIN-15 | ☐ |
| FIN-AR-14 | Rekonsiliasi | — | Σ alokasi INVOICE_PAYMENT = SalesPayment; `debt.paidAmount` = `invoice.paidAmount` | ☐ |

#### C. Nota Kredit & Tagihan Gabungan
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| FIN-CN-01 | Buat CN tanpa PIN | 2 baris, PPN 11% | DRAFT; total = Σ(qty × harga) × 1,11 | ☐ |
| FIN-CN-02 | Buat CN dengan PIN + invoice terbuka (runbook FIN-G03) | CN 200 rb, sisa 1 jt | APPLIED; sisa invoice 800 rb | ☐ |
| FIN-CN-03 | Buat CN PIN salah / tanpa baris | — | 403 / 400 | ☐ |
| FIN-CN-04 | CN untuk invoice pelanggan/outlet lain | — | 400 | ☐ |
| FIN-CN-05 | Apply CN DRAFT (runbook FIN-B03) | — | 400 "must be APPROVED" | ☐ |
| FIN-CN-06 | Approve CN DRAFT bertaut invoice | CN 300 rb | APPROVED → APPLIED; sisa invoice 700 rb | ☐ |
| FIN-CN-07 | Approve CN oleh pembuatnya sendiri tanpa PIN | — | **Ditolak.** Kode: diizinkan → GAP-FIN-11 | ☐ |
| FIN-CN-08 | Approve ulang CN APPROVED | — | 400 | ☐ |
| FIN-CN-09 | Approve paralel 2× | — | Hanya sekali apply. Uji race | ☐ |
| FIN-CN-10 | Apply sebagian | CN 500 rb, apply 200 rb | APPROVED, sisa 300 rb | ☐ |
| FIN-CN-11 | Apply melebihi sisa invoice | CN 500 rb, sisa 100 rb | Diapply 100 rb; CN sisa 400 rb | ☐ |
| FIN-CN-12 | Apply CN yang sudah habis / ke invoice PAID / pelanggan lain | — | 400 / 404 / 400 | ☐ |
| FIN-CN-13 | CN melebihi nilai invoice/retur | CN 5 jt untuk invoice 1 jt | **Ditolak.** Kode: tanpa batas | ☐ |
| FIN-CN-14 | Rekonsiliasi CN | — | `applied + remaining = total` | ☐ |
| FIN-BIL-01 | Gabungkan 3 invoice pelanggan X outlet A | — | BILL-xxxxxx ISSUED; total = Σ invoice | ☐ |
| FIN-BIL-02 | Daftar invoice kosong / beda pelanggan / beda outlet | — | 400 | ☐ |
| FIN-BIL-03 | Invoice PAID/VOIDED/sudah di billing lain | — | **400.** Kode: diterima → GAP-FIN-12 | ☐ |
| FIN-BIL-04 | Bayar invoice yang ada di billing | — | Status & `paidAmount` billing ikut update (kode: tidak) | ☐ |

#### D. Statement & Aging
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| FIN-STM-01 | Statement pelanggan periode | 2 invoice + 1 bayar | Saldo akhir = Σ debit − Σ kredit | ☐ |
| FIN-STM-02 | Statement mulai di tengah periode | — | **Ada saldo awal.** Kode: mulai 0 → GAP-FIN-13 | ☐ |
| FIN-STM-03 | Pelanggan punya invoice VOIDED | — | **Invoice void tidak muncul.** Kode: muncul sebagai debit | ☐ |
| FIN-STM-04 | Pelanggan dengan penjualan POS tunai | — | Debit & kredit seimbang. Kode: debit tanpa kredit | ☐ |
| FIN-STM-05 | Statement pemasok | — | Menampilkan baris pembayaran (kode: tidak) | ☐ |
| FIN-AGE-01 | AR aging | Jatuh tempo −10/−45/−75/−120 hari | Masuk bucket ≤30 / 31-60 / 61-90 / >90 | ☐ |
| FIN-AGE-02 | Invoice belum jatuh tempo | +20 hari | **Bucket "Belum jatuh tempo".** Kode: masuk "Current ≤30" | ☐ |
| FIN-AGE-03 | Aging `asOfDate` masa lalu | — | **Saldo historis.** Kode: saldo hari ini | ☐ |
| FIN-AGE-04 | Piutang dari POS tanpa jatuh tempo | — | Jatuh tempo dari termin. Kode: pakai `createdAt` | ☐ |
| FIN-AGE-05 | AP aging | — | Σ bucket per pemasok = total outstanding | ☐ |
| FIN-AGE-06 | Ekspor CSV aging | — | File `Matriks_AR_Aging_<tgl>.csv` | ☐ |

#### E. Laporan & Rekonsiliasi
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| FIN-RPT-01 | Laporan penjualan vs order | 10 order (1 VOIDED) | 9 order; net = Σ total 9 order | ☐ |
| FIN-RPT-02 | Penjualan dengan retur penuh (REFUNDED) | — | **Dikecualikan.** Kode: tetap omzet (diskon di-nol-kan → gross naik) → GAP-FIN-05 | ☐ |
| FIN-RPT-03 | Penjualan setelah retur sebagian | 1 dari 2 unit | **Omzet berkurang.** Kode: tidak | ☐ |
| FIN-RPT-04 | Breakdown pembayaran vs net | Tunai 100 rb, tagihan 85 rb | **Breakdown 85 rb.** Kode: 100 rb (kembalian ikut) | ☐ |
| FIN-RPT-05 | Σ breakdown kategori | — | = Σ subtotal baris | ☐ |
| FIN-RPT-06 | Batas tanggal WIB | Order 05-Des 01:00 WIB, filter 05-Des | **Muncul.** Kode: tidak muncul (UTC) → GAP-FIN-09 | ☐ |
| FIN-RPT-07 | Batas tanggal WIB (akhir) | Order 06-Des 05:00 WIB, filter s/d 05-Des | **Tidak muncul.** Kode: muncul | ☐ |
| FIN-RPT-08 | Preset "Bulan Ini" di browser WIB | 11-Des | Mulai 01-Des. Kode: 30-Nov | ☐ |
| FIN-RPT-09 | Kasir outlet A `?outletId=B` | — | 403 | ☐ |
| FIN-RPT-10 | Role MANAGER (1 outlet) `?outletId=B` | — | **403.** Kode: lolos → GAP-FIN-08 | ☐ |
| FIN-RPT-11 | `outletId=ALL` via API | — | Semua outlet yang diizinkan. Kode: kosong | ☐ |
| FIN-RPT-12 | Laporan sesi / Z-Report | 1 sesi selisih −10 rb | Selisih −10 rb; penjualan = Σ order non-void | ☐ |
| FIN-RPT-13 | Valuasi stok | Qty 10, avgCost 5 rb | 50 rb; DSI dari penjualan 30 hari | ☐ |
| FIN-RPT-14 | Valuasi stok `warehouseId` outlet lain | — | **403.** Kode: tampil | ☐ |
| FIN-RPT-15 | Margin & ABC | Revenue 80/15/5 | Kelas A/B/C | ☐ |
| FIN-RPT-16 | HPP P&L vs ledger | Σ totalCost StockMovement POS_SALE | **Sama.** Kode: pakai harga beli master → GAP-FIN-06 | ☐ |
| FIN-RPT-17 | Omset P&L vs laporan penjualan | — | Selisih hanya SC + kemasan (perlu verifikasi diskon baris terpotong ganda → GAP-FIN-10) | ☐ |
| FIN-RPT-18 | P&L dengan kas keluar outlet B, filter outlet A | 50 rb | **OPEX A tidak berubah.** Kode: ikut −50 rb | ☐ |
| FIN-RPT-19 | Pajak & service charge | PPN 11 rb + SC 5 rb | Sesuai | ☐ |
| FIN-RPT-20 | Diskon & void | 1 void 100 rb, 1 diskon 10 rb | Sesuai | ☐ |
| FIN-RPT-21 | Kas kecil | Masuk 200 rb, keluar 50 rb | Net 150 rb | ☐ |
| FIN-RPT-22 | Rekonsiliasi pembayaran | QRIS 100 rb | MDR 700; net 99.300; VOIDED tidak dihitung | ☐ |
| FIN-RPT-23 | Mutasi stok > 1.000 baris | — | **Total benar.** Kode: hanya 1.000 baris pertama | ☐ |
| FIN-RPT-24 | Opname surplus | +3 | **Tercatat MASUK.** Kode: KELUAR | ☐ |
| FIN-RPT-25 | Okupansi meja & kecepatan dapur di outlet retail | — | Kosong tanpa error | ☐ |
| FIN-RPT-26 | Laporan loyalti oleh user outlet A | — | **Hanya outlet A.** Kode: seluruh org | ☐ |
| FIN-RPT-27 | Laporan promo, manufaktur, food waste, kohort | — | Angka sesuai data uji | ☐ |
| FIN-RPT-28 | Ekspor XLSX, CSV, Print | Tab Sales | File `RjPOS_SALES_<tgl>_sd_<tgl>.xlsx/.csv`; dialog print | ☐ |
| FIN-RPT-29 | Ekspor PDF resmi berkop | — | **File PDF** (runbook OWN-G02). Kode: hanya `window.print()` | ☐ |
| FIN-RPT-30 | Kasir buka `/reports` | — | 403 | ☐ |
| FIN-RPT-31 | Role WAREHOUSE buka P&L | — | **Ditolak** (izin granular). Kode: boleh | ☐ |
| FIN-RPT-32 | Ekspor tanpa `reports.export` | — | **Ditolak.** Kode: tidak ditegakkan | ☐ |
| FIN-RPT-33 | Dashboard vs laporan P&L | Periode bulan ini | **Angka sama.** Kode: omzet 0, margin hardcode 35,5% → GAP-FIN-16 | ☐ |
| FIN-RPT-34 | Marketing insights | — | Segmen RFM, basket, deadstock tampil | ☐ |
| FIN-RPT-35 | Jurnal akuntansi per transaksi (runbook FIN-G04) | — | **Tidak tersedia** → GAP-FIN-01 | ☐ |
| FIN-RPT-36 | Tutup buku periode lalu, coba transaksi/CN di periode itu | — | **Ditolak.** Kode: belum ada fitur → GAP-FIN-21 | ☐ |

### 5.3 Gap & Kondisi yang Belum Tersedia — Keuangan & Laporan
| ID | Prioritas | Temuan | Bukti |
|---|:---:|---|---|
| GAP-FIN-01 | 🔴 High | **Jurnal / General Ledger / CoA tidak ada**; klaim runbook UAT-FIN-G04 "LULUS" tidak didukung kode | `prisma/schema.prisma`; `plan.md:612`; `docs/uat-and-golive-runbook.md:79` |
| GAP-FIN-02 | 🔴 High | **Batas kredit tidak ditegakkan di server**: `assertCreditPurchaseAllowed` tak pernah dipanggil; `otpCode` checkout tak diverifikasi; SO TOP tanpa cek | `customer-credit.service.ts:159`; `sales.service.ts:253`; `pos.dto.ts:633` |
| GAP-FIN-03 | 🔴 High | OTP kredit dikembalikan di respons (`previewOtp`), tanpa batas percobaan, di memori, tidak terikat transaksi | `customer-credit.service.ts:196-266` |
| GAP-FIN-04 | 🔴 High | PIN supervisor di cek kredit bisa di-brute-force (flag `supervisorApproved`, tanpa lockout) | `company.service.ts:1314-1380` |
| GAP-FIN-05 | 🔴 High | **Retur tidak dikurangkan**; order REFUNDED/DRAFT ikut dihitung di semua laporan | REP:20, 465, 996, 1196; `sales.service.ts:1808-1815` |
| GAP-FIN-06 | 🔴 High | **HPP pakai harga beli master**, bukan moving average/ledger; menu BoM tidak ikut bahan (plan M5-011) | `sales.service.ts:388`; REP:521, 1053 |
| GAP-FIN-07 | 🔴 High | Over-alokasi via invoice duplikat dalam satu request; alokasi & apply CN tanpa lock | `ar-ap.service.ts:269-288, 391-404`; `billing.service.ts:343-442` |
| GAP-FIN-08 | 🔴 High | Kebocoran data antar-outlet di laporan (MANAGER bypass, valuasi via `warehouseId`, loyalti/kohort/OPEX/ROI promo se-org, `[]` = tanpa filter) | `jwt-auth.guard.ts:85-87`; `outlet-access.guard.ts:103`; REP:347, 752, 914, 1118 |
| GAP-FIN-09 | 🟠 Medium | Timezone: tanpa konversi zona outlet; FE kirim `T23:59:59.999Z`; preset tanggal mundur 1 hari; tren harian UTC | `reports/page.tsx:198-233`; REP:115, 125 |
| GAP-FIN-10 | 🟠 Medium | Diskon baris kemungkinan terpotong ganda di P&L (perlu verifikasi data) | `pos-cart.service.ts:820`; `sales.service.ts:197, 376` |
| GAP-FIN-11 | 🟠 Medium | Approve CN: PIN opsional, self-approve, tanpa cek outlet, tidak transaksional, gagal auto-apply ditelan; tanpa batas nominal; tidak ada debit note supplier | `billing.service.ts:274-317` |
| GAP-FIN-12 | 🟠 Medium | Tagihan gabungan menerima invoice PAID/VOIDED/ganda; status & `paidAmount` tak pernah update | `billing.service.ts:522-615` |
| GAP-FIN-13 | 🟠 Medium | Statement tanpa saldo awal, termasuk invoice VOIDED, pembayaran POS tidak tercatat kredit | `statement-aging.service.ts:20-231` |
| GAP-FIN-14 | 🟠 Medium | Aging: tanpa bucket "belum jatuh tempo"; parameter bucket diabaikan (M4-008); `asOfDate` tidak historis; status OVERDUE tak pernah di-set | `statement-aging.service.ts:240-396` |
| GAP-FIN-15 | 🟠 Medium | Pembayaran AR menempel ke sesi kasir OPEN orang lain atau membuat sesi CLOSED palsu | `ar-ap.service.ts:318` |
| GAP-FIN-16 | 🟠 Medium | **Dashboard membaca field yang tidak ada** (omzet 0, margin fallback 35,5%); P&L tanpa tanggal | `apps/web/app/page.tsx:107, 130-132, 427` |
| GAP-FIN-17 | 🟠 Medium | Mutasi stok & okupansi `take:1000` tanpa paging; opname surplus = OUT; durasi meja fallback 30/35 mnt | REP:1557-1565 |
| GAP-FIN-18 | 🟠 Medium | `outletId=ALL` lolos guard tapi menghasilkan laporan kosong | REP:23 |
| GAP-FIN-19 | 🟠 Medium | `reports.view` terlalu kasar (WAREHOUSE/KITCHEN lihat P&L); `reports.export` tak ditegakkan | `prisma/seeds/01_settings.seed.ts` |
| GAP-FIN-20 | 🟠 Medium | Ekspor PDF hanya `window.print()`; tidak ada worker ekspor (M4-011); CSV server hanya untuk Sales | `reports/page.tsx:1457` |
| GAP-FIN-21 | 🟠 Medium | **Tidak ada tutup buku / period closing** | `prisma/schema.prisma` |
| GAP-FIN-22 | 🟢 Low | Filter produk/order type/kasir/kategori/pembayaran tidak ada di UI laporan (M4-010) | — |
| GAP-FIN-23 | 🟢 Low | Breakdown pembayaran termasuk kembalian & payment VOIDED; laporan promo tidak filter VOIDED/REFUNDED | REP:13-217, 823-908 |
| GAP-FIN-24 | 🟢 Low | MDR, ambang stok menipis (≤5) & kecepatan dapur (15/25 mnt) hardcode | REP:1740-1895 |
| GAP-FIN-25 | 🟢 Low | Nomor CN-/BILL- dari 6 digit ms → bentrok; body OTP/approve tanpa DTO; `xlsx` 0.18.5 ber-CVE | `finance.controller.ts:67, 75, 127` |

---

## 6. Modul Restoran (Meja, POS Restoran, KDS, Stasiun, Reservasi)

> Berlaku hanya untuk outlet `outletType = RESTAURANT`. Uji isolasi retail (RST-ISO) **wajib** dijalankan setiap rilis.
> Ref kode: `restaurant.service.ts` (RS), `pos-cart.service.ts` (PCS), `sales.service.ts` (SS), `pos-session.service.ts` (PSS), `apps/web/app/pos/page.tsx` (POSPAGE).

### 6.1 Ringkasan Fungsi
| Sub-area | Endpoint / Halaman | Permission | Aturan kunci |
|---|---|---|---|
| Area/Section | `restaurant/sections` · `/restaurant/tables` | `restaurant.tables.manage` (CUD) | Nama unik per outlet (409); hapus ditolak jika masih ada meja |
| Meja | `restaurant/tables` (CRUD, seed, layout batch) | `restaurant.tables.manage` | Kode di-UPPERCASE & unik; kapasitas ≥1, ukuran ≥40; hapus meja ber-riwayat = nonaktif |
| Status meja | `PUT/PATCH tables/:id/status` | **tidak ada** | AVAILABLE/OCCUPIED/RESERVED/CLEANING/BLOCKED, tanpa state machine |
| Pindah/Gabung/Split | `tables/transfer`, `tables/merge`, `tables/split-bill` | `restaurant.tables.manage` | **Hanya API, belum ada UI** |
| Stasiun dapur | `restaurant/stations` · `/restaurant/stations` | `restaurant.stations.manage` | KITCHEN / PRINT / KITCHEN_PRINT; routing include/exclude produk & kategori; trigger potong stok |
| POS restoran | `pos/carts/open-table`, `restaurant-context`, `send-to-kitchen`, `split-takeaway`, `guest-check` | `pos.cart.manage` | Round pesanan, baris SENT terkunci, biaya kemasan, service charge, antrean takeaway |
| KDS | `restaurant/kds/*` · `/restaurant/kds`, `/kds/kiosk` | **tidak ada** (status/bump/void) | NEW→COOKING→DONE→CHECKED; warning 8 mnt, overdue 15 mnt; void wajib alasan |
| Menu 86 | `kds/menu-availability` | `kds.view` / `restaurant.kds.manage` | `ProductOutletPrice.isSoldOut` |
| Food waste | `food-waste` · `/restaurant/waste-logs` | `restaurant.waste.view` | Maks 200 baris + ringkasan |
| Reservasi | `restaurant/reservations` · `/restaurant/reservations` | `reservations.view/manage` | Hanya outlet RESTAURANT; durasi default 120 mnt; cek konflik meja |
| Checkout & tutup shift | `pos/checkout`, `pos/sessions/:id/close` | `pos.checkout` | WAITER/KITCHEN diblokir checkout; meja → CLEANING; kasir terakhir tak bisa tutup shift bila ada open bill |

### 6.2 Skenario UAT

#### A. Isolasi Retail (WAJIB)
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| RST-ISO-01 | Buka POS di outlet RETAIL | Sesi kasir outlet retail | Tidak tampil pilihan Dine-in, tombol Meja/Kirim Dapur, dan tidak ada request `/pos/restaurant-tables` | ☐ |
| RST-ISO-02 | Checkout retail biasa | Cart barang STORABLE | Sukses; `tableId`/`diningType` null; stok terpotong `POS_SALE` sekali | ☐ |
| RST-ISO-03 | Buat reservasi untuk outlet RETAIL (API) | `outletId` retail | 400 "hanya didukung untuk outlet bertipe Restoran" | ☐ |
| RST-ISO-04 | Buat section/meja/stasiun pada outlet RETAIL (API) | `outletId` retail | **Harus ditolak.** Kode saat ini: berhasil → GAP-RST-06 | ☐ |
| RST-ISO-05 | `send-to-kitchen` pada cart retail (API), lalu checkout | Cart STORABLE | **Harus ditolak.** Kode saat ini: SO DRAFT terbuat + stok terpotong, lalu terpotong lagi saat checkout → GAP-RST-06 | ☐ |
| RST-ISO-06 | Buka KDS dengan outlet RETAIL dipilih | — | Banner "Tiket KDS hanya dari cabang RESTAURANT" | ☐ |
| RST-ISO-07 | Kasir retail membuka `/restaurant/tables` via URL | Role CASHIER | Menu tersembunyi & data **tidak boleh tampil**. Kode: GET tables tanpa permission → data tampil | ☐ |
| RST-ISO-08 | Jual produk ber-BoM KIT di outlet RETAIL, bahan 0 | — | Perlu keputusan bisnis; kode menolak "Bahan baku tidak mencukupi" (cek tidak di-gate tipe outlet) | ☐ |
| RST-ISO-09 | Sesi kasir di outlet RETAIL sementara outlet aktif di header adalah RESTAURANT | — | UI restoran **tidak** muncul (perlu verifikasi POSPAGE:481) | ☐ |

#### B. Area & Meja
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| RST-TBL-01 | Buat section baru | "Lantai 1" | Section tersimpan & tampil | ☐ |
| RST-TBL-02 | Buat section nama duplikat | "Lantai 1" dua kali | 409 nama sudah ada | ☐ |
| RST-TBL-03 | Hapus section yang masih punya meja | — | 400 "masih memiliki N meja" | ☐ |
| RST-TBL-04 | Buat meja | Kode `m-01`, kapasitas 4 | Tersimpan sebagai `M-01`, posisi grid otomatis | ☐ |
| RST-TBL-05 | Buat meja kode duplikat beda huruf | `m-01` saat `M-01` ada | 409 | ☐ |
| RST-TBL-06 | Buat meja dengan section outlet lain | — | 400 "Area tidak ditemukan pada cabang" | ☐ |
| RST-TBL-07 | Buat meja kapasitas 0 / lebar 30 | — | 400 validasi | ☐ |
| RST-TBL-08 | Seed starter di outlet kosong, lalu ulangi | — | Pertama: 3 section + 11 meja; kedua: 400 | ☐ |
| RST-TBL-09 | Drag layout & simpan | posX negatif | Tersimpan 0; posisi dibulatkan | ☐ |
| RST-TBL-10 | Hapus meja OCCUPIED | — | 400 "sedang terisi" | ☐ |
| RST-TBL-11 | Hapus meja yang punya riwayat order | — | Meja dinonaktifkan (bukan dihapus) | ☐ |
| RST-TBL-12 | Hapus meja tanpa riwayat | — | Terhapus permanen | ☐ |
| RST-TBL-13 | Tandai Bersih dari POS | Meja CLEANING | Meja → AVAILABLE | ☐ |
| RST-TBL-14 | Set meja BLOCKED lalu open-table dari POS | — | **Harus ditolak.** Kode: cart tetap dibuat → GAP-RST-20 | ☐ |
| RST-TBL-15 | Set status AVAILABLE pada meja dengan order DRAFT berisi item sudah dimasak (API) | — | **Harus minta PIN & catat waste.** Kode: order di-VOID tanpa PIN & tanpa FoodWasteLog → GAP-RST-07 | ☐ |
| RST-TBL-16 | Kasir tanpa `restaurant.tables.manage` mengubah status meja via API | — | **Harus 403.** Kode: diterima → GAP-RST-07 | ☐ |

#### C. Open Table & Cart Restoran
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| RST-POS-01 | Buka meja tanpa shift kasir aktif | — | 400 "Belum ada Shift Kasir" | ☐ |
| RST-POS-02 | Waiter membuka meja M-01 | Tamu 4 | Cart DINE_IN terbuat, waiter tercatat, cart lain di sesi di-HOLD | ☐ |
| RST-POS-03 | Buka meja yang sudah punya cart | M-01 | Cart lama dilanjutkan, tidak membuat cart baru | ☐ |
| RST-POS-04 | Ganti meja setelah item dikirim ke dapur | — | 400 "gunakan Pindah Meja" | ☐ |
| RST-POS-05 | Ubah tipe ke TAKE_AWAY | — | `tableId` null; nomor antrean #001, #002… reset harian | ☐ |
| RST-POS-06 | Tambah menu berstatus 86 (habis) | — | 400 "sedang HABIS" | ☐ |
| RST-POS-07 | Tambah add-on dengan `parentLineId` dari cart lain | — | 400 "Parent Line tidak ditemukan" | ☐ |
| RST-POS-08 | Tambah menu BoM KIT saat bahan kurang | — | 400 "Tersisa X porsi" | ☐ |
| RST-POS-09 | Tambah menu BoM KIT berulang melebihi stok bahan (qty di cart dijumlah) | Bahan cukup 3 porsi, tambah 2 lalu 2 | **Harus ditolak di penambahan kedua.** Kode: cek tidak menghitung qty cart → GAP-RST-19 | ☐ |
| RST-POS-10 | Kurangi qty item SENT | 2→1 | 400 "wajib melalui Void Supervisor" | ☐ |
| RST-POS-11 | Naikkan qty item SENT | 2→3 | Baris baru qty 1 UNSENT (round berikutnya) | ☐ |
| RST-POS-12 | Hapus baris SENT / kosongkan cart | — | 400 | ☐ |
| RST-POS-13 | Split-takeaway sebagian | Qty 1 dari 2 | Dua baris; baris takeaway kena biaya kemasan & catatan "[BUNGKUS]" | ☐ |
| RST-POS-14 | Split-takeaway seluruh qty / pada baris SENT | 2 dari 2 | 400 | ☐ |
| RST-POS-15 | Biaya kemasan dengan channel `BASE_PLUS_TAKEAWAY_FEE` | — | `packagingFeeTotal` = 0 | ☐ |
| RST-POS-16 | Service charge scope DINE_IN_ONLY | SC 10%, order TAKE_AWAY vs DINE_IN | TAKE_AWAY: SC 0; DINE_IN: 10% × netSubtotal | ☐ |
| RST-POS-17 | Service charge pada DELIVERY | scope DINE_IN_AND_TAKEAWAY | SC = 0 | ☐ |
| RST-POS-18 | Pajak AFTER_SERVICE_CHARGE vs BEFORE | PPN 11% | AFTER = pajak baris + 11% × SC | ☐ |
| RST-POS-19 | Cetak guest check | — | Watermark "TAGIHAN SEMENTARA - BUKAN BUKTI BAYAR"; total = cart | ☐ |
| RST-POS-20 | Open-table dengan `posSessionId` outlet lain (API) | — | **Harus ditolak.** Kode: gudang outlet lain terbawa → GAP-RST-20 | ☐ |
| RST-POS-21 | Dua waiter, satu sesi: A edit meja 1 saat B buka meja 2 | — | **Keduanya harus bisa bekerja.** Kode: cart A di-HOLD → "Active cart not found" → GAP-RST-08 | ☐ |
| RST-POS-22 | Dua waiter membuka meja yang sama bersamaan | — | Hanya 1 cart per meja | ☐ |

#### D. Kirim ke Dapur & Routing
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| RST-KIT-01 | Kirim DINE_IN tanpa meja | — | 400 | ☐ |
| RST-KIT-02 | Kirim cart tanpa item UNSENT | — | 400 "Semua item sudah dikirim" | ☐ |
| RST-KIT-03 | Kirim round 1 | Steak (Food) + Es Teh (Beverage); stasiun HOT=Food, BAR=Beverage | 2 tiket (HOT, BAR); meja OCCUPIED; SO DRAFT `ORDERED` | ☐ |
| RST-KIT-04 | Kirim round 2 | +1 menu | Tiket round 2, `isAdditional` = true; item round 1 tidak dikirim ulang | ☐ |
| RST-KIT-05 | Produk di-exclude dari stasiun | Air Mineral exclude dari BAR | Tidak masuk BAR | ☐ |
| RST-KIT-06 | Kategori anak mewarisi include/exclude induk | — | Routing ikut kategori induk | ☐ |
| RST-KIT-07 | Add-on ikut stasiun induknya | — | Add-on di tiket yang sama dengan induk | ☐ |
| RST-KIT-08 | Stasiun KITCHEN_PRINT | — | Item langsung DONE; stok terpotong saat kirim | ☐ |
| RST-KIT-09 | Produk tanpa stasiun (unrouted) | Default ON_SEND_ORDER | StockMovement `KITCHEN_CONSUME` saat kirim | ☐ |
| RST-KIT-10 | Preview routing stasiun | — | `unroutedCount` menampilkan menu yang tidak ter-route | ☐ |
| RST-KIT-11 | Klik ganda "Kirim ke Dapur" / dua device bersamaan | — | **Hanya 1 tiket.** Risiko tiket & stok dobel → GAP-RST-09 | ☐ |
| RST-KIT-12 | Cetak tiket stasiun PRINT | — | Tercetak otomatis; tidak tampil di KDS | ☐ |

#### E. Stasiun Dapur
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| RST-STN-01 | Buat stasiun | Kode ST-HOT, gudang aktif outlet | Tersimpan | ☐ |
| RST-STN-02 | Kode stasiun duplikat | — | 409 | ☐ |
| RST-STN-03 | Gudang nonaktif / milik outlet lain | — | 400 | ☐ |
| RST-STN-04 | Tipe KITCHEN dengan trigger ON_SEND_ORDER | — | Trigger dipaksa ON_START_COOKING | ☐ |
| RST-STN-05 | Tipe PRINT dengan trigger ON_START_COOKING | — | Diubah otomatis ke ON_SEND_ORDER | ☐ |
| RST-STN-06 | Seed stasiun starter dua kali | — | Pertama: ST-HOT, ST-BAR, ST-CHK; kedua: 400 | ☐ |
| RST-STN-07 | Ping / test-print tanpa IP printer | — | 400 | ☐ |
| RST-STN-08 | Test-print printer offline | IP tidak terjangkau | Pesan error ramah, tidak crash | ☐ |
| RST-STN-09 | Hapus stasiun yang punya tiket | — | Dinonaktifkan | ☐ |

#### F. KDS
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| RST-KDS-01 | Item NEW → COOKING di stasiun KITCHEN | Menu BoM KIT | Bahan terpotong dari gudang stasiun; `cookingStartedAt` terisi | ☐ |
| RST-KDS-02 | Klik COOKING ulang / bump ke DONE | — | Tidak ada potongan stok kedua (idempoten) | ☐ |
| RST-KDS-03 | Dua koki menekan COOKING bersamaan | — | Hanya 1 potongan stok (uji race → GAP-RST-14) | ☐ |
| RST-KDS-04 | Ubah DONE → NEW via API | — | **Harus ditolak.** Kode: diterima → GAP-RST-13 | ☐ |
| RST-KDS-05 | Bump tiket sampai CHECKED | — | Semua item CHECKED; bila semua baris SERVED → order SERVED | ☐ |
| RST-KDS-06 | Ubah status ke VOIDED lewat endpoint status | — | 400 "Gunakan endpoint Void" | ☐ |
| RST-KDS-07 | Void item tanpa alasan | — | 400 | ☐ |
| RST-KDS-08 | Void item NEW (stasiun ON_START_COOKING) | — | VOIDED, tanpa waste log; baris cart dihapus; tidak ditagih | ☐ |
| RST-KDS-09 | Void item COOKING | — | FoodWasteLog (biaya BoM), tanpa restock, ada audit | ☐ |
| RST-KDS-10 | Void item NEW saat cart meja sedang HOLD | — | **Item tidak boleh ditagih.** Kode: baris cart tetap → GAP-RST-03 | ☐ |
| RST-KDS-11 | Void item yang sudah VOIDED | — | 400 | ☐ |
| RST-KDS-12 | Void item oleh waiter tanpa PIN supervisor | — | **Harus minta PIN.** Kode: tanpa PIN & permission → GAP-RST-07 | ☐ |
| RST-KDS-13 | Indikator waktu tiket | Tunggu 8 & 15 menit | Warna warning (≥8 mnt) & overdue (≥15 mnt) | ☐ |
| RST-KDS-14 | Layar checker | Stasiun `isChecker` | Melihat semua stasiun non-PRINT sesuai routing checker | ☐ |
| RST-KDS-15 | Lebih dari 150 tiket historis | — | **Tiket baru tetap tampil.** Kode: `take 150 asc` → GAP-RST-10 | ☐ |
| RST-KDS-16 | Kiosk KDS polling | — | Tiket baru muncul ≤ 5 detik (kiosk) / 10 detik (KDS) | ☐ |
| RST-KDS-17 | Toggle Menu 86 ON, cari di POS | — | Menu terkunci "HABIS"; tambah ditolak | ☐ |
| RST-KDS-18 | Toggle 86 tanpa `restaurant.kds.manage` | — | 403 | ☐ |
| RST-KDS-19 | Lihat laporan Food Waste | — | List + ringkasan biaya, pagination | ☐ |

#### G. Pindah / Gabung / Split Meja (API — belum ada UI)
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| RST-MOV-01 | Pindah ke meja yang sama | — | 400 | ☐ |
| RST-MOV-02 | Pindah ke meja OCCUPIED/RESERVED/BLOCKED | — | 400 "tidak tersedia" | ☐ |
| RST-MOV-03 | Pindah ke meja beda outlet | — | 400 | ☐ |
| RST-MOV-04 | Pindah meja kosong | — | 400 "tidak memiliki pesanan" | ☐ |
| RST-MOV-05 | Pindah M-03 → M-08 | Ada order & tiket | M-03 AVAILABLE, M-08 OCCUPIED; KDS menampilkan M-08 | ☐ |
| RST-MOV-06 | Gabung dengan target ada di daftar sumber | — | 400 | ☐ |
| RST-MOV-07 | Gabung M-04 + M-05 → M-05 | Dua order | Order M-04 VOID "[GABUNG MEJA]"; baris & tiket pindah; total dihitung ulang | ☐ |
| RST-MOV-08 | Gabung ke target BLOCKED | — | **Harus ditolak.** Kode: diterima → GAP-RST-21 | ☐ |
| RST-MOV-09 | Bayar meja hasil gabung | Dua cart di target | **Seluruh item terbayar dalam 1 tagihan.** Risiko hanya 1 cart → GAP-RST-02 | ☐ |
| RST-MOV-10 | Split EVENLY 4 orang | Rp 400.003 | 3 × 100.000 + 1 × 100.003 (kalkulasi saja, tidak tersimpan) | ☐ |
| RST-MOV-11 | Split BY_ITEM semua item | — | 400 "gunakan Pindah Meja" | ☐ |
| RST-MOV-12 | Split qty melebihi qty baris | — | 400 | ☐ |
| RST-MOV-13 | Split BY_ITEM 1 item lalu bayar kedua tagihan | — | **Kedua tagihan bisa dibayar terpisah.** Kode: tagihan baru tanpa cart, cart asal tetap menagih penuh → GAP-RST-01 | ☐ |

#### H. Reservasi
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| RST-RSV-01 | Buat reservasi normal | M-01, besok 19:00, 4 tamu | Status CONFIRMED | ☐ |
| RST-RSV-02 | Reservasi bentrok | M-01 19:00 lalu M-01 19:30 | 400 konflik | ☐ |
| RST-RSV-03 | Reservasi panjang lalu reservasi di dalam durasinya | M-01 17:00 (180 mnt) lalu 19:00 | **Harus 400.** Kode: lolos (jendela tetap 90 mnt) → GAP-RST-12 | ☐ |
| RST-RSV-04 | Dua reservasi di tanggal mendatang yang sama | Meja berbeda | **Keduanya tersimpan.** Kode: gagal unique `reservationNo` → GAP-RST-11 | ☐ |
| RST-RSV-05 | Tamu melebihi kapasitas meja | 10 tamu, meja kapasitas 2 | **Harus ditolak/peringatan.** Kode: diterima | ☐ |
| RST-RSV-06 | Reservasi di waktu lampau | — | **Harus ditolak.** Kode: diterima | ☐ |
| RST-RSV-07 | Reservasi untuk hari ini | Meja AVAILABLE | Meja → RESERVED | ☐ |
| RST-RSV-08 | Ubah status ke NO_SHOW / CANCELLED | — | Meja RESERVED → AVAILABLE | ☐ |
| RST-RSV-09 | Edit reservasi ke jam bentrok / meja outlet lain | — | **Harus ditolak.** Kode: diterima tanpa cek | ☐ |
| RST-RSV-10 | Check-in normal | Reservasi CONFIRMED | SEATED; meja OCCUPIED | ☐ |
| RST-RSV-11 | Check-in reservasi CANCELLED/NO_SHOW (API) | — | **Harus ditolak.** Kode: diterima (UI menyembunyikan tombol) | ☐ |
| RST-RSV-12 | Check-in ke meja yang ditempati tamu lain | — | **Harus ditolak.** Kode: diterima | ☐ |
| RST-RSV-13 | Reservasi tanpa meja | — | Tersimpan tanpa cek konflik; check-in wajib pilih meja | ☐ |

#### I. Pembayaran, Void & Tutup Shift Restoran
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| RST-PAY-01 | Waiter menekan Bayar | Role WAITER | Tombol disabled; API 403 | ☐ |
| RST-PAY-02 | Checkout PAY_LATER | Meja dengan 2 round | SO COMPLETED; meja CLEANING; sisa BoM terpotong ON_PAYMENT; STORABLE tidak dobel | ☐ |
| RST-PAY-03 | Outlet PAY_FIRST: kirim ke dapur sebelum bayar | — | **Harus ditolak.** Kode: diizinkan → GAP-RST-05 | ☐ |
| RST-PAY-04 | Checkout dengan item UNSENT & pembayaran tidak valid | Bayar kosong | Checkout gagal **tanpa** kirim tiket/potong stok. Kode: tiket & stok sudah terjadi → GAP-RST-04 | ☐ |
| RST-PAY-05 | Tutup shift: kasir tunggal, ada meja OCCUPIED | — | 400 M-12-024 | ☐ |
| RST-PAY-06 | Tutup shift: 2 kasir, ada open bill; kasir B lalu membuka meja kasir A | — | Boleh tutup; cart pindah ke sesi B dan bisa dibayar | ☐ |
| RST-PAY-07 | Void order restoran yang sudah lunas | PIN supervisor | VOIDED; FoodWasteLog per baris; tanpa restock; meja CLEANING | ☐ |
| RST-PAY-08 | Void order yang itemnya masih NEW | — | **Tanpa waste untuk item NEW.** Kode: semua baris dicatat waste → GAP-RST-17 | ☐ |

### 6.3 Gap & Kondisi yang Belum Tersedia — Restoran
| ID | Prioritas | Temuan | Bukti |
|---|:---:|---|---|
| GAP-RST-01 | 🔴 High | Split bill tidak bisa dibayar: order hasil split tidak punya cart, baris cart asal tidak berkurang; split EVENLY hanya kalkulasi | RS:1140-1249, SS:81 |
| GAP-RST-02 | 🔴 High | Pindah/gabung/split meja belum ada UI; gabung bisa menyisakan beberapa cart di meja target | grep `apps/web` nihil; RS:1005-1012 |
| GAP-RST-03 | 🔴 High | Void KDS hanya menghapus baris cart ACTIVE → item void pada cart HOLD tetap ditagih; untuk takeaway bisa menghapus baris cart pelanggan lain | RS:3019-3049, RS:2816-2831 |
| GAP-RST-04 | 🔴 High | Checkout mengirim ke dapur sebelum transaksi & validasi pembayaran | SS:71-77 |
| GAP-RST-05 | 🔴 High | Mode PAY_FIRST tidak ditegakkan di backend | `sendCartToKitchen` tidak cek `restaurantPaymentTiming` |
| GAP-RST-06 | 🔴 High | Isolasi retail di API lemah: open-table/context/send-to-kitchen/split-takeaway/guest-check & CUD section/meja/stasiun tidak cek `outletType`; potong stok dobel di retail | PCS:850, 2661, 2866, 2986; RS:127, 348, 1629; SS:713 |
| GAP-RST-07 | 🔴 High | Endpoint tanpa permission: status meja (bisa void order DRAFT tanpa PIN/waste), KDS status/bump/void (tanpa scope outlet & PIN) | RC:235, RC:411-470, RS:565-590 |
| GAP-RST-08 | 🔴 High | Konkurensi multi-waiter: 1 cart ACTIVE per sesi; open-table/hold meng-HOLD cart user lain; tidak ada lock 1 cart per meja | PCS:68-72, 131, 2899-2919, 1116-1140 |
| GAP-RST-09 | 🔴 High | Race send-to-kitchen: baris UNSENT dibaca di luar transaksi → tiket & baris SO dobel | PCS:3021, 3043 |
| GAP-RST-10 | 🔴 High | KDS `take:150 orderBy asc` tanpa filter tanggal → tiket baru hilang dari layar | RS:2529-2530 |
| GAP-RST-11 | 🔴 High | Nomor reservasi berbasis count per tanggal → bentrok unique | RS:3397-3404 |
| GAP-RST-12 | 🔴 High | Cek konflik reservasi salah (jendela tetap 90 mnt); update & check-in tanpa validasi; kapasitas tidak dicek | RS:3383-3386, 3504, 3621-3650 |
| GAP-RST-13 | 🟠 Medium | Tidak ada state machine status meja, item KDS, reservasi | RS:480, 552, 2723-2754, 3552 |
| GAP-RST-14 | 🟠 Medium | Race potong stok KDS (idempotensi via `findFirst` tanpa unique) | RS:2201, 2693-2721 |
| GAP-RST-15 | 🟠 Medium | Potong stok dapur mengabaikan lot/FEFO & varian, pakai `basePurchasePrice` bukan avgCost, boleh negatif (melanggar AGENTS.md §2.3) | PCS:3412-3466, SS:654 |
| GAP-RST-16 | 🟠 Medium | ON_PAYMENT memotong dari gudang cart, bukan gudang stasiun | SS:657 |
| GAP-RST-17 | 🟠 Medium | Void order restoran mencatat waste untuk item NEW; cart meja tidak ditutup | SS:1456-1486 |
| GAP-RST-18 | 🟠 Medium | Item unrouted yang sudah SENT tidak bisa di-void per item | PCS:951 |
| GAP-RST-19 | 🟠 Medium | Cek bahan BoM KIT mengabaikan qty di cart & gudang stasiun; sold-out tidak dicek ulang saat kirim/checkout | PCS:362-378 |
| GAP-RST-20 | 🟠 Medium | Open-table tidak menolak meja BLOCKED/RESERVED; menerima `posSessionId` outlet lain | PCS:2880-2884, 2961 |
| GAP-RST-21 | 🟠 Medium | Transfer/merge: validasi di luar transaksi, target merge tak dicek, `voidedById` kosong, asal → AVAILABLE (plan: CLEANING) | RS:699-1001 |
| GAP-RST-22 | 🟠 Medium | WAITER punya `restaurant.tables.manage` (bisa CRUD layout & merge/split); `pos.waiter.order` tidak dipakai guard | seed `01_settings.seed.ts:148` |
| GAP-RST-23 | 🟠 Medium | Nomor order/cart/tiket berbasis count → bentrok setelah record dihapus | RS:1219-1225, PCS:117-123, 3081-3087 |
| GAP-RST-24 | 🟠 Medium | Belum ada: nama pemesan takeaway wajib, platform/no. order delivery, DP reservasi ke `SalesPayment`, `openTableCart` saat check-in | RS:3607 |
| GAP-RST-25 | 🟢 Low | Item stasiun PRINT tetap NEW → order tidak pernah SERVED | — |
| GAP-RST-26 | 🟢 Low | Total SO tidak dihitung ulang setelah void KDS pada order DRAFT | — |
| GAP-RST-27 | 🟢 Low | Tanggal reservasi pakai zona server/UTC, bukan zona outlet | RS:3298, 3441 |
| GAP-RST-28 | 🟢 Low | Permission `restaurant.kds.manage`, `restaurant.waste.view`, `reservations.*` belum ada di katalog/matriks role UI (perlu verifikasi) | `access.service.ts:30-36` |
| GAP-RST-29 | 🟢 Low | Layout batch tidak validasi `sectionId`; `waiterUserId` & nomor antrean manual tidak divalidasi | RS:501 |
| GAP-RST-30 | 🟢 Low | Tidak ada auto no-show reservasi (tidak ada scheduler) | grep `@Cron` |

---

## 7. Alur End-to-End Lintas Modul

> Setiap alur dijalankan berurutan dengan data yang sama. Di akhir alur, lakukan **cek rekonsiliasi**.

| ID | Alur | Langkah Ringkas | Cek Rekonsiliasi | Status |
|---|---|---|---|:---:|
| E2E-01 | **Procure-to-Pay** | Buat PO → approve (user berbeda dari pembuat) → GRN parsial → GRN sisa → bill → bayar sebagian → bayar lunas → retur sebagian | Stok = Σ GRN − retur; PO RECEIVED; AP aging 0; `PO_RECEIPT` di kartu stok = qty GRN; avgCost sesuai | ☐ |
| E2E-02 | **Retail Order-to-Cash** | Buka shift → scan 5 produk (varian, lot, BOX) → promo + voucher + poin → split payment → cetak struk → retur 1 item → tutup shift | Kas Z-Report = awal + tunai bersih − refund; stok = awal − jual + retur; laporan penjualan = net order; poin pelanggan benar | ☐ |
| E2E-03 | **Penjualan Kredit (TOP)** | Pelanggan TOP → checkout tanpa bayar → faktur → nota kredit → alokasi pembayaran FIFO → statement | Piutang = faktur − CN − bayar; AR aging = 0 setelah lunas; statement seimbang | ☐ |
| E2E-04 | **Restoran Dine-in** | Reservasi → check-in → open table → round 1 & 2 → KDS COOKING/DONE/CHECKED → void 1 item (COOKING) → guest check → bayar → meja CLEANING → tandai bersih | Bahan BoM terpotong tepat 1× per porsi; food waste = item void; laporan SC & pajak sesuai; meja AVAILABLE | ☐ |
| E2E-05 | **Restoran Takeaway** | Order takeaway → split-takeaway sebagian → biaya kemasan → kirim dapur → bayar | Nomor antrean urut; biaya kemasan hanya baris takeaway; tanpa SC | ☐ |
| E2E-06 | **Replenishment Cabang** | Toko buat requisition → approve L1 → approve L2 sebagian → delivery batch → dispatch → receive parsial + lapor gagal | Stok DC − dikirim + dikembalikan; stok toko + diterima; tidak ada stok ganda | ☐ |
| E2E-07 | **Produksi** | BoM MANUFACTURE 2 output (60/40) → MO batch 2 → output ber-lot shelf-life → jual output di POS (FEFO) | HPP output = biaya bahan × alokasi %; laporan manufaktur sesuai; lot FEFO terpakai | ☐ |
| E2E-08 | **Stock Opname** | Buat opname → hitung fisik → (selama hitung ada 1 penjualan) → reconcile dengan PIN | Stok akhir = hitungan fisik dikurangi penjualan setelah hitung (lihat GAP-INV-05) | ☐ |
| E2E-09 | **Onboarding Outlet Baru** | Buat outlet → gudang → register → nomor dokumen → user + role + akses outlet → harga outlet → buka shift pertama | User hanya melihat outlet-nya; nomor dokumen sesuai setting (lihat GAP-SEC-12) | ☐ |
| E2E-10 | **Akhir Hari Multi-Kasir** | 2 kasir di 1 outlet → kasir 1 tutup tanpa PIN → kasir 2 (terakhir) tutup dengan PIN → laporan sesi | Total 2 Z-Report = laporan penjualan hari itu = rekonsiliasi pembayaran | ☐ |
| E2E-11 | **Keamanan Hari-H** | Login 2FA → idle 20 menit → lanjut transaksi → logout → pakai token lama | Sesi tidak putus di tengah shift; token lama ditolak setelah logout | ☐ |

---

## 8. Ringkasan Gap & Rekomendasi Prioritas

### 8.1 Statistik per Modul
| Modul | 🔴 High | 🟠 Medium | 🟢 Low | Total |
|---|:---:|:---:|:---:|:---:|
| Keamanan & Setup | 9 | 12 | 3 | 24 |
| Master Data & Marketing | 8 | 16 | 5 | 29 |
| POS & Penjualan | 12 | 14 | 3 | 29 |
| Inventori & Pengadaan | 8 | 9 | 3 | 20 |
| Keuangan & Laporan | 8 | 13 | 4 | 25 |
| Restoran | 12 | 12 | 6 | 30 |
| **Total** | **57** | **76** | **24** | **157** |

### 8.2 Top 15 — Wajib Diperbaiki Sebelum Go-Live
| # | ID | Masalah | Dampak Bisnis |
|:---:|---|---|---|
| 1 | GAP-SEC-01 / GAP-POS-01 | PIN supervisor bisa dilewati dengan `supervisorUserId` saja | Void, retur, adjustment stok, tutup shift tanpa otorisasi nyata → fraud kasir |
| 2 | GAP-SEC-02 | Token sementara 2FA bisa dipakai sebagai access token | 2FA tidak berfungsi |
| 3 | GAP-SEC-03 | Role berkode OWNER/MANAGER bypass semua izin & outlet; `user.manage` bisa memberi dirinya ADMIN | Eskalasi hak akses |
| 4 | GAP-POS-02 | Z-Report: kembalian ikut dihitung sebagai kas, refund dihitung ganda | Selisih kas palsu setiap hari |
| 5 | GAP-POS-06 | Kas Masuk/Keluar dari layar POS selalu gagal | Fitur kas kecil tidak bisa dipakai kasir |
| 6 | GAP-MD-01 | Impor produk dari UI selalu gagal | Migrasi master data terhambat |
| 7 | GAP-MD-02 | Edit pelanggan oleh user tanpa izin sensitif menimpa telepon & limit kredit | Kerusakan data pelanggan |
| 8 | GAP-POS-03 | Reservasi stok bocor saat tutup shift | Stok tersedia terus berkurang, produk "habis" palsu |
| 9 | GAP-POS-04 / GAP-FIN-02 | Kurang bayar & batas kredit tidak ditegakkan di server | Kebocoran pendapatan |
| 10 | GAP-INV-02 / GAP-INV-03 | Transfer parsial/receive ulang menggandakan stok | Stok tidak akurat |
| 11 | GAP-POS-05 / GAP-INV-06 | Tanpa idempotency & lock pada checkout/mutasi stok | Order ganda, saldo salah saat ramai |
| 12 | GAP-FIN-05 / GAP-FIN-06 | Retur tidak mengurangi laporan; HPP dari harga beli master | Laporan omzet & laba tidak dapat dipercaya |
| 13 | GAP-RST-01 / GAP-RST-03 | Split bill tidak bisa dibayar; item void KDS tetap ditagih | Operasional restoran terganggu, pelanggan ditagih salah |
| 14 | GAP-SEC-04 / GAP-SEC-05 | Tanpa rate limit; kasir logout paksa tiap 15 menit; logout tidak mencabut sesi | Brute-force PIN/OTP; gangguan operasional |
| 15 | GAP-SEC-09 | Password admin, PIN, JWT secret fallback di repo; OTP di-log plaintext | Kebocoran kredensial |

### 8.3 Fitur yang Direncanakan (plan.md) tetapi Belum Tersedia
| Fitur | Rujukan Rencana | Status di Kode |
|---|---|---|
| Jurnal akuntansi / General Ledger / CoA | runbook FIN-G04, plan M8.3-001 | Tidak ada model maupun modul |
| Tutup buku (period closing) | — | Tidak ada |
| Idempotency key checkout | plan.md:179 | Tidak ada |
| Rate limiting (`@nestjs/throttler`) & security smoke test | plan M1-013..015 | Paket terpasang, tidak dipakai; file smoke tidak ada |
| Refresh token interceptor di web | plan M1-005, M6-002 | Tidak ada |
| Pembekuan stok saat opname | plan M8.4.1-005 | Tidak ada |
| Gudang/laporan barang dalam perjalanan (in-transit) | plan M2-012 | Tidak ada |
| Cancel transfer & approval transfer manual | plan M2-011 | Tidak ada |
| 3-way matching harga & variance price | plan M7-REV-003, M2-008 | Hanya pembatasan qty |
| Debit note pemasok | plan.md:506 | Tidak ada model |
| HPP moving average di penjualan | plan M5-011 | Memakai harga beli master |
| Poin loyalti kedaluwarsa, upgrade tier periodik | plan M5-007 | Tidak ada |
| `stackGroup` promosi | plan M5-005 | Tidak dipakai |
| Bucket aging configurable | plan M4-008 | Parameter diabaikan |
| Ekspor via worker & PDF resmi | plan M4-011 | Client-side & `window.print()` |
| Filter laporan per produk/order type | plan M4-010 | Tidak ada |
| Suspend/resume sesi kasir; selisih kas wajib alasan | plan M3-001, M3-009 | Tidak ada |
| UI pindah/gabung/split meja | `restaurant_mode_plan.md` | Hanya API |
| PAY_FIRST ditegakkan; DP reservasi; auto no-show | `restaurant_mode_plan.md` | Tidak ada |
| Masking PII untuk ekspor (`sensitive_data.export`) | plan M1-014 | Izin tidak ditegakkan |

### 8.4 Rekomendasi Urutan Perbaikan
1. **Sprint keamanan (blocker go-live):** GAP-SEC-01..05, 07, 09; GAP-POS-12; GAP-RST-07.
2. **Sprint integritas kas & stok:** GAP-POS-02..07, 11; GAP-INV-02..06; GAP-MD-05.
3. **Sprint UI rusak (cepat):** GAP-POS-06, GAP-MD-01..03, GAP-FIN-16, GAP-SEC-20.
4. **Sprint laporan:** GAP-FIN-05, 06, 08, 09; GAP-SEC-12.
5. **Sprint restoran:** GAP-RST-01..05, 08..12.
6. **Backlog:** item Medium/Low lainnya dan fitur di 8.3.
7. Setelah tiap sprint, **ulangi skenario terkait** dan perbarui kolom Status serta runbook.

---


---

## 9. Konsistensi Atribut Master Produk di Setiap Proses

> Bagian ini menguji apakah **pengaturan di master produk benar-benar dipakai** oleh setiap proses transaksi: LOT, expiry, UoM & konversi, varian, tipe produk, flag jual/beli, pajak produk, shelf life, dan kebijakan stok minus.
> Hasil audit kode per proses dicatat di [`uat-hasil-anomali-proses.md`](uat-hasil-anomali-proses.md) (ID `ANM-xx`).

### 9.1 Matriks Atribut × Proses (hasil audit kode)

Legenda: ✅ ditangani · ⚠️ sebagian / hanya di UI · ❌ tidak ditangani · — tidak relevan

| Proses | Input LOT di UI | LOT ditegakkan backend | Tolak lot kedaluwarsa | Konversi UoM dari master | Varian | Kebijakan stok minus | Rujukan |
|---|:-:|:-:|:-:|:-:|:-:|:-:|---|
| POS tambah ke keranjang | ✅ manual / FEFO | ✅ | ❌ | ✅ (⚠️ harga produk ber-lot tidak dikali rasio) | ✅ | ✅ | ANM-14, GAP-POS-14 |
| POS checkout (STORABLE) | — | ✅ (dari reservasi) | ❌ | ✅ | ✅ | ⚠️ sisa dipotong tanpa ledger | GAP-POS-07 |
| Potong bahan BoM saat bayar (ON_PAYMENT) | — | ❌ | ❌ | ✅ | ❌ | ❌ | ANM-03 |
| Potong bahan saat kirim dapur (ON_SEND_ORDER) | — | ❌ | ❌ | ✅ | ❌ | ❌ | ANM-03 |
| Potong bahan saat mulai masak KDS (ON_START_COOKING) | — | ⚠️ FEFO, gagal → lot kosong | ❌ | ❌ | ✅ | ❌ | ANM-01, ANM-02 |
| Void / retur POS (restock) | — | ✅ lot asal | — | ✅ | ✅ | — | — |
| Faktur langsung back-office | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ANM-14 |
| SO TOP & faktur dari SO | ✅ (dipilih di UI) | ❌ stok tidak dipotong | — | ❌ | ❌ | ❌ | ANM-06 |
| Purchase Order | — | — | — | ✅ | ✅ | — | — |
| GRN (penerimaan) | ✅ | ✅ (lot otomatis) | ✅ | ⚠️ tidak ada konversi → rasio 1 | ✅ | — | ANM-04 |
| Retur pembelian | ✅ | ✅ lot GRN | — | ✅ | ⚠️ UI tanpa varian | ✅ (stok fisik) | ANM-11 |
| Bill pemasok | — | — | — | perlu verifikasi | ❌ (tidak ada kolom varian) | — | ANM-11 |
| Mutasi manual / adjustment | ✅ | ✅ | ⚠️ hanya untuk IN | ✅ | ✅ | ✅ | ANM-14 |
| Stock opname | ✅ | ✅ (lot otomatis tanpa expiry) | — | ⚠️ hanya UoM dasar | ✅ (impor ❌) | — | ANM-13 |
| Transfer dispatch | ✅ | ✅ FEFO | ❌ | ✅ | ✅ | ✅ | ANM-12 |
| Transfer receive | — | ⚠️ hanya lot utama | — | ✅ | ✅ | — | ANM-12 |
| Requisition | — | — | — | ✅ disimpan | ✅ | ❌ tanpa cek stok DC | — |
| BoM (definisi) | — | — | — | ✅ divalidasi | ❌ UI tanpa varian | — | ANM-09 |
| Manufacturing Order | ⚠️ input otomatis, output ✅ | ✅ | ❌ | ✅ | ❌ UI | ✅ | ANM-10 |
| Food waste | — | ❌ tidak ada kolom lot | — | — | ✅ | — | ANM-10 |

| Atribut master | Dipakai di | Tidak dipakai di | Rujukan |
|---|---|---|---|
| `canBeSold` | Filter daftar produk UI (POS, SO) | Backend POS (`addItemToCart`), faktur, SO | ANM-07 |
| `canBePurchased` | Filter daftar produk UI (PO) | Backend PO & GRN | ANM-07 |
| `salesTaxIds` (pajak jual produk) | — | POS, faktur, SO (pakai pajak channel/default org) | ANM-08 |
| `purchaseTaxIds` | Default pajak di form PO (UI) | Backend PO, bill otomatis | ANM-08 |
| `shelfLifeDays` | Output MO (expiry otomatis) | GRN, opname, lot manual | ANM-13 |
| `isExpiryTracked` | UI GRN & mutasi | Wajib di API GRN; FEFO tidak melewati lot expired | ANM-13, ANM-14 |
| `isLotTracked` | Cart, GRN, mutasi, opname, transfer, faktur langsung | Potong bahan BoM (bayar/kirim dapur) | ANM-02, ANM-03 |
| `allocationPolicy` (FEFO/FIFO/LIFO) | `allocateStock` (POS, transfer, MO, KDS) | Potong bahan BoM saat bayar & kirim dapur | ANM-03 |
| Konversi UoM | POS, PO, GRN, retur beli, transfer, mutasi, MO, BoM saat bayar | KDS mulai masak; tidak ada snapshot rasio di baris transaksi | ANM-01, ANM-05 |

### 9.2 Skenario Tambahan

#### A. LOT & Expiry
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MDX-LOT-01 | Untuk produk lot-tracked, buka setiap form transaksi (POS, faktur langsung, SO, GRN, retur beli, mutasi, opname, transfer, MO) | Produk LOT-A | Setiap form yang mengurangi/menambah stok **menampilkan pilihan lot** atau menjelaskan alokasi otomatis. Catat form yang tidak punya input lot | ☐ |
| MDX-LOT-02 | Jual menu BoM yang bahannya lot-tracked, mode ON_PAYMENT | Bahan 2 lot (exp Jan & Mar) | Bahan terpotong dari lot **exp Jan (FEFO)**. Kode: dari lot qty terbanyak → ANM-03 | ☐ |
| MDX-LOT-03 | Sama dengan 02, mode ON_SEND_ORDER | — | Sama dengan 02 | ☐ |
| MDX-LOT-04 | Sama dengan 02, mode ON_START_COOKING, lalu buat alokasi gagal (stok lot 0) | — | **Ditolak / peringatan.** Kode: movement tanpa lot → ANM-02 | ☐ |
| MDX-LOT-05 | Cek kartu stok per lot setelah 02-04 | — | Σ movement per lot = saldo per lot; tidak ada movement lot kosong untuk produk lot-tracked | ☐ |
| MDX-LOT-06 | Pilih lot di form SO TOP, lalu buat faktur dari SO | Lot B | Stok lot B berkurang. Kode: tidak ada mutasi → ANM-06 | ☐ |
| MDX-LOT-07 | GRN produk **non**-lot dengan nomor lot diisi | — | **Ditolak atau lot diabaikan.** Kode: lot dibuat, produk berikutnya dianggap "lot-managed" di faktur → ANM-15 | ☐ |
| MDX-LOT-08 | Transfer 15 unit yang dialokasikan dari 2 lot (10 + 5) | — | Gudang tujuan menerima **2 lot** (10 + 5). Kode: semua ke lot utama → ANM-12 | ☐ |
| MDX-LOT-09 | MO memakai bahan lot-tracked, lalu telusuri lot bahan untuk output (recall) | — | Dokumen MO menunjukkan lot bahan yang dipakai. Kode: baris MO tanpa kolom lot → ANM-10 | ☐ |
| MDX-LOT-10 | Void item KDS (bahan lot-tracked sudah terpotong) | — | Food waste mencatat lot. Kode: tidak ada kolom lot | ☐ |
| MDX-EXP-01 | GRN produk expiry-tracked dengan `shelfLifeDays` = 30, expiry tidak diisi | — | Expiry otomatis = tanggal terima + 30 hari. Kode: kosong → ANM-13 | ☐ |
| MDX-EXP-02 | GRN produk expiry-tracked tanpa expiry via API | — | 400. Kode: diterima | ☐ |
| MDX-EXP-03 | Lot kedaluwarsa ada stok, jual di POS / transfer / MO / faktur langsung | — | Lot kedaluwarsa **dilewati** di semua proses. Kode: dipakai → ANM-14 | ☐ |
| MDX-EXP-04 | Opname produk lot-tracked tanpa memilih lot | — | Lot otomatis wajib punya expiry (atau minta input). Kode: `LOT-<sku>-01` tanpa expiry | ☐ |

#### B. UoM & Konversi
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MDX-UOM-01 | Untuk produk BOX=12, buka setiap form transaksi | — | Pilihan UoM hanya berisi UoM dasar + UoM yang punya konversi di master | ☐ |
| MDX-UOM-02 | GRN 2 BOX untuk produk yang **belum** punya konversi BOX | — | 400 "Satuan tidak valid". Kode: tercatat 2 PCS → ANM-04 | ☐ |
| MDX-UOM-03 | Bandingkan pesan error UoM tanpa konversi di POS, mutasi, GRN, PO | — | Perilaku seragam (semua menolak). Kode: POS & mutasi menolak, GRN memakai rasio 1 | ☐ |
| MDX-UOM-04 | Menu BoM berisi bahan 0,2 KG (UoM dasar bahan GRAM, 1 KG = 1000 G), stasiun KITCHEN (ON_START_COOKING) | 1 porsi | Bahan terpotong **200 G**. Kode: 0,2 G → ANM-01 | ☐ |
| MDX-UOM-05 | Menu yang sama dengan trigger ON_PAYMENT | 1 porsi | 200 G (kode: sudah benar). Bandingkan dengan 04 | ☐ |
| MDX-UOM-06 | Produk dengan konversi bertingkat BOX→PACK (4) dan PACK→PCS (6) | GRN 1 BOX | **24 PCS** atau ditolak bila bertingkat tidak didukung. Kode: lookup hanya `fromUomId`, berpotensi 4 PCS (perlu verifikasi) → ANM-05 | ☐ |
| MDX-UOM-07 | Ubah rasio BOX dari 12 → 10 setelah PO & GRN dibuat, lalu buka detail PO dan buat retur | — | Qty historis tetap (berdasarkan rasio saat transaksi). Kode: dihitung ulang dengan rasio baru → ANM-05 | ☐ |
| MDX-UOM-08 | POS jual 1 BOX produk ber-lot (FEFO) | Harga dasar 1.000/PCS | Harga 12.000. Kode: perlu verifikasi (GAP-POS-14) | ☐ |
| MDX-UOM-09 | Hitung opname dalam BOX | — | Bisa memilih UoM, dikonversi ke dasar. Kode: hanya UoM dasar | ☐ |
| MDX-UOM-10 | Bill pemasok dalam UoM berbeda dari PO | PO 10 BOX, bill 120 PCS | Qty dibandingkan setelah konversi (perlu verifikasi) | ☐ |

#### C. Varian, Flag, Tipe & Pajak Produk
| ID | Langkah | Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| MDX-VAR-01 | Buat BoM dengan bahan bervarian (Susu: Full Cream / Low Fat) | — | Bisa memilih varian bahan. Kode: UI tanpa pilihan varian → ANM-09 | ☐ |
| MDX-VAR-02 | Jual menu BoM dengan bahan bervarian (ON_PAYMENT) | — | Saldo varian yang benar berkurang; movement & saldo konsisten. Kode: saldo dipilih tanpa filter varian → ANM-03 | ☐ |
| MDX-VAR-03 | Bill untuk PO produk bervarian (2 varian) | — | Bill per varian. Kode: tidak ada kolom varian → ANM-11 | ☐ |
| MDX-VAR-04 | MO dengan output/bahan bervarian dari UI | — | Bisa memilih varian. Kode: UI tanpa varian | ☐ |
| MDX-FLG-01 | Set `canBeSold = false`, scan barcode di POS / tambah via API | — | Ditolak "produk tidak untuk dijual". Kode: backend tidak cek → ANM-07 | ☐ |
| MDX-FLG-02 | Set `canBePurchased = false`, buat PO via API | — | Ditolak. Kode: diterima → ANM-07 | ☐ |
| MDX-FLG-03 | Produk diarsip di setiap form transaksi | — | Tidak bisa dipilih di mana pun | ☐ |
| MDX-FLG-04 | Produk SERVICE di POS, faktur, PO, GRN | — | Tidak ada mutasi stok; transaksi berhasil | ☐ |
| MDX-FLG-05 | Produk CONSUMABLE di POS & GRN | — | Konfirmasi aturan: tanpa ledger (kode: `{skipped}`) | ☐ |
| MDX-FLG-06 | Combo di faktur langsung back-office & retur | — | Komponen terpotong / kembali | ☐ |
| MDX-TAX-01 | Produk dengan pajak jual khusus (PPnBM 20%), channel pajak 11% | — | Pajak produk dipakai (atau aturan prioritas jelas). Kode: hanya pajak channel/default → ANM-08 | ☐ |
| MDX-TAX-02 | Produk bebas pajak (`salesTaxIds` kosong) di channel PPN 11% | — | Tanpa pajak. Kode: kena 11% | ☐ |
| MDX-TAX-03 | Buat PO via API untuk produk dengan `purchaseTaxIds` | Tanpa `taxIds` | Pajak default produk dipakai. Kode: hanya default di UI | ☐ |
| MDX-NEG-01 | Outlet BLOCK stok minus; jual menu BoM saat bahan 0 di semua trigger (bayar, kirim dapur, masak) | — | Ditolak di semua trigger. Kode: saldo jadi minus (cek cart hanya di awal) → ANM-03 | ☐ |

---

## Lampiran A — Matriks Role × Menu

> Menu sidebar digate oleh permission. Role ADMIN/OWNER/SUPER_ADMIN/STORE_MANAGER/MANAGER melihat **semua** menu (bypass). Isi kolom "Menu Aktual" saat UAT (SEC-UI-01) dan bandingkan dengan "Menu Diharapkan".

| Menu | Permission | ADMIN | ADMIN_HEAD | ADMIN_OUTLET | SUPERVISOR | CASHIER | WAITER | KITCHEN_* | WAREHOUSE | PROCUREMENT | FINANCE | ACCOUNTING |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| POS, Layar Pelanggan, Order & Retur | `pos.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Sesi Kasir | `pos.session.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| KDS / Meja / Reservasi / Stasiun / Waste | `restaurant.*` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Produk, Kategori, Merek, UoM | `product.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Varian / Atribut | `variant.view` / `attribute.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| PO, Penerimaan, Retur Beli | `purchase.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Stok, Kartu Stok, Mutasi, Opname, Requisition, Transfer, Batch | `inventory.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| BoM, Manufaktur | `inventory.bom.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Pelanggan / Pemasok | `customer.view` / `supplier.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Promosi, Simulator / Loyalti | `promotion.view` / `loyalty.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Faktur, Pembayaran, Aging, Bill, Bayar Pemasok | `finance.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Laporan, Marketing Insights | `reports.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Outlet, Pengaturan | `company.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Pengguna / Role / Audit | `user.view` / `role.manage` / `audit.view` | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |

> Catatan dari audit kode: WAITER memiliki `restaurant.tables.manage` (bisa CRUD layout, gabung/split meja); FINANCE hanya `purchase.view` (tidak bisa membayar bill); WAREHOUSE & KITCHEN_SUPERVISOR memiliki `reports.view` (bisa melihat P&L). Konfirmasi apakah ini disengaja.

---

## Lampiran B — Klaim Runbook yang Perlu Dikoreksi

Dokumen [`docs/uat-and-golive-runbook.md`](../uat-and-golive-runbook.md) menandai semua skenario ✅ LULUS. Audit kode menemukan klaim berikut **tidak didukung atau hanya sebagian**:

| ID Runbook | Klaim | Temuan | Gap |
|---|---|---|---|
| UAT-POS-B01 | Underpayment ditolak dengan pesan "Nominal pembayaran belum mencukupi" | Hanya dicegah di UI; API menerima; teks pesan tidak ada di kode | GAP-POS-04 |
| UAT-POS-B02 | Stok kurang diblokir dengan "Stok tidak mencukupi di gudang outlet" | Hanya bila `blockNegativeStock` aktif; pesan berbahasa Inggris | — |
| UAT-POS-B04 | Promo kedaluwarsa ditolak | Voucher dari promo ACTIVE yang sudah lewat tanggal tetap diterima (diskon 0) | GAP-POS-17 |
| UAT-SPV-B01, B04 | Void/tutup shift tanpa PIN ditolak | Bisa dilewati dengan `supervisorUserId`; supervisor bisa menyetujui dirinya | GAP-SEC-01 |
| UAT-SPV-G02 | Refund tercatat | Tercatat di sesi order asal & dihitung ganda di Z-Report | GAP-POS-02 |
| UAT-GDG-B01 | Over-receipt ditolak | Hanya di UI; API menerima | GAP-INV-04 |
| UAT-GDG-B02 | Alasan adjustment wajib | `notes` opsional di API | INV-STK-15 |
| UAT-GDG-B03 | Transfer melebihi saldo ditolak saat dokumen dibuat | Ditolak saat dispatch, bukan saat dibuat | GAP-INV-14 |
| UAT-GDG-G04 | Transfer real-time | Dua langkah: dispatch lalu receive | — |
| UAT-FIN-G01 | Jatuh tempo otomatis Net 30 | Jatuh tempo bill diisi manual | GAP-INV-11 |
| UAT-FIN-G04 | Jurnal Terposting | Tidak ada modul jurnal | GAP-FIN-01 |
| UAT-FIN-B02 | Kredit melebihi plafon diblokir | Tidak ditegakkan di server | GAP-FIN-02 |
| UAT-OWN-G01 | Dashboard omzet & margin | Dashboard membaca field yang tidak ada (omzet 0, margin hardcode) | GAP-FIN-16 |
| UAT-OWN-G02 | Ekspor PDF | Hanya `window.print()` | GAP-FIN-20 |
| UAT-OWN-B01 | Isolasi lintas outlet 403 | Hanya endpoint list; by-id, restoran, katalog & role MANAGER bocor | GAP-SEC-10, GAP-FIN-08 |
| Go-Live Tahap 2 | "54 Permission RBAC" | Seed berisi 75 permission | — |

**Rekomendasi:** ubah status klaim di atas menjadi ❌ / ⏳ di runbook sampai gap terkait ditutup, lalu uji ulang memakai skenario di dokumen ini.
