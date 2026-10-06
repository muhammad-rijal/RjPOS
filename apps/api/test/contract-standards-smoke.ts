/**
 * M1-017 Typed API Contract, Standard Error Format, & Correlation ID Smoke Test
 * Tests:
 *   1. X-Correlation-ID HTTP header generation & propagation.
 *   2. Custom incoming X-Correlation-ID preservation.
 *   3. Standard Error Response payload structure (statusCode, message, error, timestamp, path, correlationId).
 *
 * Usage:
 *   npx tsx apps/api/test/contract-standards-smoke.ts
 */

import type { ErrorResponseBody } from '../src/common/filters/global-exception.filter';

async function main(): Promise<void> {
  const base = (process.env.API_BASE_URL ?? 'http://127.0.0.1:3001').trim();

  console.log(`\n🏷️   Testing API Contract Standards, Error Format, & Correlation ID at ${base}...`);

  // 1. Test Auto-Generated Correlation ID
  console.log('\n  🆔 Testing Auto-Generated X-Correlation-ID Response Header...');
  const res1 = await fetch(`${base}/health`);
  const cid1 = res1.headers.get('x-correlation-id');

  if (!cid1 || !cid1.startsWith('cid_')) {
    throw new Error(`Auto-generated correlation ID header missing or invalid: ${cid1}`);
  }
  console.log(`  ✅ X-Correlation-ID auto-generated OK (${cid1})`);

  // 2. Test Custom Incoming Correlation ID Propagation
  console.log('\n  🔁 Testing Custom Incoming X-Correlation-ID Header Propagation...');
  const customCid = 'test_trace_id_998877665544';
  const res2 = await fetch(`${base}/health`, {
    headers: { 'x-correlation-id': customCid },
  });
  const cid2 = res2.headers.get('x-correlation-id');

  if (cid2 !== customCid) {
    throw new Error(`Custom correlation ID not propagated back. Expected: ${customCid}, Got: ${cid2}`);
  }
  console.log(`  ✅ Custom incoming X-Correlation-ID propagated back OK (${cid2})`);

  // 3. Test Standardized Error Format Payload on 404 Endpoint
  console.log('\n  🚨 Testing Standardized Error Response Payload Structure...');
  const errorRes = await fetch(`${base}/non-existent-endpoint-404`, {
    headers: { 'x-correlation-id': customCid },
  });
  const errorBody = (await errorRes.json()) as ErrorResponseBody;

  if (
    errorBody.statusCode !== 404 ||
    !errorBody.error ||
    !errorBody.message ||
    !errorBody.timestamp ||
    !errorBody.path ||
    errorBody.correlationId !== customCid
  ) {
    throw new Error(`Standardized error response payload invalid: ${JSON.stringify(errorBody)}`);
  }
  console.log('  ✅ Error response payload structure contains all required contract fields including correlationId');

  console.log('\n🎉  M1-017 Typed API Contract & Correlation ID smoke test PASSED!\n');
}

main().catch((err) => {
  console.error('\n❌  Contract standards smoke test FAILED:', err);
  process.exit(1);
});
