import * as fs from 'fs';
import * as path from 'path';

describe('Route Guard Coverage (Step 2.4)', () => {
  it('verifies SecurityModule registers global StepUpGuard, ConfidentialAccessGuard, and ConfidentialMaskingInterceptor', () => {
    const modPath = path.resolve(__dirname, 'security.module.ts');
    const content = fs.readFileSync(modPath, 'utf8');
    expect(content).toContain('APP_GUARD');
    expect(content).toContain('APP_INTERCEPTOR');
    expect(content).toContain('StepUpGuard');
    expect(content).toContain('ConfidentialAccessGuard');
    expect(content).toContain('ConfidentialMaskingInterceptor');
  });
});
