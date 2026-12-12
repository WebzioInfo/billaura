const fs = require('fs');
const path = require('path');

function walk(dir) {
  const res = [];
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) res.push(...walk(p));
    else if (f.endsWith('.controller.ts')) res.push(p);
  }
  return res;
}

const PROTECTED = new Set([
  'sales', 'purchases', 'expenses', 'inventory', 'accounting', 'finance',
  'reports', 'hr', 'payroll', 'documents', 'export', 'search', 'dashboard',
  'notifications', 'audit-logs', 'security', 'customers', 'vendors', 'banking', 'crm',
]);

const ALLOWLIST = new Set([
  'POST /auth/login',
  'POST /auth/refresh',
  'POST /auth/register',
  'GET /health',
  'GET /health/live',
  'GET /health/ready',
]);

const AUTHENTICATED_ONLY = new Set([
  'GET /auth/me',
  'POST /auth/logout',
  'POST /auth/logout-all',
  'GET /auth/sessions',
  'GET /auth/onboard/status',
  'POST /security/passcode',
  'POST /security/verify',
  'POST /security/reset/complete',
  'GET /lookup/search',
  'GET /search',
]);

function resolvePolicy(route, method, mod) {
  if (route.startsWith('GET /platform') || route.startsWith('POST /platform') || route === 'GET /health/database' || route === 'GET /health/system') {
    return { tier: 'platform', permission: 'platform:admin', stepUp: 'never' };
  }
  if (AUTHENTICATED_ONLY.has(route)) {
    return { tier: 'authenticated', permission: null, stepUp: 'never' };
  }
  if (mod === 'security') return { tier: 'sensitive', permission: 'security:admin', stepUp: method === 'GET' ? 'never' : 'always' };
  if (mod === 'reports' || mod === 'taxes' || mod === 'audit-logs' || /trial-balance|profit-loss|balance-sheet|cash-flow/.test(route)) {
    return { tier: 'sensitive', permission: 'reports:compliance', stepUp: 'never' };
  }
  if (mod === 'backup') return { tier: 'sensitive', permission: 'backups:manage', stepUp: 'always' };
  if (mod === 'roles') return { tier: 'sensitive', permission: 'roles:manage', stepUp: method === 'GET' ? 'never' : 'always' };
  if (mod === 'users') return { tier: 'sensitive', permission: 'users:manage', stepUp: method === 'GET' ? 'never' : 'always' };
  if (method === 'DELETE' && PROTECTED.has(mod)) {
    return { tier: 'sensitive', permission: 'documents:cancel', stepUp: 'policy' };
  }
  if (/export|bulk-pdf/.test(route)) {
    return { tier: 'sensitive', permission: 'data:export', stepUp: 'policy' };
  }
  return {
    tier: 'module',
    permission: `${mod}:${method === 'GET' ? 'read' : 'write'}`,
    stepUp: PROTECTED.has(mod) && method !== 'GET' ? 'policy' : 'never',
  };
}

const files = walk('backend/src');
const entryMap = new Map();

for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  const ctrlSingle = txt.match(/@Controller\(['"]([^'"]*)['"]\)/);
  const ctrlArr = txt.match(/@Controller\(\[\s*['"]([^'"]*)['"]/);
  const ctrl = ctrlSingle ? ctrlSingle[1] : ctrlArr ? ctrlArr[1] : '';
  const mod = path.relative('backend/src', f).split(path.sep)[0];
  const isProt = PROTECTED.has(mod);

  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/@(Get|Post|Put|Patch|Delete)\((?:['"]([^'"]*)['"])?\)/);
    if (m) {
      const method = m[1].toUpperCase();
      const route = `${method} /${[ctrl, m[2] || ''].filter(Boolean).join('/')}`.replace(/\/+/g, '/');
      if (ALLOWLIST.has(route) || entryMap.has(route)) continue;
      const { tier, permission, stepUp } = resolvePolicy(route, method, mod);
      entryMap.set(
        route,
        `  ${JSON.stringify(route)}: { tier: ${JSON.stringify(tier)}, permission: ${JSON.stringify(permission)}, confidentialLevel: 'NONE', stepUp: ${JSON.stringify(stepUp)}, protectedEntity: ${isProt}, scoping: 'company' },`,
      );
    }
  }
}

const out = `export type StepUpPolicy = 'never' | 'policy' | 'always';
export type RouteTier = 'authenticated' | 'module' | 'sensitive' | 'platform';

export interface RoutePolicyEntry {
  tier: RouteTier;
  permission: string | null;
  confidentialLevel: 'NONE' | 'RESTRICTED' | 'CONFIDENTIAL';
  stepUp: StepUpPolicy;
  protectedEntity: boolean;
  scoping: 'company' | 'public';
}

export const ROUTE_POLICY: Record<string, RoutePolicyEntry> = {
${Array.from(entryMap.values()).join('\n')}
};
`;

fs.writeFileSync('backend/src/security/route-policy.ts', out);
console.log(`Generated backend/src/security/route-policy.ts with ${entryMap.size} routes`);
