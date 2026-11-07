const fs = require('fs');
const path = require('path');

const existingData = require('./uat_scenarios_data.js');
const existingIds = new Set(existingData.allScenarios.map((s) => s.id));

// Extract all scenarios from generate_uat_excel.js
const oldContent = fs.readFileSync(path.resolve(__dirname, 'generate_uat_excel.js'), 'utf8');

// We will extract individual scenario objects from generate_uat_excel.js
const regex = /\{\s*id:\s*'([^']+)',[\s\S]*?status:\s*'Belum Diuji',[\s\S]*?notes:\s*'',\s*\}/g;

let match;
const extraScenarios = [];
while ((match = regex.exec(oldContent)) !== null) {
  const rawObjStr = match[0];
  try {
    // evaluate the object safely
    const fn = new Function(`return ${rawObjStr};`);
    const sc = fn();
    if (!existingIds.has(sc.id)) {
      // Map modules to clean standardized names
      let mod = sc.module;
      if (mod.includes('Master Data')) mod = '1. Master Data';
      else if (mod.includes('Katalog')) mod = '2. Katalog & Produk';
      else if (mod.includes('Pengadaan')) mod = '3. Pengadaan & AP';
      else if (mod.includes('Inventori')) mod = '4. Mutasi Stok & Opname';
      else if (mod.includes('Penjualan')) mod = '5. Penjualan & AR';
      else if (mod.includes('Loyalitas') || mod.includes('Promo')) mod = '6. Loyalitas & Promo';
      else if (mod.includes('Kasir POS')) mod = '7. Kasir POS';
      else if (mod.includes('Customer Display')) mod = '9. Customer Display (CFD)';
      else if (mod.includes('Laporan')) mod = '10. Laporan & Finansial';
      else if (mod.includes('Hardware') || mod.includes('Keamanan')) mod = '11. Hardware & Keamanan';

      sc.module = mod;
      extraScenarios.push(sc);
      existingIds.add(sc.id);
    }
  } catch (err) {
    // skip parse errors
  }
}

console.log(`Extracted ${extraScenarios.length} additional scenarios from old script.`);

// Group and re-export
const fullList = [...existingData.allScenarios, ...extraScenarios];
console.log(`Total Unified Scenarios: ${fullList.length}`);

// Generate updated uat_scenarios_data.js
const exportFileContent = `/**
 * RjPOS Enterprise - Comprehensive UAT Scenarios Dataset (${fullList.length} Scenarios)
 * Engineered for Sequential Chained Execution starting from Clean Database (Data Kosong kecuali Admin)
 * Covering: Master Data, Multi-UOM, KiT BoM, Procurement PO/GRN, Direct Sales, Sales Order TOP,
 * Core Retail POS (BR-008, BR-009), Restaurant F&B (Tables, KDS, Modifiers, Waste, M12-024),
 * Inventory SSOT, Financial P&L FIFO, and Security Governance.
 */

const allScenarios = ${JSON.stringify(fullList, null, 2)};

module.exports = {
  allScenarios,
};
`;

fs.writeFileSync(path.resolve(__dirname, 'uat_scenarios_data.js'), exportFileContent, 'utf8');
console.log('✅ Successfully wrote unified uat_scenarios_data.js!');

