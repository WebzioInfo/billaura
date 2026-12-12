import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { STEP_UP_SCOPE_KEY } from './step-up.decorator';
import { SecurityService } from './security.service';

@Injectable()
export class StepUpGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly securityService: SecurityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredScope = this.reflector.getAllAndOverride<string>(STEP_UP_SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredScope) return true;

    const req = context.switchToHttp().getRequest();
    const userId = req.user?.userId || req.user?.id;
    const companyId = req.user?.companyId || req.headers['x-company-id'];
    const token = req.headers['x-step-up-token'];

    if (!userId || !companyId || !token || typeof token !== 'string') {
      throw new UnauthorizedException('Step-up verification required');
    }

    await this.securityService.validateStepUpToken(token, userId, companyId, requiredScope);
    return true;
  }
}
