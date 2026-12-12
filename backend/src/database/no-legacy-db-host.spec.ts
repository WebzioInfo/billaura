import * as fs from 'fs';
import * as path from 'path';

describe('No hardcoded legacy db.prisma.io hosts in source', () => {
  it('ensures backend/src production files do not reference db.prisma.io', () => {
    const srcRoot = path.resolve(__dirname, '..');
    const violations: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
          const content = fs.readFileSync(full, 'utf8');
          // Allow intentional warning check in prisma.service.ts
          if (full.endsWith('prisma.service.ts')) continue;
          if (content.includes('db.prisma.io')) {
            violations.push(full);
          }
        }
      }
    };

    walk(srcRoot);
    expect(violations).toEqual([]);
  });
});
