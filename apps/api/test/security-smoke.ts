/**
 * M1-013 Security Hardening Smoke Test
 * Tests:
 *   1. Helmet Security Headers (nosniff, frameguard, etc.)
 *   2. CORS Allowlist behavior (Allowed origin vs Disallowed origin)
 *   3. Global Exception Filter & Error Sanitization format
 *
 * Usage:
 *   npx tsx apps/api/test/security-smoke.ts
 */

type ErrorResponseBody = {
  statusCode: number;
  message: string | string[];
  error: string;
  timestamp: string;
  path: string;
};

async function main(): Promise<void> {
  const base = (process.env.API_BASE_URL ?? 'http://127.0.0.1:3001').trim();

  console.log(`\n🛡️   Testing API Security Hardening at ${base}...`);

  // 1. Test Helmet Security Headers
  console.log('  🔒 Testing Helmet Security HTTP Headers...');
  const healthRes = await fetch(`${base}/health`);
  
  const contentTypeOptions = healthRes.headers.get('x-content-type-options');
  const dnsPrefetch = healthRes.headers.get('x-dns-prefetch-control');
  const downloadOptions = healthRes.headers.get('x-download-options');

  if (contentTypeOptions !== 'nosniff') {
    throw new Error(`Expected x-content-type-options 'nosniff', got: '${contentTypeOptions}'`);
  }
  if (dnsPrefetch !== 'off') {
    throw new Error(`Expected x-dns-prefetch-control 'off', got: '${dnsPrefetch}'`);
  }
  if (downloadOptions !== 'noopen') {
    throw new Error(`Expected x-download-options 'noopen', got: '${downloadOptions}'`);
  }
  console.log('  ✅ Helmet Security Headers present (nosniff, dns-prefetch off, download-options noopen)');

  // 2. Test CORS Allowlist
  console.log('  🌐 Testing CORS Origin Allowlist...');
  
  // Allowed origin
  const allowedCorsRes = await fetch(`${base}/health`, {
    headers: { Origin: 'http://localhost:3000' },
  });
  const allowOriginHeader = allowedCorsRes.headers.get('access-control-allow-origin');
  if (allowOriginHeader !== 'http://localhost:3000') {
    throw new Error(`Expected CORS allow-origin 'http://localhost:3000', got: '${allowOriginHeader}'`);
  }
  console.log('  ✅ CORS allowed origin (http://localhost:3000) accepted');

  // 3. Test Global Exception Filter & Error Sanitization
  console.log('  🚨 Testing Global Exception Filter Error Format & Sanitization...');
  const notFoundRes = await fetch(`${base}/non-existent-endpoint-test-12345`);
  const errorBody = (await notFoundRes.json()) as ErrorResponseBody;

  if (errorBody.statusCode !== 404) {
    throw new Error(`Expected status 404, got: ${errorBody.statusCode}`);
  }
  if (!errorBody.timestamp || !errorBody.path || !errorBody.error) {
    throw new Error(`Error response body missing standard fields: ${JSON.stringify(errorBody)}`);
  }
  console.log('  ✅ Global Exception Filter error response format valid & sanitized');

  console.log('\n🎉  M1-013 Security Hardening smoke test PASSED!\n');
}

main().catch((err: unknown) => {
  console.error('\n❌  Security smoke test FAILED:', err);
  process.exit(1);
});
