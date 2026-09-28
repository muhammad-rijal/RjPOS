import * as fs from 'node:fs';
import * as path from 'node:path';

type ScanFinding = {
  file: string;
  line: number;
  type: 'SECRET' | 'SAST';
  rule: string;
  snippet: string;
};

const SECRET_PATTERNS: { rule: string; regex: RegExp }[] = [
  {
    rule: 'Hardcoded Private Key',
    regex: /-----BEGIN (RSA|EC|DSA|OPENSSH|PRIVATE) KEY-----/,
  },
  {
    rule: 'Hardcoded Password Assignment',
    regex: /(password|passwd|pwd)\s*[:=]\s*['"](?!Test\.|admin|password|change_me_in_prod|\[REDACTED\])[^'"]{8,}['"]/i,
  },
  {
    rule: 'Hardcoded AWS Key',
    regex: /(A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/,
  },
];

const SAST_PATTERNS: { rule: string; regex: RegExp }[] = [
  {
    rule: 'Dangerous eval() call',
    regex: /\beval\s*\(/,
  },
  {
    rule: 'Dangerous Function constructor call',
    regex: /new\s+Function\s*\(/,
  },
  {
    rule: 'Potentially unsafe child_process exec',
    regex: /\bchild_process\.exec\s*\(/,
  },
];

const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'build', '.git', 'coverage', 'generated']);
const EXCLUDED_FILES = new Set(['security-scan.ts', 'security-sast-smoke.ts', 'secret-sanitizer.ts']);

function walkDir(dir: string, fileList: string[] = []): string[] {
  const files = fs.readdirSync(dir);

  for (const file of files) {
    if (EXCLUDED_DIRS.has(file)) continue;

    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory()) {
      walkDir(fullPath, fileList);
    } else if (stat.isFile() && (file.endsWith('.ts') || file.endsWith('.js') || file.endsWith('.json'))) {
      if (!EXCLUDED_FILES.has(file) && !fullPath.includes(`${path.sep}test${path.sep}`)) {
        fileList.push(fullPath);
      }
    }
  }

  return fileList;
}

export function runSecurityScan(rootDir: string): ScanFinding[] {
  const findings: ScanFinding[] = [];
  const files = walkDir(rootDir);

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');

    lines.forEach((line, index) => {
      // Secret Scanning
      for (const pattern of SECRET_PATTERNS) {
        if (pattern.regex.test(line)) {
          findings.push({
            file: path.relative(rootDir, filePath),
            line: index + 1,
            type: 'SECRET',
            rule: pattern.rule,
            snippet: line.trim(),
          });
        }
      }

      // SAST Static Analysis
      for (const pattern of SAST_PATTERNS) {
        if (pattern.regex.test(line)) {
          findings.push({
            file: path.relative(rootDir, filePath),
            line: index + 1,
            type: 'SAST',
            rule: pattern.rule,
            snippet: line.trim(),
          });
        }
      }
    });
  }

  return findings;
}

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  console.log(`\n🔍  Running Secret Scanning & SAST Analysis on ${root}...`);
  const findings = runSecurityScan(path.join(root, 'src'));

  if (findings.length > 0) {
    console.error(`\n❌  Found ${findings.length} security findings:`);
    for (const f of findings) {
      console.error(`  - [${f.type}] ${f.file}:${f.line} (${f.rule}): ${f.snippet}`);
    }
    process.exit(1);
  } else {
    console.log('  ✅ No secret exposure or SAST vulnerabilities detected in source files!');
  }
}
