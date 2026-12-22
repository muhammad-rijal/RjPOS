# 🐳 Panduan Lengkap Docker Deployment & Operasional RjPOS (DEV, Staging & Production)

Dokumen ini adalah panduan resmi arsitektur, cara menjalankan 3-tier stack (**DEV**, **Staging**, dan **Production**), skema update kodingan (_zero-data-loss_), manajemen backup otomatis, dan konfigurasi domain/SSL untuk sistem **RjPOS**.

---

## 🏗️ 1. Arsitektur Multi-Container 3-Tier

RjPOS mendukung tiga stack mandiri yang dapat dijalankan secara bersamaan pada **satu Docker Engine** tanpa konflik port:

```mermaid
graph TD
    subgraph Docker_Host["🐳 HOST SERVER / KOMPUTER (Satu Docker Engine)"]

        subgraph Dev_Stack["💻 DEV STACK (Port 3000 / 3001) - Tempat Koding & Hot Reload"]
            DEV_Web[rjpos-dev-web<br>Next.js :3000 + Hot Reload]
            DEV_API[rjpos-dev-api<br>NestJS :3001 + Watch Mode]
            DEV_DB[(rjpos-dev-db<br>MySQL 8.0 :3306 - rjpos_dev)]
        end

        subgraph Staging_Stack["🧪 STAGING STACK (Port 8080) - UAT & Testing"]
            STG_Proxy[rjpos-staging-proxy<br>Nginx :8080] --> STG_Web[rjpos-staging-web<br>Next.js Standalone]
            STG_Proxy --> STG_API[rjpos-staging-api<br>NestJS API]
            STG_API --> STG_DB[(rjpos-staging-db<br>MySQL 8.0 - rjpos_staging)]
        end

        subgraph Prod_Stack["🏭 PRODUCTION STACK (Port 80 / 443) - Toko Fisik & Live"]
            PRD_Proxy[rjpos-proxy<br>Nginx :80 / :443] --> PRD_Web[rjpos-web<br>Next.js Standalone]
            PRD_Proxy --> PRD_API[rjpos-api<br>NestJS API]
            PRD_API --> PRD_DB[(rjpos-db<br>MySQL 8.0 - rjpos)]
            PRD_Backup[rjpos-db-backup<br>Daily Cron @ 02:00] --> PRD_DB
        end

    end
```

### 📌 Ringkasan 3 Lingkungan RjPOS:

#### 💻 1. DEV (Koding Lokal - Hot Reload)
- **Web UI:** `http://localhost:3000`
- **API Swagger:** `http://localhost:3001/docs`
- **MySQL Port:** `localhost:3306` (Database: `rjpos_dev`)
- **File Compose:** `docker-compose.dev.yml` | **File Env:** `.env.dev`
- **Keunggulan:** _Hot Reload / Fast Refresh_ aktif. Kodingan yang di-edit langsung tampil tanpa rebuild.

#### 🧪 2. STAGING (Pre-Release UAT & Demo Kasir)
- **Web UI:** `http://localhost:8080`
- **API Swagger:** `http://localhost:8080/api/docs` (Proxied via Nginx Gateway)
- **MySQL Database:** `rjpos_staging` (Terisolasi dalam jaringan privat Docker)
- **File Compose:** `docker-compose.staging.yml` | **File Env:** `.env.staging`
- **Keunggulan:** Fleksibel untuk UAT (bisa database bersih tanpa transaksi dummy dengan `--skip-transactions` atau simulasi riwayat 60 hari dengan `--with-transactions`).

#### 🏭 3. PRODUCTION (Live Retail Toko Fisik)
- **Web UI:** `http://localhost` (Port 80 / 443 via Nginx Gateway)
- **API Swagger:** `http://localhost/api/docs` (Proxied via Nginx Gateway)
- **MySQL Database:** `rjpos` (Terisolasi + Volume Persisten)
- **File Compose:** `docker-compose.yml` | **File Env:** `.env`
- **Keunggulan:** Backup otomatis harian @ 02:00 WIB + retensi 30 hari + _Zero Downtime Update_.

---

## 💻 2. Cara Menjalankan Stack DEV (Koding Langsung di Docker - Tanpa Laragon)

Gunakan stack ini untuk pengembangan lokal sehari-hari:

### Langkah 1: Siapkan Environment Dev
```bash
cp .env.dev.example .env.dev
```

### Langkah 2: Bangun & Jalankan Container Dev
```bash
docker compose -f docker-compose.dev.yml --env-file .env.dev up -d --build
```

### Langkah 3: Terapkan Skema Database & Data Awal
```bash
# 1. Terapkan tabel Prisma
docker compose -f docker-compose.dev.yml exec rjpos-dev-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma

# 2. Masukkan data seed awal
docker compose -f docker-compose.dev.yml exec rjpos-dev-api npx tsx /app/prisma/seed.ts
```

👉 **Akses Web Dev:** [http://localhost:3000](http://localhost:3000)  
👉 **Akses API Dev Swagger:** [http://localhost:3001/docs](http://localhost:3001/docs)  
👉 **Akses Database MySQL Dev:** `localhost:3306` (User: `rjpos_dev`, Pass: `devpassword123`)

#### 🔑 Akun Login Default DEV (`NODE_ENV=development`):

| Role / Jabatan | Email Akun | Password DEV | PIN Supervisor |
|---|---|---|---|
| **Super Administrator (Owner)** | `admin@rjpos.local` *(atau `admin@rjpos.com`)* | `DevPassword123!` | `123456` |
| **Admin Head (GI)** | `head@rjpos.local` | `DevPassword123!` | `123456` |
| **Kepala Toko (PIM 2)** | `pim.admin@rjpos.local` | `DevPassword123!` | `123456` |
| **Kasir 1 (Pagi)** | `kasir@rjpos.local` | `DevPassword123!` | — |
| **Kasir 2 (Siang)** | `kasir2@rjpos.local` | `DevPassword123!` | — |
| **Kasir 3 (Sore)** | `kasir3@rjpos.local` | `DevPassword123!` | — |
| **Logistik / Gudang** | `gudang@rjpos.local` | `DevPassword123!` | — |
| **Purchasing** | `purchasing@rjpos.local` | `DevPassword123!` | — |
| **Finance / Accounting** | `finance@rjpos.local` *(atau `accounting@rjpos.local`)* | `DevPassword123!` | — |
| **Supervisor** | `supervisor@rjpos.local` | `DevPassword123!` | `123456` |

---

## 🧪 3. Cara Menjalankan Stack STAGING (UAT / Testing / Demo Kasir)

Gunakan stack ini untuk menguji fitur baru atau melatih kasir tanpa menyentuh data produksi:

### Langkah 1: Siapkan Environment Staging
```bash
cp .env.staging.example .env.staging
```

### Langkah 2: Bangun & Jalankan Container Staging
```bash
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --build
```

### Langkah 3: Terapkan Skema Database & Data Awal (Opsional Transaksi)
```bash
# 1. Terapkan tabel Prisma
docker compose -f docker-compose.staging.yml exec rjpos-staging-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma

# 2. Pilihan Pengisian Data:

# OPSI A: [REKOMENDASI UAT] Master Data Bersih Saja (20 Outlet, 60+ Produk, Pengguna, Tanpa Transaksi Dummy)
docker compose -f docker-compose.staging.yml exec rjpos-staging-api npx tsx /app/prisma/seed.ts --skip-transactions

# OPSI B: [SIMULASI TESTING] Lengkap dengan Riwayat Transaksi Kasir 60 Hari (>100 tx/hari, Shift, AR/AP, Opname)
docker compose -f docker-compose.staging.yml exec rjpos-staging-api npx tsx /app/prisma/seed.ts --with-transactions
```

> 💡 **Catatan:** Anda juga dapat mengatur `SEED_TRANSACTIONS=false` di `.env.staging` agar seeding default berjalan bersih tanpa data transaksi simulasi.

👉 **Akses Web Staging:** [http://localhost:8080](http://localhost:8080)  
👉 **Akses API Staging Swagger:** [http://localhost:8080/api/docs](http://localhost:8080/api/docs)  
👉 **Akses Database Staging:** Internal Docker (`rjpos-staging-db`, Database: `rjpos_staging`)

#### 🔑 Akun Login Default STAGING (`NODE_ENV=staging`):

| Role / Jabatan | Email Akun | Password STAGING | PIN Supervisor |
|---|---|---|---|
| **Super Administrator** | `admin@rjpos.local` *(atau `admin@rjpos.com`)* | `StagingDemo2026!` | `654321` |
| **Admin Head (GI)** | `head@rjpos.local` | `StagingDemo2026!` | `654321` |
| **Kepala Toko (PIM 2)** | `pim.admin@rjpos.local` | `StagingDemo2026!` | `654321` |
| **Kasir 1 (Pagi)** | `kasir@rjpos.local` | `StagingDemo2026!` | — |
| **Kasir 2 (Siang)** | `kasir2@rjpos.local` | `StagingDemo2026!` | — |
| **Supervisor Kasir** | `supervisor@rjpos.local` | `StagingDemo2026!` | `654321` |

---

## 🏭 4. Cara Menjalankan Stack PRODUCTION (Toko Fisik & Live Retail)

Gunakan stack ini untuk operasional toko fisik sesungguhnya:

### Langkah 1: Siapkan Environment Production
```bash
cp .env.docker.example .env
```
_(Sesuaikan password database dan JWT Secret di `.env` sebelum ke live)._

### Langkah 2: Bangun & Jalankan Container Production
```bash
docker compose up -d --build
```

### Langkah 3: Terapkan Skema Database & Inisialisasi Akun Awal
```bash
# 1. Terapkan tabel Prisma
docker compose exec rjpos-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma

# 2. Inisialisasi Akun Superadmin & Setting Toko
docker compose exec rjpos-api npx tsx /app/prisma/seed.ts --only=settings
```

👉 **Akses Web Production:** [http://localhost](http://localhost) (Port 80 / 443)  
👉 **Akses API Production Swagger:** [http://localhost/api/docs](http://localhost/api/docs)  
👉 **Akses Database Production:** Internal Docker (`rjpos-db`, Database: `rjpos` - Port 3306 ditutup ke publik demi keamanan data toko)

#### 🔑 Akun Login Default PRODUCTION (`NODE_ENV=production`):

| Role / Jabatan | Email Akun | Password PRODUCTION | PIN Supervisor |
|---|---|---|---|
| **Super Administrator (Owner)** | `admin@rjpos.local` *(atau `admin@rjpos.com`)* | `AdminProd2026!#Live` *(atau sesuai `SEED_ADMIN_PASSWORD` di `.env`)* | `889900` *(atau sesuai `SEED_SUPERVISOR_PIN` di `.env`)* |

> ⚠️ **PENTING:** Harap segera ganti password akun Super Administrator setelah berhasil login pertama kali di lingkungan Production!

---

## 🔄 5. Skema Update Kodingan (_Zero-Data-Loss Update Workflow_)

> 💡 **Prinsip Utama**: Seluruh data transaksi, pelanggan, dan stok di Database **100% AMAN & TIDAK HILANG** saat update kodingan, karena data tersimpan di Docker Volume persisten. **JANGAN gunakan flag `-v` saat update.**

```mermaid
flowchart TD
    A[💻 Ada Update Kodingan Baru] --> B{Lingkungan Mana?}

    B -->|💻 DEV Local| C[Auto Live Reload / Fast Refresh<br>Tidak perlu build ulang]
    B -->|🧪 STAGING Server| D[Build Staging Container<br>docker compose -f docker-compose.staging.yml up -d --build]
    B -->|🏭 PRODUCTION Server| E[Zero-Downtime Rebuild<br>docker compose up -d --build]

    D --> F[Terapkan Perubahan Skema DB jika ada]
    E --> F
    C --> G[Kodingan Langsung Aktif Realtime]
```

### 💻 1. Update di Lingkungan DEV (Koding Harian)

Di lingkungan DEV, seluruh folder kodingan Anda di-mount secara langsung (_live volume mount_):

* **Edit Frontend (`apps/web`):** Cukup simpan file di IDE $\rightarrow$ Tampilan browser langsung berubah otomatis via **Next.js Fast Refresh** (tanpa reload).
* **Edit Backend API (`apps/api`):** Cukup simpan file di IDE $\rightarrow$ Server NestJS otomatis restart dalam hitungan detik via **Watch Mode**.
* **Jika Ada Perubahan Skema Database (`prisma/schema.prisma`):** buat file migrasi baru, lalu commit folder `prisma/migrations/<timestamp>_<nama>` bersama kodenya.
  ```bash
  docker compose -f docker-compose.dev.yml exec rjpos-dev-api npx prisma migrate dev --name <nama_perubahan> --schema=/app/prisma/schema.prisma
  ```
* **Jika Menambah Library / Package npm Baru:**
  ```bash
  docker compose -f docker-compose.dev.yml exec rjpos-dev-api npm install
  docker compose -f docker-compose.dev.yml restart rjpos-dev-api rjpos-dev-web
  ```

---

### 🧪 2. Update di Lingkungan STAGING (Server Testing & UAT)

Gunakan perintah ini saat memperbarui kode di server testing:

* **Skenario A: Update Frontend Web Saja (`apps/web`):**
  ```bash
  docker compose -f docker-compose.staging.yml build rjpos-staging-web && docker compose -f docker-compose.staging.yml up -d --no-deps rjpos-staging-web
  ```

* **Skenario B: Update Backend API Saja (`apps/api`):**
  ```bash
  docker compose -f docker-compose.staging.yml build rjpos-staging-api && docker compose -f docker-compose.staging.yml up -d --no-deps rjpos-staging-api
  ```

* **Skenario C: Update Seluruh Sistem & Skema Database (Git Pull):**
  ```bash
  git pull
  docker compose -f docker-compose.staging.yml up -d --build
  docker compose -f docker-compose.staging.yml exec rjpos-staging-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma
  ```

---

### 🏭 3. Update di Lingkungan PRODUCTION (Server Toko Fisik & Live Retail)

Gunakan skema _Zero-Downtime_ ini agar operasional kasir toko tidak terganggu:

* **Skenario A: Update Frontend Web Saja (`apps/web`):**
  ```bash
  docker compose build rjpos-web && docker compose up -d --no-deps rjpos-web
  ```

* **Skenario B: Update Backend API Saja (`apps/api`):**
  ```bash
  docker compose build rjpos-api && docker compose up -d --no-deps rjpos-api
  ```

* **Skenario C: Update Menyeluruh & Migrasi Database Tanpa Downtime:**
  ```bash
  # 1. Ambil kodingan terbaru dari git repository
  git pull

  # 2. Bangun image baru di background dan ganti container lama secara mulus
  docker compose up -d --build

  # 3. Sinkronkan kolom database baru (data lama tetap utuh dan aman)
  docker compose exec rjpos-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma
  ```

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

---

## 🛑 6. Cara Drop / Reset Total (Clean Slate)

Gunakan perintah ini jika Anda ingin menghapus seluruh container dan database lama secara bersih:

- **Drop Lingkungan DEV Saja:**
  ```bash
  docker compose -f docker-compose.dev.yml down -v --remove-orphans
  ```

- **Drop Lingkungan STAGING Saja (Data Production Aman):**
  ```bash
  docker compose -f docker-compose.staging.yml down -v --remove-orphans
  ```

- **Drop Lingkungan PRODUCTION Saja:**
  ```bash
  docker compose down -v --remove-orphans
  ```

- **Bersihkan cache image Docker yang tidak terpakai:**
  ```bash
  docker image prune -f
  ```

---

## 💾 7. Manajemen Backup & Disaster Recovery (M8.4.4)

### A. Backup Otomatis Harian (Container Cron)
- Container `rjpos-db-backup` otomatis melakukan dump terkompresi setiap hari pukul **02:00 WIB**.
- File tersimpan di `./backups/db/rjpos_YYYYMMDD_HHMMSS.sql.gz`.
- File berumur $> 30\text{ hari}$ otomatis dibersihkan (_auto-purged_).

### B. Backup & Restore Drill Engine Mandiri
RjPOS dilengkapi script audit integritas database SHA-256:

```bash
# 1. Jalankan Backup Snapshot (Capture 62 Tabel, Metadata JSON, & Hash SHA-256)
npx tsx scripts/backup_database.ts

# 2. Jalankan Disaster Recovery & Parity Restore Drill (100% Zero-Data-Loss Verification)
npx tsx scripts/restore_database.ts
```

---

## 🌐 8. Konfigurasi Domain & SSL / HTTPS (Produksi)

### Opsi A: Menggunakan Cloudflare (Paling Praktis)
1. Arahkan DNS Record `A` ke IP Public VPS server Anda (Status: **Proxied / Awan Oranye**).
2. Di Cloudflare menu **SSL/TLS**, pilih mode **Full** atau **Flexible**.
3. Di file `.env` server, ubah:
   ```env
   WEB_ORIGIN=https://pos.perusahaananda.com
   ```
4. Jalankan `docker compose up -d`.

### Opsi B: Menggunakan Let's Encrypt / Certbot Langsung di Server
1. Pasang Certbot: `sudo apt update && sudo apt install -y certbot`
2. Generate SSL: `sudo certbot certonly --standalone -d pos.perusahaananda.com`
3. Salin cert ke folder Nginx:
   ```bash
   mkdir -p ./nginx/ssl
   sudo cp /etc/letsencrypt/live/pos.perusahaananda.com/fullchain.pem ./nginx/ssl/fullchain.pem
   sudo cp /etc/letsencrypt/live/pos.perusahaananda.com/privkey.pem ./nginx/ssl/privkey.pem
   ```
4. Restart Nginx: `docker compose restart rjpos-proxy`

---

## 🛠️ 9. Cheat Sheet Perintah Operasional

| Perintah | Fungsi |
|---|---|
| `docker ps` | Melihat seluruh container aktif (DEV, Staging & Production). |
| `docker compose -f docker-compose.dev.yml ps` | Melihat status container DEV. |
| `docker compose -f docker-compose.staging.yml ps` | Melihat status container STAGING. |
| `docker compose ps` | Melihat status container PRODUCTION. |
| `docker compose -f docker-compose.dev.yml logs -f rjpos-dev-api` | Memantau log real-time API Dev. |
| `docker compose -f docker-compose.staging.yml logs -f rjpos-staging-api` | Memantau log real-time API Staging. |
| `docker compose -f docker-compose.staging.yml exec rjpos-staging-api npx tsx /app/prisma/seed.ts --skip-transactions` | Seed Master Data Staging Bersih (Tanpa Transaksi Dummy - Siap UAT). |
| `docker compose -f docker-compose.staging.yml exec rjpos-staging-api npx tsx /app/prisma/seed.ts --with-transactions` | Seed Lengkap Staging + Simulasi 60 Hari Transaksi Kasir. |
| `docker compose -f docker-compose.dev.yml down -v` | Reset / Drop stack DEV. |
| `docker compose -f docker-compose.staging.yml down -v` | Reset / Drop stack STAGING. |
| `docker compose down -v` | Reset / Drop stack PRODUCTION. |
