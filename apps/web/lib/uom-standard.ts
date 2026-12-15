// Faktor konversi standar master Satuan (mis. 1 KG = 1000 GRAM).
// Hanya acuan untuk form konversi produk: isi otomatis rasio & peringatan rasio janggal.
// Perhitungan stok tetap memakai konversi per produk (ProductUomConversion) di backend.

export interface UomStandardConversion {
  id: string;
  fromUomId: string;
  toUomId: string;
  factor: number;
  fromUom?: { id: string; code: string; name: string };
  toUom?: { id: string; code: string; name: string };
}

/** Faktor standar untuk "1 fromUom = ? toUom", termasuk arah kebalikan (1 / faktor). */
export function findStandardFactor(
  list: UomStandardConversion[],
  fromUomId: string,
  toUomId: string,
): number | null {
  if (!fromUomId || !toUomId || fromUomId === toUomId) return null;
  const direct = list.find((c) => c.fromUomId === fromUomId && c.toUomId === toUomId);
  if (direct && direct.factor > 0) return direct.factor;
  const inverse = list.find((c) => c.fromUomId === toUomId && c.toUomId === fromUomId);
  if (inverse && inverse.factor > 0) return roundFactor(1 / inverse.factor);
  return null;
}

/** Pembulatan tampilan/isi rasio agar 1/1000 menjadi 0.001, bukan 0.0010000000000000002. */
export function roundFactor(value: number): number {
  return Number(Number(value).toPrecision(10));
}

/** Rasio dianggap berbeda dari standar bila selisih relatif > 0,01%. */
export function differsFromStandard(ratio: number, standard: number): boolean {
  if (!(ratio > 0) || !(standard > 0)) return false;
  return Math.abs(ratio - standard) / standard > 0.0001;
}
