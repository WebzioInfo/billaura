import { CompanyContext } from '../common/context/company-context';
import { SequenceService } from '../shared/sequence/sequence.service';
import { HrMastersService } from './hr-masters.service';

describe('tenant dropdowns', () => {
  it('reads empty HR lists without creating defaults', async () => {
    const tables = ['department','designation','shift','employmentType','leaveType','salaryComponent'];
    const db = Object.fromEntries(tables.map(name => [name, { findMany: jest.fn().mockResolvedValue([]) }]));
    const service = new HrMastersService(db as any);
    await CompanyContext.run('tenant','user', async () => {
      await Promise.all([service.getDepartments(), service.getDesignations(), service.getShifts(),
        service.getEmploymentTypes(), service.getLeaveTypes(), service.getSalaryComponents()]);
    });
    for (const table of tables) {
      expect(db[table].findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ companyId:'tenant' }),
      }));
    }
  });

  it('reads only the selected company’s active departments for internal invoices', async () => {
    const rows = [{id:'new',name:'Tenant-defined department'}];
    const findMany = jest.fn().mockResolvedValue(rows);
    const service = new SequenceService({department:{findMany}} as any);
    expect(await service.invoiceDepartments('tenant')).toEqual(rows);
    expect(findMany).toHaveBeenCalledWith({
      where:{companyId:'tenant',isActive:true,deletedAt:null},
      select:{id:true,name:true},orderBy:{name:'asc'},
    });
  });
});
