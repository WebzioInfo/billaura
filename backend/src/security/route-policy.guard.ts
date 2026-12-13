import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ROUTE_POLICY } from './route-policy';
import { ConfidentialAccessService } from './confidential-access.service';

export type EnforcementMode = 'off' | 'report' | 'enforce';

export const ALLOWLIST = new Set<string>([
  'POST /auth/login', // Public login endpoint
  'POST /auth/refresh', // Public refresh token endpoint
  'POST /auth/register', // Public tenant registration endpoint
  'POST /auth/verify-email',
  'POST /auth/forgot-password',
  'POST /auth/verify-reset-otp',
  'POST /auth/reset-password',
  'POST /auth/resend-otp',
  'GET /health', // Public liveness/readiness probe
  'GET /health/live', // Public liveness probe
  'GET /health/ready', // Public readiness probe
]);

@Injectable()
export class RoutePolicyGuard implements CanActivate, OnModuleInit {
  private readonly logger = new Logger(RoutePolicyGuard.name);

  constructor(private readonly accessService: ConfidentialAccessService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'production' && this.getMode() === 'off') {
      this.logger.warn(
        'CONFIDENTIAL_ENFORCEMENT is "off" in production. Roll out via "report" then "enforce".',
      );
    }
  }

  getMode(): EnforcementMode {
    const raw = (process.env.CONFIDENTIAL_ENFORCEMENT || 'off').toLowerCase();
    if (raw === 'report' || raw === 'enforce') return raw;
    return 'off';
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const mode = this.getMode();
    const req = context.switchToHttp().getRequest();
    const method = (req.method || 'GET').toUpperCase();
    const routePath = (req.route?.path || req.path || '').replace(/^\/api/, '');
    const key = `${method} ${routePath}`.replace(/\/+/g, '/');

    if (ALLOWLIST.has(key)) return true;

    const policy = ROUTE_POLICY[key];

    // Platform routes ALWAYS require SUPER_ADMIN regardless of CONFIDENTIAL_ENFORCEMENT
    if (policy?.tier === 'platform' && req.user?.globalRole !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Platform access required');
    }

    if (mode === 'off') return true;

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

    if (policy.permission && req.user?.globalRole !== 'SUPER_ADMIN') {
      const userPerms: string[] = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
      if (!userPerms.includes('*') && !userPerms.includes(policy.permission)) {
        if (mode === 'report') {
          this.logger.warn(`[REPORT] Would deny ${key} for user ${userId}: missing permission ${policy.permission}`);
          return true;
        }
        throw new ForbiddenException(`Missing required permission: ${policy.permission}`);
      }
    }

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
