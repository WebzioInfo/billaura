const fs = require('fs');

const txt = fs.readFileSync('backend/src/security/route-policy.ts', 'utf8');
const lines = txt.split(/\r?\n/).filter((l) => l.includes('permission:'));

const rows = [
  '# Route Permission Proposal (2A)',
  '',
  '## (a) Route -> Proposed Permission Table',
  '| Route | Proposed Permission | Status |',
  '|---|---|---|',
];

for (const l of lines) {
  const m = l.match(/"([^"]+)":/);
  if (!m) continue;
  const route = m[1];
  const [method, path] = route.split(' ');
  const mod = (path.split('/').filter(Boolean)[0] || 'root').toLowerCase();
  const perm =
    mod === 'security'
      ? 'security:admin'
      : mod === 'reports' || mod === 'taxes' || mod === 'audit-logs'
        ? 'reports:compliance'
        : method === 'GET'
          ? `${mod}:read`
          : `${mod}:write`;
  const status = method === 'GET' ? 'existing-read' : 'needs decision';
  rows.push(`| ${route} | ${perm} (NEW) | ${status} |`);
}

rows.push(
  '',
  '## (b) Role x Module Matrix',
  '| Role | Access Under Proposal |',
  '|---|---|',
  '| SUPER_ADMIN / ADMIN | Full access to all modules (bypass in PermissionsGuard) |',
  '| ACCOUNTANT | Full access to reports, taxes, audit-logs, accounting, sales/purchases read |',
  '| STAFF | Read/Create on assigned modules; **needs decision** on delete/confidential/security routes |',
);

fs.writeFileSync('docs/ROUTE_PERMISSION_PROPOSAL.md', rows.join('\n') + '\n');
console.log(`Wrote docs/ROUTE_PERMISSION_PROPOSAL.md with ${lines.length} routes`);
