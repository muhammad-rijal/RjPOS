const fs = require('fs');
const path = require('path');

function walk(dir) {
  let results = [];
  fs.readdirSync(dir).forEach(file => {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      if (!['node_modules', '.next', 'dist'].includes(file)) {
        results = results.concat(walk(fullPath));
      }
    } else if (file.endsWith('.tsx')) {
      results.push(fullPath);
    }
  });
  return results;
}

const files = walk('apps/web/app');

let report = [];
files.forEach(f => {
  const content = fs.readFileSync(f, 'utf8');
  const lines = content.split('\n');
  let untranslated = 0;
  let samples = [];
  lines.forEach((l, idx) => {
    // Check if line contains typical Indonesian UI keywords in JSX tags or quotes without locale condition
    if (/(>|\'|\")[^<\"\']*\b(Simpan|Batal|Hapus|Tambah|Pilih|Kategori|Gudang|Cabang|Aksi|Tutup|Kembali|Deskripsi|Jumlah|Harga|Total|Tanggal|Cari|Pengaturan)\b[^<\"\']*(<|\'|\")/i.test(l)) {
      if (!l.includes('locale') && !l.includes('isId') && !l.includes('isEn') && !l.includes('t(') && !l.includes('//') && !l.includes('import ') && !l.includes('export ') && !l.includes('summaryId') && !l.includes('titleId') && !l.includes('descId') && !/['"].*['"]\s*:\s*['"].*['"]/.test(l)) {
        untranslated++;
        if (samples.length < 5) samples.push({ line: idx + 1, text: l.trim() });
      }
    }
  });
  if (untranslated > 0) {
    report.push({ file: f.replace(/\\/g, '/'), count: untranslated, samples });
  }
});

report.sort((a,b) => b.count - a.count);
console.log('Total pages with untranslated Indonesian UI strings:', report.length);
report.slice(0, 20).forEach(r => {
  console.log(`\n[${r.count} untranslated] ${r.file}:`);
  r.samples.slice(0, 3).forEach(s => console.log(`   L${s.line}: ${s.text}`));
});

fs.writeFileSync('scripts/deep_i18n_report.json', JSON.stringify(report, null, 2));
