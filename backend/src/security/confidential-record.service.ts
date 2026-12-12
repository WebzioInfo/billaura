import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfidentialAccessService } from './confidential-access.service';
import { ConfidentialityLevelType } from './confidential-access.decorator';
import { EnforcementMode } from './route-policy.guard';

export interface ConfidentialRecordTarget {
  companyId?: string;
  confidentialityLevel?: ConfidentialityLevelType | string | null;
}

export interface ConfidentialUserContext {
  companyId: string;
  userId: string;
  roleId?: string;
  role?: string;
  permissions?: string[];
  isAccountant?: boolean;
  stepUpVerified?: boolean;
}

export interface AssertRecordAccessOptions {
  requireStepUp?: boolean;
}

@Injectable()
export class ConfidentialRecordService {
  private readonly logger = new Logger(ConfidentialRecordService.name);

  constructor(private readonly accessService: ConfidentialAccessService) {}

  getMode(): EnforcementMode {
    const raw = (process.env.CONFIDENTIAL_ENFORCEMENT || 'off').toLowerCase();
    if (raw === 'report' || raw === 'enforce') return raw;
    return 'off';
  }

  isAccountantOrCompliance(user: ConfidentialUserContext): boolean {
    return Boolean(
      user.isAccountant ||
        user.role === 'ACCOUNTANT' ||
        user.permissions?.includes('reports:compliance'),
    );
  }

  async assertCanAccess(
    record: ConfidentialRecordTarget | null | undefined,
    user: ConfidentialUserContext,
    options?: AssertRecordAccessOptions,
  ): Promise<void> {
    if (!record) return;

    // Invariant I7: strict companyId tenant isolation is always enforced
    if (record.companyId && record.companyId !== user.companyId) {
      throw new ForbiddenException('Cross-tenant record access denied');
    }

    const mode = this.getMode();
    if (mode === 'off') return;

    // Invariant I6: Accountant/Compliance users always get complete records
    if (this.isAccountantOrCompliance(user)) return;

    const requiredLevel = (record.confidentialityLevel || 'NONE') as ConfidentialityLevelType;
    if (requiredLevel === 'NONE') return;

    try {
      await this.accessService.assertCanAccess(
        user.companyId,
        user.userId,
        user.roleId,
        requiredLevel,
        false,
      );

      if (options?.requireStepUp && !user.stepUpVerified) {
        throw new ForbiddenException('Step-up authentication required');
      }
    } catch (err) {
      if (mode === 'report') {
        this.logger.warn(
          `[REPORT] Would deny record access (${requiredLevel}) for user ${user.userId}: ${(err as Error).message}`,
        );
        return;
      }
      throw err;
    }
  }
}
