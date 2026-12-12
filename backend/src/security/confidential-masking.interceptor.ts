import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ConfidentialAccessService } from './confidential-access.service';

@Injectable()
export class ConfidentialMaskingInterceptor implements NestInterceptor {
  constructor(private readonly accessService: ConfidentialAccessService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const req = context.switchToHttp().getRequest();
    if (req.method && req.method !== 'GET') {
      return next.handle();
    }
    const companyId = req.user?.companyId || req.headers?.['x-company-id'];
    const userId = req.user?.userId || req.user?.id;
    const roleId = req.user?.roleId;
    const isAccountant = Boolean(
      req.user?.permissions?.includes('reports:compliance') ||
      req.user?.role === 'ACCOUNTANT' ||
      req.user?.role === 'ADMIN' ||
      req.user?.role === 'SUPER_ADMIN',
    );

    let userMaxLevel: 'NONE' | 'RESTRICTED' | 'CONFIDENTIAL' = 'NONE';
    if (!isAccountant && companyId && userId) {
      const access = await this.accessService.getUserAccess(companyId, userId, roleId);
      userMaxLevel = access.maxLevel;
    }

    return next.handle().pipe(
      map((body) => {
        if (isAccountant || !body || typeof body !== 'object') return body;
        if (Array.isArray(body)) {
          return this.accessService.maskCollection(body, userMaxLevel, false);
        }
        if (Array.isArray(body.data)) {
          return {
            ...body,
            data: this.accessService.maskCollection(body.data, userMaxLevel, false),
          };
        }
        if (body.data && typeof body.data === 'object') {
          return {
            ...body,
            data: this.accessService.maskRecord(body.data, userMaxLevel, false),
          };
        }
        return this.accessService.maskRecord(body, userMaxLevel, false);
      }),
    );
  }
}
