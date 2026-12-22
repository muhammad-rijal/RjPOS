# 🚀 Panduan Operasional Docker: Drop, Fresh Install & Skema Update Kodingan RjPOS

Dokumen ini memuat panduan teknis langkah demi langkah untuk:
1. **Drop / Reset Total** container & database Docker yang sedang berjalan.
2. **Fresh Start** menjalankan sistem dari awal (Clean Slate).
3. **Skema Alur Update Kodingan (Redeployment Workflow)** tanpa merusak atau menghapus data transaksi di database.

---

## 🛑 1. Cara Drop / Reset Total (Hapus Bersih Container & Data)

Gunakan perintah ini jika Anda ingin membersihkan seluruh container, network, dan database lama dari sistem:

```bash
# 1. Hentikan dan hapus seluruh container, jaringan internal, beserta storage/volume database lama
docker compose down -v --remove-orphans

# 2. (Opsional) Bersihkan image cache lama yang menumpuk di Docker
docker image prune -f
```

> ⚠️ **PENTING:** Opsi `-v` (*volumes*) akan menghapus seluruh data database MySQL. Pastikan Anda sudah membuat backup jika data tersebut masih dibutuhkan.

---

## ⚡ 2. Cara Menjalankan Fresh dari Awal (Clean Slate)

Setelah di-drop, ikuti 3 langkah berikut untuk menjalankan RjPOS dari awal:

### Langkah 1: Siapkan Konfigurasi Environment
```bash
# Salin template environment Docker jika belum ada
cp .env.docker.example .env
```
*(Pastikan `DB_PASSWORD`, `DB_ROOT_PASSWORD`, dan `JWT_SECRET` pada file `.env` sudah sesuai).*

### Langkah 2: Build & Jalankan 5 Container
```bash
# Membangun image dan menyalakan semua container di background
docker compose up -d --build
```

### Langkah 3: Terapkan Skema Database & Data Awal
Setelah container berstatus sehat (*healthy*), jalankan perintah migrasi skema dan inisialisasi data:

```bash
# 1. Buat seluruh tabel database sesuai schema Prisma
docker compose exec rjpos-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma

# 2. Isi data awal (Pilih salah satu):
# Opsi A: Data Fresh Produksi (Hanya Superadmin & Pengaturan Dasar)
docker compose exec rjpos-api npx tsx /app/prisma/seed.ts --only=settings

# Opsi B: Data Lengkap Demo / Staging (Termasuk 20 Outlet, 60+ Produk, & Transaksi Riwayat)
docker compose exec rjpos-api npx tsx /app/prisma/seed.ts
```

### Akses Aplikasi:
* **Web POS & Backoffice**: `http://localhost` (Port 80/443 via Nginx)
* **API Documentation (Swagger)**: `http://localhost/docs`
* **Health Check**: `http://localhost/api/health`

---

## 🔄 3. Skema Alur Update Kodingan (Update & Hotfix Workflow)

Ketika ada perubahan kode sumber (*source code*), **JANGAN gunakan opsi `-v`** agar data transaksi, stok, dan riwayat di database **tetap aman (persisten)**.

```mermaid
flowchart TD
    A[💻 Ada Update Kodingan di Git / File Lokal] --> B{Apa yang Berubah?}
    
    B -->|Hanya Frontend UI| C1[1. Rebuild Container Web Saja<br>docker compose build rjpos-web]
    C1 --> C2[docker compose up -d --no-deps rjpos-web]
    
    B -->|Hanya Backend API| D1[1. Rebuild Container API Saja<br>docker compose build rjpos-api]
    D1 --> D2[docker compose up -d --no-deps rjpos-api]
    
    B -->|Ada Perubahan Skema Database| E1[1. Rebuild & Restart API Container]
    E1 --> E2[2. Jalankan Migrasi Prisma<br>docker compose exec rjpos-api npx prisma migrate deploy]
    
    B -->|Update Keseluruhan Sistem| F1[docker compose up -d --build]
```

---

### Skenario A: Update Kodingan Frontend Saja (`apps/web`)
Jika Anda hanya mengubah tampilan kasir, halaman laporan, atau komponen UI:

```bash
# 1. Rebuild image web dan restart container web saja (Database & API tetap jalan)
docker compose build rjpos-web
docker compose up -d --no-deps rjpos-web
```
*Downtime kasir hanya sekitar 2-3 detik saat container berganti.*

---

### Skenario B: Update Kodingan Backend Saja (`apps/api`)
Jika Anda memperbaiki logika bisnis, controller, service, atau rumus diskon:

```bash
# 1. Rebuild image API dan restart container API
docker compose build rjpos-api
docker compose up -d --no-deps rjpos-api
```

---

### Skenario C: Update Kodingan + Perubahan Skema Database (`prisma/schema.prisma`)
Jika ada penambahan kolom baru di tabel atau pembuatan tabel baru:

```bash
# 1. Rebuild dan restart container API
docker compose build rjpos-api
docker compose up -d --no-deps rjpos-api

# 2. Terapkan migrasi skema baru ke database yang sedang berjalan (tanpa menghapus data lama)
docker compose exec rjpos-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma
```

---

### Skenario D: Update Menyeluruh (Full Update dari Git)
Jika Anda menarik update besar dari repositori Git (`git pull`):

```bash
# 1. Ambil update kodingan terbaru
git pull origin main

# 2. Bangun ulang container yang mengalami perubahan kode dan restart
docker compose up -d --build

# 3. Jalankan migrasi database jika ada perubahan skema
docker compose exec rjpos-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma
```

---

## 🛠️ 4. Cheat Sheet Perintah Pemeliharaan Docker

| Perintah | Fungsi |
|---|---|
| `docker compose ps` | Memeriksa status kesehatan 5 container. |
| `docker compose logs -f rjpos-api` | Memantau log real-time Backend NestJS. |
| `docker compose logs -f rjpos-web` | Memantau log real-time Frontend Next.js. |
| `docker compose logs -f rjpos-proxy` | Memantau log lalu lintas Nginx Gateway. |
## 🧪 5. Menjalankan 3-Tier Environment (DEV, STAGING, PRODUCTION)

Anda **TIDAK PERLU** menginstall Laragon atau MySQL lokal lagi di laptop Anda. Seluruh siklus pengembangan (Development, Testing/Staging, dan Production) dapat dijalankan 100% menggunakan Docker Engine:

```mermaid
graph TD
    subgraph Docker_Engine["🐳 SATU DOCKER ENGINE (Host Computer / Server)"]
        subgraph Dev_Stack["💻 Stack DEV (Port 3000 / 3001)"]
            DEV_Web[rjpos-dev-web :3000<br>Next.js Dev + Hot Reload]
            DEV_API[rjpos-dev-api :3001<br>NestJS Dev + Watch Mode]
            DEV_DB[(rjpos-dev-db :3306<br>Database: rjpos_dev)]
        end

        subgraph Staging_Stack["🧪 Stack STAGING (Port 8080)"]
            STG_Proxy[rjpos-staging-proxy :8080] --> STG_Web[rjpos-staging-web]
            STG_Proxy --> STG_API[rjpos-staging-api]
            STG_API --> STG_DB[(rjpos-staging-db<br>Database: rjpos_staging)]
        end

        subgraph Prod_Stack["🏭 Stack PRODUCTION (Port 80 / 443)"]
            PRD_Proxy[rjpos-proxy :80] --> PRD_Web[rjpos-web]
            PRD_Proxy --> PRD_API[rjpos-api]
            PRD_API --> PRD_DB[(rjpos-db<br>Database: rjpos)]
            PRD_Backup[rjpos-db-backup] --> PRD_DB
        end
    end
```

---

### A. Cara Menjalankan DEV (Development Langsung di Docker - Tanpa Laragon)
* **Port Akses:** Web `http://localhost:3000` | API `http://localhost:3001` | MySQL `localhost:3306`
* **Fitur:** *Hot Reload / Fast Refresh* aktif. Setiap Anda mengedit file di VS Code / Editor, aplikasi di Docker otomatis memperbarui tampilan tanpa perlu rebuild!
* **File Compose:** `docker-compose.dev.yml`
* **File Env:** `.env.dev`

```bash
# 1. Siapkan file konfigurasi dev
cp .env.dev.example .env.dev

# 2. Jalankan stack Dev
docker compose -f docker-compose.dev.yml --env-file .env.dev up -d

# 3. Terapkan tabel & seed data awal
docker compose -f docker-compose.dev.yml exec rjpos-dev-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma
docker compose -f docker-compose.dev.yml exec rjpos-dev-api npx tsx /app/prisma/seed.ts
```

---

### B. Cara Menjalankan STAGING (Untuk UAT / Testing / Training Kasir)
* **Port Akses:** `http://localhost:8080`
* **File Compose:** `docker-compose.staging.yml`

```bash
cp .env.staging.example .env.staging
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --build
docker compose -f docker-compose.staging.yml exec rjpos-staging-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma
docker compose -f docker-compose.staging.yml exec rjpos-staging-api npx tsx /app/prisma/seed.ts
```

---

### C. Cara Menjalankan PRODUCTION (Untuk Toko Fisik / Transaksi Riil)
* **Port Akses:** `http://localhost` (Port 80 standar)
* **File Compose:** `docker-compose.yml`

```bash
cp .env.docker.example .env
docker compose up -d --build
docker compose exec rjpos-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma
docker compose exec rjpos-api npx tsx /app/prisma/seed.ts --only=settings
```

---

### D. Cara Menghentikan / Drop Masing-Masing Stack

* **Drop DEV Saja:** `docker compose -f docker-compose.dev.yml down -v`
* **Drop STAGING Saja:** `docker compose -f docker-compose.staging.yml down -v`
* **Drop PRODUCTION Saja:** `docker compose down -v`

---

### 🧱 Migrasi Prisma & Baseline (sejak 22-12-2026)

Skema database dikelola dengan **Prisma Migrate** di folder `prisma/migrations/`. Baseline `0_init` berisi seluruh skema per 22-12-2026. `prisma db push` tidak dipakai lagi di staging/production.

* **Database baru / kosong:** `npx prisma migrate deploy` membuat semua tabel dari migrasi.
* **Database lama yang dulu disinkronkan dengan `db push`** (satu kali saja, setelah kode terbaru ter-deploy):
  ```bash
  # 1. Pastikan database sudah sama persis dengan skema (output harus "-- This is an empty migration.")
  docker compose exec rjpos-api sh -c 'npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel /app/prisma/schema.prisma --script'
  # Jika ada selisih: jalankan dulu 'npx prisma db push' versi kode ini, lalu ulangi langkah 1.

  # 2. Tandai baseline sebagai sudah diterapkan (tidak mengubah tabel/data)
  docker compose exec rjpos-api npx prisma migrate resolve --applied 0_init --schema=/app/prisma/schema.prisma

  # 3. Cek status: harus "Database schema is up to date!"
  docker compose exec rjpos-api npx prisma migrate status --schema=/app/prisma/schema.prisma
  ```
* **Perubahan skema berikutnya (developer):** ubah `prisma/schema.prisma`, lalu buat file migrasi di DEV:
  `npx prisma migrate dev --name <nama_perubahan> --schema=/app/prisma/schema.prisma`. Commit folder migrasi baru bersama kodenya. Server staging/production cukup menjalankan `migrate deploy`.
