# RjPOS Work Log

Dokumen ini mencatat pekerjaan yang benar-benar sudah dilakukan.

## 2026-09-16 - Scaffold awal

- Status: selesai sebagian.
- Dikerjakan: membuat root workspace npm, `apps/web`, `apps/api`, `packages/contracts`, dan dokumen kontrol.
- Evidence: `package.json`, `tsconfig.base.json`, `README.md`, dan struktur folder awal.
- Belum dikerjakan: dependency install, database, authentication, API domain, UI POS, dan test suite.
- Next: validasi package toolchain, install dependency, lalu menyelesaikan F0-026/F0-027.

## 2026-09-16 - Toolchain dan database review

- Status: selesai sebagian.
- Dikerjakan: memverifikasi versi registry; framework diperbarui ke Next.js 16.3.5, React 19.3.0, NestJS 12.0.3, dan TypeScript 7.0.2.
- Dikerjakan: dependency berhasil di-install dengan `npm.cmd`; audit dependency tidak menemukan vulnerability.
- Dikerjakan: typecheck API, web, dan contracts lulus.
- Temuan: MySQL 8.4 LTS layak menjadi kandidat database utama, tetapi belum difinalkan.
- Penanganan: menambahkan D-009/ADR-004 dan benchmark decision gate untuk MySQL vs PostgreSQL.
- Next: selesaikan discovery, pilih database, lalu tambahkan Prisma schema dan migration.

## 2026-09-16 - Database foundation dimulai

- Keputusan MySQL 8.4 LTS ditetapkan sebagai database utama menggunakan Laragon.
- Dibuat `.env.example` dan schema foundation untuk Organization, User, dan Outlet.
- Ditambahkan command API: `db:generate`, `db:validate`, dan `db:migrate`.
- Status: M1-003/M1-004 in progress; koneksi migration menunggu MySQL Laragon dan credential development tersedia.

## 2026-09-16 - Prisma foundation validation

- MySQL Laragon terdeteksi aktif pada `127.0.0.1:3306`.
- Schema Prisma foundation valid dan Prisma Client berhasil digenerate.
- Typecheck API, web, dan contracts lulus setelah Prisma ditambahkan.
- Migration belum dijalankan karena database/user dan credential development belum diverifikasi.
- Ditambahkan `docs/local-mysql.md` berisi SQL pembuatan database/user dan command migration.
- Dependency audit menemukan 4 high severity vulnerabilities; dicatat sebagai FND-009 dan belum dianggap selesai.

## 2026-09-16 - Dependency remediation

- Audit mengidentifikasi `deepmerge-ts` sebagai sumber advisory high melalui rantai Prisma.
- Downgrade Prisma via workspace lockfile tidak menghasilkan tree konsisten karena artefak `6.19.3` tetap tertahan.
- Penanganan berikutnya: kunci Prisma ke versi patched, reinstall bersih, lalu audit/typecheck/Prisma validation.

## 2026-09-16 - Dependency remediation selesai

- Prisma dan Prisma Client dikunci ke `6.12.0`, versi yang ditunjuk audit sebagai perbaikan.
- Dependency tree lama dibersihkan dan lockfile dibuat ulang dari manifest.
- Audit final: 0 vulnerability.
- Prisma validate, Prisma generate, dan typecheck seluruh workspace berhasil.
- FND-009 ditutup.

## 2026-09-16 - Menjalankan database foundation

- MySQL Laragon terdeteksi aktif pada port `3306`.
- File `.env` belum tersedia, sehingga migration tidak dijalankan menggunakan credential tebakan.
- Prisma validate berhasil.
- Prisma Client `6.12.0` berhasil digenerate.
- FND-010 dibuka: menunggu `.env` dan database/user development.

## 2026-09-16 - Migration foundation berhasil

- Setup awal menggunakan default Laragon: MySQL `root` tanpa password dan database `rjpos`.
- Environment sesi PowerShell lama sempat mengoverride `.env`; migration dijalankan dengan `DATABASE_URL` root secara eksplisit.
- Migration `20260916060205_foundation` berhasil dibuat dan diterapkan.
- Database sekarang sinkron dengan schema Organization, User, dan Outlet.
- M1-003 selesai; M1-004 tetap in progress karena seed data dan CI belum dibuat.
- FND-010 ditutup.

## 2026-09-16 - Database service dan health check

- Ditambahkan `PrismaService` dan `DatabaseModule` pada API.
- Health endpoint sekarang menjalankan query database dan mengembalikan `database: up`.
- Seed Organization `RJPOS` dan Outlet `MAIN` berhasil dijalankan.
- Perbaikan injection eksplisit pada `HealthController` dilakukan setelah smoke test awal menghasilkan HTTP 500.
- Verifikasi akhir: `/health` HTTP 200, database `up`, typecheck seluruh workspace lulus.
- FND-011 ditutup.

## 2026-09-16 - Authentication foundation

- Dipasang `@nestjs/jwt` dan `argon2`; audit tetap 0 vulnerability.
- Ditambahkan AuthModule, AuthService, AuthController, login JWT 15 menit, dan validasi user aktif.
- Seed admin opsional menggunakan `SEED_ADMIN_PASSWORD`; password tidak disimpan di source code.
- User development `admin@rjpos.local` berhasil dibuat dengan password sementara melalui environment command.
- Typecheck seluruh workspace lulus dan API start dengan route `/auth/login`.
- Smoke test HTTP login tertunda karena sesi PowerShell memiliki prompt interaktif lama; perlu diulang dari terminal bersih.
- M1-005 masih in progress: refresh/revoke session, DTO validation, rate limit, guard, dan E2E belum dibuat.

## 2026-09-16 - Refresh session foundation

- Ditambahkan model `UserSession` untuk menyimpan hash refresh token, expiry, revokedAt, dan user relation.
- Ditambahkan refresh token rotation pada `POST /auth/refresh`.
- Ditambahkan revoke session pada `POST /auth/logout`.
- Validasi request login/refresh/logout dilakukan di controller tanpa menyimpan token mentah di database.
- Language-server tidak menemukan error pada auth service, controller, dan schema.
- Migration `UserSession` dan E2E auth masih menunggu terminal PowerShell bersih serta rate limit/guard.

## 2026-09-16 - Authentication smoke test selesai

- Typecheck setelah regenerate Prisma Client lulus.
- Migration `20260916061704_user_sessions` berhasil diterapkan.
- Seed admin berhasil dengan `admin@rjpos.local` melalui environment command.
- Login: berhasil, access token dan refresh token tersedia.
- Refresh rotation: berhasil.
- Logout revoke: berhasil.
- Refresh token setelah revoke: ditolak sesuai expected behavior.
- FND-013 ditutup.

## 2026-09-16 - Auth guard dan rate limit

- Ditambahkan `JwtAuthGuard` dan endpoint protected `GET /auth/me`.
- Ditambahkan rate limit login in-memory: maksimal 5 kegagalan per email/client selama 15 menit.
- Smoke test login dan `/auth/me`: berhasil.
- Smoke test rate limit: status `401,401,401,401,401,429`.
- FND-014 dibuka untuk penggantian in-memory limiter dengan Redis sebelum production.

## 2026-09-16 - Automated authentication test

- Test harness `apps/api/test/auth-smoke.ts` ditambahkan ke script `test:auth`.
- Test memverifikasi login, `/auth/me`, refresh rotation, logout, dan revoked refresh rejection.
- Automated auth smoke test lulus.
- M1-005 ditandai selesai untuk development foundation.
- Next: M1-006 RBAC/RBEC dan M1-007 audit log.

## 2026-09-16 - Login UI end-to-end

- Ditambahkan UI login responsive pada `apps/web/app/page.tsx`.
- Ditambahkan session browser development menggunakan `sessionStorage` untuk access/refresh token dan user.
- Ditambahkan workspace screen setelah login dan logout action.
- API CORS diperluas untuk `localhost` dan `127.0.0.1` development origins.
- Browser smoke test berhasil: login melalui `http://127.0.0.1:3006`, user `admin@rjpos.local`, workspace tampil dengan status API connected.
- FND-015 ditutup.
- Prioritas berikutnya: menyelesaikan management RBAC/audit sebelum data master.

## 2026-09-16 - RBAC/RBEC dan audit foundation

- Ditambahkan schema Role, Permission, UserRole, RolePermission, UserOutletAccess, dan AuditLog.
- Migration `20260916063347_rbac_audit` berhasil diterapkan.
- Seed ADMIN, permission dasar, assignment admin, dan akses outlet MAIN berhasil.
- Ditambahkan AuditModule/AuditService serta event login success dan failed.
- RBAC/audit API smoke test: login berhasil, `/auth/me` berhasil, audit database mencatat `auth.login.success` dan `auth.login.failed`.
- M1-006 dan M1-007 berstatus in progress; management endpoint, permission guard, audit viewer, dan test suite belum selesai.

## 2026-09-16 - RBAC enforcement smoke test

- Ditambahkan `PermissionsGuard` dan decorator `RequirePermissions`.
- Ditambahkan `GET /access/me` untuk role, permission, dan outlet scope.
- Ditambahkan `GET /access/audit` dengan permission `audit.view`.
- Smoke test admin: role `ADMIN`, 4 permissions, 1 outlet scope, dan 3 audit rows berhasil dibaca.
- M1-006/M1-007 tetap in progress untuk management CRUD, field-level scope, retention, dan test permission denied.

## 2026-09-16 - Penyesuaian environment lokal

- Temuan: developer sudah memakai Laragon sehingga Docker tidak perlu menjadi dependency development.
- Keputusan sementara: Laragon menjadi jalur utama untuk MySQL dan service lokal; Node.js web/API tetap berjalan melalui npm.
- Penanganan: memperbarui `plan.md`, `README.md`, findings, dan decisions; Docker menjadi opsi CI/staging/onboarding.

## 2026-09-16 - Smoke test lokal

- Status: selesai.
- Web Next.js berhasil berjalan di `http://127.0.0.1:3000` dan mengembalikan HTTP 200.
- API NestJS berhasil berjalan di `http://localhost:3001` dan endpoint `/health` mengembalikan HTTP 200.
- M1-001 dan M1-002 ditandai selesai; database, authentication, migration, domain module, dan test suite bisnis belum dikerjakan.
- Temuan FND-006 ditutup setelah memperbaiki forwarding argument pada script `dev:web`.

## 2026-09-16 - Panduan run lokal

- Status: selesai.
- Smoke test ulang: web `http://127.0.0.1:3000` HTTP 200 dan API `http://127.0.0.1:3001/health` HTTP 200.
- Dokumentasi README diperjelas dengan prasyarat, dua terminal PowerShell, URL browser, dan cara menghentikan server.
- Catatan: MySQL Laragon belum diperlukan untuk scaffold health check; akan wajib saat Prisma dan modul transaksi mulai dibuat.

## 2026-09-16 - Investigasi web lifecycle error

- Temuan: `dev:web` gagal dengan code 1 karena Next.js mendeteksi dev server lain pada port `3000` (PID 25864).
- Verifikasi: server existing merespons HTTP 200 dan halaman RjPOS dapat dibuka.
- Penanganan: tidak mematikan server yang valid; menambahkan panduan port/PID ke README dan mencatat FND-008.

## 2026-09-16 - Restart web server

- Penyebab: instance Next.js lama (PID 25864) masih mengunci port `3000`.
- Penanganan: PID lama dihentikan dan web server dijalankan ulang satu kali.
- Verifikasi: Next.js siap di `http://127.0.0.1:3000` dan request `/` mengembalikan HTTP 200.

## 2026-09-17 - Fase F0 & M1 Foundation Selesai

- F0.1 & F0.2: Seluruh keputusan aturan bisnis (product types, FIFO/FEFO, block negative stock, payment rounding, multi-cashier closing guard, struk proforma/copy, promo scoping) disepakati dan dicatat di `docs/decisions.md`.
- M1 Foundation: Auth (Argon2, JWT rotation), Access & RBEC (`@RequirePermissions`, `@RequireOutletAccess`), Company/Outlet/Warehouse/Register, Catalog, Contacts (Customer, Supplier, MemberLevel, PaymentMethod, PaymentTerm, Tax, SalesChannel), Pricing Engine, OpenAPI Swagger UI (`/docs`), Security (Helmet, CORS, GlobalExceptionFilter, Throttler), Data Classification & Masking, Secret & SAST scanning, CI Quality Gate, dan Correlation ID.
- Seluruh smoke test M1 lulus 100%.

## 2026-09-20 - Fase M2 Inventory & Procurement Selesai

- Database schema M2 di-push ke MySQL: `StockMovement`, `StockBalance`, `ProductLot`, `StockReservation`, `PurchaseOrder`, `PurchaseOrderLine`, `PurchaseReceipt`, `PurchaseReceiptLine`, `PurchaseInvoice`, `PurchaseInvoiceLine`, `StockAdjustment`, `StockOpname`, `StockTransfer`.
- Modul `InventoryModule` diimplementasikan dengan `InventoryService`, `ProcurementService`, dan `InventoryController`.
- Fitur utama:
  1. Immutable append-only ledger `StockMovement` dan rekonstruksi `StockBalance`.
  2. Alokasi batch dinamis berbasis `FIFO`, `FEFO` (expiry-based), dan `LIFO`.
  3. Validasi kebijakan saldo minus (`blockNegativeStock`).
  4. Reservasi kuantitas sementara keranjang multi-kasir (`qtyReserved` & `qtyAvailable`).
  5. Pengadaan PO, penerimaan barang parsial (GRN) dengan pembuatan lot otomatis, serta sinkronisasi faktur pembelian (AP).
  6. Endpoint kartu stok (`/inventory/stock-card`).
- Permissions di-seed ke DB dan smoke tests `test:inventory` & `test:procurement` serta seluruh suite test API lulus 100%.

