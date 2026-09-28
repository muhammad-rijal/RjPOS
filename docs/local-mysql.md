# Local MySQL dengan Laragon

## Prasyarat

- MySQL Laragon aktif pada `localhost:3306`.
- Gunakan database `rjpos` dengan user default Laragon `root` tanpa password untuk development awal.
- Jangan gunakan credential production di file `.env` lokal.

## Membuat database dan user

Jalankan melalui HeidiSQL/phpMyAdmin Laragon atau MySQL client:

```sql
CREATE DATABASE IF NOT EXISTS rjpos
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- Laragon default biasanya menyediakan root lokal tanpa password.
-- User khusus dan password ditambahkan pada hardening sebelum staging/production.
```

Tidak perlu membuat user tambahan untuk setup awal.

## Environment

Salin `.env.example` menjadi `.env`. Konfigurasi lokal mengikuti default Laragon:

```text
DATABASE_URL="mysql://root@localhost:3306/rjpos"
PORT=3001
NODE_ENV=development
```

`.env` tidak boleh di-commit.

## Validasi dan migration

```powershell
npm.cmd --workspace apps/api run db:validate
npm.cmd --workspace apps/api run db:generate
npm.cmd --workspace apps/api run db:migrate -- --name foundation
```

Migration hanya dijalankan setelah database/user dapat diakses. Semua tabel transaksi wajib memakai InnoDB.
