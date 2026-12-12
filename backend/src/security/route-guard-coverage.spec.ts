import * as fs from 'fs';
import * as path from 'path';

function walk(dir: string): string[] {
  const res: string[] = [];
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) res.push(...walk(full));
    else if (entry.endsWith('.controller.ts')) res.push(full);
  }
  return res;
}

// Explicit allowlist with one-line justification each
const ALLOWLIST = new Set<string>([
  'POST /auth/login', // Public login endpoint
  'POST /auth/refresh', // Public refresh token endpoint
  'POST /auth/register', // Public tenant registration endpoint
  'GET /health', // Public liveness/readiness probe
  'GET /health/live', // Public liveness probe
  'GET /health/ready', // Public readiness probe
]);

const PROTECTED_MODULES = new Set([
  'sales', 'purchases', 'expenses', 'inventory', 'accounting', 'finance',
  'reports', 'hr', 'payroll', 'documents', 'export', 'search', 'dashboard',
  'notifications', 'audit-logs', 'security', 'customers', 'vendors', 'banking',
]);

describe('Route Guard Coverage (Step A — Honest Controller Enumeration)', () => {
  it('fails if any non-allowlisted route lacks JwtAuthGuard + permission decorator or protected-entity metadata', () => {
    const srcDir = path.resolve(__dirname, '..');
    const files = walk(srcDir);
    const unguarded: string[] = [];

    for (const f of files) {
      const txt = fs.readFileSync(f, 'utf8');
      const ctrlMatch = txt.match(/@Controller\(['"]([^'"]*)['"]\)/);
      const ctrl = ctrlMatch ? ctrlMatch[1] : '';
      const hasJwt = /JwtAuthGuard/.test(txt);
      const hasPerm = /PermissionsGuard|RequirePermission|RolesGuard/.test(txt);
      const hasConf = /RequireConfidentialAccess|ConfidentialAccessGuard/.test(txt);
      const mod = path.relative(srcDir, f).split(path.sep)[0];
      const handlesProtected = PROTECTED_MODULES.has(mod);

      for (const line of txt.split(/\r?\n/)) {
        const m = line.match(/@(Get|Post|Put|Patch|Delete)\((?:['"]([^'"]*)['"])?\)/);
        if (m) {
          const route = `${m[1].toUpperCase()} /${[ctrl, m[2] || ''].filter(Boolean).join('/')}`.replace(/\/+/g, '/');
          if (ALLOWLIST.has(route)) continue;
          if (!hasJwt || !hasPerm || (handlesProtected && !hasConf)) {
            unguarded.push(`${route} (${mod})`);
          }
        }
      }
    }

    expect(unguarded).toEqual([]);
  });
});
