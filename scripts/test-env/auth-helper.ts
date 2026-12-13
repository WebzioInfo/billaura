export interface DemoLoginResult {
  email: string;
  accessToken: string;
  cookies: string[];
}

/**
 * Logs in a synthetic demo user through the real API and returns
 * the access token and Set-Cookie headers for supertest/e2e tests.
 */
export async function loginDemoUser(
  baseUrl: string,
  email: string,
  password = process.env.TEST_DEMO_PASSWORD ?? 'SynthDemo!2026',
): Promise<DemoLoginResult> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Demo login failed for ${email}: ${res.status} ${body}`);
  }

  const json = (await res.json()) as {
    data?: { accessToken?: string; access_token?: string };
    accessToken?: string;
  };
  const accessToken =
    json.data?.accessToken ?? json.data?.access_token ?? json.accessToken ?? '';

  const setCookie = res.headers.get('set-cookie');
  const cookies = setCookie ? [setCookie] : [];

  return { email, accessToken, cookies };
}
