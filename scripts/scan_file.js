const fs = require('fs');
const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.log('File not found:', file);
  process.exit(1);
}
const content = fs.readFileSync(file, 'utf8');
const lines = content.split('\n');
lines.forEach((l, idx) => {
  if (/(>|'|")[^<"']*\b(Penjualan|Diskon|Retur|Struk|Terjual|Operasional|Kemasan|Limbah|Selisih|Saldo|Gudang|Cabang|Aksi|Tutup|Kembali|Simpan|Batal|Cari|Pilih)\b[^<"']*(<|'|")/i.test(l)) {
    if (!l.includes('locale') && !l.includes('isId') && !l.includes('isEn') && !l.includes('t(') && !l.includes('//') && !l.includes('import ') && !l.includes('export ') && !/['"].*['"]\s*:\s*['"].*['"]/.test(l)) {
      console.log(`L${idx + 1}: ${l.trim()}`);
    }
  }
});

