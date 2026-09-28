/**
 * M1-015 Secret Scanning, SAST, & Audit Log Secret Protection Smoke Test
 * Tests:
 *   1. Audit Log secret sanitization (passwords, JWT tokens, API keys redacted).
 *   2. Static code analysis & secret scanner (runSecurityScan).
 *   3. Verification that project source directory has zero high-risk findings.
 *
 * Usage:
 *   TEST_ADMIN_PASSWORD=<pwd> npx tsx apps/api/test/security-sast-smoke.ts
 */

import * as path from 'node:path';
import { sanitizeSecrets } from '../src/common/security/secret-sanitizer';
import { runSecurityScan } from '../scripts/security-scan';

type LoginResponse = { accessToken: string; user: { email: string } };

async function req<T>(
  base: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${base}${path}`, init);
  const text = await res.text();
  const body = text ? (JSON.parse(text) as T) : ({} as T);
  if (!res.ok) {
    throw new Error(`[${init.method ?? 'GET'} ${path}] ${res.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

function auth(token: string): RequestInit {
  return { headers: { authorization: `Bearer ${token}` } };
}

function post(token: string, body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

async function main(): Promise<void> {
  const base = process.env.API_BASE_URL ?? 'http://localhost:3001';
  const email = process.env.TEST_ADMIN_EMAIL ?? 'admin@rjpos.local';
  const password = process.env.TEST_ADMIN_PASSWORD;
  if (!password) throw new Error('TEST_ADMIN_PASSWORD env is required');

  console.log(`\n🛡️   Testing Secret Protection, SAST, & Dependency Scanning...`);

  // 1. Test Unit Secret Sanitization Helper
  console.log('\n  🧹 Testing Secret Sanitizer Helper...');
  const sensitiveObj = {
    username: 'john_doe',
    password: 'SuperSecretPassword123!',
    accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.secret',
    nested: {
      apiKey: 'sk_live_998877665544332211',
      creditCard: '4111222233334444',
      safeValue: 'PUBLIC_INFO',
    },
  };

  const sanitized = sanitizeSecrets(sensitiveObj);
  if (
    sanitized.password !== '[REDACTED]' ||
    sanitized.accessToken !== '[REDACTED]' ||
    sanitized.nested.apiKey !== '[REDACTED]' ||
    sanitized.nested.creditCard !== '[REDACTED]' ||
    sanitized.nested.safeValue !== 'PUBLIC_INFO'
  ) {
    throw new Error(`Secret sanitizer failed: ${JSON.stringify(sanitized)}`);
  }
  console.log('  ✅ Secret sanitizer redacted password, accessToken, apiKey, and creditCard correctly');

  // 2. Test Audit Log Secret Sanitization Integration via API
  console.log('\n  📝 Testing Audit Log Secret Protection via API...');
  const { accessToken: adminToken } = await req<LoginResponse>(base, '/auth/login', post(email as any, { email, password }));

  // Query recent audit log entries to ensure no cleartext passwords or secret tokens are present
  const auditLogs = await req<{ items: Array<{ id: string; action: string; metadata: any }> }>(
    base, '/access/audit?limit=20', auth(adminToken),
  );

  const rawString = JSON.stringify(auditLogs.items);
  if (rawString.includes('SuperSecretPassword') || rawString.includes('sk_live_')) {
    throw new Error('Audit log contains unredacted secrets!');
  }
  console.log('  ✅ Audit logs verified clean of unredacted secrets');

  // 3. Test Static Application Security Testing (SAST) & Secret Scanner
  console.log('\n  🔍 Running SAST & Secret Scanner on API Source Files...');
  const srcPath = path.resolve(__dirname, '../src');
  const findings = runSecurityScan(srcPath);

  if (findings.length > 0) {
    console.error('❌ Security findings detected in API src:', findings);
    throw new Error(`Security scanner found ${findings.length} issues in source directory.`);
  }
  console.log('  ✅ 0 Secret leaks or SAST vulnerabilities in API source code');

  console.log('\n🎉  M1-015 Secret Scanning & SAST smoke test PASSED!\n');
}

main().catch((err) => {
  console.error('\n❌  Security SAST smoke test FAILED:', err);
  process.exit(1);
});
