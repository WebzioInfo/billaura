import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ROUTE_POLICY } from './route-policy';
import { ConfidentialAccessService } from './confidential-access.service';

export type EnforcementMode = 'off' | 'report' | 'enforce';

export const ALLOWLIST = new Set<string>([
  'POST /auth/login', // Public login endpoint
  'POST /auth/refresh', // Public refresh token endpoint
  'POST /auth/register', // Public tenant registration endpoint
  'GET /health', // Public liveness/readiness probe
  'GET /health/live', // Public liveness probe
  'GET /health/ready', // Public readiness probe
]);

@Injectable()
export class RoutePolicyGuard implements CanActivate {
  private readonly logger = new Logger(RoutePolicyGuard.name);

  constructor(private readonly accessService: ConfidentialAccessService) {}

  getMode(): EnforcementMode {
    const raw = (process.env.CONFIDENTIAL_ENFORCEMENT || 'off').toLowerCase();
    if (raw === 'report' || raw === 'enforce') return raw;
    return 'off';
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const mode = this.getMode();
    if (mode === 'off') return true;

    const req = context.switchToHttp().getRequest();
    const method = (req.method || 'GET').toUpperCase();
    const routePath = (req.route?.path || req.path || '').replace(/^\/api/, '');
    const key = `${method} ${routePath}`.replace(/\/+/g, '/');

    if (ALLOWLIST.has(key)) return true;

    const policy = ROUTE_POLICY[key];
    if (!policy) {
      if (mode === 'report') {
        this.logger.warn(`[REPORT] Unmapped route accessed: ${key}`);
        return true;
      }
      throw new ForbiddenException(`Route not in security policy: ${key}`);
    }

    const companyId = req.user?.companyId || req.headers?.['x-company-id'];
    const userId = req.user?.userId || req.user?.id;
    const roleId = req.user?.roleId;

    if (policy.tier === 'platform' && req.user?.globalRole !== 'SUPER_ADMIN') {
      if (mode === 'report') {
        this.logger.warn(`[REPORT] Would deny platform route ${key} for user ${userId}`);
        return true;
      }
      throw new ForbiddenException('Platform access required');
    }
    const isAccountant = Boolean(
      req.user?.permissions?.includes('reports:compliance') || req.user?.role === 'ACCOUNTANT',
    );

    if (policy.confidentialLevel !== 'NONE') {
      try {
        await this.accessService.assertCanAccess(companyId, userId, roleId, policy.confidentialLevel, isAccountant);
      } catch (err) {
        if (mode === 'report') {
          this.logger.warn(`[REPORT] Would deny ${key} for user ${userId}: ${(err as Error).message}`);
          return true;
        }
        throw err;
      }
    }

    return true;
  }
}
