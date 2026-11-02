const fs = require('fs');
const filePath = 'apps/web/app/sales/orders/page.tsx';
let content = fs.readFileSync(filePath, 'utf8');

const replacements = [
  {
    from: "<div>Transaksi ini telah mengalami retur barang sebanyak {selectedOrder.returns?.flatMap((r: any) => r.lines || []).reduce((s: number, l: any) => s + (l.quantity || 0), 0)} unit senilai <strong>{fmtCurrency(totalOrderRefund)}</strong> (termasuk pajak).</div>",
    to: "<div>{locale === 'id' ? `Transaksi ini telah mengalami retur barang sebanyak ${selectedOrder.returns?.flatMap((r: any) => r.lines || []).reduce((s: number, l: any) => s + (l.quantity || 0), 0)} unit senilai ` : `This order has refunded `}<strong>{fmtCurrency(totalOrderRefund)}</strong> {locale === 'id' ? '(termasuk pajak).' : `for ${selectedOrder.returns?.flatMap((r: any) => r.lines || []).reduce((s: number, l: any) => s + (l.quantity || 0), 0)} units (inc. tax).`}</div>"
  },
  {
    from: "(-{fmtCurrency(totalOrderRefund)} Retur)",
    to: "(-{fmtCurrency(totalOrderRefund)} {locale === 'id' ? 'Retur' : 'Refund'})"
  },
  {
    from: "{hasPartialReturn && inv.status === 'PAID' ? 'PARTIAL RETUR (LUNAS)' : inv.status}",
    to: "{hasPartialReturn && inv.status === 'PAID' ? (locale === 'id' ? 'PARTIAL RETUR (LUNAS)' : 'PARTIAL REFUND (PAID)') : inv.status}"
  },
  {
    from: "<strong>Integrasi Faktur & Nota Kredit Otomatis:</strong> Pesanan ini terhubung dengan Faktur Penjualan (No. Faktur: <strong>{selectedOrder.invoices.map((inv) => inv.invoiceNumber).join(', ')}</strong>). Sistem akan <em>secara otomatis menerbitkan Nota Kredit (Credit Note)</em> dan menyesuaikan saldo piutang/kas serta mengembalikan stok barang ke gudang saat Anda mengonfirmasi retur ini.",
    to: "{locale === 'id' ? <><strong>Integrasi Faktur & Nota Kredit Otomatis:</strong> Pesanan ini terhubung dengan Faktur Penjualan (No. Faktur: <strong>{selectedOrder.invoices.map((inv) => inv.invoiceNumber).join(', ')}</strong>). Sistem akan <em>secara otomatis menerbitkan Nota Kredit (Credit Note)</em> dan menyesuaikan saldo piutang/kas serta mengembalikan stok barang ke gudang saat Anda mengonfirmasi retur ini.</> : <><strong>Automatic Invoice & Credit Note Integration:</strong> This order is linked to Sales Invoice #{' '}<strong>{selectedOrder.invoices.map((inv) => inv.invoiceNumber).join(', ')}</strong>. The system will <em>automatically issue a Credit Note</em>, adjust accounts receivable/cash, and return stock to warehouse upon return confirmation.</>}"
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
