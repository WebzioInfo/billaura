import { CompanyContext } from '../common/context/company-context';
import { hideInternal, InternalDataInterceptor } from '../security/internal-data.interceptor';
import { scopeInternal } from './internal-scope';
import { of } from 'rxjs';

describe('internal data boundary', () => {
  it('filters detail, list, update, delete and lines while preserving the original criteria', () => {
    CompanyContext.run('tenant', 'actor', () => {
      CompanyContext.setInternalAccess(false);
      for (const model of ['Invoice', 'Product', 'Expense', 'Purchase', 'JournalEntry', 'BusinessPartner', 'InvoiceItem', 'PurchaseAttachment', 'ReceiptAllocation', 'PaymentAllocation']) {
        for (const operation of ['findUnique','findMany','count','update','delete']) {
          const args: any = { where: { id: 'record', AND: { companyId: 'tenant' } } };
          scopeInternal(model, operation, args);
          expect(args.where.id).toBe('record');
          expect(args.where.AND[0]).toEqual({ companyId: 'tenant' });
          expect(JSON.stringify(args.where.AND[1])).toContain('CONFIDENTIAL');
        }
      }
      expect(() => scopeInternal('Product','create',{ data: { confidentialityLevel: 'CONFIDENTIAL' } })).toThrow();
      const args: any = { include: { product: { select: { name: true } } } };
      scopeInternal('InvoiceItem','findMany', args);
      expect(args.include.product.select.confidentialityLevel).toBe(true);
    });
  });
  it('marks only the requested model and its journal, and preserves reporting totals', () => {
    CompanyContext.run('tenant','actor', () => {
      CompanyContext.setInternalAccess(true, 'Purchase');
      for (const model of ['Purchase','JournalEntry','Product']) {
        const args: any = { data: {} };
        scopeInternal(model,'create',args);
        expect(args.data.confidentialityLevel).toBe(model === 'Product' ? undefined : 'CONFIDENTIAL');
      }
      CompanyContext.setInternalAccess(false, undefined, true);
      const args = { where: { companyId: 'tenant' } };
      scopeInternal('Invoice','aggregate',args);
      expect(args.where).toEqual({ companyId: 'tenant' });
    });
  });
  it('preserves complete tax and financial statements without granting internal write access', async () => {
    const interceptor = new InternalDataInterceptor({} as any);
    for (const path of ['/api/taxes/gstr-1', '/api/taxes/gstr-2', '/api/taxes/summary', '/api/accounts/trial-balance', '/api/reports/ledger']) {
      const ctx = {switchToHttp:()=>({getRequest:()=>({headers:{}, path, method:'GET'})})};
      await CompanyContext.run('company', 'user', async () => {
        await interceptor.intercept(ctx as any,{handle:()=>of({})});
        expect(CompanyContext.access()).toMatchObject({ reporting: true, unlocked: false });
        const read: any = {};
        scopeInternal('Invoice', 'findMany', read);
        expect(read.where).toBeUndefined();
        const write: any = {};
        scopeInternal('Invoice', 'delete', write);
        expect(write.where.AND).toBeDefined();
      });
    }
  });

  it('removes nested restricted records and legacy internal numbers', () => {
    expect(hideInternal({rows:[{invoiceNo:'INT-X/1'}, {id:1,product:{confidentialityLevel:'CONFIDENTIAL'}}]}))
      .toEqual({rows:[{id:1,product:null}]});
  });
  it('rejects direct access to internal series and writes while locked', async () => {
    const interceptor = new InternalDataInterceptor({} as any);
    for (const req of [
      {path:'/api/sequences/config/INTERNAL:lab', params:{documentType:'INTERNAL:lab'}},
      {path:'/api/sales/invoices',method:'POST',body:{internalDepartmentId:'lab'}},
      {path:'/api/products',method:'POST',headers:{'x-internal-entry':'1'}},
    ]) {
      const ctx = {switchToHttp:()=>({getRequest:()=>({headers:{},...req})})};
      await expect(interceptor.intercept(ctx as any,{handle:()=>of({})})).rejects.toThrow('Internal access required');
    }
  });
});
