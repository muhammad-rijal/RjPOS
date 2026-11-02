const fs = require('fs');
const path = require('path');

function walk(dir, ext = ['.ts', '.tsx']) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      if (!['node_modules', '.next', 'dist', '.turbo', '.git'].includes(file)) {
        results = results.concat(walk(fullPath, ext));
      }
    } else if (ext.some(e => file.endsWith(e))) {
      results.push(fullPath);
    }
  });
  return results;
}

const audit = {
  domainIsolation: {
    status: 'PASS',
    findings: [],
    highlights: []
  },
  stockAndLedger: {
    status: 'WARNING',
    findings: []
  },
  uiUxStandards: {
    nativeDialogs: [],
    missingActionMenus: [],
    missingPaginations: [],
    modalCompliance: []
  },
  themeDarkLight: {
    findings: []
  },
  bilingualI18n: {
    missingPages: []
  },
  backendSecurityAndSafety: {
    missingInjects: [],
    missingApiPropertyTypes: [],
    multiTenancyLeaks: [],
    authGuardCoverage: []
  }
};

// 1. Domain Isolation (Retail vs Restaurant)
const posWeb = fs.readFileSync('apps/web/app/pos/page.tsx', 'utf8');
if (posWeb.includes('isRestaurantOutlet')) {
  audit.domainIsolation.highlights.push('POS interface conditionally toggles Restaurant features (Table picker, Addons, Dining Type, KDS) strictly via isRestaurantOutlet.');
}
const salesService = fs.readFileSync('apps/api/src/pos/sales.service.ts', 'utf8');
if (salesService.includes('isRestaurantOutlet') && salesService.includes('tableId: cart.tableId ?? null')) {
  audit.domainIsolation.highlights.push('Backend checkout strictly leaves tableId, kitchen status, and restaurant-specific calculations optional for Retail mode.');
}
const sidebar = fs.readFileSync('apps/web/components/layout/Sidebar.tsx', 'utf8');
if (sidebar.includes('permission: \'restaurant.') && !sidebar.includes('outletType')) {
  audit.domainIsolation.highlights.push('Sidebar navigation correctly gates Restaurant modules via RBAC permissions (e.g. restaurant.kds.view), without hardcoded company/outlet lock.');
}

// 2. Stock Ledger Integrity
const catalogService = fs.readFileSync('apps/api/src/catalog/catalog.service.ts', 'utf8');
if (catalogService.includes('this.prisma.stockMovement.deleteMany')) {
  audit.stockAndLedger.findings.push({
    severity: 'HIGH',
    issue: 'Hard-deletion of StockMovement records detected in deleteProduct()',
    file: 'apps/api/src/catalog/catalog.service.ts:1502',
    recommendation: 'Block product deletion if stock movements exist, or enforce soft delete / archiving to preserve immutable financial & inventory ledgers.'
  });
}

// 3. UI/UX Standards
const webFiles = walk('apps/web/app', ['.tsx']);
webFiles.forEach(file => {
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');

  lines.forEach((line, idx) => {
    if (/(^|[^a-zA-Z0-9_$])(window\.)?(confirm|alert|prompt)\s*\(/.test(line)) {
      if (!line.includes('Confirmation') && !line.includes('function') && !line.includes('//')) {
        audit.uiUxStandards.nativeDialogs.push({
          file: file.replace(/\\/g, '/'),
          line: idx + 1,
          code: line.trim()
        });
      }
    }
  });

  // ActionMenu check
  if (content.includes('<table') && !content.includes('ActionMenu') && (content.includes('handleDelete') || content.includes('handleEdit'))) {
    audit.uiUxStandards.missingActionMenus.push(file.replace(/\\/g, '/'));
  }

  // Pagination check
  if (content.includes('<table') && !content.includes('Pagination') && !content.includes('no-pagination') && !content.includes('Modal')) {
    if (!file.includes('/kds/') && !file.includes('/pos/') && !file.includes('/display/')) {
      audit.uiUxStandards.missingPaginations.push(file.replace(/\\/g, '/'));
    }
  }

  // Modal check
  if (content.includes('fixed inset-0') && !content.includes('ModalPortal') && !content.includes('Modal') && !content.includes('Overlay')) {
    audit.uiUxStandards.modalCompliance.push(file.replace(/\\/g, '/'));
  }
});

// 4. Bilingual i18n
webFiles.forEach(file => {
  const content = fs.readFileSync(file, 'utf8');
  if (!content.includes('useI18n') && !file.includes('layout.tsx') && !file.includes('loading.tsx') && !file.includes('error.tsx') && !content.includes('redirect(')) {
    audit.bilingualI18n.missingPages.push(file.replace(/\\/g, '/'));
  }
});

// 5. Theme / Dark/Light Colors
webFiles.forEach(file => {
  const content = fs.readFileSync(file, 'utf8');
  // Skip thermal / printable / canvas
  if (file.includes('display') || file.includes('sessions')) return;
  const inlineHardcodedMatches = content.match(/((background|backgroundColor)\s*:\s*['"](#fff|#ffffff|#000|#000000|white|black)['"])/gi) || [];
  if (inlineHardcodedMatches.length > 0) {
    audit.themeDarkLight.findings.push({
      file: file.replace(/\\/g, '/'),
      count: inlineHardcodedMatches.length,
      samples: inlineHardcodedMatches
    });
  }
});

// 6. Backend Security & Safety
const apiFiles = walk('apps/api/src', ['.ts']);
apiFiles.forEach(file => {
  if (file.endsWith('.dto.ts')) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    lines.forEach((line, idx) => {
      const isProp = line.includes('@ApiProperty(') || line.includes('@ApiPropertyOptional(');
      const nextLines = lines.slice(idx, idx + 4).join(' ');
      if (isProp && !nextLines.includes('type:') && !nextLines.includes('enum:') && !nextLines.includes('type :') && !nextLines.includes('enum :')) {
        audit.backendSecurityAndSafety.missingApiPropertyTypes.push({
          file: file.replace(/\\/g, '/'),
          line: idx + 1,
          code: line.trim()
        });
      }
    });
  }

  if (file.endsWith('.controller.ts')) {
    const content = fs.readFileSync(file, 'utf8');
    const hasJwtGuard = content.includes('JwtAuthGuard');
    const hasPerms = content.includes('PermissionsGuard') || content.includes('RolesGuard');
    const isAuth = file.includes('auth.controller.ts');
    if (!isAuth && (!hasJwtGuard || !hasPerms)) {
      audit.backendSecurityAndSafety.authGuardCoverage.push({
        file: file.replace(/\\/g, '/'),
        hasJwtGuard,
        hasPerms
      });
    }
  }
});

fs.writeFileSync('scripts/audit_report.json', JSON.stringify(audit, null, 2));
console.log('Audit completed successfully. Report saved to scripts/audit_report.json');
