# RjPOS

RjPOS adalah platform retail/POS multi-outlet. Rencana kerja dan status pembangunan dikendalikan melalui [plan.md](plan.md).

## Struktur

- `apps/web`: aplikasi Next.js untuk POS, dashboard, master, dan customer display.
- `apps/api`: API NestJS modular.
- `packages/contracts`: kontrak API dan tipe yang dibagikan.
- `docs`: ADR, temuan, keputusan, dan catatan keamanan.

## Dokumen Kendali & Panduan

- [Panduan Docker Drop, Fresh Start & Update Kodingan](docs/deployment-and-update-guide.md) *(Drop volume, zero-data-loss update & hotfix)*
- [Panduan Docker & Produksi Lengkap](DOCKER_GUIDE.md) *(Multi-container, Backup DB, & Nginx SSL)*
- [Dokumen Skenario UAT & Go-Live Runbook](docs/uat-and-golive-runbook.md) *(Skenario Good/Bad per role & Checklist)*
- [Execution plan](plan.md)
- [Work log](docs/work-log.md)
- [Findings](docs/findings.md)
- [Decisions](docs/decisions.md)
- [Security baseline](docs/security-baseline.md)
- [Local MySQL setup](docs/local-mysql.md)

## Status awal

Scaffold fase M0/M1 telah dibuat. Dependency installation dan implementasi domain dimulai setelah keputusan discovery pada `plan.md` disetujui.

## Development Lokal

### Prasyarat

- Node.js `22+` dan npm `10+`.
- Laragon untuk MySQL saat development database mulai digunakan.
- Dependency sudah terpasang melalui `npm.cmd install`.

### Menjalankan scaffold saat ini

Buka dua terminal PowerShell pada folder project `D:\Project\RjPOS`.

Terminal 1, jalankan API:

```powershell
npm.cmd run dev:api
```

Terminal 2, jalankan web:

```powershell
npm.cmd run dev:web -- --hostname 127.0.0.1
```

Buka halaman berikut di browser:

- Web: http://127.0.0.1:3000
- API health check: http://127.0.0.1:3001/health

Untuk menghentikan server, fokus ke terminal masing-masing lalu tekan `Ctrl+C`.

### Troubleshooting: `Lifecycle script dev failed` atau `Another next dev server is already running`

Error ini biasanya berarti web RjPOS sudah berjalan pada port `3000` dan command dijalankan untuk kedua kalinya. Cukup buka `http://127.0.0.1:3000`; tidak perlu menjalankan web server kedua.

Jika Anda memang ingin menjalankan ulang web server, hentikan proses Next.js lama terlebih dahulu:

```powershell
Get-NetTCPConnection -LocalPort 3000
Stop-Process -Id <PID> -Force
```

Setelah itu jalankan kembali:

```powershell
npm.cmd run dev:web -- --hostname 127.0.0.1
```

Untuk memeriksa port `3000`:

```powershell
Get-NetTCPConnection -LocalPort 3000
```

Untuk menghentikan proses yang memakai port tersebut, gunakan PID yang tampil:

Jangan menjalankan command web lebih dari satu kali. Jangan menghentikan proses jika halaman pada port `3000` masih dapat dibuka dan merupakan server RjPOS yang sedang digunakan.

### Menjalankan dengan Laragon

1. Jalankan MySQL dari Laragon dan buat database `rjpos`; gunakan user default `root` tanpa password untuk setup awal.
2. Jalankan API dengan command pada Terminal 1.
3. Jalankan web dengan command pada Terminal 2.
4. Pastikan port `3000` dan `3001` belum dipakai aplikasi lain.

## Menjalankan dengan Docker (Produksi / Staging)

Seluruh ekosistem RjPOS dapat dijalankan secara instan dengan 5 container terisolasi:

```bash
# 1. Salin file environment
cp .env.docker.example .env

# 2. Bangun dan jalankan seluruh container
docker compose up -d --build

# 3. Terapkan skema tabel database
docker compose exec rjpos-api npx prisma migrate deploy --schema=/app/prisma/schema.prisma
```

Untuk rincian lengkap arsitektur multi-container, backup otomatis, dan prosedur restore bencana, baca **[DOCKER_GUIDE.md](DOCKER_GUIDE.md)**.

