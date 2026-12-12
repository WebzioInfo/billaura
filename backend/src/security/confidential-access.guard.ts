import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CONFIDENTIAL_LEVEL_KEY, ConfidentialityLevelType } from './confidential-access.decorator';
import { ConfidentialAccessService } from './confidential-access.service';

@Injectable()
export class ConfidentialAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessService: ConfidentialAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredLevel = this.reflector.getAllAndOverride<ConfidentialityLevelType>(CONFIDENTIAL_LEVEL_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredLevel || requiredLevel === 'NONE') return true;

    const req = context.switchToHttp().getRequest();
    const companyId = req.user?.companyId || req.headers?.['x-company-id'];
    const userId = req.user?.userId || req.user?.id;
    const roleId = req.user?.roleId;
    const isAccountant = Boolean(
      req.user?.permissions?.includes('reports:compliance') || req.user?.role === 'ACCOUNTANT',
    );

    await this.accessService.assertCanAccess(companyId, userId, roleId, requiredLevel, isAccountant);
    return true;
  }
}
