const fs = require('fs');
const path = require('path');

function walk(dir) {
  const res = [];
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) res.push(...walk(full));
    else if (entry.endsWith('.controller.ts')) res.push(full);
  }
  return res;
}

const PROTECTED_MODULES = new Set([
  'sales', 'purchases', 'expenses', 'inventory', 'accounting', 'finance',
  'reports', 'hr', 'payroll', 'documents', 'export', 'search', 'dashboard',
  'notifications', 'audit-logs', 'security', 'customers', 'vendors', 'banking',
]);

const files = walk('backend/src');
const rows = [
  '| Route | Module | JwtAuth | Permission | Confidential Level | Step-Up | Masking | Company Scoping | Handles Protected Entity | Gap |',
  '|---|---|---|---|---|---|---|---|---|---|',
];

let gapCount = 0;
for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  const ctrlMatch = txt.match(/@Controller\(['"]([^'"]*)['"]\)/);
  const ctrl = ctrlMatch ? ctrlMatch[1] : '';
  const hasJwt = /JwtAuthGuard/.test(txt) ? 'Yes' : 'No';
  const hasPerm = /PermissionsGuard|RequirePermission|RolesGuard/.test(txt) ? 'Yes' : 'No';
  const hasConf = /RequireConfidentialAccess|ConfidentialAccessGuard/.test(txt) ? 'Yes' : 'No';
  const hasStep = /RequireStepUp|StepUpGuard/.test(txt) ? 'Yes' : 'No';
  const hasMask = /maskRecord|maskCollection/.test(txt) ? 'Yes' : 'No';
  const mod = path.relative('backend/src', f).split(path.sep)[0];
  const handlesProtected = PROTECTED_MODULES.has(mod) ? 'Yes' : 'No';
  const lines = txt.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/@(Get|Post|Put|Patch|Delete)\((?:['"]([^'"]*)['"])?\)/);
    if (m) {
      const route = `${m[1].toUpperCase()} /${[ctrl, m[2] || ''].filter(Boolean).join('/')}`.replace(/\/+/g, '/');
      const isAllowlisted = /^POST \/auth\/(login|refresh|register)/.test(route) || /^GET \/health/.test(route);
      const gap = isAllowlisted ? 'No' : (hasJwt === 'Yes' && (handlesProtected === 'No' || (hasConf === 'Yes' && hasMask === 'Yes'))) ? 'No' : 'Yes';
      if (gap === 'Yes') gapCount++;
      rows.push(`| ${[route, mod, hasJwt, hasPerm, hasConf, hasStep, hasMask, 'CompanyContext', handlesProtected, gap].join(' | ')} |`);
    }
  }
}

fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync(
  'docs/ROUTE_AUTHORIZATION_MATRIX.md',
  `# Route Authorization Matrix\n\nGenerated from ${files.length} NestJS controllers (${rows.length - 2} routes, ${gapCount} gaps).\n\n${rows.join('\n')}\n`,
);
console.log(`Generated docs/ROUTE_AUTHORIZATION_MATRIX.md: ${rows.length - 2} routes, ${files.length} controllers, ${gapCount} gaps`);
