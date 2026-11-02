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
let genuineFindings = [];

files.forEach(f => {
  const content = fs.readFileSync(f, 'utf8');
  const lines = content.split('\n');
  let issues = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prevLine = i > 0 ? lines[i - 1] : '';
    const nextLine = i < lines.length - 1 ? lines[i + 1] : '';
    const context = (prevLine + ' ' + line + ' ' + nextLine);

    // Skip comments, imports, dictionary entries
    if (line.includes('//') || line.includes('import ') || line.includes('export ')) continue;
    if (/['"].*['"]\s*:\s*['"].*['"]/.test(line)) continue;
    if (line.includes('summaryId') || line.includes('titleId') || line.includes('descId') || line.includes('tipsId')) continue;

    // Check if line or immediate context has ternary or locale
    if (context.includes('locale') || context.includes('isId') || context.includes('isEn') || context.includes('t(')) continue;

    // Match obvious Indonesian UI strings in JSX text or placeholder/label/error
    // e.g. placeholder="Cari ...", >Tambah Baris<, showNotification('error', 'Pilih ...')
    const match = line.match(/(placeholder=["'][^"']*\b(Cari|Pilih|Masukkan|Nama)\b[^"']*["']|>([^<]*\b(Tambah|Hapus|Batal|Simpan|Pilih|Aksi|Kembali|Tutup|Semua|Gudang|Cabang|Kategori|Subtotal|Total|Harga|Jumlah|Stok|Status|Opsi)\b[^<]*)<|showNotification\([^)]*['"][^'"]*\b(Gagal|Berhasil|Harap|Pilih|Wajib|Silakan)\b[^'"]*['"]|setFormError\(['"][^'"]*['"]\))/i);
    
    if (match) {
      issues.push({
        line: i + 1,
        snippet: line.trim()
      });
    }
  }

  if (issues.length > 0) {
    genuineFindings.push({
      file: f.replace(/\\/g, '/'),
      count: issues.length,
      issues
    });
  }
});

genuineFindings.sort((a,b) => b.count - a.count);
console.log('Files with genuine untranslated strings:', genuineFindings.length);
genuineFindings.slice(0, 15).forEach(gf => {
  console.log(`\n${gf.file} (${gf.count} issues):`);
  gf.issues.slice(0, 5).forEach(iss => console.log(`   L${iss.line}: ${iss.snippet}`));
});

fs.writeFileSync('scripts/genuine_untranslated.json', JSON.stringify(genuineFindings, null, 2));

