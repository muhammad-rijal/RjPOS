import * as XLSX from 'xlsx';

export interface ExcelSheetData {
  name: string;
  title?: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
  totals?: (string | number | null | undefined)[];
  columnWidths?: number[];
}

export interface ReportMetadata {
  outletName?: string;
  outletAddress?: string;
  outletPhone?: string;
  outletEmail?: string;
  reportTitle: string;
  periodLabel: string;
  printedBy?: string;
  printedAt?: string;
}

/**
 * Export data to an Excel (.xlsx) file with multi-sheet support,
 * clean formatting, and proper column widths.
 */
export function exportReportToExcel(filename: string, sheets: ExcelSheetData[], meta?: ReportMetadata) {
  const wb = XLSX.utils.book_new();

  sheets.forEach((sheet) => {
    const sheetData: any[][] = [];

    // Header metadata block if provided
    if (meta) {
      sheetData.push([meta.reportTitle.toUpperCase()]);
      if (meta.outletName) {
        sheetData.push([`Cabang/Outlet: ${meta.outletName}`]);
      }
      sheetData.push([`Periode: ${meta.periodLabel}`]);
      sheetData.push([`Dicetak Pada: ${meta.printedAt || new Date().toLocaleString('id-ID')} | Oleh: ${meta.printedBy || 'Staff'}`]);
      sheetData.push([]); // blank line
    } else if (sheet.title) {
      sheetData.push([sheet.title]);
      if (sheet.subtitle) sheetData.push([sheet.subtitle]);
      sheetData.push([]);
    }

    // Column Headers
    sheetData.push(sheet.headers);

    // Data rows
    sheet.rows.forEach((row) => {
      sheetData.push(row.map((cell) => (cell === null || cell === undefined ? '-' : cell)));
    });

    // Grand Totals row if provided
    if (sheet.totals && sheet.totals.length > 0) {
      sheetData.push(sheet.totals.map((cell) => (cell === null || cell === undefined ? '' : cell)));
    }

    const ws = XLSX.utils.aoa_to_sheet(sheetData);

    // Auto-calculate column widths
    const maxCols = Math.max(
      sheet.headers.length,
      ...sheet.rows.map((r) => r.length),
      sheet.totals ? sheet.totals.length : 0
    );

    const colWidths = [];
    for (let c = 0; c < maxCols; c++) {
      let maxLen = (sheet.headers[c] ? String(sheet.headers[c]).length : 10);
      sheet.rows.forEach((row) => {
        const valStr = row[c] !== undefined && row[c] !== null ? String(row[c]) : '';
        if (valStr.length > maxLen) maxLen = valStr.length;
      });
      colWidths.push({ wch: Math.min(Math.max(maxLen + 4, 12), 45) });
    }

    ws['!cols'] = colWidths;

    XLSX.utils.book_append_sheet(wb, ws, sheet.name.substring(0, 31));
  });

  const finalFilename = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, finalFilename);
}

/**
 * Export data to a clean, RFC 4180 compliant CSV file with UTF-8 BOM.
 */
export function exportReportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
  meta?: ReportMetadata
) {
  const csvLines: string[] = [];

  const escapeCell = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return '""';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return `"${str}"`;
  };

  if (meta) {
    csvLines.push(escapeCell(meta.reportTitle));
    if (meta.outletName) csvLines.push(escapeCell(`Cabang: ${meta.outletName}`));
    csvLines.push(escapeCell(`Periode: ${meta.periodLabel}`));
    csvLines.push(escapeCell(`Dicetak: ${meta.printedAt || new Date().toLocaleString('id-ID')} | Oleh: ${meta.printedBy || 'Staff'}`));
    csvLines.push('');
  }

  // Headers
  csvLines.push(headers.map(escapeCell).join(','));

  // Rows
  rows.forEach((row) => {
    csvLines.push(row.map(escapeCell).join(','));
  });

  const csvContent = '\uFEFF' + csvLines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
