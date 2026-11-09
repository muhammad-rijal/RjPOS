/**
 * Standard Currency Formatter for RjPOS
 * Selalu menampilkan simbol "Rp" (Indonesian Rupiah / IDR) baik dalam mode bahasa ID maupun EN.
 */
export function formatCurrency(val: number | any): string {
  const num = typeof val === 'number' && !isNaN(val) ? val : Number(val) || 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  })
    .format(num)
    .replace(/\u00a0/g, ' ');
}

export default formatCurrency;

