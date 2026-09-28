type LoginResponse = {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string };
};

type UserSummary = {
  id: string;
  email: string;
  displayName: string;
  status: string;
  roles: Array<{ id: string; code: string }>;
  outlets: Array<{ id: string; code: string }>;
};

type RoleSummary = {
  id: string;
  code: string;
  name: string;
  permissions: string[] | Array<{ id: string; code: string }>;
};

type AuditPaginatedResponse = {
  items: Array<{ id: string; action: string; entityType: string }>;
  total: number;
  page: number;
  limit: number;
};

async function request<T>(baseUrl: string, path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = await response.json() as T;
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function main(): Promise<void> {
  const baseUrl = process.env.AUTH_BASE_URL ?? process.env.API_BASE_URL ?? 'http://localhost:3001';
  const email = process.env.TEST_ADMIN_EMAIL ?? 'admin@rjpos.local';
  const password = process.env.TEST_ADMIN_PASSWORD;

  if (!password) {
    throw new Error('TEST_ADMIN_PASSWORD is required for smoke test');
  }

  console.log('1. Logging in as admin...');
  const login = await request<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  const headers = {
    authorization: `Bearer ${login.accessToken}`,
    'content-type': 'application/json',
  };

  console.log('2. Querying user permissions & access...');
  const permissions = await request<Array<{ id: string; code: string }>>(baseUrl, '/access/permissions', { headers });
  if (!Array.isArray(permissions) || permissions.length === 0) {
    throw new Error('Permissions list is empty');
  }
  console.log(`Found ${permissions.length} permissions.`);

  console.log('3. Creating test role...');
  const testRoleCode = `TEST_ROLE_${Date.now()}`;
  const createdRole = await request<RoleSummary>(baseUrl, '/access/roles', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      code: testRoleCode,
      name: 'Test Role',
      permissionIds: [permissions[0].id],
    }),
  });
  if (createdRole.code !== testRoleCode) {
    throw new Error('Role creation failed');
  }
  console.log(`Created role ${createdRole.code}`);

  console.log('4. Creating test user...');
  const testUserEmail = `testuser_${Date.now()}@rjpos.local`;
  const createdUser = await request<UserSummary>(baseUrl, '/access/users', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: testUserEmail,
      displayName: 'Test User',
      password: 'TestPassword123!',
      roleIds: [createdRole.id],
    }),
  });
  if (createdUser.email !== testUserEmail) {
    throw new Error('User creation failed');
  }
  console.log(`Created user ${createdUser.email}`);

  console.log('5. Updating test user...');
  const updatedUser = await request<UserSummary>(baseUrl, `/access/users/${createdUser.id}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      displayName: 'Updated Test User',
    }),
  });
  if (updatedUser.displayName !== 'Updated Test User') {
    throw new Error('User update failed');
  }

  console.log('6. Deactivating test user...');
  await request<{ message: string }>(baseUrl, `/access/users/${createdUser.id}`, {
    method: 'DELETE',
    headers,
  });

  console.log('7. Deleting test role...');
  await request<{ message: string }>(baseUrl, `/access/roles/${createdRole.id}`, {
    method: 'DELETE',
    headers,
  });

  console.log('8. Querying audit logs with pagination...');
  const auditLogs = await request<AuditPaginatedResponse>(baseUrl, '/access/audit?page=1&limit=10', { headers });
  if (!Array.isArray(auditLogs.items) || auditLogs.items.length === 0) {
    throw new Error('Audit log query returned no items');
  }
  console.log(`Audit log query success. Total records: ${auditLogs.total}`);

  console.log('9. Testing audit log purge retention policy endpoint...');
  const purgeResult = await request<{ message: string; deletedCount: number }>(baseUrl, '/access/audit/purge', {
    method: 'POST',
    headers,
    body: JSON.stringify({ retentionDays: 365 }),
  });
  console.log(`Audit purge executed. ${purgeResult.message}`);

  console.log('M1-006 and M1-007 Access smoke test passed successfully.');
}

main().catch((error: unknown) => {
  console.error('Smoke test failed:', error);
  process.exitCode = 1;
});
