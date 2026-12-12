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

const files = walk('backend/src');
const entries = [];

for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  const ctrlMatch = txt.match(/@Controller\(['"]([^'"]*)['"]\)/);
  const ctrl = ctrlMatch ? ctrlMatch[1] : '';
  const mod = path.relative('backend/src', f).split(path.sep)[0];
  const isProt = PROTECTED.has(mod);

  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/@(Get|Post|Put|Patch|Delete)\((?:['"]([^'"]*)['"])?\)/);
    if (m) {
      const method = m[1].toUpperCase();
      const route = `${method} /${[ctrl, m[2] || ''].filter(Boolean).join('/')}`.replace(/\/+/g, '/');
      if (ALLOWLIST.has(route)) continue;
      const stepUp = mod === 'security' && method !== 'GET' ? 'policy' : isProt && method !== 'GET' ? 'policy' : 'never';
      entries.push(
        `  ${JSON.stringify(route)}: { permission: null, confidentialLevel: 'NONE', stepUp: ${JSON.stringify(stepUp)}, protectedEntity: ${isProt}, scoping: 'company' },`,
      );
    }
  }
}

const out = `export type StepUpPolicy = 'never' | 'policy' | 'always';

export interface RoutePolicyEntry {
  permission: string | null;
  confidentialLevel: 'NONE' | 'RESTRICTED' | 'CONFIDENTIAL';
  stepUp: StepUpPolicy;
  protectedEntity: boolean;
  scoping: 'company' | 'public';
}

export const ROUTE_POLICY: Record<string, RoutePolicyEntry> = {
${entries.join('\n')}
};
`;

fs.writeFileSync('backend/src/security/route-policy.ts', out);
console.log(`Generated backend/src/security/route-policy.ts with ${entries.length} routes`);
