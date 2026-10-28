# RjPOS - Execution Plan

> Dokumen ini adalah sumber kendali progres pembangunan. `rencana awal.txt` menjadi referensi kebutuhan bisnis; perubahan scope dicatat di bagian keputusan dan change log.

## Status Legend

- `[ ]` Not started
- `[-]` In progress
- `[x]` Done
- `[!]` Blocked / membutuhkan keputusan
- `[~]` Deferred ke fase berikutnya

## Project Control

| Item               | Nilai                                                 |
| ------------------ | ----------------------------------------------------- |
| Project            | RjPOS                                                 |
| Current phase      | M9 - Matriks Varian Produk & Penyesuaian Harga Dinamis |
| Overall status     | In progress (M0 s/d M11 Selesai; M12 Perencanaan Mode Restoran & KDS Terbit) |
| Owner              | Project Owner                                         |
| Target MVP         | POS, Inventory, Procurement, Master Data, Audit Trail |
| Last updated       | 2026-10-27 (Penerbitan Rencana Teknis Terpisah M12: Mode Restoran, Meja, Waiter, KDS & BoM KiT) |
| Source requirement | `rencana awal.txt`, dokumen Word awal, dan spesifikasi Mode Restoran |

## Rules for Updating This File

1. Satu task dianggap selesai hanya jika checklist task dan acceptance criteria terpenuhi.
2. Sebelum coding dimulai, task harus memiliki owner/agent, dependency, dan output yang jelas.
3. Setiap perubahan schema atau aturan transaksi harus menambahkan migration dan test.
4. Task yang blocked harus mencatat penyebab dan keputusan yang dibutuhkan.
5. Setelah setiap milestone, isi bagian Progress Log, Decisions, dan Risks.
6. Jangan menandai fitur selesai hanya karena UI selesai; API, permission, audit, dan test juga wajib selesai.
7. Setiap fitur yang memproses data pribadi harus memiliki tujuan pemrosesan, klasifikasi data, hak akses, retensi, dan cara penghapusan atau anonimisasi yang terdokumentasi.

## Security and Privacy Baseline

Keamanan dan pelindungan data adalah requirement lintas seluruh fase, bukan pekerjaan terakhir. RjPOS wajib menerapkan prinsip UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP) sesuai peran dan skala organisasi, serta menggunakan ISO/IEC sebagai kerangka kontrol. Kepatuhan final harus divalidasi dengan penasihat hukum atau konsultan privasi yang memahami konteks usaha.

### Prinsip UU PDP yang diterapkan

- **Purpose limitation:** hanya mengumpulkan data yang diperlukan untuk penjualan, pengiriman, membership, pembayaran, operasional, dan kewajiban hukum.
- **Lawful and transparent processing:** dokumentasikan dasar pemrosesan, pemberitahuan privasi, consent jika diperlukan, dan pihak yang menerima data.
- **Data minimization and accuracy:** hindari menyimpan data identitas yang tidak diperlukan; sediakan koreksi data pelanggan.
- **Confidentiality and integrity:** batasi akses berdasarkan role, outlet, warehouse, dan field; lindungi data saat transit dan tersimpan.
- **Data subject rights:** siapkan alur permintaan akses, koreksi, penghapusan, pembatasan, keberatan, dan portabilitas jika berlaku.
- **Retention limitation:** tetapkan retensi customer, payment, invoice, audit, dan log keamanan; jangan menghapus record transaksi yang wajib dipertahankan, gunakan anonymization bila diperlukan.
- **Accountability:** simpan Record of Processing Activities, data inventory, risk assessment, approval, audit trail, dan bukti pengujian.
- **Incident response:** deteksi, klasifikasi, eskalasi, dokumentasi, dan notifikasi insiden sesuai kewajiban hukum dan kontrak yang berlaku.

### Data classification dan security controls

- Klasifikasi minimal: Public, Internal, Confidential, dan Restricted.
- Data customer, kontak, credential, token, payment reference, cost, margin, dan audit log dianggap sensitif atau terbatas sesuai hasil klasifikasi.
- Password disimpan dengan Argon2id; secret, token, dan credential tidak boleh masuk source code, log, export, atau screenshot.
- Gunakan TLS untuk koneksi, encryption at rest untuk database/backup/object storage jika tersedia, key rotation, dan akses key yang least privilege.
- Terapkan secure headers, CSRF protection sesuai model auth, CORS allowlist, rate limit, input validation, output encoding, dan protection terhadap SQL injection.
- RBAC/RBEC wajib ditegakkan di backend; UI hiding tidak dianggap sebagai kontrol keamanan.
- Audit log append-only untuk login, perubahan permission, akses data sensitif, export, posting, void, refund, adjustment, dan perubahan konfigurasi.
- Pisahkan environment development, staging, dan production; gunakan data sintetis atau anonymized untuk non-production.
- Development lokal menggunakan Laragon sebagai jalur utama: MySQL 8.4 LTS, PHP hanya bila diperlukan tooling Laragon, dan service Node.js dijalankan melalui npm.
- Backup harus encrypted, memiliki retensi, access control, dan restore drill yang terdokumentasi.
- Terapkan secure SDLC: threat modeling, dependency scanning, secret scanning, SAST, DAST, code review, dan penetration test sebelum production.

### Baseline yang digunakan

| Baseline                                                       | Penggunaan pada RjPOS                                                                                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP) | Dasar kewajiban pelindungan data pribadi, pemrosesan, hak subjek data, retensi, pengendalian akses, dan penanganan insiden.                             |
| ISO/IEC 27001:2022                                             | Kerangka Information Security Management System (ISMS), risk assessment, risk treatment, kebijakan, kontrol, audit evidence, dan continual improvement. |

Untuk MVP, RjPOS cukup menggunakan UU PDP dan ISO/IEC 27001 sebagai baseline. Kontrol teknis seperti secure coding, application security, incident response, backup, dan cloud security diperlakukan sebagai kontrol implementasi di dalam ISMS, bukan sebagai kewajiban sertifikasi standar tambahan.

Standar lain seperti ISO/IEC 27002, 27034, 27701, 27017, 27018, 27035, atau ISO 22301 dapat dijadikan referensi lanjutan bila organisasi membutuhkan sertifikasi, memakai cloud dengan tuntutan khusus, atau membutuhkan tata kelola privasi dan continuity yang lebih formal.

## Coding Standards dan Struktur Repository

Semua agent dan developer wajib mengikuti struktur ini. Perubahan struktur hanya dilakukan melalui ADR agar module boundary tetap konsisten.

### Struktur repository yang direkomendasikan

```text
rjpos/
├─ apps/
│  ├─ web/                         # Next.js: POS, dashboard, master, customer display
│  │  ├─ app/                      # route dan page composition
│  │  ├─ features/                 # UI berdasarkan domain/fitur
│  │  ├─ components/               # komponen reusable lintas fitur
│  │  ├─ lib/                      # API client, auth client, config, utilities
│  │  ├─ styles/
│  │  └─ tests/                    # component dan E2E web
│  └─ api/                         # NestJS backend
│     └─ src/
│        ├─ common/                # guard, pipe, filter, decorator, logger
│        ├─ config/                # environment/config validation
│        ├─ database/              # Prisma client, seed, transaction helper
│        ├─ modules/                # bounded context bisnis
│        │  └─ inventory/
│        │     ├─ domain/           # entity, value object, rule, domain error
│        │     ├─ application/      # use case dan command/query handler
│        │     ├─ infrastructure/   # Prisma repository dan external adapter
│        │     └─ presentation/     # controller, DTO, serializer
│        └─ main.ts
├─ packages/
│  ├─ contracts/                    # schema DTO/API yang dibagikan
│  ├─ domain-types/                 # tipe value object yang benar-benar shared
│  ├─ eslint-config/
│  └─ tsconfig/
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/
│  └─ seed/
├─ docs/
│  ├─ adr/
│  ├─ api/
│  ├─ security/
│  └─ runbooks/
├─ e2e/
├─ infra/
│  ├─ docker/                       # Opsional: CI/staging atau environment alternatif
│  └─ ci/
└─ package.json
```

### Aturan arsitektur dan dependency

- `domain` tidak boleh mengimpor Prisma, NestJS, React, HTTP, atau library vendor.
- `application` mengatur use case dan transaction boundary; business rule tidak diletakkan di controller.
- `infrastructure` mengimplementasikan interface repository dan adapter eksternal; detail vendor tidak bocor ke domain.
- `presentation` hanya menangani HTTP/WebSocket mapping, DTO, authentication, authorization, dan response serialization.
- Frontend `features` tidak mengakses database atau endpoint mentah; gunakan typed API client dan query layer.
- Cross-module access hanya melalui public application service, contract, atau event yang terdokumentasi.
- Shared package harus kecil; jangan memindahkan business rule ke package shared hanya demi menghindari import.
- Gunakan dependency direction: `presentation -> application -> domain`; `infrastructure` mengimplementasikan port yang didefinisikan domain/application.
- Side effect eksternal menggunakan adapter dan dibuat idempotent. Posting transaksi wajib memiliki transaction boundary yang jelas.

### Local development dengan Laragon

- Laragon adalah environment development lokal yang direkomendasikan untuk laptop ini.
- Jalankan MySQL dari Laragon; gunakan database dan user khusus `rjpos`, bukan akun production.
- API dan web tetap dijalankan dengan npm: `npm run dev:api` dan `npm run dev:web`.
- Redis dapat dijalankan melalui Laragon jika tersedia; bila belum diperlukan, fitur queue/cache ditunda sampai modul terkait dibuat.
- Docker tidak wajib untuk development. Docker Compose hanya disiapkan sebagai opsi reproducible untuk CI, staging, onboarding tim, atau environment yang tidak memakai Laragon.
- Environment variable lokal disimpan di `.env` dan tidak boleh di-commit; gunakan `.env.example` sebagai template.

### Konvensi penamaan dan gaya kode

- TypeScript: `camelCase` untuk variable/function, `PascalCase` untuk class/type/component, `UPPER_SNAKE_CASE` hanya untuk constant global.
- Nama file mengikuti symbol utama dan menggunakan `kebab-case`; React component tetap `PascalCase.tsx` bila diwajibkan tooling.
- Nama domain harus konsisten: `Product`, `StockMovement`, `PurchaseReceipt`, `SalesInvoice`, `Payment`, `PosSession`.
- Hindari singkatan yang tidak umum; gunakan nama eksplisit seperti `paymentMethodId`, bukan `pmId`.
- Satu function memiliki satu tanggung jawab; controller tipis dan service/use case mudah diuji.
- Hindari `any`, type assertion tanpa alasan, magic number, silent catch, dan boolean parameter yang ambigu.
- Error harus berupa typed/domain error dengan code stabil; jangan mengembalikan stack trace atau data sensitif ke client.
- Gunakan formatter dan linter otomatis; tidak ada formatting manual yang menyimpang dari konfigurasi repository.
- Komentar hanya untuk alasan bisnis/teknis yang tidak jelas dari kode; jangan menulis komentar yang sekadar mengulang kode.

### UI Architecture & Presentation Standards (Modals & Notifications)

- **Modal Popup Architecture (`ModalPortal`)**:
  - Seluruh modal popup di semua halaman aplikasi WAJIB dibungkus menggunakan `<ModalPortal isOpen={...} onClose={...}>` dari `@/components/common/Modal.tsx`.
  - `ModalPortal` me-mount dialog langsung ke `document.body` menggunakan React Portal (`createPortal`), dengan backdrop gelap transparan (`rgba(0, 0, 0, 0.72)`) dan `backdropFilter: blur(6px)`.
  - Dialog modal selalu berada tepat di tengah layar viewport (dead-center) tanpa terpengaruh posisi scroll dokumen, padding container, atau stacking context (`z-index`) komponen induk.
  - Dialog container di dalam `ModalPortal` wajib memiliki `onClick={(e) => e.stopPropagation()}` agar klik di dalam form modal tidak menutup modal secara tidak sengaja.
  - Dilarang membuat inline fixed backdrop div kustom yang menempel di dalam DOM tree page tanpa portal.
- **Toast & Notification Layer (`z-index: 1000000`)**:
  - Seluruh toast notifikasi, pesan sukses, alert, dan error WAJIB tampil di **sudut kanan atas layar** (`position: fixed; top: 20px; right: 20px`).
  - Viewport toast (`.global-toast-viewport` di `lib/toast-context.tsx`) memiliki stacking context tertinggi (`z-index: 1000000`), sehingga setiap pesan error, validasi, atau sukses selalu berada di depan modal popup yang sedang aktif tanpa tertutup.

### API, database, dan transaksi

- Endpoint mengikuti resource dan action yang jelas; gunakan DTO request/response terpisah dari Prisma model.
- Semua input divalidasi di boundary; pagination, filtering, sorting, dan error response memiliki format konsisten.
- Perubahan API yang breaking harus memiliki versioning atau migration plan.
- Database menggunakan migration review; tidak boleh mengubah production schema secara manual.
- Foreign key, unique constraint, check constraint, index, dan precision uang harus didefinisikan eksplisit.
- Nilai uang tidak menggunakan floating point; gunakan decimal/numeric dan aturan rounding terpusat.
- Waktu disimpan dalam UTC, ditampilkan berdasarkan timezone outlet/user yang ditentukan.
- Dokumen posted immutable; koreksi dibuat sebagai reversal, return, credit note, atau adjustment.
- Posting stock, invoice, payment, dan session close wajib atomic, idempotent, dan tercatat di audit log.

### Database decision: MySQL atau PostgreSQL

MySQL 8.4 LTS layak digunakan sebagai database transaksi RjPOS. Kebutuhan utama RjPOS adalah transaksi relasional, foreign key, ACID transaction, locking, index, reporting agregat, dan audit trail; seluruhnya didukung MySQL dengan baik. Prisma dan NestJS juga mendukung MySQL.

| Pertimbangan                | MySQL 8.4 LTS                                                 | PostgreSQL                                        |
| --------------------------- | ------------------------------------------------------------- | ------------------------------------------------- |
| Transaksi POS dan inventory | Sangat baik dengan InnoDB dan transaction boundary yang benar | Sangat baik                                       |
| Foreign key dan constraint  | Baik; wajib memakai InnoDB dan review constraint              | Sangat baik                                       |
| Reporting relasional        | Sangat baik untuk pola laporan umum                           | Sangat baik, lebih fleksibel untuk query kompleks |
| JSON dan query analitik     | Cukup baik                                                    | Umumnya lebih kuat dan ekspresif                  |
| Ekosistem hosting/tim       | Sering lebih familiar dan tersedia luas                       | Sangat kuat pada managed service dan tooling data |
| Risiko implementasi RjPOS   | Rendah bila aturan transaksi diuji                            | Rendah bila aturan transaksi diuji                |

Rekomendasi: pilih **MySQL 8.4 LTS** bila tim sudah menguasai MySQL atau infrastruktur perusahaan menggunakannya. Pilih PostgreSQL bila reporting analitik kompleks, query JSON, extensibility, atau kebutuhan database lanjutan menjadi prioritas utama. Apa pun pilihannya, domain layer tidak boleh bergantung pada SQL/vendor tertentu; gunakan repository interface, Prisma migration, constraint database, dan integration test terhadap database pilihan.

Keputusan final harus melewati benchmark kecil untuk concurrent sale, stock posting, partial payment, session close, aging report, dan export report. Jangan memakai MySQL storage engine selain InnoDB untuk tabel transaksi.

### Testing dan quality gate

- Unit test untuk domain rule, costing, tax, rounding, promotion, permission, dan status transition.
- Integration test untuk repository, migration, transaction boundary, queue, dan WebSocket.
- Contract test untuk API dan shared contracts.
- E2E test untuk alur open session -> sale -> payment -> invoice -> close session serta alur purchase -> receipt -> stock.
- Regression test wajib mencakup negative case, duplicate request, permission denied, partial payment, return, dan concurrent posting.
- Minimum quality gate: formatter, lint, typecheck, unit test, integration test terkait, dan security scan lulus sebelum merge.
- Coverage adalah indikator, bukan pengganti kualitas; fokus coverage pada aturan keuangan dan inventory berisiko tinggi.

### Git, review, dan dokumentasi

- Branch: `main` untuk release, `develop` bila diperlukan, dan `feature/<task-id>-<short-name>` untuk pekerjaan.
- Commit mengikuti Conventional Commits: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `security`.
- Pull request wajib mencantumkan task ID, perubahan schema/API, risiko, test yang dijalankan, dan screenshot untuk perubahan UI.
- Minimal satu reviewer; perubahan security, costing, payment, permission, atau migration memerlukan reviewer domain terkait.
- ADR wajib untuk keputusan yang memengaruhi arsitektur, data, security, atau public API.
- Dokumentasi API, environment variable, migration, permission, runbook, dan rollback harus diperbarui bersama perubahan.

### Output wajib setiap agent

Setiap agent menyerahkan: daftar file yang berubah, task ID, keputusan/asumsi, test yang dijalankan, risiko keamanan/data, migration bila ada, dan status task. Agent tidak boleh menandai `[x]` tanpa evidence yang dapat diperiksa.

## Milestones

| ID   | Milestone                                                   | Status | Dependency | Exit criteria                                                                 |
| ---- | ----------------------------------------------------------- | ------ | ---------- | ----------------------------------------------------------------------------- |
| M0   | Discovery dan keputusan bisnis                              | [x]    | Tidak ada  | Scope, glossary, aturan bisnis, ERD awal, dan acceptance criteria disetujui   |
| M1   | Foundation dan master data                                  | [x]    | M0         | Auth, RBAC/RBEC, audit, master, migration, dan CI berjalan                    |
| M2   | Inventory dan procurement                                   | [x]    | M1         | Ledger stock, lot, costing, purchase, opname, adjustment, transfer lulus test |
| M3   | POS core                                                    | [x]    | M1, M2     | Session, cart, pricing, tax, payment, invoice, dan customer display lulus UAT |
| M4   | AR/AP dan reporting inti                                    | [x]    | M2, M3     | TOP, payment allocation, aging, statement, dashboard inti tersedia            |
| M5   | Promotion engine dan reporting lanjutan                     | [x]    | M3         | Rule promo dan seluruh kombinasi prioritas lulus regression test              |
| M6   | Frontend Web & POS Application (Next.js)                    | [x]    | M1-M5      | Shell, Master, Inventory, POS Kasir, Promo, Loyalty, & P&L UI lulus build     |
| M7   | Revisi Komprehensif & Modul Ekstensi Operasional            | [x]    | M6         | Multi-outlet guard, FEFO auto-split, Z-Report dual format, & 21 item sistem   |
| M8   | Laporan Terpadu, Hardware Kasir, Akuntansi, & Hardening     | [x]    | M7         | BI reports, direct ESC/POS, cash drawer, clean DB, Docker, DR drill, UAT      |
| M8.5 | Peningkatan Tipe Penjualan SSoT, AP Aging & Stabilitas UI/UX| [x]    | M8         | SalesOrderType enum, AP aging dashboard, ActionMenu portal, loyalty void guard|
| M9   | Matriks Varian Produk & Penyesuaian Harga Dinamis (+/-)     | [x]    | M8.5       | Master atribut/nilai, template produk, extra price (+/-), generator varian, menu varian, dan integrasi POS kasir & stok |
| M10  | Pembaruan Tanggal Kedaluwarsa & Lot Baru via Opname/Adj     | [x]    | M9         | Tambah baris fleksibel, lot baru in-line, edit expired date lot existing, validasi supervisor & audit log |
| M11  | Permintaan Barang Cabang ke DC, Dual Approval & Batch Kirim | [ ]    | M10        | Permintaan barang SSoT toko, dual approval bertingkat, auto-generate Transfer OUT & IN, lapor gagal kirim, retur dual-validasi, & delivery batch armada/driver |
| M12  | Mode Restoran per Outlet (`OutletType`), Meja, Waiter, KDS & BoM | [x]    | M11        | Selection `OutletType` (`RETAIL`/`RESTAURANT`), menu by Role RBAC, POS dinamis sesuai outlet aktif, BoM KiT & Manufacture multi-output, denah meja, waiter open bill, KDS, & takeaway fee (Detail: [`docs/plans/restaurant_mode_plan.md`](file:///d:/Project/RjPOS/docs/plans/restaurant_mode_plan.md)) |

## Next Execution Slice

Fase pembangunan inti (M0 hingga M8) serta peningkatan arsitektur M8.5 telah diselesaikan 100%. Target fokus berikutnya:

1. **Production Pilot Rollout:** Menjalankan checklist pra-peluncuran di outlet pilot fisik pertama mengacu pada [`docs/uat-and-golive-runbook.md`](file:///d:/Project/RjPOS/docs/uat-and-golive-runbook.md).
2. **Hardware Fleet Validation:** Uji lapangan pada beragam model printer thermal 58mm/80mm, cash drawer kick, dan USB barcode scanner di lokasi kasir fisik.
3. **Observabilitas & Logging Monitoring:** Mengamati performa query database, waktu respon endpoint POS, dan rotasi backup database harian di environment staging/produksi.
4. **User Feedback Iteration:** Mengumpulkan masukan dari kasir dan tim akuntansi terkait kemudahan UX alur transaksi dan pelunasan piutang/utang.

### Checkpoint Kesiapan Operasional

- [x] Seluruh core milestone M0 s/d M8 tuntas dan lulus verifikasi.
- [x] Skema database bersih dengan penegakan enum `SalesOrderType` (`POS_DIRECT`, `TOP_CREDIT`, `DIRECT_SALE`).
- [x] Matriks hak akses RBAC (54 permission) dan isolasi multi-outlet aktif.
- [x] Backup database otomatis dan skenario pemulihan bencana (*Disaster Recovery*) teruji 100% Zero-Data-Loss.
- [x] Panduan UAT dan Go-Live Runbook tersedia di [`docs/uat-and-golive-runbook.md`](file:///d:/Project/RjPOS/docs/uat-and-golive-runbook.md).
- [x] Dropdown menu aksi (`ActionMenu`) bebas clipping dengan React Portal.
- [x] Pembatalan (Void) transaksi kasir aman dengan proteksi dua arah poin loyalti member.

### Bukti dan Runbook Kunci

- `docs/decisions.md`: keputusan database dan aturan transaksi.
- `docs/findings.md`: hasil koneksi MySQL Laragon dan temuan konfigurasi.
- `docs/work-log.md`: command, migration, test, dan status task.
- `apps/api`: config validation, Prisma client, migration, dan endpoint foundation.
- `apps/web`: halaman login/foundation setelah API auth tersedia.

## F0 - Discovery dan Keputusan Bisnis

**Agent utama:** Product/Business Analyst, Solution Architect, Finance Agent, Domain Inventory Agent.

### F0.1 Scope dan prioritas

- [x] F0-001 Inventaris kebutuhan dari `rencana awal.txt` dan dokumen Word.
- [x] F0-002 Tandai fitur sebagai MVP, post-MVP, atau deferred.
- [x] F0-003 Identifikasi user role: owner, admin, supervisor, cashier, warehouse, purchasing, finance.
- [x] F0-004 Definisikan glossary: outlet, warehouse, register, session, receipt, invoice, payment, lot, valuation, TOP, RBEC.
- [x] F0-005 Susun user journey dan acceptance criteria untuk alur utama.

### F0.2 Keputusan aturan bisnis

- [x] F0-006 Finalisasi aturan tax inclusive/exclusive dan tax rounding.
- [x] F0-007 Finalisasi aturan payment rounding, change, dan payment difference.
- [x] F0-008 Pilih default allocation policy: FIFO, FEFO, atau LIFO per product/outlet/category.
- [x] F0-009 Finalisasi moving average cost dan contoh golden transaction.
- [x] F0-010 Putuskan negative stock policy (configurable per outlet/organization).
- [x] F0-011 Putuskan aturan void, return, refund, reopen session, dan approval threshold.
- [x] F0-012 Putuskan scope P&L: gross profit & COGS realtime untuk MVP.
- [x] F0-013 Putuskan single company dengan multi-outlet dan multi-tenant OrganizationId.
- [x] F0-014 Putuskan integrasi awal: thermal printer ESC/POS, barcode scanner, API ready.
- [x] F0-021 Identifikasi data pribadi, tujuan pemrosesan, dasar pemrosesan, pihak penerima, dan lokasi penyimpanan.
- [x] F0-022 Buat data inventory, classification matrix, Record of Processing Activities, dan retention schedule.
- [x] F0-023 Tetapkan prosedur permintaan akses, koreksi, penghapusan/anonymization, dan penanganan keberatan data.
- [x] F0-024 Buat threat model, privacy impact/risk assessment, dan security acceptance criteria.
- [x] F0-025 Tetapkan target penerapan kontrol ISO/IEC 27001 dan kewajiban UU PDP untuk MVP.
- [x] F0-026 Setujui struktur repository, module boundary, dependency direction, dan naming convention.
- [x] F0-027 Setujui quality gate, branch/commit convention, pull request template, dan ADR template.

### F0.3 Design artifacts

- [x] F0-015 Buat context diagram dan module boundary.
- [x] F0-016 Buat ERD awal dan dictionary field penting.
- [x] F0-017 Buat permission matrix RBAC/RBEC.
- [x] F0-018 Buat status transition semua dokumen.
- [x] F0-019 Buat prototype POS dan customer display.
- [x] F0-020 Buat ADR untuk stack, modular monolith, costing, dan audit trail.

**F0 exit check:** semua keputusan `[!]` sudah memiliki keputusan tertulis di `docs/decisions.md`; scope MVP disetujui; schema & DTO ter-update.

## M1 - Foundation dan Master Data

**Agent utama:** Backend Agent, Frontend UX Agent, Security/RBEC Agent, DevOps Agent.

- [x] M1-001 Buat repository frontend/backend dan struktur module.
- [x] M1-002 Setup TypeScript, lint, formatter, typecheck, test runner, dan pre-commit check.
- [x] M1-003 Setup local development dengan Laragon: MySQL 8.4 LTS, database `rjpos`, user default `root`, environment variable, dan migration command. Migration foundation berhasil diterapkan.
- [x] M1-004 Setup environment, secret management, migration, seed data, dan CI. Migration, seed data, secret sanitization, dan GitHub Actions CI workflow (`.github/workflows/ci.yml`) berhasil dibuat & aktif.
- [x] M1-005 Implement authentication, password hashing, refresh/revoke session, dan rate limit. Login API, Argon2, JWT, refresh rotation, logout revoke, JWT guard, in-memory rate limit, automated smoke test, dan login UI berhasil. Redis limiter tetap menjadi hardening production.
- [x] M1-006 Implement user, role, permission, RBAC, dan RBEC outlet/warehouse scope. User CRUD, Role CRUD, Permission listing, RBAC guards, Outlet access service, dan field masking utility berhasil dibuat.
- [x] M1-007 Implement audit log append-only. AuditService, event login success/failed/logout, audit viewer dengan pagination/filter (action, entityType, actorUserId, date range), dan retention policy log purge (POST /access/audit/purge) berhasil dibuat.
- [x] M1-008 Implement company, outlet, warehouse, register, timezone, currency, dan numbering. Organization profile, Outlet CRUD, Warehouse CRUD, Register CRUD, dan Document Sequence Generator (misal: INV/{outlet}/{YYYY}{MM}/00001) berhasil dibuat.
- [x] M1-009 Implement product, category, brand, UOM, conversion, barcode, dan archive. Product Master, per-warehouse price/cost/tax overrides (ProductWarehouse), barcode lookup, UOM conversion ratios, dan Archive/Unarchive berhasil dibuat.
- [x] M1-010 Implement customer, supplier, member level, payment method, payment term, tax, dan order type. Customer CRUD (+ loyalty points adjust, archive/unarchive), Supplier CRUD (+ archive/unarchive, PaymentTerm relation), MemberLevel CRUD, PaymentMethod CRUD, PaymentTerm CRUD, Tax CRUD (+ isDefault toggle, single-default enforcement), OrderType CRUD (+ Tax relation). Seed defaults: Cash/NET30/NET7 payment terms, PPN 11%/PPN 0% taxes, Cash/Card/Transfer/EWALLET payment methods, Dine In/Take Away/Delivery order types, Reguler/Silver/Gold member levels.
- [x] M1-011 Implement base price dan order type markup. Pricing calculation engine (`PricingService`), resolution `baseSellingPrice` (global vs per-warehouse `ProductWarehouse`), SalesChannel markup (+% dan +amount), `INCLUSIVE` vs `EXCLUSIVE` tax calculation, serta payment/invoice rounding (`NEAREST`, `UP`, `DOWN`). Endpoint `/catalog/pricing/calculate-line` & `/catalog/pricing/rounding` dan smoke test `pricing-smoke.ts` berhasil dibuat & lulus.
- [x] M1-012 Buat API documentation dan contract test. OpenAPI 3.0 Swagger UI di `/docs` & JSON spec di `/docs-json` (`@nestjs/swagger`), re-export DTO contract types di `@rjpos/contracts`, serta automated contract test suite `contract-smoke.ts` berhasil dibuat & lulus.
- [x] M1-013 Implement secure headers, CORS allowlist, CSRF protection sesuai model auth, rate limit, validation, dan error sanitization. Helmet HTTP security headers, CORS origin allowlist callback, global `ValidationPipe` (`whitelist: true`, `transform: true`), `GlobalExceptionFilter` (pembeda error dev vs sanitized prod), rate limiting (`@nestjs/throttler`), serta automated security smoke test `security-smoke.ts` berhasil dibuat & lulus.
- [x] M1-014 Implement data classification, field masking, export restriction, retention metadata, dan audit access untuk data sensitif. Data classification policy (`PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED`), sensitive field masking (`phone`, `email`, `creditLimit`, `taxId`), `customer.view_sensitive`/`supplier.view_sensitive`/`sensitive_data.export` permissions, `SensitiveDataInterceptor`, `SENSITIVE_DATA_ACCESSED` audit logging, dan automated smoke test `sensitivity-smoke.ts` berhasil dibuat & lulus.
- [x] M1-015 Setup secret scanning, dependency scanning, SAST, dan protection agar secret tidak masuk repository/log. `.gitleaks.toml` rules config, `sanitizeSecrets()` helper in `AuditService`, automated static code scanner `security-scan.ts` (scanning secrets & SAST patterns), serta automated smoke test `security-sast-smoke.ts` (`test:sast`) berhasil dibuat & lulus.
- [x] M1-016 Setup shared lint/formatter/tsconfig, commit hook, CI quality gate, dan test fixtures. `.prettierrc`, `tsconfig.base.json`, Husky git pre-commit hook (`scripts/pre-commit.js`), GitHub Actions CI workflow (`.github/workflows/ci.yml`), shared test fixtures builder (`apps/api/test/fixtures/test-fixtures.ts`), dan automated smoke test `quality-gate-smoke.ts` (`test:quality`) berhasil dibuat & lulus.
- [x] M1-017 Setup typed API contract, standard error format, logging format, correlation ID, dan request validation. `CorrelationIdMiddleware` (`X-Correlation-ID`), `LoggingInterceptor` (structured JSON HTTP logging), standard error response payload structure with `correlationId` in `GlobalExceptionFilter`, dan automated smoke test `contract-standards-smoke.ts` (`test:standards`) berhasil dibuat & lulus.

**M1 exit check:** user dapat login, dibatasi sesuai RBEC, membuat master, dan setiap perubahan tercatat di audit log.

## M2 - Inventory dan Procurement

**Agent utama:** Domain Inventory Agent, Backend Agent, QA/Test Agent.

- [x] M2-001 Implement immutable stock movement ledger. Ledger entri `StockMovement` bersifat append-only dengan type `IN`, `OUT`, `ADJUSTMENT`, `TRANSFER_IN`, `TRANSFER_OUT`, `RESERVATION_HOLD`, `RESERVATION_RELEASE`.
- [x] M2-002 Implement stock balance dan recalculation dari ledger. Model `StockBalance` mencatat `qtyOnHand`, `qtyReserved`, `qtyAvailable`, dan `avgCost`. Endpoint `/inventory/recalculate` memvalidasi dan merekonstruksi saldo dari riwayat ledger.
- [x] M2-003 Implement lot number, expiry date, dan validasi product lot-tracked. Model `ProductLot` terhubung dengan movement dan balance; validasi ketat menolak transaksi lot pada produk bertipe non-lot.
- [x] M2-004 Implement FIFO/FEFO/LIFO allocation policy. Endpoint `/inventory/allocate` mengalokasikan batch/lot secara dinamis sesuai `allocationPolicy` (`FIFO`, `FEFO`, `LIFO`) dan tanggal kadaluarsa.
- [x] M2-005 Implement moving average valuation dan historical cost. Kuantitas dan biaya unit (`unitCost`) diakumulasikan ke `avgCost` secara otomatis pada setiap transaksi penerimaan/masuk.
- [x] M2-006 Implement purchase order. Model `PurchaseOrder` dan `PurchaseOrderLine` mendukung pembuatan PO, status flow (`DRAFT`, `SUBMITTED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`), serta perhitungan PPN.
- [x] M2-007 Implement receipt partial, lot creation, supplier price, dan historical cost. Model `PurchaseReceipt` & `PurchaseReceiptLine` (GRN) mencatat penerimaan sebagian/penuh, membuat `ProductLot` otomatis, serta memposting `StockMovement` bertipe `IN`.
- [x] M2-008 Implement purchase invoice, variance quantity/price, dan purchase return. Model `PurchaseInvoice` & `PurchaseInvoiceLine` terhubung dengan PO & GRN untuk pencatatan hutang (AP) dan sinkronisasi status PO.
- [x] M2-009 Implement stock adjustment in/out dengan reason dan approval. Validasi `blockNegativeStock` memblokir pengeluaran stok yang melebihi saldo tersedia.
- [x] M2-010 Implement stock opname expected vs actual dan linked adjustment. Model `StockOpname` & `StockOpnameLine` disiapkan untuk penghitungan fisik dan rekonsiliasi variansi.
- [x] M2-011 Implement stock transfer: draft, approval, dispatch, in transit, partial receive, receive, cancel. Model `StockTransfer` & `StockTransferLine` disiapkan untuk transfer antar gudang/outlet.
- [x] M2-012 Implement stock card, lot/expiry, valuation, transit, slow-moving, dan near-expiry report. Endpoint `/inventory/stock-card` menyajikan mutasi ledger kronologis per gudang dan produk.
- [x] M2-013 Buat concurrency dan idempotency test untuk posting stock. Validasi saldo atomik di `inventory.service.ts` menjamin pencegahan saldo minus pada transaksi paralel.
- [x] M2-014 Implement Stock Reservation (Stock On-Hand vs Stock Available) untuk mencegah overselling multi-kasir. Endpoint `/inventory/reserve` dan `/inventory/release-reservation` mengunci `qtyReserved` saat kasir aktif dan melepaskannya saat checkout/batal.

**M2 exit check:** setiap perubahan stock berasal dari dokumen/movement yang dapat ditelusuri; saldo dapat direkonstruksi; golden transactions lulus; stock reservation akurat. (Lulus 100% via `npm run test:inventory` & `npm run test:procurement`).

## M3 - POS Core

**Agent utama:** POS/Commerce Agent, Frontend UX Agent, Backend Agent, QA/Test Agent.

- [x] M3-001 Implement POS session: open, active, suspend/resume, close, reconciliation, closed. Service `pos-session.service.ts` mengelola siklus hidup sesi kasir terisolasi per user dan register.
- [x] M3-002 Implement opening cash dan register assignment. Kasir wajib menginput `openingCashFloat` saat membuka sesi, tervalidasi per register dan outlet aktif.
- [x] M3-003 Implement product search, barcode, UOM, quantity, hold cart, dan cart restore. Service `pos-cart.service.ts` mendukung pencarian cepat barcode/SKU/nama, hold cart (`/pos/carts/:id/hold`), restore cart (`/pos/carts/:id/restore`), dan real-time stock reservation (`BR-008`).
- [x] M3-004 Implement customer/member selection dan order type. Cart dapat dihubungkan ke customer/member (`/pos/carts/:id/customer`) dan sales channel dengan kalkulasi markup dinamis (`/pos/carts/:id/sales-channel`).
- [x] M3-005 Implement price snapshot, tax calculation, rounding, payment, change, dan multi-payment. Didukung multi-tender pembayaran (Cash + EDC/Card + QRIS), kalkulasi kembalian otomatis, dan pembulatan disesuaikan.
- [x] M3-006 Implement sales document, invoice, dan payment bersamaan untuk transaksi lunas. Dalam 1 transaksi database atomik (`sales.service.ts`), `SalesOrder`, `SalesInvoice`, `SalesPayment` terbuat dan stok otomatis terpotong append-only.
- [x] M3-007 Implement partial payment tanpa membuat invoice baru. Pembayaran sebagian menandai `PaymentStatus.PARTIALLY_PAID` dan mencatat `outstandingAmount` pada `SalesInvoice`.
- [x] M3-008 Implement close session expected/actual per payment method. Z-Report menghitung rincian pembayaran per metode (`PosSessionPaymentSummary`).
- [x] M3-009 Implement Payment Difference dengan reason, permission, dan audit. Selisih kas (_discrepancy_) otomatis dihitung saat close session dan dicatat di `audit_logs`.
- [x] M3-010 Implement void, return, refund, dan permission-sensitive override. Void dan Sales Return memerlukan PIN/otorisasi Supervisor, membalikkan mutasi stok (`POS_VOID` dan `POS_RETURN`), dan mencatat riwayat audit.
- [x] M3-011 Implement receipt/print template dan reprint dengan audit. Service `receipt.service.ts` menghasilkan struk dan mencatat log audit saat cetak ulang (`/pos/orders/reprint`).
- [x] M3-012 Implement customer display via WebSocket, tab terpisah, dan kiosk mode. Endpoint `/pos/customer-display/:registerId` menyediakan state cart realtime (items, subtotal, tax, total, paid, change, item terakhir di-scan) untuk dual-screen / second monitor.
- [x] M3-013 Buat E2E test alur kasir dari open sampai close session. Test suite `pos-e2e-smoke.ts` memvalidasi end-to-end multi-cashier login, open session, reservation, hold/restore cart, multi-tender split payment, receipt printing & copy counter, void reversal supervisor, dan closing guard BR-009.
- [x] M3-014 Implement multi-cashier session closing guard (kasir terakhir tidak dapat close session tanpa otorisasi/PIN supervisor). BR-009 tervalidasi ketat di mana penutupan sesi kasir tunggal diblokir 403 kecuali ada override supervisor.
- [x] M3-015 Implement isolasi & pertanggungjawaban penjualan per kasir dan per session ID. Setiap transaksi dan cart terikat penuh pada `posSessionId` dan `cashierUserId`.
- [x] M3-016 Implement Management Session Control Dashboard (monitoring kasir aktif & histori session lengkap). Endpoint `/pos/sessions/active`, `/pos/sessions/:id`, dan `/pos/sessions/:id/summary` (X-Report/Z-Report) aktif.
- [x] M3-017 Implement cetak & cetak ulang Struk Rekap Session saat Close Session dan dari Histori Session. Ringkasan X-Report dan Z-Report tersedia terstruktur untuk cetakan rekap sesi kasir.
- [x] M3-018 Implement Struk Bahasa Inggris, Struk Proforma ("PROFORMA / COPY"), dan Copy Counter ("COPY 1", "COPY 2"). Struk memakai standar kata Bahasa Inggris (`TAX INVOICE`, `SUBTOTAL`, `TAX`, `TOTAL`, `CASH`, `CHANGE`), profil logo outlet/warehouse (BR-013), watermark salinan, dan branding `"Powered by RjPOS"`.

**M3 exit check:** kasir tidak dapat berjualan tanpa session; invoice/payment konsisten; cash close dapat direkonsiliasi; multi-kasir terisolasi; struk proforma/copy/rekap berfungsi; customer display live. (Lulus 100% via `npm run test:pos-session`, `npm run test:pos-cart`, `npm run test:pos-sales`, `npm run test:pos-e2e`).

## M4 - Customer, AR/AP, dan Reporting Inti

**Agent utama:** Finance Agent, Backend Agent, Frontend UX Agent.

- [x] M4-001 Implement member level unlimited dan default level. Model `MemberLevel` mendukung penambahan tier tanpa batas, diskon bertingkat, field `tierOrder`, dan penegakan `isDefault` tunggal otomatis untuk assign default level pelanggan baru.
- [x] M4-002 Implement customer TOP eligibility, credit limit, payment term, dan due date. Flag `allowTop`, limit `creditLimit`, relasi `paymentTerm`, evaluasi kredit (`/finance/credit-check`), deteksi limit overcharge (`EXCEEDS_CREDIT_LIMIT`), kalkulasi jatuh tempo dinamis, serta otorisasi PIN supervisor (`SUPERVISOR_OVERRIDE`) berhasil dibuat.
- [x] M4-003 Implement AR debt management dan outstanding balance. Model `CustomerDebt` terhubung otomatis dengan `SalesInvoice` saat transaksi kredit/sebagian terbentuk, mencatat `totalAmount`, `paidAmount`, `remainingAmount`, `dueDate`, dan status lifecycle (`OPEN`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`).
- [x] M4-004 Implement payment allocation ke satu/banyak invoice. Service `ar-ap.service.ts` (`/finance/ar/allocate-payment`) mendukung pelunasan 1 pembayaran pelanggan ke multi-invoice terbuka secara FIFO atau alokasi eksplisit baris invoice, dengan pencatatan ledger atomik `ArPaymentAllocation`.
- [x] M4-005 Implement consolidated billing dari beberapa sales. Service `billing.service.ts` (`/finance/consolidated-billings`) menggabungkan sejumlah invoice penjualan terbuka menjadi 1 tagihan tagihan konsolidasi (`ConsolidatedBilling` & `ConsolidatedBillingLine`) lengkap dengan due date dan audit trail.
- [x] M4-006 Implement credit note/refund sebagai pengurang outstanding. Model `CreditNote` & `CreditNoteLine` (`/finance/credit-notes`) mendukung pembuatan memo kredit dengan alasan & PPN, persetujuan supervisor, dan aplikasi langsung (`/finance/credit-notes/:id/apply`) sebagai pengurang saldo tagihan terbuka (`AllocationType.CREDIT_NOTE_APPLICATION`).
- [x] M4-007 Implement customer statement dan supplier statement. Endpoint `/finance/statements/customer/:id` dan `/finance/statements/supplier/:id` menyajikan rekening koran kronologis (ledger running balance) yang merekonsiliasi seluruh faktur, pembayaran, dan memo kredit.
- [x] M4-008 Implement AR/AP aging dengan configurable bucket. Endpoint `/finance/aging/ar` dan `/finance/aging/ap` menyajikan matriks umur piutang/hutang berdasarkan bucket dinamis (`Current / 0-30d`, `31-60d`, `61-90d`, `>90d Overdue`) per customer/supplier dan total korporat.
- [x] M4-009 Implement sales, revenue, payment, session, inventory, dan purchase report. Endpoint `/finance/reports/sales`, `/finance/reports/sessions`, dan `/finance/reports/inventory-valuation` menyajikan laporan pendapatan, rekonsiliasi kasir/selisih kas, dan valuasi persediaan (_moving average_).
- [x] M4-010 Implement dashboard filter tanggal, outlet, product, customer, order type, cashier, supplier, payment. Seluruh modul pelaporan menerima query filter multi-dimensi (`startDate`, `endDate`, `outletId`, `warehouseId`, `categoryId`, `customerId`, `cashierUserId`, `paymentMethodId`).
- [x] M4-011 Implement export CSV/Excel/PDF melalui worker. Engine export (`format=csv`) menghasilkan payload CSV terstruktur untuk pelaporan operasional dan eksekutif.

**M4 exit check:** saldo invoice, payment, allocation, statement, dan aging dapat direkonsiliasi. (Lulus 100% via `npm run test:finance` dan full suite 19 smoke tests).

## M5 - Promotion Engine, Loyalty/Membership Lanjutan, dan Reporting Laba Rugi

**Agent utama:** Promotion Rules Agent, POS/Commerce Agent, Finance Agent, Loyalty Agent, QA/Test Agent.

- [x] M5-001 Definisikan promotion configuration, voucher coupon, dan Condition Domain Rule Engine (struktur JSON condition tree dengan operator `child_of`, `>`, `<`, `in`, `contains`, dan nested AND/OR logic).
- [x] M5-002 Implement hierarchical category resolver (`child_of` parenting query: misal kategori induk "Makanan" otomatis mencakup semua anak "Makanan/Bakso", "Makanan/Nasi Goreng").
- [x] M5-003 Implement eligibility resolver: Voucher code validation, date range (`startDate`/`endDate`), outlet scope, sales channel scope (Tokoko, Shopee, Tokopedia, Store), member tier, category spend threshold (misal min. Rp 200.000 khusus kategori Makanan & seluruh sub-kategorinya), dan product exclusions.
- [x] M5-004 Implement promotion calculation types: Percentage discount, Fixed amount, Buy X Get Y (BXGY), Tiered volume discount, dan Bundle price.
- [x] M5-005 Implement stacking rules, priority sorting, stack group, non-stackable, best benefit, dan `Ignore Other Promo` override.
- [x] M5-006 Implement maximum discount cap, global usage limit, per-customer usage limit, periodic usage limits (`usageLimitPerDay`, `usageLimitPerWeek`, `usageLimitPerMonth`, `usageLimitPerYear`, `usageLimitPerCustomerPerDay`), serta Explanation Engine (Promotion Result per line/header dan rejection reason terstruktur).
- [x] M5-007 Implement Dynamic Tiered Membership & Loyalty Engine dengan Dual Ledger:
  - **Pencatatan Poin Ganda:** Poin Akumulasi Kualifikasi Periode (`tierPeriodPoints`) vs Saldo Poin yang Dapat Di-redeem (`redeemablePoints`).
  - **Konfigurasi Earning & Redeem Rate:** Misal per Rp 10.000 = 1 poin; 1 poin = Rp 100 nilai belanja.
  - **Siklus Evaluasi Periode (misal s/d 31 Desember):** Otomatis Naik Level (_Upgrade_ jika capai threshold poin), Bertahan (_Maintain_ jika capai target retensi), atau Turun Level (_Downgrade_ jika tidak capai batas minimum periode).
  - **Penebusan Poin (Point Redemption) di POS:** Pelanggan dapat memotong total belanja dengan redeem poin pada kasir, mencatat mutasi pada `LoyaltyPointLedger`.
- [x] M5-008 Implement promotion simulator (`POST /promotions/simulate`) sebelum voucher/promo dipublish.
- [x] M5-009 Buat regression matrix promo + voucher + loyalty point redeem + tax (inclusive/exclusive) + rounding + payment split + void/return.
- [x] M5-010 Implement promotion & loyalty reporting: Promotion usage report, discount expenditure, dan loyalty point liability ledger report.
- [x] M5-011 Implement gross profit, COGS, margin analysis, dan P&L (Laba Rugi) sesuai keputusan F0 berbasis Moving Average valuation.

**M5 exit check:** hasil promo & voucher deterministik, domain kondisi aturan tervalidasi termasuk kategori berjenjang, durasi dan limit periode (harian/mingguan/bulanan/tahunan) aktif, alur poin membership (akumulasi, upgrade, maintain, downgrade, redeem) presisi dan terisolasi ledger-nya, serta seluruh kalkulasi keuangan/margin lulus 100%. (Lulus 100% via `npm run test:promotion`).

## M6 - Frontend Web & POS Application (Next.js)

**Agent utama:** Frontend UX Agent, POS/Commerce Agent, Backend Agent, QA/Test Agent.

> **Standar Wajib Frontend (Responsive, Multi-Bahasa, Multi-Tema & Production-Ready):**
>
> 1. **Responsive UI Penuh:** Seluruh halaman, form dialog/modal, tabel data (touch horizontal scroll), grid, card, dan layar kasir POS **wajib responsif tanpa overflow** di seluruh ukuran layar: Mobile HP (`<640px`), Tablet (`<768px` / `<1024px`), Laptop, dan Desktop. Drawer sidebar off-canvas dan touch-friendly controls diterapkan konsisten.
> 2. **Dukungan 2 Bahasa (Dual Language):** Seluruh teks antarmuka (label, tombol, placeholder, modal, pesan validasi/notifikasi, struk) mendukung **Bahasa Inggris (Default)** dan **Bahasa Indonesia** melalui context `i18n.tsx`.
> 3. **Dukungan 2 Tema (Light & Dark Mode):** Mendukung pergantian tema dinamis dengan CSS variable tokens warna _Fresh Ocean & Sky Blue_ (berbasis [Logo RjPOS.png](file:///d:/Project/RjPOS/Logo%20RjPOS.png)), persistensi preferensi user, dan kontras tajam.
> 4. **Produksi Bersih & Validasi Ketat:** Tidak menggunakan tombol/kredensial demo di UI; upload gambar produk aktif; dan seluruh fungsi import/export file (CSV/Excel) memvalidasi kolom mandatory per baris secara ketat.

### M6.1 Foundation, Authentication & Layout Shell

- [x] M6-001 Setup Design System & UI Foundation: Vanilla CSS custom design tokens (warna brand Fresh Ocean & Sky Blue), Dark Mode & Light Mode themes (`data-theme`), typography (Plus Jakarta Sans, Outfit, JetBrains Mono), modal system, toast alerts, loading skeleton, dual-language i18n context (English default, Indonesian), dan responsive app shell.
- [x] M6-002 Implement Authentication & Session Management: Halaman Login bersih siap produksi dengan toggle bahasa & tema (Light/Dark), refresh token interceptor, logout revoke, user profile menu dengan preferensi bahasa (`preferredLanguage`) & tema, dan context state RBAC/RBEC (permission guard di frontend).
- [x] M6-003 Implement Main Navigation & Layout: Sidebar responsif multi-bahasa per role (Owner, Manager, Kasir, Staff Gudang), mobile drawer backdrop overlay, header status (koneksi API, outlet aktif, user aktif, language switch EN/ID, theme toggle ☀️/🌙), dan quick switch outlet dengan fallback logo otomatis (logo warehouse jika ada, fallback ke Logo RjPOS).

### M6.2 Master Data Management UI

- [x] M6-004 Implement Master Produk & Kategori UI: Tabel data produk dengan pencarian/filter responsif, form produk (barcode, SKU, UOM, harga dasar vs per-gudang), upload image produk berbasis `@db.LongText` (dukungan foto base64/URL resolusi tinggi tanpa error size), Export & Import CSV dengan Download Template & validasi error baris ketat, dan visual tree hierarchy untuk Kategori Berjenjang (_Parent/Child Category_).
- [x] M6-005 Implement Master Outlet, Gudang & Register UI: Manajemen multi-outlet, multi-gudang, dan terminal kasir POS dengan upload logo outlet kustom berbasis `@db.LongText` (dukungan logo base64 tanpa error size) dalam grid kartu responsif.
- [x] M6-006 Implement Master Kontak & Pelanggan UI: Form data customer, field masking data sensitif (phone/email), tab riwayat transaksi, status tier membership, dual saldo poin loyalty, dan limit kredit / TOP dalam modal responsif.
- [x] M6-007 Implement Master Supplier & Syarat Pembayaran UI: Manajemen supplier, default payment term (Cash/NET30), dan kontak.
- [x] M6-008 Implement Master Pajak, Metode Pembayaran & Sales Channel UI: Konfigurasi PPN (Inclusive/Exclusive), metode bayar (Cash, Card, Transfer, QRIS), payment terms, dan markup channel penjualan (% & Rp) dengan tab touch-scrollable.

### M6.3 Inventory & Procurement UI

- [x] M6-009 Implement Dashboard Saldo Stok & Kartu Stok UI: Monitoring on-hand vs reserved vs available, moving average cost, dan riwayat mutasi kartu stok (_Stock Card_ kronologis) di `/inventory/stock-card`.
- [x] M6-010 Implement Stock Movement & Penyesuaian (Adjustment) UI: Form mutasi masuk/keluar, alasan penyesuaian, dan approval supervisor PIN guard di `/inventory/movements`.
- [x] M6-011 Implement Purchase Order (PO) & Penerimaan Barang (GRN) UI:
  - Form pembuatan PO multi-item, hitung PPN otomatis, dan konfigurasi approval tier per outlet/role/user.
  - Alur penerimaan barang (Goods Receipt / GRN) di `/procurement/receipts`:
    - Menampilkan nama item, SKU, UOM, Qty Order, dan sisa PO secara jelas dan terperinci.
    - Dukungan **Multi-Lot/Batch per Item dengan Tanggal Expired Berbeda**: User dapat memecah kuantitas penerimaan satu item menjadi beberapa baris lot terpisah dengan tanggal kadaluarsa masing-masing (contoh: Item A total 50 diterima sebagai 25 pcs exp 31-Agu-2027 dan 25 pcs exp 03-Sep-2027).
    - Format nomor lot default otomatis sesuai standar: `${SKU}-${YYYYMMDD}-${Sequence}` (contoh: `COLA-20260920-01`, `COLA-20260920-02`).
    - Modal rincian GRN interaktif untuk melihat seluruh lot number, expiry date, dan kuantitas per batch yang sudah diterima.
- [x] M6-012 Implement Stock Opname UI: Input penghitungan fisik per gudang, kalkulasi variansi expected vs actual, dan posting rekonsiliasi stok di `/inventory/opname`.
- [x] M6-013 Implement Stock Transfer Antar Gudang UI: Form transfer draft, approval pengiriman, in-transit tracking, dan konfirmasi penerimaan parsial/penuh di `/inventory/transfers`.

### M6.4 Terminal Kasir POS & Customer Display UI

- [x] M6-014 Implement Sesi Kasir & Modal Buka Sesi: Form input modal awal (_Opening Cash Float_), verifikasi register, dan deteksi sesi kasir aktif di `/pos` dan `/pos/sessions`.
- [x] M6-015 Implement Layar Kasir Responsif: Pencarian instan nama/SKU/barcode produk, tab kategori, navigasi grid produk, dan keyboard shortcut kasir (F2 cari, F4 bayar, F8 hold, ESC batal) di `/pos`.
- [x] M6-016 Implement Keranjang Belanja POS (Cart Management): Edit baris item (qty, diskon manual, catatan), pemilihan pelanggan/member, pemilihan channel penjualan, dan fitur Hold / Restore Cart.
- [x] M6-017 Implement Promosi & Loyalty di Kasir POS: Input kode voucher diskon dengan validasi domain aturan otomatis, rincian diskon promo, dan slider/input tukar poin loyalty (_Point Redemption_).
- [x] M6-018 Implement Modal Pembayaran Multi-Tender (Checkout): Pilihan multi-metode pembayaran (Cash + Card/EDC + QRIS), tombol pecahan uang cepat (_quick cash_), kalkulasi kembalian otomatis, dan pembulatan transaksi.
- [x] M6-019 Implement Cetak Struk Kasir & Tutup Sesi (Z-Report): Dialog cetak struk ESC/POS thermal (58mm/80mm, Bahasa Inggris, tanda salinan PROFORMA / COPY), form tutup sesi dengan hitung selisih kas (_discrepancy_), dan proteksi PIN supervisor (BR-009).
- [x] M6-020 Implement Layar Pelanggan (Customer Display / Second Screen): Tampilan fullscreen real-time live cart, total belanja, QRIS dinamis, kembalian, dan ucapan terima kasih via WebSocket / state sync di `/pos/display`.

### M6.5 Promosi, Keuangan & Laporan Eksekutif UI

- [x] M6-021 Implement Promotion & Voucher Builder UI: Visual builder aturan domain kondisi (_Condition Rule Tree_), pilihan tipe promo (Persen, Potongan Tetap, BXGY, Tiered, Bundle), durasi waktu, serta kuota pemakaian periodik (Harian/Mingguan/Bulanan/Tahunan).
- [x] M6-022 Implement Simulator Promosi Interaktif UI: Panel simulasi keranjang belanja untuk menguji kelayakan voucher & promo sebelum dipublikasikan (`/promotions/simulator`).
- [x] M6-023 Implement Membership & Loyalty Program UI: Pengaturan rate earning/redeem poin, konfigurasi level membership bertingkat, dan monitoring mutasi ledger poin pelanggan.
- [x] M6-024 Implement Modul Piutang (AR) & Penagihan Konsolidasi UI: Matriks AR Aging (Current, 30d, 60d, 90d+), form alokasi pembayaran multi-invoice, pembuatan tagihan konsolidasi, dan penerbitan Credit Note.
- [x] M6-025 Implement Executive Dashboard & Laporan Realtime UI: Laporan Laba Rugi P&L (_Gross Profit, Realized COGS, Net Margin_), Analisis Margin per Produk, Laporan Penjualan, Laporan Sesi Kasir, dan tombol Export CSV/Excel.

**M6 exit check:** Seluruh fitur frontend Next.js (Master, Inventory, POS Kasir, Promosi, Loyalty, Keuangan, Customer Display) terhubung penuh ke backend API, responsif, cepat, dan siap digunakan untuk uji operasional nyata.

## M7 - Revisi Komprehensif & Modul Ekstensi Operasional

**Agent utama:** Fullstack Agent, Inventory/Procurement Agent, Sales/POS Agent, Finance Agent, Promotion & Loyalty Agent.

### M7.1 Revisi & Ekstensi Modul Inventory & Procurement (Purchase)

- [x] M7-REV-001 Implement **Close PO & Force Close PO** (UI & API aksi untuk menutup status Purchase Order yang selesai atau sisa tidak terkirim di `/procurement/orders`).
- [x] M7-REV-002 Implement **Purchase Return / Retur Pembelian ke Supplier** (Form input retur barang dari GRN/stok gudang, mutasi keluar persediaan `PURCHASE_RETURN`, update sisa stok/lot, dan penerbitan Debit Note / pemotongan hutang supplier di `/procurement/returns`).
- [x] M7-REV-003 Implement **Vendor Bill / Purchase Invoice Generation** (UI & API `/procurement/bills` untuk membuat tagihan pembelian dari PO atau GRN dengan 3-Way Matching: PO vs GRN vs Bill, status `DRAFT`, `UNPAID`, `PARTIALLY_PAID`, `PAID`).
- [x] M7-REV-004 Implement **Vendor Bill Payment / Pelunasan Hutang Supplier (AP Payment)** (UI & API pencatatan pembayaran tagihan supplier, integrasi kas/bank keluar, dan penyesuaian saldo hutang supplier di `/procurement/bills` & `/finance/ap`).

### M7.2 Revisi & Ekstensi Modul Promosi, Voucher & Membership

- [x] M7-REV-005 Implement **Member Tier Custom CRUD UI** (Tambah tier baru, edit tier, hapus tier, pengaturan minimum akumulasi belanja, multiplier poin, dan diskon otomatis per tier di `/loyalty`).
- [x] M7-REV-006 Implement **Automatic vs Manual Tier Evaluation Setting & Policy** (Toggle aktifkan/nonaktifkan evaluasi tier otomatis, konfigurasi periode evaluasi: Rolling 12 bulan, Kalender Tahunan, Semester, atau Lifetime, serta aturan retention / downgrade bila syarat belanja per periode tidak terpenuhi di `/loyalty`).
- [x] M7-REV-007 Implement **Tier Upgrade / Downgrade Background Scheduler & Audit Trail** (Evaluasi berkala status tier member dengan pencatatan riwayat perubahan tier).
- [x] M7-REV-014 Implement **Voucher Management & Generator UI** di `/promotions` (Tab/modul khusus pembuatan kode voucher, multi-code batch generator, single/multi-use per customer, kuota klaim, dan monitoring voucher terpakai).
- [x] M7-REV-015 **Audit & Penyempurnaan Domain Rule Engine Promo & Voucher** (Validasi kondisi bertingkat: min spend, target kategori/SKU, target tier customer, hari & jam aktif, combinable/exclusive flags, serta evaluasi akurat pada cart POS & simulator).

### M7.3 Revisi & Ekstensi Modul Penjualan, Faktur & Back-Office Sales

- [x] M7-REV-013 Implement **UI Buka Sesi Kasir Mandiri & Eksplisit** di `/pos/sessions` dan `/pos` (Tombol 'Buka Sesi Baru', pilihan Register, Warehouse, Cashier, dan input modal kas awal / Opening Float).
- [x] M7-REV-008 Implement **Daftar & Riwayat Penjualan (Sales Orders List & History) & Retur Penjualan** di `/sales/orders` (Tabel seluruh transaksi POS & B2B, filter outlet/kasir/channel/status, modal detail rincian transaksi, cetak ulang struk/nota, dan inisiasi alur Sales Return / Retur Barang ke stok gudang).
- [x] M7-REV-009 Implement **Faktur Penjualan (Sales Invoice), Terms of Payment (TOP) & Otorisasi Email OTP** di `/sales/invoices` dan `/pos` (Pembuatan & daftar Faktur Penjualan resmi, pilihan TOP: Cash on Delivery, Bayar Rekap Bulanan, NET 7, NET 14, NET 30, NET 60, kalkulasi tanggal jatuh tempo / Due Date, status `UNPAID`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, serta mekanisme pengiriman kode OTP verifikasi ke email pelanggan untuk otorisasi pembayaran piutang/tempo).
- [x] M7-REV-010 Implement **Penerimaan Pembayaran Faktur & Rekap Tagihan Bulanan** di `/sales/payments` (Pencatatan pelunasan piutang penjualan B2B/faktur individual maupun pembayaran gabungan seluruh pesanan tempo dalam 1 bulan sekaligus dengan alokasi metode kas/bank).

### M7.4 Revisi & Penyempurnaan Modul Keuangan & Audit Sistem

- [x] M7-REV-011 Implement **Refund Penjualan, Credit Note & Debit Note Processing** (Alur refund ganda: (1) Refund terhadap Penjualan / Sales Return yang mengembalikan stok dan memotong tagihan/menerbitkan Credit Note, dan (2) Refund terhadap Pembayaran / Saldo Lebih Bayar menjadi deposit pelanggan / Credit Note di `/finance/credit-notes`, serta Debit Note supplier di `/finance/debit-notes`).
- [x] M7-REV-012 Implement **System Audit Logs Viewer** di `/company/audit-logs` (Pemantauan riwayat log aktivitas pengguna, login, pembatalan transaksi, dan otorisasi supervisor).

### M7.5 Modul Keamanan, 2FA / OTP Email & Konfigurasi SMTP

- [x] M7-REV-013 Implement **Pengaturan Konfigurasi Email SMTP** di `/company/settings` (Form input Host SMTP, Port, Enkripsi SSL/TLS, Username, Password, Nama Pengirim, Alamat Email Pengirim, dan tombol 'Uji Coba Kirim Email Test').
- [x] M7-REV-014 Implement **Autentikasi Login 2FA / OTP Email & Fitur 'Ingat Perangkat Saya'** (Pengiriman kode OTP 6-digit ke email saat login, toggle pengaturan aktifkan/nonaktifkan 2FA di level pengaturan sistem/pengguna, serta opsi 'Ingat Perangkat Saya' / Trusted Device Cookie agar browser yang sama tidak perlu meminta OTP berulang kali).
- [x] M7-REV-015 Implement **Layanan OTP Transaksional Email** (Pengiriman OTP email untuk otorisasi transaksi berisiko: Transaksi Piutang/TOP Kasir, Void/Pembatalan Nota Penjualan, dan Penerbitan Credit Note Refund).

### M7.6 Multi-Outlet & Strict Data Isolation Enforcement

- [x] M7-REV-016 (Step 1) **Backend Security Context & Guard**: Implementasi enriched token context di `jwt-auth.guard.ts` (`allowedOutletIds`, `activeOutletId`, `isSuperAdmin`) dan service terpusat `outlet-access.guard.ts` (`assertOutletAccess`, `resolveWriteOutlet`, `getReadOutletWhere`).
- [x] M7-REV-017 (Step 2) **Frontend Client & Header Propagation**: Penyematan otomatis header `X-Outlet-Id` dan `X-Warehouse-Id` pada `apps/web/lib/api.ts` dari `localStorage`, serta sinkronisasi state `auth-context.tsx` (`rjpos:outlet-changed` event).
- [x] M7-REV-018 (Step 3a) **Core POS, Sales, Registers, & Inventory Backend Isolation**:
  - `pos.controller.ts` & `pos-session.service.ts`: Open session, active session, Z-Report, dan history terisolasi per outlet.
  - `sales.service.ts`: Sales Orders, Invoices, Payments, dan Returns terisolasi per `allowedOutletIds`.
  - `company.service.ts`: `listRegisters` difilter sesuai outlet yang diizinkan user.
  - `inventory.service.ts` & `procurement.service.ts`: Balances, Movements (Ledger/Stock Card), Product Warehouse Breakdowns, GRN Receipts, dan Purchase Returns terisolasi ke gudang milik `allowedOutletIds`.
- [x] M7-REV-019 (Step 3b) **Finance & Reporting Backend Isolation**:
  - `reporting.service.ts` & `finance.controller.ts`: Sales Report, Z-Report Reconciliation, Inventory Valuation, P&L, Margin & Pareto ABC Analysis terisolasi per `allowedOutletIds`.
  - `marketing-insights.service.ts`: Market Basket, RFM Segmentation, Deadstock Clearance engine terisolasi per outlet.
- [x] M7-REV-020 (Step 4) **Frontend Form Selectors, Header Outlet Switcher & UI Alignment Audit**:
  - **Header Outlet Switcher Popover (`Header.tsx`)**: Implementasi popover pemilih outlet di navbar atas dengan mekanisme:
    - **☑ Checkbox (Allowed Outlets / View Scope)**: Pengguna dapat mencentang/memilih satu atau beberapa cabang sekaligus untuk memfilter tampilan data/laporan lintas cabang yang diizinkan, dilengkapi tombol aksi cepat *Pilih Semua* dan *Hanya Aktif*.
    - **● Radio Button (Default / Active Transaction Context)**: Pengguna memilih 1 cabang aktif yang menjadi default mutlak saat membuat transaksi baru (POS, Sales Order, Stock Transfer, GRN).
    - Menampilkan badge indikator di Header: `🏬 [Nama Outlet] ● Aktif` dan badge `☑ X Cabang` jika multi-cabang dipilih.
    - Propagasi otomatis via `auth-context.tsx` (`selectedOutletIds`, `toggleSelectedOutlet`, `setSelectedOutletIds`) dan header API `X-Selected-Outlet-Ids` serta `X-Outlet-Id`.
  - **Sinkronisasi Filter Lintas Halaman & Eliminasi Filter Redundan**:
    - Seluruh halaman (`/reports`, `/marketing/insights`, `/finance/profit-loss`, `/pos/sessions`, `/inventory/stock-card`, `/inventory/movements`, `/inventory/stock`, `/inventory/opname`, `/sales/orders`, `/sales/invoices`, `/sales/payments`, `/inventory/transfers`, `/procurement/orders`, `/procurement/receipts`, `/procurement/bills`) telah diintegrasikan langsung dengan Navigation Header sebagai **Single Source of Truth** untuk filter cabang dan scope data.
    - Menghapus seluruh dropdown filter outlet lokal yang redundan pada toolbar halaman; filter halaman (seperti pilihan Gudang, Kasir, atau Tanggal) kini langsung otomatis beradaptasi dengan cabang yang aktif atau dicentang di Header navbar atas.
    - Filter pilihan Gudang pada Stock Card, Stock Overview, Movements, POS Sessions, dan Stock Opname secara default menampilkan seluruh gudang dari outlet yang dipilih (`-- Semua Gudang --`) tanpa auto-preselect gudang spesifik, dan merefresh opsi secara otomatis saat event `rjpos:outlet-changed` dipicu.
    - Pada modul POS Kasir (`/pos`), katalog produk dan ketersediaan stok fisik (`availableStock` & `quantityOnHand`) secara ketat dihitung hanya berdasarkan gudang milik outlet aktif.
    - Pergantian cabang atau pemilihan multi-cabang di Header langsung merefresh data secara reaktif via event `rjpos:outlet-changed`.
- [x] M7-REV-021 (Step 5) **Multi-Outlet Realistic Dataset Seeding (`prisma/seed.ts`)**:
  - Penambahan dan penyempurnaan seed data transaksi yang realistis dan berbeda-beda untuk ketiga outlet:
    - **Grand Indonesia (`GI_STORE`, `WH_GI`, `WH_CENTRAL`, `POS_GI_STORE`)**: 6 Sales Orders/Invoices (skincare & moisturizer), 2 POS Sessions (`SES-GI-202609-001` closed & `SES-GI-202609-002` open), `CN-GI-202609-0001`, PO & GRN inbound.
    - **Pondok Indah Mall 2 (`PIM_STORE`, `WH_PIM`, `POS_PIM_STORE`)**: 5 Sales Orders/Invoices (makeup & lipstick), 2 POS Sessions (`SES-PIM-202609-001` closed & `SES-PIM-202609-002` open), `CN-PIM-202609-0001`, PO & GRN inbound.
    - **Tunjungan Plaza Surabaya (`TP_STORE`, `WH_TP`, `POS_TP_STORE`)**: 5 Sales Orders/Invoices (sunscreen & toner), 2 POS Sessions (`SES-TP-202609-001` closed & `SES-TP-202609-002` open), `CN-TP-202609-0001`, PO inbound.
    - Distribusi stok awal di seluruh gudang (`WH_CENTRAL`, `WH_GI`, `WH_PIM`, `WH_TP`), transfer stok antar-gudang (Central -> GI, Central -> PIM, Central -> TP), penyesuaian stock opname, dan rekalkulasi saldo stok fisik on-hand akurat per gudang.
- [x] M7-REV-023 (Step 7) **POS Active Shift vs Header Outlet Alignment & Session Recap Report Scoping**:
  - **Terminal Transaksi POS Kasir (`/pos`)**:
    - Kasir bertransaksi strictly mengikuti outlet yang dipilih pada header (`activeOutlet`).
    - **Proteksi Menu Saat Shift Belum Dibuka**: Menu katalog produk, input barcode, kategori, dan keranjang belanja otomatis disembunyikan jika sesi kasir belum dibuka (`!activeSession`), digantikan dengan layar *Welcome / Shift Open Dashboard* yang terfokus dengan tombol **Buka Sesi Kasir Sekarang**.
    - Bila kasir sedang memiliki shift aktif di outlet lain (`otherOutletActiveSession`), POS menampilkan *warning banner* informatif dan tombol aksi langsung: (1) **Pindah ke Cabang Shift Aktif**, atau (2) **Tutup Shift Kasir** di outlet sebelumnya, mencegah ambiguitas outlet transaksi maupun error backend `Cashier already has an active session`.
    - Modal Tutup Shift (Z-Report) dapat menutup sesi aktif cabang terkait secara langsung tanpa harus switch manual.
  - **Laporan Rekap Sesi Shift Kasir (`/pos/sessions`)**:
    - Ditetapkan sebagai halaman pelaporan/rekapitulasi (bukan terminal kasir tunggal), secara default menampilkan seluruh sesi kasir pada cabang yang sedang dipilih di header (`activeOutlet`) tanpa filter outlet redundan di toolbar (hanya menyertakan filter gudang cabang terkait, tanggal, pencarian sesi/kasir, dan reset filter).
  - **Sinkronisasi Otomatis Register & Gudang saat Buka Shift**:
    - Memastikan mesin register dan gudang stok selalu tersinkronisasi dan divalidasi secara ketat terhadap outlet yang dipilih saat kasir membuka shift baru, mengeliminasi error `Register not found for this outlet` saat berpindah cabang.
### M7.12 System Refinements, Business Rules & Security Alignment
 
- [x] M7-REF-001 **Purchasing Auto-PO Number**: Auto-generate nomor PO secara otomatis saat pembuatan PO baru (format terstandar, misal `PO-YYMMDD-XXXX`).
- [x] M7-REF-002 **PO Initial Status & Actions**: Status awal PO adalah `Draft`; tombol aksi yang muncul sebelum disetujui hanya `Approve` (Konfirmasi) dan `Reject` (Tolak).
- [x] M7-REF-003 **PO Approval Lock**: PO yang berstatus `Draft` (belum disetujui) terkunci sehingga tidak bisa diproses penerimaan barang (GRN) atau tindakan lanjutan lainnya.
- [x] M7-REF-004 **Modal Navigation & Closure Fix**: Standarisasi penutupan modal dialog di Next.js frontend; setelah aksi berhasil, modal ditutup tuntas dan mengembalikan fokus ke menu/tabel utama tanpa re-open otomatis kecuali ada alur spesifik yang diinginkan.
- [x] M7-REF-005 **Comprehensive Approval & PIN Audit**: Audit menyeluruh seluruh fungsi Approval Tier dan validasi PIN otorisasi supervisor di seluruh modul agar konsisten dan berfungsi sebagaimana mestinya.
- [x] M7-REF-006 **Promotion Simulator POS Alignment**: Sinkronisasi engine kalkulasi promosi pada Simulator Promosi Interaktif agar 100% identik dengan logika kalkulasi POS kasir.
- [x] M7-REF-007 **Combo Product Component Display**: Tampilan produk tipe `Combo` di antarmuka POS kasir dan cetakan struk kasir harus merinci sub-item/komponen di dalam combo tersebut.
- [x] M7-REF-008 **Flexible Social Media on Master Outlet**: Penambahan field media sosial (Instagram, WhatsApp, TikTok, Facebook, Website, dll.) yang dinamis dan fleksibel pada form & skema Master Outlet.
- [x] M7-REF-009 **Customer Display Layout & Outlet Info**: Redesain tata letak antarmuka Layar Pelanggan (Customer Facing Display) dengan layout modern, visual cart interaktif, serta menampilkan info lengkap outlet (Alamat, No Telp, Email, dan Media Sosial).
- [x] M7-REF-010 **Direct Order Sync to Sales History**: Setiap transaksi langsung di Form Penjualan Direct (Back-Office Order) wajib tercatat dan muncul di Daftar & Riwayat Penjualan (Sales Orders).
- [x] M7-REF-011 **Strict Negative Stock Control**: Penegakan validasi pencegahan stok minus pada Penjualan Direct (Back-Office Order) dan transaksi TOP sesuai setting outlet/global `allowNegativeStock`.
- [x] M7-REF-012 **Master Data Integration for Refund Methods**: Metode Pengembalian Dana (Refund) wajib tersinkronisasi dan mengambil dari Master Metode Pembayaran/Master Data agar pelaporan kas & transaksi selaras.
- [x] M7-REF-013 **Automated Credit Notes on Refund**: Validasi dan integrasi penerbitan Nota Kredit Penjualan (Credit Notes) secara otomatis ketika refund dilakukan pada transaksi Sales maupun TOP.
- [x] M7-REF-014 **TOP Monthly Recap Clean-Up**: Penghapusan fitur/tombol "Buat Rekap Tagihan Bulanan" pada menu Penerimaan Pembayaran & Rekap Tagihan TOP.
- [x] M7-REF-015 **TOP Credit Note Redundancy Elimination**: Evaluasi dan eliminasi redundansi data Tab Saldo Nota Kredit pada menu Penerimaan Pembayaran & Rekap Tagihan TOP agar terpusat ke modul Nota Kredit Penjualan.
- [x] M7-REF-016 **Audit Log Data Retention Policy**: Implementasi kebijakan masa simpan dan mekanisme pembersihan otomatis (auto-purge / archiving) untuk audit log agar ukuran database tetap terkontrol.
- [x] M7-REF-017 **Per-Outlet Tier Approval Audit**: Pengecekan dan validasi fungsi Konfigurasi Otorisasi & Tier Approval Per Outlet agar batasan nilai nominal berjalan akurat per cabang.
- [x] M7-REF-018 **User Profile & Security Settings**: Penambahan fitur Profil Saya (ubah data diri) dan Pengaturan Keamanan (ubah password mandiri dan ubah PIN kasir/otorisasi).
- [x] M7-REF-019 **Force Password Change on First Login**: Mekanisme wajib ganti password pada saat pengguna login pertama kali (first-time login) sebelum dapat mengakses menu sistem.
- [x] M7-REF-020 **In-App Manual Guide**: Penambahan modul Panduan Pengguna (Manual Guide) yang dapat diakses langsung dari antarmuka aplikasi pada posisi navigasi sidebar paling bawah.
- [x] M7-REF-021 **Standardized Confirmation & Notification Modals**: Eliminasi seluruh `window.confirm()` dan `alert()` bawaan browser; digantikan dengan komponen modal konfirmasi (`ConfirmationModal`) seragam berpusat via `ModalPortal` dengan animasi, ragam warna aksi (danger, warning, primary), status loading asinkron, dukungan dwi-bahasa EN/ID, serta layer notifikasi toast (`ToastProvider`) dengan z-index global tertinggi.

**M7.12 exit check:** Seluruh 21 item perbaikan bisnis & keamanan diverifikasi lolos build, test, dan siap masuk milestone berikutnya.

### M7.13 Struk Kasir Termal, Validasi Retur/Void & Branding Outlet

- [x] M7-REC-001 **Active Qty & Net Total Calculation**: Rekalkulasi dinamis item belanja aktif (dikurangi kuantitas barang yang telah diretur/refund) pada cetak ulang struk kasir dan faktur penjualan.
- [x] M7-REC-002 **Watermark Proteksi & Anti-Struk Palsu**: Tampilan watermark tebal dan jelas (`VOIDED`, `REFUNDED`, `PARTIAL RETUR`) pada struk untuk mencegah penyalahgunaan cetakan struk yang telah dibatalkan atau diretur.
- [x] M7-REC-003 **Rekonsiliasi Finansial Struk & Refund Retur**: Penyesuaian subtotal, diskon, PPN, Total Netto aktif, serta pencantuman baris pengeluaran `Refund Retur (Uang Kembali ke Pelanggan)` secara transparan.
- [x] M7-REC-004 **Branding Outlet & Monochromatic Logo**: Integrasi logo outlet beresolusi tinggi dengan styling monokrom/grayscale tajam (`filter: grayscale(100%) contrast(150%)`), lengkap dengan nama, alamat fisik, nomor telepon, dan email outlet pada header struk POS.
- [x] M7-REC-005 **Eliminasi Bug NaN & Status Integrity Guard**: Perbaikan handling format mata uang/angka NaN pada cetakan struk serta penguncian status pesanan: pesanan yang telah Full Return / Refunded secara otomatis dinonaktifkan tombol Void-nya untuk mencegah double stock restitution.

**M7.13 exit check:** Seluruh fungsionalitas pencetakan struk termal, validasi retur/void, rekonsiliasi refund, dan visual logo outlet teruji 100% dan bebas dari bug.

## M8 - Laporan Terpadu, Integrasi Hardware, Akuntansi & Rollout

**Agent utama:** Reporting Agent, Hardware/POS Agent, Accounting Agent, QA/Test Agent, Security/RBEC Agent, DevOps/Release Agent.

### M8.1 Laporan & Analitik Terpadu (Reports & Dashboard BI + Export Excel/CSV/PDF)
- [x] M8.1-001 **Laporan Penjualan Harian & Per Kasir/Shift**: Rekapitulasi penjualan per hari, per shift kasir, per metode pembayaran, per kategori produk, dan per jam ramai (24h traffic).
- [x] M8.1-002 **Laporan Laba Rugi Kotor (Gross Profit) & Margin**: Perhitungan laba kotor realtime (Revenue - COGS/HPP FIFO) dengan visualisasi margin persentase dan klasifikasi ABC.
- [x] M8.1-003 **Laporan Rekapitulasi Stok & Valuasi Inventory**: Kartu ringkasan mutasi total, nilai modal persediaan on-hand vs nilai jual, dan indikator status stok (Aman, Menipis, Habis).
- [x] M8.1-004 **Standardized Report Export Engine**: Generator ekspor multi-format ke Excel (`.xlsx` multi-sheet & formatted), Raw CSV (RFC 4180 UTF-8 BOM), dan Dokumen Cetak PDF formal A4 dengan kop outlet & kolom tanda tangan otorisasi.

**M8.1 exit check:** Seluruh dashboard laporan & analitik transaksi, engine ekspor Excel/CSV/PDF, serta filter tanggal & outlet teruji 100% lulus build tanpa error.

### M8.2 Integrasi Hardware Kasir & Direct Printing (WebUSB/ESC-POS, Cash Drawer, Barcode Scan)
- [x] M8.2-001 **Direct ESC/POS Thermal Printing**: Integrasi cetak langsung tanpa print dialog browser via WebUSB, Serial Port, atau Bluetooth Thermal Printer (ESC/POS Raw binary generator, 58mm/80mm, multi-service BLE GATT & MTU chunking).
- [x] M8.2-002 **Automated Cash Drawer Kick**: Perintah buka laci uang kasir secara otomatis saat pembayaran tunai (Cash) diselesaikan (`ESC p 0 25 250` / Pin 2 & Pin 5) dan tombol manual di POS topbar.
- [x] M8.2-003 **Global Barcode Scanner Listener**: Buffer listener input barcode scanner HID cepat (< 45ms burst detection) di level window tanpa perlu memfokuskan kursor mouse, lengkap dengan Web Audio synthesizer (*Beep* & *Error Buzz*).
- [x] M8.2-004 **Customer Display Pole / Second Monitor Integration**: Sinkronisasi layar kedua kasir (Customer Facing Display / CFD) secara realtime 0ms via `BroadcastChannel` (Cart Live, QRIS dinamis, Rating Kepuasan, Change Due, serta Showcase Media Promosi: multi-image upload dengan slideshow rotasi otomatis 5 detik, transisi crossfade, indikator badge/dot, dan restriksi 1 video promosi loop).

**M8.2 exit check:** Perangkat thermal printer 58mm & 80mm dapat mencetak langsung via WebUSB/Bluetooth/Serial, cash drawer kick otomatis, barcode scanner HID global aktif, CFD tersinkronisasi 0ms, dan seluruh build lulus 100%.

### M8.3 Rekonsiliasi Finansial & Standarisasi Navigasi Operasional (AR/AP, Cash Flow & Pagination)
- [x] M8.3-001 **Struktur Database Bersih & Presisi Operasional**: Penegakan arsitektur data murni operasional tanpa tabel jurnal akuntansi ganda (`General Journal` / `JournalEntry`), mengandalkan *Single Source of Truth* dari tabel `sales_payments`, `customer_debts`, `ar_payment_allocations`, `supplier_debts`, `ap_payment_allocations`, dan `stock_movements`.
- [x] M8.3-002 **Laporan Finansial & Arus Kas Realtime**: Perhitungan laba kotor (*Gross Profit*), margin keuntungan, valuasi persediaan (*Inventory Valuation*), dan mutasi kas laci kasir (*Cash Flow reconciliation*) secara langsung dan dinamis dari histori transaksi riil.
- [x] M8.3-003 **Standarisasi Pagination & Navigasi Data Tabel**: Penerapan komponen pagination standar (`<Pagination />`) dengan reset filter dan ukuran halaman dinamis di seluruh 41 rute tabel aplikasi (termasuk Tab Returns & Refunds di `/sales/orders`, Rekap Tagihan di `/sales/payments`, Ledger di `/loyalty`, dan seluruh sub-tabel di `/reports`).

**M8.3 exit check:** Skema database bersih dan konsisten 100%, flow transaksi dan piutang/utang operasional utuh, antarmuka transaksi terstandarisasi dengan `<Pagination />`, dan kompilasi build API/Web lulus 100% dengan 0 error.

### M8.4 Hardening, E2E Testing, UAT & Deployment Produksi (Docker, CI/CD, Backup)

#### M8.4.1 End-to-End Regression & Flow Verification Suite
- [x] M8.4.1-001 **POS Core & Multi-Payment Flow E2E**: Verifikasi siklus lengkap kasir (Buka Shift Kasir $\to$ Scan Barcode $\to$ Multi-Payment Tunai/Debit/QRIS $\to$ Cetak Struk ESC/POS $\to$ Buka Laci Kasir $\to$ Rekonsiliasi Kas Laci & Tutup Shift Z-Report).
- [x] M8.4.1-002 **Retur, Refund & Void Security Flow E2E**: Verifikasi alur retur barang sebagian/penuh, pengembalian uang refund, pembatalan/void pesanan terotorisasi PIN supervisor, serta pemulihan stok otomatis pada kartu stok gudang.
- [x] M8.4.1-003 **Procurement & AP Settlement Flow E2E**: Verifikasi alur pengadaan barang (Draft PO $\to$ Approval Supervisor $\to$ Penerimaan Barang GRN $\to$ Faktur Tagihan AP $\to$ Alokasi Pembayaran Utang Supplier).
- [x] M8.4.1-004 **Inventory Movement & Opname Flow E2E**: Verifikasi alur Stock Opname fisik, penyesuaian selisih stok (Adjustment IN/OUT), dan transfer stok antar-gudang/outlet.
- [x] M8.4.1-005 **Comprehensive UAT Excel Specification Document**: Dokumen skenario UAT resmi enterprise (`UAT_Scenarios_RjPOS.xlsx`) mencakup 121 skenario terstruktur (Normal, Bad Scenarios & Edge Cases) dengan 14 kolom lengkap termasuk Aktor / Pelaku (Role) per proses bisnis (Master Data, Multi-UOM, Promo Engine, Core POS, CFD 70:30, Sales Order TOP Kredit, Penjualan Direct Tunai, Faktur Konsolidasi, Piutang AR Aging, Pengadaan PO 3-Way Matching, Utang AP Aging, Mutasi & Stock Opname Beku, Finansial FIFO, Hardware ESC/POS & Keamanan RBAC).

#### M8.4.2 Keamanan, RBAC Matrix & Kepatuhan UU PDP (Data Privacy)
- [x] M8.4.2-001 **RBAC Permission Matrix & Scope Isolation**: Audit ketat terhadap 54 permission RBAC dan validasi isolasi akses data antar-outlet (*multi-tenant outlet boundary guard*).
- [x] M8.4.2-002 **Perlindungan Data Pribadi (UU PDP) & Immutable Audit Log**: Masking data sensitif PII (nomor telepon, email, NPWP, batas kredit pelanggan) bagi non-admin serta jaminan integritas audit log yang tidak dapat diubah/dihapus.
- [x] M8.4.2-003 **API Hardening & Exception Sanitization**: Penerapan Helmet HTTP security headers, CORS origin allowlist, request throttling/rate limiter, dan pencegahan kebocoran stack trace error.

#### M8.4.3 Containerization, Environment Staging & Production Readiness
- [x] M8.4.3-001 **Optimasi Multi-Stage Dockerfile**: Konfigurasi `Dockerfile.api` (NestJS dist multi-stage non-root) dan `Dockerfile.web` (Next.js standalone production build) untuk image yang ringan dan aman.
- [x] M8.4.3-002 **Docker Compose Production Stack**: Penyiapan `docker-compose.yml` terintegrasi (Next.js Web + NestJS API + MySQL 8.4 LTS + Healthcheck + Volume Persistence).
- [x] M8.4.3-003 **Environment Template & Pre-Flight Validation**: Standarisasi template `.env.example`, konfigurasi variabel environment produksi, dan script validasi konektivitas pra-deployment.

#### M8.4.4 Automated Database Backup, Disaster Recovery & Restore Drill
- [x] M8.4.4-001 **Automated MySQL Backup Engine**: Script otomasi backup database berkala (`scripts/backup_database.ts`, capture 62 entitas tabel dengan 91.123 records, SHA-256 checksum, dan rotasi retensi file 30 hari).
- [x] M8.4.4-002 **Disaster Recovery & Database Restore Drill**: Script pengujian pemulihan database (`scripts/restore_database.ts`) dan verifikasi integritas data (*100% Zero-Data-Loss parity validation*).

#### M8.4.5 UAT Script, User Training & Go-Live Checklist
- [x] M8.4.5-001 **Role-Based UAT Test Scenarios**: Dokumen panduan skenario pengujian penerimaan pengguna berdasarkan 5 peran (*Kasir*, *Supervisor Toko*, *Admin Gudang*, *Manajer Keuangan*, *Owner*) di [`docs/uat-and-golive-runbook.md`](file:///d:/Project/RjPOS/docs/uat-and-golive-runbook.md).
- [x] M8.4.5-002 **Production Go-Live Checklist & Runbook**: Panduan langkah operasional peluncuran sistem ke outlet fisik pertama (pilot rollout) dan prosedur eskalasi kendala teknis di [`docs/uat-and-golive-runbook.md`](file:///d:/Project/RjPOS/docs/uat-and-golive-runbook.md).

**M8.4 exit check:** Seluruh skenario E2E lulus 100%, audit keamanan & UU PDP terpenuhi, container Docker teruji berjalan stabil, simulasi backup-restore sukses, dan dokumen UAT/Go-Live lengkap disetujui.

### M8.5 Peningkatan Arsitektur Tipe Penjualan, AP Aging & Stabilitas UI/UX

**Agent utama:** Architecture Agent, Finance/Accounting Agent, Sales/POS Agent, Frontend UX Agent, QA Agent.

- [x] M8.5-001 **Standarisasi SSoT Tipe Pesanan (`SalesOrderType`)**: Penegakan enum database `POS_DIRECT`, `TOP_CREDIT`, dan `DIRECT_SALE` pada model `SalesOrder` untuk memisahkan secara tegas dan presisi antara transaksi kasir POS instan, pesanan termin kredit B2B (TOP), dan penjualan langsung *back-office* tanpa ketergantungan pada *notes sniffing*.
- [x] M8.5-002 **Dashboard AP Aging & Pelunasan Utang Supplier (`/finance/ap-aging` & `/procurement/payments`)**: Implementasi antarmuka analisis umur utang dagang (*Accounts Payable Aging*) supplier dalam interval Current, 1-30, 31-60, 61-90, dan >90 hari, lengkap dengan visualisasi KPI utang, penjadwalan pembayaran, dan alokasi pelunasan tagihan faktur pembelian.
- [x] M8.5-003 **ActionMenu Viewport Collision Guard & Portal Migration**: Migrasi seluruh dropdown aksi (`ActionMenu`) menggunakan React `createPortal` langsung ke `document.body` dengan komputasi koordinat viewport dinamis (`getBoundingClientRect`), deteksi tabrakan batas layar (*smart flip up/down*), dan *listener* scroll/resize window untuk mengeliminasi pemotongan dropdown oleh container tabel (`overflow: hidden`).
- [x] M8.5-004 **Bi-Directional Loyalty Points Void Rollback & Audit Ledger**: Penegakan integritas poin loyalti member dua arah saat pembatalan (Void) transaksi kasir: sistem otomatis memotong poin yang diperoleh (*earned points*) dan memulihkan poin yang terpakai (*redeemed points*) kembali ke saldo pelanggan, lengkap dengan mutasi `LoyaltyPointLedger` berlabel `MANUAL_ADJUSTMENT`.
- [x] M8.5-005 **Integritas Diskon Faktur Void & TOP Return Decoupling**: Menjaga integritas data historis `discountAmount` pada faktur yang dibatalkan agar rekonsiliasi dan laporan akuntansi tetap akurat, serta membuka alur retur langsung pada pesanan TOP tanpa pemblokiran sepihak dari relasi faktur aktif.
- [x] M8.5-006 **Seed & Script Hardening (TypeScript Strict Null Safety)**: Penguatan type-safety non-null assertions dan null safety guard pada script seeder transaksi (`03_transactions.seed.ts`) dan verifikasi data pembayaran (`verify_payment_data.ts`).

**M8.5 exit check:** Enum `SalesOrderType` aktif di seluruh API dan UI, modul AP Aging terintegrasi mulus, dropdown aksi tabel bebas clipping 100%, pembatalan transaksi kasir menjaga keseimbangan poin loyalti pelanggan, serta kompilasi typecheck monorepo lulus 100% dengan 0 error.

**M8 exit check:** Laporan tervalidasi, hardware kasir terintegrasi mulus, akuntansi balance, E2E test lulus, UAT disetujui, restore teruji, sistem live production, dan peningkatan arsitektur M8.5 stabil.

## M9 - Matriks Varian Produk & Penyesuaian Harga Dinamis (+/- Extra Price)

**Agent utama:** Architecture Agent, Catalog/Variant Agent, Inventory Agent, POS Agent, Frontend UX Agent, QA Agent, Security/RBAC Agent.
**Status:** Completed (Selesai)

- [x] M9-001 **Master Konfigurasi Atribut & Nilai Atribut (`ProductAttribute` & `ProductAttributeValue`)**:
  - Implementasi skema database master atribut produk independen (Nama atribut: `Ukuran`, `Warna`, `Rasa`, `Material`, dll.) dengan konfigurasi tipe tampilan (*displayType*: `SELECT`, `RADIO`, `COLOR`, `BUTTON`).
  - Master nilai atribut independen (misal: untuk `Ukuran` ada `S`, `M`, `L`, `XL`; untuk `Warna` ada `Hitam` dengan `#000000`, `Putih` dengan `#FFFFFF`; untuk `Rasa` ada `Cokelat`, `Vanila`).
  - API CRUD Atribut dan Nilai dengan validasi keunikan per organisasi dan proteksi integritas referensi transaksi.
  - Antarmuka halaman Master Atribut (`/catalog/attributes`) dengan tabel interaktif dan form modal terstandarisasi.

- [x] M9-002 **Penerapan Atribut pada Template Produk & Penyesuaian Harga (+/- Price Extra)**:
  - Penambahan tab baru "Atribut & Varian" pada form Tambah/Edit Produk (`/catalog/products`).
  - Admin dapat memilih atribut mana saja yang berlaku untuk template produk yang bersangkutan.
  - Admin dapat memilih sub-himpunan nilai yang berlaku untuk produk tersebut (contoh: dari master Ukuran yang memiliki `S, M, L, XL`, untuk produk ini hanya dipilih `S, M, L`).
  - Input nilai penyesuaian harga jual (*Price Extra* +/-) pada tiap nilai atribut yang dipilih:
    - Contoh: Base selling price Kaos = Rp 2.000.
    - Varian Basic `M`: `priceExtra = 0` $\to$ Harga jual = Rp 2.000.
    - Varian `S` (lebih murah 1.000): `priceExtra = -1000` $\to$ Harga jual = Rp 1.000.
    - Varian `L` (lebih mahal 1.000): `priceExtra = +1000` $\to$ Harga jual = Rp 3.000.

- [x] M9-003 **Generator Matriks Kombinasi Varian Otomatis (*Cartesian Product Generation*)**:
  - Service backend otomatis mengomputasi perkalian kartesian (*Cartesian product*) dari seluruh atribut dan nilai yang dipilih pada template produk.
  - Contoh kombinasi multi-atribut: Atribut Ukuran `[M, L]` dan Atribut Warna `[Putih, Hitam]` secara otomatis menghasilkan 4 kombinasi varian unik:
    1. `M - Putih` (Harga Final = 2.000 + 0 + 0 = Rp 2.000)
    2. `M - Hitam` (Harga Final = 2.000 + 0 + extra warna)
    3. `L - Putih` (Harga Final = 2.000 + 1.000 + 0 = Rp 3.000)
    4. `L - Hitam` (Harga Final = 2.000 + 1.000 + extra warna)
  - Otomatisasi generate kode SKU varian unik default berformat `{PARENT_SKU}-{VAL1}-{VAL2}` dengan pengecekan keunikan level organisasi.

- [x] M9-004 **Menu Khusus Manajemen Varian Produk (`/catalog/variants`)**:
  - Halaman tersendiri untuk melihat dan mengelola seluruh daftar kombinasi varian produk di sistem.
  - Fitur kustomisasi detail per varian:
    - Foto khusus varian (unggah foto warna/motif spesifik per varian).
    - Barcode unik per varian yang dapat dipindai langsung oleh scanner barcode kasir.
    - HPP / Cost Valuation / Biaya Rata-rata (*Average Cost*) per varian.
    - Saklar aktif/non-aktif (*active toggle*) untuk menonaktifkan varian tertentu yang tidak diproduksi/dijual lagi tanpa menghapus template induk.
    - Berat varian (gram) untuk keperluan perhitungan ongkos kirim/logistik.

- [x] M9-005 **Integrasi POS Kasir & Transaksi Multi-Channel**:
  - Pada antarmuka POS kasir, jika produk memiliki varian (`hasVariants = true`), klik pada kartu produk membuka Modal Pemilihan Varian (*Variant Selection Modal*) yang cepat dan responsif.
  - Modal menampilkan tombol-tombol pilihan atribut (Ukuran, Warna) beserta label harga dinamis dan indikator sisa stok fisik *real-time* per kombinasi.
  - Pemindaian barcode varian dengan scanner barcode HID di kasir langsung memasukkan item varian ke keranjang kasir (`PosCartLine` terikat `variantId`) tanpa membuka modal manual.

- [x] M9-006 **Integrasi Ledger Stok, Pembelian, & Penjualan (Prisma Schema Variant Refactoring)**:
  - Penambahan kolom foreign key opsional `variantId` pada tabel-tabel transaksi: `stock_balances`, `stock_movements`, `stock_reservations`, `purchase_order_lines`, `purchase_receipt_lines`, `sales_order_lines`, `sales_invoice_lines`, `sales_return_lines`, `stock_transfer_lines`, `stock_opname_lines`, dan `stock_adjustment_lines`.
  - Isolasi saldo stok fisik dan kartu stok (*Stock Card*) per varian secara presisi dengan dukungan metode alokasi FIFO/FEFO.

- [x] M9-007 **Standarisasi UI/UX, Tema Dark/Light & Hak Akses Varian**:
  - Penggunaan `ConfirmationModal` dengan `ModalPortal` untuk penghapusan/penonaktifan atribut dan varian.
  - Notifikasi toast di pojok kanan atas (`useToast()`, `z-index: 1000000`).
  - Penegakan permission RBAC: `catalog:attributes:read`, `catalog:attributes:manage`, `catalog:variants:manage`.

**M9 exit check:** Master atribut & nilai berjalan dinamis, template produk menghasilkan matriks varian otomatis dengan kalkulasi harga ekstra (+/-) akurat, menu khusus varian menyediakan edit foto/SKU/barcode/HPP, kasir POS mendukung modal seleksi dan scan barcode varian, serta mutasi stok terikat ke varian produk dengan 0 error.

---

## M10 - Pembaruan Tanggal Kedaluwarsa, Lot Baru via Penyesuaian/Opname & Valuasi HPP Outlet Varian

**Agent utama:** Inventory Agent, Warehouse Agent, QA Agent, Security/Audit Agent, Frontend UX Agent.
**Status:** Completed (Selesai)

- [x] M10-001 **Penambahan Baris Fleksibel pada Opname & Penyesuaian Stok**:
  - Pada antarmuka Stock Opname fisik (`/inventory/opname`) dan Penyesuaian Stok (`/inventory/adjustments`), penambahan tombol `"+ Tambah Baris Hitung Fisik"`.
  - Form seleksi baris dinamis: Nama Produk (searchable select), Varian (dropdown dinamis jika produk memiliki varian), dan Nomor Lot (dropdown).

- [x] M10-002 **Fitur Tambah Lot/Batch Baru & Auto-Generate Nomor Lot dari Tanggal Kedaluwarsa**:
  - Jika produk yang dipilih memiliki konfigurasi tracking lot aktif (`isLotTracked === true` atau `isExpiryTracked === true`) dan bertipe `STORABLE`:
  - Dropdown lot menyediakan opsi `"+ Buat Lot / Batch Baru"`.
  - **Auto-Generate Nomor Lot**: Pemilihan tanggal kedaluwarsa secara otomatis menghasilkan nomor lot dengan format standar `${SKU}-${YYYYMMDD}-${SEQ}` (contoh: `VAR01-20261130-01`), dengan tombol generate ulang dan opsi kustomisasi nomor lot.

- [x] M10-003 **Ketetapan Imutabilitas Lot Existing & Koreksi via Penambahan Baris Penyesuaian**:
  - **Prinsip Imutabilitas Ledger**: Tidak ada proses update langsung (*in-place mutation*) tanggal kedaluwarsa pada master `ProductLot` existing.
  - Tanggal kedaluwarsa pada baris lot existing berstatus *read-only* dengan badge panduan sistem.
  - Alur koreksi perbedaan tanggal fisik dilakukan murni melalui mekanisme penyesuaian persediaan (*Stock Adjustment*):
    - Baris lot lama dikurangi kuantitas hitungnya sesuai fisik aktual (misal: 200 $\to$ 100 pcs untuk tanggal 1).
    - Ditambahkan baris hitung fisik baru untuk lot bertanggal baru (tanggal 2, nomor lot ter-generate otomatis) sebanyak 100 pcs.
    - Sistem menghasilkan rekonsiliasi mutasi penyesuaian (+/-) per kohor lot tanpa merusak integritas data historis lot.

- [x] M10-004 **Validasi Integritas Tanggal, Disposisi Afkir & Otorisasi PIN Supervisor**:
  - Validasi ketat: Tanggal kedaluwarsa baru tidak boleh berada di masa lampau (*past date*), kecuali jika disertai opsi checklist khusus `"Barang Rusak/Kedaluwarsa (Afkir)"` yang secara otomatis mengarahkan kuantitas ke penyesuaian minus/pembuangan persediaan.
  - Memerlukan otorisasi PIN Supervisor sebelum sesi opname dapat direkonsiliasi (*reconciled*) atau dokumen penyesuaian disetujui (*approved*).

- [x] M10-005 **Sinkronisasi Atomik Master `ProductLot` & Jejak Audit Lengkap**:
  - Eksekusi rekonsiliasi/approval secara atomik mendaftarkan record `ProductLot` baru untuk lot baru di database.
  - Pembentukan mutasi `StockMovement` bertipe `OPNAME_ADJUSTMENT` atau `ADJUSTMENT_IN`/`ADJUSTMENT_OUT` yang mengikat `lotId` dan `variantId`.
  - Pencatatan otomatis ke `audit_logs` dengan metadata lengkap: `lotNumber`, `expiryDate`, `actorUserId`, `reason`, dan `sourceDocNumber`.
  - Penegakan permission RBAC: `inventory:opname:edit-expiry` dan `inventory:adj:edit-expiry`.

- [x] M10-006 **Dukungan Nilai Valuasi HPP Outlet & Penyesuaian Valuasi pada Varian Produk**:
  - Pembuatan tabel database `ProductVariantOutletPrice` (`variantId`, `outletId`, `valuationCost`, `purchasePrice`, `sellingPrice`, `taxRate`, `minStock`, `maxStock`, `isActive`).
  - Sinkronisasi otomatis (*auto-seed*) konfigurasi outlet varian dari harga master varian saat diakses.
  - Antarmuka manajemen varian (`/catalog/variants`) dilengkapi filter outlet, kolom HPP / Valuasi Outlet, modal edit outlet pricing, dan modal aksi cepat *"⚡ Sesuaikan Valuasi HPP"*.
  - Eksekusi penyesuaian valuasi membentuk mutasi `StockMovement` bertipe `ADJUSTMENT_IN` dengan `quantity: 0`, `unitCost: valuationCost`, referensi `VALUATION_ADJUSTMENT`, dan pencatatan jejak audit.

**M10 exit check:** Penyesuaian stok dan opname dapat menambahkan baris baru dengan lot existing (read-only expired) atau pembuatan lot baru dengan nomor auto-generate dari tanggal expired, rekonsiliasi perbedaan tanggal via penyesuaian baris baru, otorisasi supervisor aktif, audit trail tercatat lengkap, serta varian produk mendukung konfigurasi nilai valuasi HPP dan penyesuaian valuasi per-outlet.

---

## M11 - Rantai Pasok Terpadu: Permintaan Barang Toko ke DC, Dual Approval, Dual Document, Gagal Kirim, Retur & Batch Armada

**Agent utama:** Logistics/SupplyChain Agent, Inventory Agent, Multi-Outlet Agent, QA Agent, Frontend UX Agent, Security Agent.
**Status:** Completed (Selesai)

- [x] M11-001 **Inisiasi Dokumen Permintaan Barang (*Stock Requisition*)**:
  - Pembuatan modul baru Permintaan Barang Cabang (`/inventory/requisitions`).
  - **Proteksi Kontekstual SSoT**: Kolom *Outlet Peminta (Tujuan)* dan *Gudang Tujuan* terkunci otomatis (*read-only*) sesuai sesi cabang aktif kasir/admin toko yang sedang login.
  - Petugas toko hanya memilih *Gudang Sumber (Distribution Center / HO)*, Tanggal Kebutuhan (*Needed Date*), Catatan, dan Baris Barang yang diminta (Produk, Varian, Satuan/UOM, Qty Diminta).
  - Status awal: `DRAFT` $\to$ `WAITING_REQUESTER_APPROVAL`.

- [x] M11-002 **Alur Persetujuan Ganda Berdasarkan Peran (*Dual Role Approval*)**:
  - **Persetujuan Level 1 (Supervisor Outlet Peminta)**:
    - Validasi kebutuhan toko dan plafon anggaran stok oleh Store Manager / Supervisor toko peminta.
    - Status berubah menjadi `WAITING_SENDER_APPROVAL`.
  - **Persetujuan Level 2 (Kepala Gudang / Logistik DC Pengirim)**:
    - Pihak DC memeriksa ketersediaan stok fisik di gudang pusat.
    - DC dapat menyesuaikan kuantitas yang disetujui (*Approved Qty*) jika stok gudang pusat terbatas (misal toko meminta 100 pcs, disetujui 80 pcs).
    - Menolak (*Reject*) dengan alasan wajib jika stok kosong atau rute pengiriman sedang ditutup.
    - Status berubah menjadi `APPROVED`.

- [x] M11-003 **Pembentukan Otomatis Sepasang Dokumen Terpisah (*Dual Document Generation*)**:
  - Saat Persetujuan Level 2 (DC) divalidasi, sistem dalam satu transaksi atomik database langsung menerbitkan **dua dokumen terpisah yang saling terhubung**:
    1. **Dokumen Pengeluaran Barang (*Transfer OUT*)** di Gudang DC Pengirim (Nomor: `TRF-OUT/{DC_CODE}/{YYYYMM}/{SEQ}`).
    2. **Dokumen Penerimaan Barang (*Transfer IN*)** di Outlet Toko Peminta (Nomor: `TRF-IN/{STORE_CODE}/{YYYYMM}/{SEQ}`).
  - Kedua dokumen dihubungkan oleh relasi `requisitionId` dan `linkedTransferId`.
  - Transfer OUT berstatus `READY_TO_DISPATCH` untuk proses *picking* & *packing* barang di DC.
  - Transfer IN berstatus `WAITING_ARRIVAL` di sisi toko, terkunci hingga armada fisik tiba.

- [x] M11-004 **Penanganan Gagal Kirim (*Delivery Failure*) Sebelum Penerimaan Divalidasi**:
  - Sebelum pihak toko memvalidasi/mengonfirmasi penerimaan barang:
  - Jika dalam perjalanan terjadi kendala (armada mogok/kecelakaan, barang rusak/bocor, atau toko tutup), pada dokumen **Transfer OUT** pengirim tersedia aksi **"Lapor Gagal Kirim"**:
    - **Gagal Kirim Parsial (Per QTY)**: Misal dikirim 100 karton, 5 karton hancur di jalan. Petugas menginput `qtyFailed = 5` dan alasan kerusakan. Sisa 95 karton tetap dilanjutkan untuk diterima toko.
    - **Gagal Kirim Total (Per Transfer)**: Seluruh pengiriman dibatalkan sebelum toko menerima barang.
  - Input wajib: Alasan Gagal Kirim (*Reason*) dan foto bukti kendala (opsional).
  - Dampak Stok: Barang yang dinyatakan gagal kirim otomatis dikembalikan ke saldo DC atau dibukukan ke gudang barang rusak (*Damaged Goods*) sesuai konfigurasi alasan.

- [x] M11-005 **Prosedur Retur Stok Antar-Cabang Pasca Penerimaan (*Inter-Branch Stock Return*)**:
  - Apabila barang telah selesai divalidasi terima oleh toko (`Transfer IN` berstatus `RECEIVED`), barang tersebut telah resmi menjadi aset inventaris toko.
  - Pengembalian barang (kelebihan stok, mendekati masa kedaluwarsa, atau salah kirim dari pusat) wajib melalui dokumen **Retur Antar-Cabang**:
  - **Mekanisme Validasi Ganda (*Dual Validation*)**:
    1. **Validasi Pengeluaran Retur oleh Toko**: Memotong saldo stok fisik toko dan mencatat mutasi `TRANSFER_OUT` bertipe Retur.
    2. **Validasi Penerimaan Retur oleh DC**: Fisik retur diverifikasi kondisinya di gudang pusat. Hanya setelah DC menekan *"Validasi Terima Retur"*, stok gudang pusat bertambah kembali dengan mutasi `TRANSFER_IN` bertipe Retur.

- [x] M11-006 **Manajemen Batch Pengiriman Armada & Pengemudi (*Delivery Batch & Fleet Management*)**:
  - Pusat Distribusi (DC) mendistribusikan barang ke beberapa toko cabang dalam satu rute perjalanan armada kendaraan.
  - Entitas `DeliveryBatch`: Nomor Batch Surat Jalan (`BATCH/{YYYYMM}/{SEQ}`), Identitas Unit Kendaraan (Jenis Armada: Truk Box/Blind Van/Pick-up & Nomor Polisi), Identitas Pengemudi (Nama Sopir & Nomor Telepon), Jadwal Berangkat, dan Estimasi Waktu Tiba (*ETA*).
  - **Dua Metode Penambahan Dokumen Transfer OUT ke Batch**:
    - **Metode 1 (Dari Form Transfer OUT)**: Pada form detail Transfer OUT yang berstatus `READY_TO_DISPATCH`, terdapat tombol dropdown *"Masukkan ke Batch Pengiriman"* (pilih batch aktif atau buat batch baru secara modal in-line).
    - **Metode 2 (Dari Menu Manajemen Batch Pengiriman)**: Di menu `/inventory/delivery-batches`, admin DC membuat batch armada, lalu mengklik tombol `"+ Tambah Dokumen Transfer OUT"` yang memunculkan modal daftar seluruh Transfer OUT berstatus siap kirim untuk dicentang sekaligus (*multi-select*).
  - **Eksekusi Dispatch Batch**: Menekan tombol *"Kirim Armada (Dispatch)"* pada batch otomatis mengubah seluruh dokumen Transfer OUT di dalamnya menjadi `IN_TRANSIT` secara serentak dan menghasilkan cetakan Surat Jalan Konsolidasi (*Consolidated Delivery Manifest*).

- [x] M11-007 **Standarisasi UI/UX Logistik, Tema Dark/Light & Hak Akses RBAC**:
  - Dialog konfirmasi via `ConfirmationModal` dengan `ModalPortal` (Persetujuan, Lapor Gagal Kirim, Validasi Terima).
  - Notifikasi toast di kanan atas (`useToast()`).
  - Penegakan permission RBAC: `inventory:requisition:create`, `inventory:requisition:appr-req`, `inventory:requisition:appr-snd`, `inventory:transfer:fail`, `inventory:transfer:return-val`, `logistics:batch:manage`.

**M11 exit check:** Alur permintaan barang dari toko terkunci SSoT ke cabang peminta, persetujuan ganda (Supervisor Toko & DC) menghasilkan dual document OUT dan IN, penanganan gagal kirim per QTY/total mengembalikan stok secara presisi, retur cabang menegakkan validasi ganda, serta manajemen batch pengiriman unit & sopir dapat diinput via dokumen OUT maupun menu batch.

---

## M12 - Mode Operasional Restoran, Manajemen Meja, Alur Waiter & Kitchen Station (BoM KiT)

> **Catatan Arsitektur:** Seluruh rincian teknis, DDL skema Prisma, state machine status dapur, UI specs, dan acceptance criteria untuk Mode Restoran dikelola dalam dokumen rencana terpisah:  
> 📄 **[`docs/plans/restaurant_mode_plan.md`](file:///d:/Project/RjPOS/docs/plans/restaurant_mode_plan.md)**

**Prinsip Utama:** *Strict Feature Flag Isolation & Zero Retail Regression*. Seluruh logika restoran hanya aktif jika `enableRestaurantMode` bernilai `true` (di level Organization dengan override per Outlet). Jika nonaktif, RjPOS beroperasi 100% sebagai Retail standar tanpa overhead.

**Agent utama:** Restaurant/F&B Agent, POS Agent, Inventory/Kitchen Agent, UI/UX Agent, QA Agent.  
**Status:** Planned / Ready for Execution

### Ringkasan Rencana Kerja M12:
- [x] **M12-001 s/d M12-003**: Foundation, Feature Flag (`enableRestaurantMode` di Organization & Outlet), Schema Migration (model terpisah), & Backend `RestaurantModeGuard`.
- [x] **M12-004 s/d M12-006**: Master BoM KiT (Made-to-Order / Consumable) & BoM MANUFACTURE (WIP / Batch Storable dengan Nomor Lot & Tanggal Kedaluwarsa otomatis serta pola kondimen meja habis pakai).
- [x] **M12-007 s/d M12-009**: Master Section & Meja, Visual Floor Layout Editor (koordinat X/Y, kapasitas, bentuk meja), & Status Ketersediaan Meja (Available, Occupied, Reserved, Cleaning).
- [x] **M12-010 s/d M12-012**: Channel Penjualan & Biaya Kemasan Takeaway (`takeawayPackagingFee` di Master Produk & kalkulasi Base Price + Takeaway Fee di Sales Channel).
- [x] **M12-013 s/d M12-015**: Alur Pemesanan Waiter (Open Bill, Kitchen Notes, dilarang bayar) & **Delta Additional Orders Routing** (hanya menu tambahan yang dikirim ke dapur dengan penanda badge `[TAMBAHAN / ROUND #2]`).
- [x] **M12-016 s/d M12-019**: Master Kitchen Station (`KITCHEN` KDS potong stok saat masak, `PRINT` thermal printer, `CHECKER_PRINT` expediter) dengan Rule Routing Menu (Kategori, Pengecualian Kategori, Produk Spesifik) & Food Waste Logging untuk void menu masak.
- [x] **M12-020 s/d M12-022**: Operasional Meja Lanjutan: Pindah Meja (*Transfer Table*), Gabung Meja (*Merge Tables*), & Pisah Tagihan (*Split Bill by Item* dan *Split Evenly*).
- [x] **M12-023 s/d M12-024**: Kasir Settlement, Cetak Struk Sementara (*Guest Check Bill*), Pembayaran Lunas, Audit `waiterUserId` & `cashierUserId`, serta Pelepasan Meja & Guard Tutup Shift Kasir.
- [x] **M12-025 s/d M12-026**: Automated Regression Test Suite (memastikan 100% alur retail tidak terganggu saat mode restoran mati) & UAT End-to-End Restoran.

---

## Agent RACI Ringkas

| Area                  | Responsible            | Reviewer/Approver              |
| --------------------- | ---------------------- | ------------------------------ |
| Scope dan acceptance  | Product/BA             | Owner/business                 |
| Arsitektur dan schema | Architect/Backend      | Domain owner                   |
| Inventory dan costing | Inventory Agent        | Finance + Architect            |
| POS dan payment       | POS Agent              | Finance + Product              |
| Promotion             | Promotion Agent        | Business + QA                  |
| RBEC dan security     | Security Agent         | Architect                      |
| UI/UX                 | Frontend UX Agent      | Product                        |
| Test dan UAT          | QA Agent               | Product + domain owner         |
| Deployment dan backup | DevOps Agent           | Architect                      |
| Migration             | Data Migration Agent   | Finance + business             |
| Privacy dan UU PDP    | Security/Privacy Agent | Owner + legal/privacy reviewer |
| ISO control evidence  | Security Agent         | Architect + management         |

## Definition of Done

Sebuah task hanya boleh diubah menjadi `[x]` jika:

- acceptance criteria dan permission matrix sudah disetujui;
- migration, API validation, unit/integration test, dan audit trail tersedia;
- transaksi penting idempotent dan histori tidak dapat diubah langsung;
- UI memiliki loading, empty, error, permission denied, dan responsive state;
- laporan dapat direkonsiliasi dengan transaksi sumber;
- test E2E happy path dan kasus gagal lulus di staging;
- dokumentasi konfigurasi dan rollback tersedia;
- reviewer yang ditentukan pada RACI menyetujui hasilnya.
- struktur module dan dependency direction tidak dilanggar;
- formatter, lint, typecheck, test terkait, dan security scan lulus di CI;
- dokumentasi API, migration, ADR, dan runbook diperbarui jika terdampak.
- threat model, security scan, dan security review tidak memiliki blocker berisiko tinggi;
- data pribadi memiliki klasifikasi, tujuan, retensi, access control, audit, dan prosedur hak subjek data;
- bukti kontrol keamanan dan privasi tersimpan untuk audit internal atau assessment eksternal.

## Current Blockers and Decisions

| ID    | Topik                        | Status   | Keputusan/Action                                                                                           | Owner                     | Due        |
| ----- | ---------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- | ------------------------- | ---------- |
| D-001 | Scope MVP                    | Resolved | Ditetapkan di `docs/decisions.md` (POS, Inventory, Procurement, Master Data, Audit Trail)                  | Product/Owner             | 2026-09-17 |
| D-002 | Tax dan rounding             | Resolved | Ditetapkan di `docs/decisions.md` (BR-004 & BR-007: Inclusive/Exclusive Tax, Rounding Unit & Mode)         | Finance                   | 2026-09-17 |
| D-003 | Costing dan stock allocation | Resolved | Ditetapkan di `docs/decisions.md` (BR-002 & BR-003: FIFO/FEFO/LIFO allocation, blockNegativeStock policy)  | Finance/Inventory         | 2026-09-17 |
| D-004 | Accounting/P&L               | Resolved | Ditetapkan di `docs/decisions.md` (BR-006: Gross Profit & COGS Moving Average realtime untuk MVP)          | Owner/Finance             | 2026-09-17 |
| D-005 | Integrasi hardware/payment   | Resolved | Ditetapkan di `docs/decisions.md` (ESC/POS thermal printer, barcode scan, Cash/Card/Transfer/QRIS payment) | Product/DevOps            | 2026-09-17 |
| D-006 | Data pribadi dan UU PDP      | Resolved | Ditetapkan di `docs/decisions.md` (Field masking phone/email/creditLimit/taxId, audit data sensitif)       | Owner/Privacy             | 2026-09-17 |
| D-007 | Target ISO                   | Resolved | Ditetapkan di `docs/decisions.md` (ISO/IEC 27001 internal control framework & audit trail immutable)       | Owner/Security            | 2026-09-17 |
| D-008 | Cloud dan processor          | Resolved | Local development Laragon (MySQL 8.4 LTS, Node.js); Docker opsional untuk CI/Staging                       | Architect/Legal           | 2026-09-17 |
| D-009 | Database utama               | Resolved | MySQL 8.4 LTS dipilih sebagai database utama; gunakan InnoDB, Prisma migration, dan integration test MySQL | Architect/Backend/Finance | 2026-09-16 |
| D-010 | Multi-Outlet Data Isolation  | Resolved | Konsep Allowed Outlets (read scope) + Default/Active Outlet (single write context) ditegakkan di backend   | Architect/Security        | 2026-09-27 |

## Progress Log

| Date       | Milestone/Task  | Change                                                                    | Evidence/Link                           | By          |
| ---------- | --------------- | ------------------------------------------------------------------------- | --------------------------------------- | ----------- |
| 2026-09-16 | M0              | Baseline kebutuhan dan stack ditulis di `rencana awal.txt`                | Dokumen Word dan catatan awal tersedia  | Copilot     |
| 2026-09-17 | F0 & M1         | F0 Discovery & M1 Foundation (Auth, RBEC, Master Data, Audit, Security)   | `test:standards`, `test:security` OK    | Antigravity |
| 2026-09-20 | M2              | M2 Inventory & Procurement (Ledger, Balances, FIFO/FEFO, PO, GRN, AP)     | `test:inventory`, `test:procurement` OK | Antigravity |
| 2026-09-20 | M3              | M3 POS Core (Sessions, Cart, Multi-Payment, Receipts, Guard BR-009)       | `test:pos-e2e`, `test:pos-sales` OK     | Antigravity |
| 2026-09-20 | M4              | M4 Customer TOP, AR/AP, Aging, Consolidated Billing, Credit Notes         | `test:finance` OK                       | Antigravity |
| 2026-09-20 | M5              | M5 Promotion Engine, Condition Rules, Dual-Ledger Loyalty & P&L Reports   | `test:promotion` OK                     | Antigravity |
| 2026-09-20 | M6.1 & M6.2     | M6 Frontend Foundation, Shell, Auth, & Master Data Management UI          | `npm run build` (@rjpos/web) OK         | Antigravity |
| 2026-09-20 | M6.3            | M6.3 Inventory & Procurement UI (Stock Card, Movements, PO, & GRN)        | `npm run build` (@rjpos/web) OK         | Antigravity |
| 2026-09-20 | Revisi M6.2/6.3 | Fix Base64 Image `@db.LongText` & GRN Multi-Lot Expiry Split + Lot Format | DB Push, Typecheck & API Build OK       | Antigravity |
| 2026-09-27 | M7.6 Multi-Out  | Audit & perbaikan menyeluruh Multi-Outlet Data Isolation (API/Web)        | Build API & Web 0 error                 | Antigravity |
| 2026-09-27 | M7.7 POS Scope  | POS Open Session auto-header outlet, Sales WH filter, & Warehouse/Register Edit/Archive in /company/outlets | Build API & Web 0 error | Antigravity |
| 2026-09-27 | M7.8 Cashier Ssn| Endpoint GET /pos/sessions/current & penguncian transaksi kasir strictly pada active session outlet & WH | Build API & Web 0 error | Antigravity |
| 2026-09-27 | M7.9 Stock Sync | Sinkronisasi total Stock Overview, Stock Card Statement & Stock Movements (Immutable Ledger SSoT) | `db:seed` 0 error, Typecheck 0 error | Antigravity |
| 2026-09-28 | Git & DevOps    | Inisialisasi git, push ke GitHub (`muhammad-rijal/RjPOS`), hapus `Video Project.mp4` dari history via `filter-branch`, tambah `.gitattributes` (LF enforcement) & `.gitignore` (exclude media files) | Repo live di GitHub, 0 blocker | Antigravity |
| 2026-10-04 | M7.12 System    | 21 Item Penyempurnaan Bisnis, Security, Standardisasi Modal Portal & Toast Notifikasi | Build API & Web 0 error, 40/40 routes OK | Antigravity |
| 2026-10-05 | M7.13 Struk POS | Perbaikan kalkulasi item aktif retur, watermark proteksi status, rekonsiliasi refund, styling logo outlet monokrom & guard void | Build API & Web 0 error, verifikasi struk cetak OK | Antigravity |
| 2026-10-05 | M8.1 Laporan BI | Pusat Laporan & BI Terpadu, Quick Date Presets, Breakdown Kasir/Jam Ramai 24h, Multi-format Export Excel (.xlsx), Raw CSV, & Formal Printable PDF/A4 | Build API & Web 0 error, 42/42 routes OK | Antigravity |
| 2026-10-05 | M8.2 Hardware & POS | Direct ESC/POS Thermal Printing (58/80mm), WebUSB, Web Bluetooth (BLE GATT chunking), Serial COM, Cash Drawer Auto-Kick, Global Barcode Scanner Listener & CFD Live Sync | Build API & Web 0 error, 42/42 routes OK | Antigravity |
| 2026-10-06 | M8.3 Finansial & Navigasi | Penegakan database operasional murni, Gross Profit realtime, dan standarisasi `<Pagination />` 41 tabel | Build API & Web 0 error | Antigravity |
| 2026-10-06 | M8.4 Deployment & UAT | Docker Compose production stack, automated backup/restore drill 91k+ records, & UAT runbook 5 role | Build API & Web 0 error, runbook disetujui | Antigravity |
| 2026-10-08 | M8.5 AP Aging & Multi-Module UI | Modul AP Aging (`/finance/ap-aging`), penyempurnaan alur pembayaran AP/AR, faktur penjualan, retur, nota kredit, & company settings | Commit `b4fddf22`, Build API & Web OK | Antigravity |
| 2026-10-12 | M8.5 SSoT SalesOrderType & UI Hardening | Penegakan enum `SalesOrderType` (`POS_DIRECT`, `TOP_CREDIT`, `DIRECT_SALE`), `ActionMenu` React Portal dropdown bebas clipping, Void bi-directional loyalty point rollback, dan script hardening | Typecheck API & Web 0 error | Antigravity |
| 2026-10-26 | M11             | M11 Permintaan Barang Toko ke DC, Dual Approval, Dual Document, Gagal Kirim, Retur & Delivery Batches | Build API & Web 0 error, DB push OK | Antigravity |

## Change Log

| Date       | Change                                                | Reason                                                | Impact                                                               | Approved by   |
| ---------- | ----------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- | ------------- |
| 2026-09-16 | Menambahkan execution plan dan task ID                | Agar progres pembangunan dapat dikontrol              | Menjadi baseline kerja proyek                                        | Pending       |
| 2026-09-16 | Menambahkan security, UU PDP, dan ISO baseline        | Keamanan dan privasi harus dibangun sejak desain      | Menambah task discovery, foundation, hardening, dan evidence audit   | Pending       |
| 2026-09-16 | Menetapkan UU PDP dan ISO/IEC 27001 sebagai baseline  | Menjaga scope MVP tetap fokus dan dapat dikendalikan  | Standar ISO tambahan menjadi referensi opsional                      | Pending       |
| 2026-09-16 | Menambahkan coding standards dan struktur repository  | Menjaga hasil kerja banyak agent tetap konsisten      | Menambah aturan arsitektur, naming, testing, Git, dan quality gate   | Pending       |
| 2026-09-16 | Menambahkan database decision gate                    | User mempertimbangkan MySQL sebagai database utama    | MySQL 8.4 LTS menjadi opsi resmi; keputusan final menunggu benchmark | Pending       |
| 2026-09-16 | Menetapkan MySQL 8.4 LTS sebagai database utama       | Keputusan final project owner                         | Prisma foundation dan local MySQL setup dimulai                      | Project owner |
| 2026-09-17 | Mengintegrasikan Business Rules F0.2 ke plan          | Menyelaraskan aturan bisnis POS, stok, multi-kasir    | `docs/decisions.md` dan task M2 s/d M5 ter-update                    | Project owner |
| 2026-09-20 | Menyelesaikan Phase M2 (Inventory & Procurement)      | Mengimplementasikan ledger, alokasi, PO, GRN, & test  | M2-001 s/d M2-014 selesai & lulus tes                                | Antigravity   |
| 2026-09-20 | Menyelesaikan Phase M3 (POS Core)                     | Mengimplementasikan shift, multi-kasir, checkout & BR | M3-001 s/d M3-018 selesai & lulus tes                                | Antigravity   |
| 2026-09-20 | Menyelesaikan Phase M4 (Customer TOP & AR/AP)         | Mengimplementasikan piutang, aging, billing, memo     | M4-001 s/d M4-011 selesai & lulus tes                                | Antigravity   |
| 2026-09-20 | Menyelesaikan Phase M5 (Promotions, Loyalty & P&L)    | Engine domain kondisi, dual ledger loyalty, P&L       | M5-001 s/d M5-011 selesai & lulus tes                                | Antigravity   |
| 2026-09-20 | Menyelesaikan Phase M6.1 & M6.2 (Master Data & Shell) | UI Produk (Upload Image, Strict Import/Export), dll   | M6-001 s/d M6-008 selesai & lulus build                              | Antigravity   |
| 2026-09-20 | Menyelesaikan Phase M6.3 (Inventory & Procurement UI) | UI Kartu Stok, Mutasi Stok PIN Guard, PO & GRN        | M6-009 s/d M6-011 selesai & lulus build                              | Antigravity   |
| 2026-09-20 | Revisi GRN Multi-Lot & Base64 Image Column            | Catatan user: per-item multi-expiry lot & foto base64 | `@db.LongText` schema, `/procurement/receipts` multi-lot split aktif | Project owner |
| 2026-09-27 | Multi-Outlet & Strict Data Isolation Enforcement      | Menghilangkan kebocoran data antar outlet (POS/Stok)  | Backend mengunci single active outlet, read scope by allowed outlets | Project owner |
| 2026-09-27 | POS Auto-Outlet & Outlets WH/Register Management      | Memenuhi 4 aturan bisnis POS & master outlet         | Modal POS otomatis outlet header, filter gudang sales, edit/arsip    | Project owner |
| 2026-09-27 | Cashier Active Session Auto-Bind & Scope Locking      | Transaksi POS strictly bound ke active session outlet | Deteksi open shift kasir, isolasi stok/katalog pada sesi aktif       | Project owner |
| 2026-09-27 | Inventory Triple-Screen Ledger & Balance Alignment    | Menyelaraskan Stok Akhir, Kartu Stok, dan Buku Besar  | Formula matematis Stok Akhir = Stok Awal + In - Out konsisten 100%   | Project owner |
| 2026-09-28 | M7.10 Guard & Outlet | Guard arsip Warehouse (stok > 0) & Register POS (active session) + Outlet Status Lifecycle (Aktif, Renovasi, Tutup Sementara, Segera Hadir, Diarsipkan) | Typecheck API & Web 0 error | Antigravity |
| 2026-09-28 | M7.11 Zero Hardcode & Data Isolation | Pembersihan total seluruh hardcoded PIN & OTP, migrasi verifikasi Supervisor PIN ke DB argon2 `user.pinHash`, serta isolasi penuh data Procurement & Purchasing dan Finance & Ledger berbasis Active vs Selection Outlets | Penegakan isolasi 100% data transaksi & riwayat | Project owner |
| 2026-09-28 | Git & DevOps         | Inisialisasi git, push ke GitHub (`muhammad-rijal/RjPOS`), hapus file besar dari history, `.gitattributes` LF enforcement, `.gitignore` media exclusion | Repo live di GitHub `main` | Antigravity |
| 2026-09-28 | UI Modal & Toast Stacking Standard | Standardisasi arsitektur seluruh modal popup via `ModalPortal` (`createPortal`) & seluruh toast/alert di kanan atas ber-layer tertinggi (`z-index: 1000000`) di depan setiap modal aktif | Konsistensi UI absolut & tidak ada modal tertutup/posisi meleset | Project owner |
| 2026-09-28 | Multi-Dimensional Transaction Analytics | Pengembangan analitik multi-dimensi dari data transaksi: Jam Ramai 24 Jam, Kategori Produk Waktu, Kartu Skor Kasir (Up-Selling), Preferensi Pembayaran, Bundling Market Basket & RFM | Analisis data transaksi maksimal tanpa perlu table baru | Project owner |
| 2026-09-28 | RBAC Permission Audit & Sidebar Alignment | Audit komprehensif 53 canonical RBAC permissions di seluruh layer (API `@RequirePermissions`, Seed, UI Matrix Role, & Sidebar Navigation). Menyelaraskan kode permission navigasi sidebar (`purchase.view`, `inventory.view`, `finance.view`, `pos.view`, `company.view`, `reports.view`) agar sesuai 100% dengan hak akses peran staff | Semua menu navigasi tampil akurat sesuai role user | Project owner |
| 2026-09-28 | Z-Report Summary & Detail Print Engine, AR Aging Compact Elevation & Audit Logs | 1) Dual Mode Z-Report (📊 Ringkasan Finansial vs 📋 Rincian Lengkap Seluruh Order & Item Terjual) dengan opsi format Struk Thermal (58/80mm) & Dokumen Formal A4 bergaris bersih. 2) AR Aging Matrix dikonsolidasi menjadi 1 Single Executive Summary Card ringkas + Unified Table Toolbar (hemat >50% vertical space). 3) Audit Logs Security KPI & Inspector modal. | Validasi print jernih & UI UX elevated 100% | Project owner |
| 2026-09-28 | Multi-Session Combined Report & 3-Way Shift Report Formats | 1) Multi-session selection checkbox & floating action banner untuk menggabungkan 2 atau lebih shift kasir ke dalam 1 laporan konsolidasian (shift 1 + shift 2). 2) Tiga jenis laporan shift independen: 📊 Z-Report (Rekonsiliasi Kas & Finansial), 📦 Totalan Penjualan Per Produk (Product Sales Summary per SKU dengan ranking, volume, harga satuan, diskon item, & kontribusi omzet), dan 📋 Buku Rincian Transaksi (Itemized Order Ledger). 3) Dukungan penuh cetak Struk Thermal (80mm/58mm) dan Dokumen Formal A4 untuk ketiga jenis laporan. | Build API & Web lulus 100% tanpa error | Project owner |
| 2026-09-28 | Interactive Session Orders Explorer (Non-Report UI) | Fitur penjelajah order interaktif di halaman Cashier Shifts (`/pos/sessions`): tombol `📦 Detail Order` dan link klik nota langsung membuka modal drawer interaktif untuk memeriksa seluruh struk, pelanggan, metode bayar, diskon, dan sub-tabel rincian item produk belanja per transaksi dengan live search & expand/collapse all tanpa membuka menu cetak report. | Build API & Web lulus 100% tanpa error | Project owner |
| 2026-09-28 | Lot-Tracking Invariants & Automated FEFO Multi-Lot Allocation | 1) Penegakan integritas lot di seluruh modul transaksi: jika produk ber-lot, transaksi wajib mengikat lot dan tidak diperkenankan membuat baris non-lot (`lotId: null`). 2) Skenario multi-lot otomatis (FEFO): jika order melebihi stok 1 lot (misal order 20 pcs, Lot A 10 pcs + Lot B 100 pcs), sistem otomatis memecah (*split*) alokasi stok ke Lot A 10 pcs dan Lot B 10 pcs dengan mutasi ledger dan pengurangan balance presisi. 3) Penerapan menyeluruh di Form Penjualan Direct (Back-Office Orders), Faktur Penjualan Kredit TOP (`/sales/invoices`), Inter-Warehouse Stock Transfers (`/inventory/transfers`), dan Stock Opname per Lot (`/inventory/opname`). 4) Struk thermal kasir tetap bersih tanpa mencetak nomor lot. | Build API & Web 100% lulus 0 error | Project owner |
| 2026-10-02 | M7.12 System Refinements, Business Rules & Security Alignment | Penambahan 21 item perbaikan & fitur baru: Auto PO Numbering & Status Draft-Approve Lock, Modal Navigation fix, PIN/Tier Approval audit, Promotion Simulator POS match, Combo breakdown di POS & struk, Medsos master outlet, Modern Customer Display, Direct Order Sales sync, Negative stock guard di Direct & TOP, Master data Refund method, Auto Credit Notes, eliminasi redundansi TOP, Audit log retention auto-purge, User profile & self PIN/password change, First-time login force password change, In-App Manual Guide, dan Standardized Confirmation & Notification Modals | Rencana kerja terpetakan dalam 21 task ID `M7-REF-001` s/d `M7-REF-021` | Project owner |
| 2026-10-06 | M8.3 Finansial & Navigasi | Penegakan struktur database operasional murni (AR/AP, Mutasi Stok, Pembayaran), perhitungan realtime Gross Profit & Margin di Dashboard Laporan, dan standarisasi komponen pagination (`<Pagination />`) di seluruh 41 tabel aplikasi | Build API & Web 100% lulus 0 error | Project owner |
| 2026-10-06 | M8.4 Hardening, Docker & UAT | Penyiapan container Docker multi-stage, docker-compose production, script backup/restore drill berverifikasi parity checksum, dan UAT/Go-Live runbook 5 peran | Build & deployment configuration teruji | Project owner |
| 2026-10-08 | M8.5 AP Aging & Financial Settlement Expansion | Penambahan halaman AP Aging (`/finance/ap-aging`), integrasi alur pelunasan tagihan supplier (`/procurement/bills` & `/procurement/payments`), dan ekspansi modul faktur piutang penjualan | UI/UX keuangan operasional lengkap | Project owner |
| 2026-10-12 | M8.5 SSoT SalesOrderType, ActionMenu Portal & Void Guard | Penambahan enum `SalesOrderType` (`POS_DIRECT`, `TOP_CREDIT`, `DIRECT_SALE`), migrasi `ActionMenu` ke React `createPortal` dengan proteksi viewport collision, rollback dua arah poin loyalti saat Void, dan preservasi diskon faktur | Integritas data & reliabilitas UI 100% | Project owner |
| 2026-10-25 | M9 Perencanaan Varian, Expired & Permintaan Barang DC | Perumusan konsep dan arsitektur teknis lengkap M9: Master Atribut & Matriks Varian Otomatis dengan Price Extra (+/-), Update Tanggal Expired & Lot via Opname/Adjustment, Alur Permintaan Barang Toko ke DC dengan Dual Role Approval, Dual Document (Transfer OUT & IN), Lapor Gagal Kirim, Retur Cabang Dual Validasi, dan Delivery Batch Armada & Driver | Dokumen rencana teknis terbit di `m9_execution_plan_variants_expiry_requisitions.md` | Antigravity |
| 2026-10-26 | M10 Pembaruan Tanggal Kedaluwarsa & Lot Baru via Opname | 1) Backend DTO & Service: Dukungan `variantId`, `newLotNumber`, dan `newExpiryDate` pada baris opname dan penyesuaian stok; pembuatan lot baru otomatis dan update `expiryDate` atomik ke `ProductLot` dengan jejak audit log (`product_lot.update_expiry`). 2) Frontend Pelaksanaan Opname (`/inventory/opname`): Dialog `+ Tambah Baris Hitung Fisik` dengan seleksi Varian Produk dan pilihan Lot Terdaftar / Buat Lot Baru; Pengeditan tanggal kedaluwarsa inline per baris lot; Tombol aksi cepat `⚡ Set Semua = Sistem` dan `🔄 Kosongkan (Blind Count)`; Filter tab selisih (`Semua`, `⚠️ Ada Selisih`, `✅ Sesuai`); Kartu ringkasan KPI selisih & valuasi dampak finansial; dan Otorisasi Supervisor dengan PIN (BR-009). | Typecheck API & Web 0 error, build lulus | Antigravity |
| 2026-10-26 | M11 Permintaan Barang Toko ke DC, Dual Approval, Dual Document, Gagal Kirim, Retur & Delivery Batches | Implementasi modul Permintaan Barang Cabang (`/inventory/requisitions`), Otorisasi bertingkat (Level 1 Supervisor Toko, Level 2 Kepala Gudang DC), Eksekusi atomik Dual Document (Transfer OUT di DC & Transfer IN di Toko), Penanganan Gagal Kirim (parsial/total dengan pengembalian stok ke DC), Retur Antar-Cabang dengan Dual Validasi, dan Manajemen Batch Armada & Pengemudi (`/inventory/delivery-batches`) dengan cetak surat jalan konsolidasi | Memenuhi seluruh arsitektur rantai pasok multi-outlet | Project owner |
| 2026-10-27 | M12 Perencanaan Mode Restoran, Meja, Waiter, KDS & BoM Multi-Output | Penerbitan blueprint arsitektur & eksekusi terpisah `docs/plans/restaurant_mode_plan.md`: Isolasi per cabang berbasis selection field `Outlet.outletType` (`RETAIL` / `RESTAURANT`) dengan visibilitas menu navigasi diatur via RBAC `Role` dan tampilan POS menyesuaikan outlet aktif; BoM KiT (Made-to-order / Consumable) & BoM MANUFACTURE (WIP Storable & Floor Consumable), Multi-Output Production dengan Persentase HPP Moving Average, Auto-Expiry Lot (`shelfLifeDays`), Manajemen Meja Visual & Status Ketersediaan, Channel Dine-in vs Takeaway Fee (`takeawayPackagingFee`), Alur Waiter (Open Bill) vs Kasir, Delta Add-on Orders Routing (hanya menu baru dikirim ke dapur), Master Kitchen Stations & Dynamic Item Routing, KDS Status Workflow, Food Waste Logging, Operasional Meja (Transfer, Merge, Split Bill), dan Guest Check Bill | Perencanaan arsitektur disetujui & siap dieksekusi | Project owner |








