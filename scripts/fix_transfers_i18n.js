const fs = require('fs');
const filePath = 'apps/web/app/inventory/transfers/page.tsx';
let content = fs.readFileSync(filePath, 'utf8');

const replacements = [
  {
    from: "✓ {totalReceived} diterima {totalFailed > 0 ? `• ⚠️ ${totalFailed} gagal/retur` : ''}",
    to: "{isId ? `✓ ${totalReceived} diterima ${totalFailed > 0 ? `• ⚠️ ${totalFailed} gagal/retur` : ''}` : `✓ ${totalReceived} received ${totalFailed > 0 ? `• ⚠️ ${totalFailed} failed/returned` : ''}`}"
  },
  {
    from: 'placeholder="Contoh: Armada mengalami kendala mesin / barang basah / toko tutup..."',
    to: 'placeholder={isId ? "Contoh: Armada mengalami kendala mesin / barang basah / toko tutup..." : "e.g.: Vehicle breakdown / wet packages / store closed..."}'
  },
  {
    from: '<span className="badge badge-warning" style={{ fontSize: \'11px\' }}>Dual Validation Retur</span>',
    to: '<span className="badge badge-warning" style={{ fontSize: \'11px\' }}>{isId ? "Dual Validation Retur" : "Dual Return Validation"}</span>'
  },
  {
    from: 'placeholder="Contoh: Kelebihan alokasi stok / retur mendekati expired..."',
    to: 'placeholder={isId ? "Contoh: Kelebihan alokasi stok / retur mendekati expired..." : "e.g.: Overstock allocation / near expiration return..."}'
  },
  {
    from: "Dari: <strong>{receiveTransferTarget.fromWarehouse?.name}</strong> ➔ Masuk Ke Gudang:{' '}",
    to: "{isId ? 'Dari: ' : 'From: '}<strong>{receiveTransferTarget.fromWarehouse?.name}</strong> ➔ {isId ? 'Masuk Ke Gudang: ' : 'Into Warehouse: '}"
  },
  {
    from: 'placeholder="Contoh: Kemasan rusak / bocor / kurang..."',
    to: 'placeholder={isId ? "Contoh: Kemasan rusak / bocor / kurang..." : "e.g.: Damaged packaging / leaking / short shipment..."}'
  },
  {
    from: 'placeholder="Contoh: Diterima oleh staf gudang toko, box dalam keadaan tersegel..."',
    to: 'placeholder={isId ? "Contoh: Diterima oleh staf gudang toko, box dalam keadaan tersegel..." : "e.g.: Received by store staff, seals intact..."}'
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
console.log(`Replaced additional ${replaced} strings in ${filePath}`);
