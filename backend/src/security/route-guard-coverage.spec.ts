import * as fs from 'fs';
import * as path from 'path';
import { ROUTE_POLICY } from './route-policy';
import { ALLOWLIST } from './route-policy.guard';

function walk(dir: string): string[] {
  const res: string[] = [];
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) res.push(...walk(full));
    else if (entry.endsWith('.controller.ts')) res.push(full);
  }
  return res;
}

describe('Route Guard Coverage (Step 2.4 — Central Policy Table)', () => {
  it('fails if any registered route is missing from ROUTE_POLICY and not in ALLOWLIST', () => {
    const srcDir = path.resolve(__dirname, '..');
    const files = walk(srcDir);
    const missing: string[] = [];

    for (const f of files) {
      const txt = fs.readFileSync(f, 'utf8');
      const ctrlSingle = txt.match(/@Controller\(['"]([^'"]*)['"]\)/);
      const ctrlArr = txt.match(/@Controller\(\[\s*['"]([^'"]*)['"]/);
      const ctrl = ctrlSingle ? ctrlSingle[1] : ctrlArr ? ctrlArr[1] : '';

      for (const line of txt.split(/\r?\n/)) {
        const m = line.match(/@(Get|Post|Put|Patch|Delete)\((?:['"]([^'"]*)['"])?\)/);
        if (m) {
          const route = `${m[1].toUpperCase()} /${[ctrl, m[2] || ''].filter(Boolean).join('/')}`.replace(/\/+/g, '/');
          if (ALLOWLIST.has(route)) continue;
          const entry = ROUTE_POLICY[route];
          if (!entry || (entry.tier !== 'authenticated' && !entry.permission)) {
            missing.push(route);
          }
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
