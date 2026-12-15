import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { map } from 'rxjs';
import { CompanyContext } from '../common/context/company-context';
import { SecurityService } from './security.service';

const entries: Record<string, string> = {
  '/products': 'Product', '/expenses': 'Expense', '/purchases': 'Purchase',
  '/sales/invoices': 'Invoice', '/customers': 'BusinessPartner', '/vendors': 'BusinessPartner',
};

export function hideInternal(value: any): any {
  if (Array.isArray(value)) return value.map(hideInternal).filter(item => item !== undefined);
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return value;
  if (value.confidentialityLevel === 'CONFIDENTIAL' || [value.invoiceNo, value.orderNo, value.receiptNo, value.quotationNo].some(n => /^INT-/i.test(n || '')) ||
      /^INTERNAL:/i.test(value.documentType || '')) return undefined;
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, hideInternal(v) ?? null]));
}

@Injectable()
export class InternalDataInterceptor implements NestInterceptor {
  constructor(private readonly security: SecurityService) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const companyId = CompanyContext.getCompanyId();
    const userId = CompanyContext.getUserId();
    const token = req.headers['x-internal-token'];
    let unlocked = false;
    if (token) {
      if (!companyId || !userId || typeof token !== 'string') throw new ForbiddenException('Invalid internal session');
      try {
        await this.security.validateStepUpToken(token, userId, companyId, 'internal-data');
        unlocked = true;
      } catch {
        throw new ForbiddenException('Internal access expired');
      }
    }
    const path = req.path.toLowerCase().replace(/^\/api(?=\/)/, '').replace(/\/$/, '');
    const department = Boolean(req.body?.internalDepartmentId);
    const numbered = [req.body?.orderNo, req.body?.receiptNo, req.body?.quotationNo, req.body?.invoiceNo]
      .some(n => /^INT-/i.test(String(n || '').trim()));
    const entry = req.headers['x-internal-entry'] === '1' || department;
    if (entry && (req.method !== 'POST' || !Object.hasOwn(entries, path))) throw new ForbiddenException('Unsupported internal entry');
    if (!unlocked && (numbered || entry || path === '/sequences/invoice-departments' ||
      /^INTERNAL:/i.test(req.params?.documentType || '') || /^INTERNAL:/i.test(req.query?.type || '') ||
      [req.body?.invoiceNo, req.body?.documentNo, req.body?.docNo].some(n => /^INT-/i.test(String(n || '').trim())))) {
      throw new ForbiddenException('Internal access required');
    }
    // Preserve complete statutory calculations and immutable audit records.
    const reporting = /^\/(reports|gst|taxes|tax-reports|audit-logs)(\/|$)/.test(path) ||
      /^\/accounts\/(trial-balance|profit-loss|balance-sheet|cash-flow)$/.test(path);
    CompanyContext.setInternalAccess(unlocked, entry ? entries[path] : numbered ? 'JournalEntry' : undefined, reporting);
    if (unlocked) http.getResponse().setHeader('Cache-Control', 'private, no-store');
    if (unlocked || reporting || !companyId || path.startsWith('/auth/')) return next.handle();
    return next.handle().pipe(map(value => hideInternal(value) ?? null));
  }
}
