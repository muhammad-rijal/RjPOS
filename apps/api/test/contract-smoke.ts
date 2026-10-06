/**
 * M1-012 OpenAPI Swagger Documentation & Contract Smoke Test
 * Tests:
 *   1. OpenAPI JSON Spec availability at /docs-json
 *   2. OpenAPI version (3.x) & Info Metadata validation
 *   3. Bearer Auth Security Scheme definition
 *   4. Route presence for all domain controllers (Auth, Access, Company, Catalog, Contacts, Pricing, Health)
 *
 * Usage:
 *   npx tsx apps/api/test/contract-smoke.ts
 */

type OpenApiSpec = {
  openapi: string;
  info: {
    title: string;
    description: string;
    version: string;
  };
  paths: Record<string, Record<string, unknown>>;
  components?: {
    securitySchemes?: Record<string, unknown>;
  };
};

async function main(): Promise<void> {
  const base = (process.env.API_BASE_URL ?? 'http://127.0.0.1:3001').trim();

  console.log(`\n📋  Testing OpenAPI Contract & Documentation at ${base}/docs-json...`);

  const res = await fetch(`${base}/docs-json`);
  if (!res.ok) {
    throw new Error(`Failed to fetch OpenAPI JSON spec: ${res.status} ${res.statusText}`);
  }

  const spec = (await res.json()) as OpenApiSpec;

  // 1. Validate OpenAPI Version & Metadata
  console.log('  🔍 Validating OpenAPI spec metadata...');
  if (!spec.openapi || !spec.openapi.startsWith('3.')) {
    throw new Error(`Expected OpenAPI version 3.x, got: ${spec.openapi}`);
  }
  if (spec.info.title !== 'RjPOS REST API') {
    throw new Error(`Expected spec title 'RjPOS REST API', got: '${spec.info.title}'`);
  }
  if (spec.info.version !== '0.1.0') {
    throw new Error(`Expected spec version '0.1.0', got: '${spec.info.version}'`);
  }
  console.log('  ✅ OpenAPI 3.0 Metadata valid (Title: RjPOS REST API, Version: 0.1.0)');

  // 2. Validate Security Schemes
  console.log('  🔒 Validating Bearer Auth Security Scheme...');
  const bearerScheme = spec.components?.securitySchemes?.bearer;
  if (!bearerScheme) {
    throw new Error('Bearer Auth Security Scheme missing in spec components');
  }
  console.log('  ✅ Bearer Auth Security Scheme declared');

  // 3. Validate Domain Controller Routes
  console.log('  🛣️  Validating Controller API Path declarations...');
  const requiredPaths = [
    '/health',
    '/auth/login',
    '/access/users',
    '/company/profile',
    '/catalog/products',
    '/contacts/customers',
    '/catalog/pricing/calculate-line',
  ];

  for (const path of requiredPaths) {
    if (!spec.paths[path]) {
      throw new Error(`Required API path '${path}' missing from OpenAPI spec`);
    }
  }
  console.log('  ✅ All domain paths present in OpenAPI spec (Health, Auth, Access, Company, Catalog, Contacts, Pricing)');

  console.log('\n🎉  M1-012 OpenAPI Documentation & Contract smoke test PASSED!\n');
}

main().catch((err: unknown) => {
  console.error('\n❌  Contract smoke test FAILED:', err);
  process.exit(1);
});
