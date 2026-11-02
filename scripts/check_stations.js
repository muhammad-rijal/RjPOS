const fs = require('fs');
const content = fs.readFileSync('apps/web/app/restaurant/stations/page.tsx', 'utf8');
const lines = content.split('\n');

let genuinelyUntranslated = [];
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const surrounding = lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 3)).join(' ');
  if (surrounding.includes('locale') || surrounding.includes('t(')) continue;
  
  if (/(>|\'|\")[^<\"\']*\b(Simpan|Batal|Hapus|Tambah|Pilih|Kategori|Gudang|Cabang|Aksi|Tutup|Kembali|Deskripsi|Jumlah|Harga|Total|Tanggal|Cari|Pengaturan|Kode|Stasiun|Dapur|Printer)\b[^<\"\']*(<|\'|\")/i.test(line)) {
    if (!line.includes('//') && !line.includes('import ') && !line.includes('export ')) {
      genuinelyUntranslated.push((i + 1) + ': ' + line.trim());
    }
  }
}

console.log('Genuinely untranslated in stations/page.tsx:', genuinelyUntranslated.length);
genuinelyUntranslated.forEach(g => console.log(g));

