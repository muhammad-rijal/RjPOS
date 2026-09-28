type LoginResponse = {
  accessToken: string;
  refreshToken: string;
  user: { email: string };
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
    throw new Error('TEST_ADMIN_PASSWORD is required');
  }

  const login = await request<LoginResponse>(baseUrl, '/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password }),
  });

  if (!login.accessToken || !login.refreshToken || login.user.email !== email) {
    throw new Error('Login response is incomplete');
  }

  const me = await request<{ user: { email: string } }>(baseUrl, '/auth/me', {
    headers: { authorization: `Bearer ${login.accessToken}` },
  });

  if (me.user.email !== email) {
    throw new Error('Authenticated user does not match login user');
  }

  const rotated = await request<LoginResponse>(baseUrl, '/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: login.refreshToken }),
  });

  await request<{ success: true }>(baseUrl, '/auth/logout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: rotated.refreshToken }),
  });

  const revokedResponse = await fetch(`${baseUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: rotated.refreshToken }),
  });

  if (revokedResponse.status !== 401) {
    throw new Error(`Revoked refresh token returned ${revokedResponse.status}`);
  }

  console.log('Auth smoke test passed.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
