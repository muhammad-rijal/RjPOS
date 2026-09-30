# 🐳 Panduan Lengkap Docker Deployment & Operasional RjPOS

Dokumen ini menjelaskan arsitektur, cara menjalankan, manajemen backup database, dan pemeliharaan sistem **RjPOS** menggunakan Docker & Docker Compose.

---

## 🏗️ 1. Arsitektur Multi-Container

RjPOS memisahkan seluruh layanannya ke dalam **5 container independen** yang terhubung dalam satu jaringan privat (`rjpos-internal-net`):

```
┌────────────────────────────────────────────────────────┐
│                   INTERNET / PENGGUNA                  │
└───────────────────────────┬────────────────────────────┘
                            │ (Port 80 / 443 SSL)
                            ▼
     ┌──────────────────────────────────────────────┐
     │ 🌐 1. rjpos-proxy (Nginx Gateway)            │
     │    - Reverse proxy ke Web & API              │
     │    - Kompresi Gzip & Proteksi Rate Limiting  │
     └──────────────┬────────────────┬──────────────┘
                    │                │
          /api/* ───┘                └─── /* (Frontend UI)
          ▼                               ▼
┌───────────────────────────┐   ┌───────────────────────────┐
│ ⚙️ 2. rjpos-api           │   │ 💻 3. rjpos-web           │
│    - NestJS Backend       │   │    - Next.js Standalone   │
│    - Prisma ORM           │   │    - Kasir POS & Portal   │
└─────────────┬─────────────┘   └───────────────────────────┘
              │ (Internal Port 3306)
              ▼
┌───────────────────────────┐   ┌───────────────────────────┐
│ 🗄️ 4. rjpos-db            │◄──┤ 📦 5. rjpos-db-backup     │
│    - MySQL 8.0 Server     │   │    - Daily Backup @ 02:00 │
│    - Volume: rjpos_db_data│   │    - Auto-Purge > 30 Hari │
└───────────────────────────┘   └───────────────────────────┘
```

### Rincian 5 Container:

1. **`rjpos-proxy` (Nginx Gateway)**:
   * Pintu gerbang utama lalu lintas jaringan (Port 80 & 443).
   * Meneruskan rute URL `/` ke container Web dan `/api/` ke container API.
   * Melindungi backend dengan rate limiting dan menyembunyikan port internal.
2. **`rjpos-web` (Frontend Next.js)**:
   * Antarmuka Kasir POS, Layar Pelanggan (*Customer Display*), Manajemen Backoffice, dan Laporan.
   * Dibangun dengan mode Next.js *standalone* yang sangat ringan.
3. **`rjpos-api` (Backend NestJS)**:
   * Memproses logika bisnis, checkout kasir, otorisasi supervisor, kartu stok inventori, dan audit trail.
4. **`rjpos-db` (Database MySQL 8.0)**:
   * Menyimpan data relasional terpusat dengan volume persisten `rjpos_db_data`.
   * Port 3306 **terkunci di jaringan internal**, tidak terbuka ke internet publik.
5. **`rjpos-db-backup` (Automated Backup Engine)**:
   * Mengambil dump database setiap malam pukul 02:00 WIB tanpa mengunci tabel (*hot backup*).
   * Menghasilkan file terkompresi `.sql.gz` dan otomatis menghapus backup yang lebih lama dari 30 hari (*auto-purge*).

---

## 🚀 2. Cara Menjalankan Aplikasi (Quick Start)

### Prasyarat
* Komputer / Server Linux (Ubuntu 22.04 / 24.04 LTS), macOS, atau Windows.
* **Docker Engine** & **Docker Compose v2** terpasang (`docker --version` & `docker compose version`).

### Langkah 1: Siapkan Environment Variable
Salin template konfigurasi:
```bash
cp .env.docker.example .env
```
Sesuaikan password database dan secret key pada file `.env`:
```env
DB_PASSWORD=PasswordDatabaseKuatAnda123!
DB_ROOT_PASSWORD=PasswordRootKuatAnda123!
JWT_SECRET=rahasia-jwt-sangat-kuat-minimal-32-karakter
```

### Langkah 2: Bangun & Jalankan Seluruh Container
Jalankan satu perintah berikut:
```bash
docker compose up -d --build
```

### Langkah 3: Jalankan Migrasi Database & Data Awal (Seed)
Setelah container menyala, jalankan perintah berikut untuk membuat skema tabel dan mengisi data awal:
```bash
# 1. Terapkan Skema Tabel Database Lengkap
docker compose exec rjpos-api npx prisma db push --schema=/app/prisma/schema.prisma

# 2. Inisialisasi Settings & Akun Superadmin Awal (Fresh Produksi)
docker compose exec rjpos-api npx tsx /app/prisma/seed.ts --only=settings

# (Opsional) Jika ingin memasukkan seluruh Data Demo/Dummy (60 hari transaksi)
# docker compose exec rjpos-api npx tsx /app/prisma/seed.ts
```

### Langkah 4: Buka di Browser
* **Aplikasi Web RjPOS**: `http://localhost` (atau IP/Domain Server Anda)
* **API Documentation (Swagger)**: `http://localhost/docs`
* **API Healthcheck**: `http://localhost/api/health`

---

## 💾 3. Manajemen Backup & Restore Database

### Lokasi File Backup
Seluruh file backup otomatis disimpan di server pada direktori:
```
./backups/db/
```
Nama file terformat dengan timestamp waktu backup, contoh:
```
rjpos-20260930-020000.sql.gz
```

### Kebijakan Retensi (Auto-Purge)
* File backup harian disimpan selama **30 hari**.
* File yang lebih lama dari 30 hari akan **dihapus secara otomatis oleh container `rjpos-db-backup`**, mencegah harddisk server penuh.

### Cara Melakukan Backup Manual Seketika (On-Demand)
Jika Anda ingin melakukan backup sebelum melakukan perubahan besar:
```bash
docker compose exec rjpos-db-backup /backup.sh
```
Atau manual dump langsung dari container DB:
```bash
docker compose exec rjpos-db mysqldump -u root -p${DB_ROOT_PASSWORD} rjpos | gzip > ./backups/db/manual_backup_$(date +%Y%m%d_%H%M%S).sql.gz
```

### Cara Restore Database dari File Backup
Jika terjadi bencana atau ingin mengembalikan data ke titik tertentu:
```bash
# 1. Ekstrak dan masukkan file backup ke database
gunzip < ./backups/db/rjpos-20260930-020000.sql.gz | docker compose exec -T rjpos-db mysql -u root -p${DB_ROOT_PASSWORD} rjpos

# 2. Restart container backend API
docker compose restart rjpos-api
```

---

## 🔄 4. Panduan Update Codingan (Deployment / Update Workflow)

> 💡 **Penting**: Seluruh data transaksi, akun, produk, dan laporan di Database **100% AMAN & TIDAK HILANG** saat Anda melakukan update codingan, karena data disimpan pada Docker Volume persisten (`rjpos_db_data`).

Berikut adalah cara melakukan update sistem di server saat ada perubahan kode:

### Skenario A: Update Standar (Ada Perubahan di Frontend UI atau Backend API)
```bash
# 1. Tarik source code terbaru dari Git repository
git pull origin main

# 2. Bangun ulang dan restart container yang kodenya berubah
docker compose up -d --build
```
*Docker secara otomatis hanya akan me-rebuild container yang filenya berubah (memanfaatkan Docker Layer Caching sehingga prosesnya sangat cepat dalam hitungan detik).*

---

### Skenario B: Update Spesifik Satu Layanan Saja (Tanpa Mengganggu Layanan Lain)

* **Hanya update tampilan Frontend (Web / Kasir POS)**:
  ```bash
  git pull origin main
  docker compose up -d --build rjpos-web
  ```
  *(Database & API tetap hidup melayani data tanpa restart).*

* **Hanya update Backend API**:
  ```bash
  git pull origin main
  docker compose up -d --build rjpos-api
  ```

---

### Skenario C: Update yang Mengubah Struktur Tabel Database (Prisma Schema Migration)
Jika update Anda menambahkan tabel, relasi, atau kolom baru di database:
```bash
# 1. Tarik kode terbaru
git pull origin main

# 2. Rebuild container Backend
docker compose up -d --build rjpos-api

# 3. Terapkan migrasi skema database baru
docker compose exec rjpos-api npx prisma db push --schema=/app/prisma/schema.prisma
```

---

### Skenario E: Update via Upload File Langsung (Tanpa Git: ZIP / SFTP / FileZilla / Flashdisk)
Jika Anda tidak menggunakan Git dan meng-upload file codingan langsung ke server:

1. **Upload / Ekstrak file baru** menimpa file lama di folder server.
   *(Pastikan **TIDAK** meng-upload folder `node_modules` atau file `.env` server agar konfigurasi server tidak rusak).*
2. Buka terminal server di folder project, lalu jalankan:
   ```bash
   # Rebuild container dengan file kode yang baru di-upload
   docker compose up -d --build
   ```
3. *(Jika ada perubahan skema database)*:
   ```bash
   docker compose exec rjpos-api npx prisma db push --schema=/app/prisma/schema.prisma
   ```

---

## 🛠️ 5. Perintah Operasional Sehari-hari (Cheat Sheet)

| Perintah | Fungsi |
| :--- | :--- |
| `docker compose up -d` | Menyalakan seluruh 5 container di latar belakang |
| `docker compose down` | Menghentikan seluruh container (data DB tetap aman) |
| `docker compose ps` | Memeriksa status kesehatan (*health status*) tiap container |
| `docker compose logs -f` | Memantau log seluruh container secara real-time |
| `docker compose logs -f rjpos-api` | Memantau log transaksi Backend API saja |
| `docker compose restart rjpos-web` | Merestart container Frontend saja (tanpa matikan DB) |
| `docker compose exec rjpos-db mysql -u rjpos -p` | Masuk ke terminal MySQL interaktif |

## 🌐 6. Panduan Menghubungkan Domain & SSL / HTTPS (Produksi)

Ketika Anda ingin menggunakan nama domain resmi (contoh: `pos.perusahaananda.com` atau `rjpos.id`), berikut adalah 2 opsi penerapannya:

---

### 🥇 Opsi A: Menggunakan Cloudflare (Sangat Direkomendasikan & Paling Praktis)
Jika domain Anda dikelola melalui Cloudflare (fitur Proxy & SSL gratis otomatis):

1. **Arahkan DNS di Cloudflare**:
   * Tambahkan DNS Record Type `A` mengarah ke IP Public Server VPS Anda (Pastikan status Proxy: **Proxied / Awan Oranye**).
   * Pada menu **SSL/TLS** di Cloudflare, pilih mode **Full** atau **Flexible**.
2. **Cukup Ubah 1 Baris di File `.env` Server**:
   ```env
   WEB_ORIGIN=https://pos.perusahaananda.com
   ```
3. **Terapkan Perubahan**:
   ```bash
   docker compose up -d
   ```
   > 💡 *Konfigurasi Nginx `nginx/default.conf` sudah disiapkan dengan `server_name localhost _;` sehingga otomatis menerima lalu lintas dari domain apa pun tanpa perlu konfigurasi SSL manual di server!*

---

### 🥈 Opsi B: Menggunakan Let's Encrypt / Certbot Langsung di Server VPS
Jika Anda tidak menggunakan Cloudflare dan ingin memasang SSL manual:

1. **Arahkan DNS Record `A`**:
   * Tambahkan DNS Record `A` domain Anda ke IP Public server VPS di dashboard registrar domain Anda.
2. **Generate Sertifikat SSL Gratis dengan Certbot di Host Server**:
   ```bash
   # Pasang Certbot jika belum ada
   sudo apt update && sudo apt install -y certbot

   # Generate sertifikat SSL (matikan sementara port 80 jika sedang dipakai)
   sudo certbot certonly --standalone -d pos.perusahaananda.com
   ```
3. **Salin / Pasang Sertifikat ke Folder Nginx**:
   ```bash
   mkdir -p ./nginx/ssl
   sudo cp /etc/letsencrypt/live/pos.perusahaananda.com/fullchain.pem ./nginx/ssl/fullchain.pem
   sudo cp /etc/letsencrypt/live/pos.perusahaananda.com/privkey.pem ./nginx/ssl/privkey.pem
   sudo chmod 644 ./nginx/ssl/*
   ```
4. **Perbarui `.env` Server**:
   ```env
   WEB_ORIGIN=https://pos.perusahaananda.com
   ```
5. **Restart Container**:
   ```bash
   docker compose restart rjpos-proxy rjpos-api
   ```
