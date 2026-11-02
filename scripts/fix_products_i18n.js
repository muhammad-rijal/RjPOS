const fs = require('fs');
const filePath = 'apps/web/app/catalog/products/page.tsx';
let content = fs.readFileSync(filePath, 'utf8');

content = content.replace("err.message || 'Gagal memuat sebaran stok gudang'", "err.message || (locale === 'id' ? 'Gagal memuat sebaran stok gudang' : 'Failed to load warehouse stock distribution')");
content = content.replace("setImportErrors(['Silakan pilih file CSV terlebih dahulu.'])", "setImportErrors([locale === 'id' ? 'Silakan pilih file CSV terlebih dahulu.' : 'Please select a CSV file first.'])");

fs.writeFileSync(filePath, content, 'utf8');
console.log('Fixed catalog/products error messages!');
