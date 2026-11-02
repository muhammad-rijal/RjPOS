const fs = require('fs');
const filePath = 'apps/web/app/promotions/page.tsx';
let content = fs.readFileSync(filePath, 'utf8');

// 1. Add isId definition if not already present
if (!content.includes('const isId = locale === \'id\';')) {
  content = content.replace("const { t, locale } = useI18n();", "const { t, locale } = useI18n();\n  const isId = locale === 'id';");
}

const replacements = [
  {
    from: "setFormError('Nama promosi dan kode unik wajib diisi.');",
    to: "setFormError(isId ? 'Nama promosi dan kode unik wajib diisi.' : 'Promotion name and unique code are required.');"
  },
  {
    from: "setFormError('Kode voucher kupon wajib diisi jika tipe adalah voucher.');",
    to: "setFormError(isId ? 'Kode voucher kupon wajib diisi jika tipe adalah voucher.' : 'Coupon voucher code is required if type is voucher.');"
  },
  {
    from: "setFormError('Silakan pilih minimal satu kategori produk.');",
    to: "setFormError(isId ? 'Silakan pilih minimal satu kategori produk.' : 'Please select at least one product category.');"
  },
  {
    from: "setFormError('Silakan pilih minimal satu produk tertentu.');",
    to: "setFormError(isId ? 'Silakan pilih minimal satu produk tertentu.' : 'Please select at least one specific product.');"
  },
  {
    from: "setFormError('Silakan pilih produk hadiah gratis khusus (Freebie SKU).');",
    to: "setFormError(isId ? 'Silakan pilih produk hadiah gratis khusus (Freebie SKU).' : 'Please select a freebie gift product (Freebie SKU).');"
  },
  {
    from: 'return <span className="badge badge-sand">📊 Diskon Bertingkat</span>;',
    to: 'return <span className="badge badge-sand">📊 {isId ? \'Diskon Bertingkat\' : \'Tiered Discount\'}</span>;'
  },
  {
    from: 'placeholder="🔍 Cari nama promo, kode kupon..."',
    to: 'placeholder={isId ? \'🔍 Cari nama promo, kode kupon...\' : \'🔍 Search promo name, coupon code...\'}'
  },
  {
    from: '<option value="PERCENTAGE">Diskon Persen (%)</option>',
    to: '<option value="PERCENTAGE">{isId ? \'Diskon Persen (%)\' : \'Percentage Discount (%)\'}</option>'
  },
  {
    from: '<option value="TIERED_DISCOUNT">Diskon Bertingkat</option>',
    to: '<option value="TIERED_DISCOUNT">{isId ? \'Diskon Bertingkat\' : \'Tiered Discount\'}</option>'
  },
  {
    from: '<label className="form-label">Tipe Promosi / Diskon *</label>',
    to: '<label className="form-label">{isId ? \'Tipe Promosi / Diskon *\' : \'Promotion / Discount Type *\'}</label>'
  },
  {
    from: '<option value="PERCENTAGE">Diskon Persentase (%)</option>',
    to: '<option value="PERCENTAGE">{isId ? \'Diskon Persentase (%)\' : \'Percentage Discount (%)\'}</option>'
  },
  {
    from: '<option value="TIERED_DISCOUNT">Diskon Bertingkat Kuantitas (Tiered)</option>',
    to: '<option value="TIERED_DISCOUNT">{isId ? \'Diskon Bertingkat Kuantitas (Tiered)\' : \'Tiered Volume Discount\'}</option>'
  },
  {
    from: '<label className="form-label">Target Aplikasi Diskon</label>',
    to: '<label className="form-label">{isId ? \'Target Aplikasi Diskon\' : \'Discount Application Target\'}</label>'
  },
  {
    from: '<label className="form-label">Persentase Diskon (%) *</label>',
    to: '<label className="form-label">{isId ? \'Persentase Diskon (%) *\' : \'Discount Percentage (%) *\'}</label>'
  },
  {
    from: '<span>Mode A: Item Sama / Kategori Sama (Diskon item termurah di keranjang)</span>',
    to: '<span>{isId ? \'Mode A: Item Sama / Kategori Sama (Diskon item termurah di keranjang)\' : \'Mode A: Same Item / Category (Discount cheapest item in cart)\'}</span>'
  },
  {
    from: '<label className="form-label">Pilih Produk Hadiah / Freebie SKU *</label>',
    to: '<label className="form-label">{isId ? \'Pilih Produk Hadiah / Freebie SKU *\' : \'Select Gift Product / Freebie SKU *\'}</label>'
  },
  {
    from: '<option value="">-- Pilih Produk Hadiah --</option>',
    to: '<option value="">{isId ? \'-- Pilih Produk Hadiah --\' : \'-- Select Gift Product --\'}</option>'
  },
  {
    from: '<label className="form-label">Diskon Barang Hadiah (%)</label>',
    to: '<label className="form-label">{isId ? \'Diskon Barang Hadiah (%)\' : \'Gift Item Discount (%)\'}</label>'
  },
  {
    from: "label: '📂 Kategori Tertentu (+ Sub-Kategori)', desc: 'Pilih kategori (otomatis mencakup sub-kategori turunan)'",
    to: "label: isId ? '📂 Kategori Tertentu (+ Sub-Kategori)' : '📂 Specific Categories (+ Sub-Categories)', desc: isId ? 'Pilih kategori (otomatis mencakup sub-kategori turunan)' : 'Select categories (automatically includes sub-categories)'"
  },
  {
    from: "label: '🏷️ Produk Tertentu', desc: 'Pilih produk-produk spesifik'",
    to: "label: isId ? '🏷️ Produk Tertentu' : '🏷️ Specific Products', desc: isId ? 'Pilih produk-produk spesifik' : 'Select specific individual products'"
  },
  {
    from: 'placeholder="🔍 Cari nama kategori..."',
    to: 'placeholder={isId ? \'🔍 Cari nama kategori...\' : \'🔍 Search category name...\'}'
  },
  {
    from: 'placeholder="🔍 Cari nama produk atau SKU..."',
    to: 'placeholder={isId ? \'🔍 Cari nama produk atau SKU...\' : \'🔍 Search product name or SKU...\'}'
  },
  {
    from: 'placeholder="🔍 Cari produk yang ingin dikecualikan..."',
    to: 'placeholder={isId ? \'🔍 Cari produk yang ingin dikecualikan...\' : \'🔍 Search products to exclude...\'}'
  },
  {
    from: '<span>🏢 Batasi Hanya untuk Outlet / Cabang Tertentu?</span>',
    to: '<span>🏢 {isId ? \'Batasi Hanya untuk Outlet / Cabang Tertentu?\' : \'Restrict to Specific Outlets / Branches?\'}</span>'
  },
  {
    from: '<h4 style={{ fontSize: \'14px\', fontWeight: 700 }}>Tingkatan Diskon Bertingkat (Volume Tiering)</h4>',
    to: '<h4 style={{ fontSize: \'14px\', fontWeight: 700 }}>{isId ? \'Tingkatan Diskon Bertingkat (Volume Tiering)\' : \'Tiered Discount Levels (Volume Tiering)\'}</h4>'
  },
  {
    from: '<label className="form-label">Tipe Diskon</label>',
    to: '<label className="form-label">{isId ? \'Tipe Diskon\' : \'Discount Type\'}</label>'
  },
  {
    from: '<label className="form-label">Maks. Diskon (0 = Bebas)</label>',
    to: '<label className="form-label">{isId ? \'Maks. Diskon (0 = Bebas)\' : \'Max Discount (0 = Unlimited)\'}</label>'
  }
];

let replaced = 0;
replacements.forEach(r => {
  if (content.includes(r.from)) {
    content = content.replace(r.from, r.to);
    replaced++;
  } else {
    console.warn('Could not find:', r.from);
  }
});

fs.writeFileSync(filePath, content, 'utf8');
console.log(`Successfully replaced ${replaced} of ${replacements.length} strings in ${filePath}`);
