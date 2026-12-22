import type { ReactNode } from 'react';

export type StatTone = 'neutral' | 'success' | 'warning' | 'danger';

interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  /** Warna nilai. Default netral; pakai warna hanya untuk sinyal yang perlu perhatian. */
  tone?: StatTone;
}

/** Kartu ringkasan (KPI) standar: label kecil, angka utama, keterangan. */
export function StatCard({ label, value, hint, tone = 'neutral' }: StatCardProps) {
  return (
    <div className="stat-card">
      <div className="stat-card-label">{label}</div>
      <div className={`stat-card-value stat-tone-${tone}`}>{value}</div>
      {hint !== undefined && hint !== null && <div className="stat-card-hint">{hint}</div>}
    </div>
  );
}

/** Grid responsif untuk sekumpulan StatCard. */
export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="stat-grid">{children}</div>;
}
