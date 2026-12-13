import { corsOptions } from './cors.config';

describe('corsOptions wildcard domain validation', () => {
  const opts = corsOptions(['*.example.com']);

  const checkOrigin = (origin: string): Promise<boolean | undefined> =>
    new Promise((resolve, reject) => {
      (opts.origin as any)(origin, (err: Error | null, allow?: boolean) => {
        if (err) reject(err);
        else resolve(allow);
      });
    });

  it('allows exact root domain and true subdomains', async () => {
    await expect(checkOrigin('https://example.com')).resolves.toBe(true);
    await expect(checkOrigin('https://app.example.com')).resolves.toBe(true);
  });

  it('rejects lookalike domains such as evil-example.com', async () => {
    await expect(checkOrigin('https://evil-example.com')).resolves.toBe(false);
  });

  it('fails closed when no credentialed origin allowlist is configured', async () => {
    const emptyOptions = corsOptions([]);
    const allowed = await new Promise<boolean | undefined>((resolve, reject) => {
      (emptyOptions.origin as any)('https://untrusted.example', (err: Error | null, allow?: boolean) => {
        if (err) reject(err);
        else resolve(allow);
      });
    });
    expect(allowed).toBe(false);
  });
});
