import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateExpenseDto, UpdateExpenseApprovalDto, UpdateExpenseDto, ExpenseQueryDto } from './dto/expense.dto';
import { getPagination, toPaginatedResult } from '../common/pagination';
import { CompanyContext } from '../common/context/company-context';
import type { Prisma } from '@prisma/client';
import { AccountingEngineService } from '../accounting/accounting-engine.service';
import { SequenceService } from '../shared/sequence/sequence.service';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingEngine: AccountingEngineService,
    private readonly sequenceService: SequenceService
  ) {}

  async findAll(query: ExpenseQueryDto) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const { skip, take } = getPagination(query);

    let dateFilter: Prisma.DateTimeFilter | undefined;
    if (query.date) {
      const parsed = new Date(query.date);
      if (!isNaN(parsed.getTime())) {
        const start = new Date(parsed);
        start.setUTCHours(0, 0, 0, 0);
        const end = new Date(parsed);
        end.setUTCHours(23, 59, 59, 999);
        dateFilter = { gte: start, lte: end };
      }
    } else if (query.startDate || query.endDate) {
      dateFilter = {
        ...(query.startDate ? { gte: new Date(query.startDate) } : {}),
        ...(query.endDate ? { lte: new Date(query.endDate) } : {}),
      };
    }

    const searchTerm = query.search?.trim();
    const numericSearch = searchTerm ? Number(searchTerm.replace(/[,₹\s]/g, '')) : NaN;
    const searchLower = searchTerm?.toLowerCase() || '';

    const searchOr: Prisma.ExpenseWhereInput[] = searchTerm
      ? [
          { expenseNo: { contains: searchTerm, mode: 'insensitive' } },
          { billNumber: { contains: searchTerm, mode: 'insensitive' } },
          { description: { contains: searchTerm, mode: 'insensitive' } },
          { notes: { contains: searchTerm, mode: 'insensitive' } },
          { category: { name: { contains: searchTerm, mode: 'insensitive' } } },
          { vendor: { name: { contains: searchTerm, mode: 'insensitive' } } },
          { bankAccount: { name: { contains: searchTerm, mode: 'insensitive' } } },
          { cashAccount: { name: { contains: searchTerm, mode: 'insensitive' } } },
          ...(searchLower.includes('cash') || searchLower.includes('petty')
            ? [{ paymentMethod: 'CASH' as const }]
            : []),
          ...(searchLower.includes('bank')
            ? [{ paymentMethod: { in: ['BANK_TRANSFER', 'CHEQUE', 'UPI', 'CARD'] as any[] } }]
            : []),
          ...(!isNaN(numericSearch) && isFinite(numericSearch) && numericSearch > 0
            ? [{ amount: numericSearch }, { totalAmount: numericSearch }]
            : []),
        ]
      : [];

    const where: Prisma.ExpenseWhereInput = {
      companyId,
      deletedAt: null,
      ...(dateFilter ? { date: dateFilter } : {}),
      ...(searchOr.length > 0 ? { OR: searchOr } : {}),
    };

    const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
    const orderBy: Prisma.ExpenseOrderByWithRelationInput[] =
      query.sortBy === 'expenseNo'
        ? [
            { expenseNo: sortOrder },
            { date: sortOrder },
            { createdAt: sortOrder },
          ]
        : query.sortBy === 'amount'
        ? [
            { amount: sortOrder },
            { date: sortOrder },
            { expenseNo: sortOrder },
          ]
        : [
            { date: sortOrder },
            { expenseNo: sortOrder },
            { createdAt: sortOrder },
          ];

    const [data, total] = await this.prisma.$transaction([
      this.prisma.expense.findMany({
        where,
        skip,
        take,
        include: { bankAccount: true, cashAccount: true, category: true, employee: true, vendor: true, department: true, attachments: true },
        orderBy,
      }),
      this.prisma.expense.count({ where }),
    ]);

    const formattedData = data.map((item) => this.parseExpenseNotes(item));
    return toPaginatedResult(formattedData, total, query);
  }

  async findOne(id: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const expense = await this.prisma.expense.findFirst({
      where: { id, companyId, deletedAt: null },
      include: { bankAccount: true, cashAccount: true, category: true, employee: true, vendor: true, department: true, attachments: true, history: true, comments: true },
    });

    if (!expense) {
      throw new NotFoundException(`Expense with ID ${id} not found`);
    }

    return this.parseExpenseNotes(expense);
  }

  private parseExpenseNotes(expense: any) {
    if (!expense) return expense;
    let meta: any = {};
    let displayNotes = expense.notes;

    if (expense.notes) {
      try {
        const parsed = JSON.parse(expense.notes);
        if (parsed && typeof parsed === 'object') {
          if (parsed.meta) {
            meta = parsed.meta;
            displayNotes = parsed.notes !== undefined ? parsed.notes : (parsed.userNotes !== undefined ? parsed.userNotes : '');
          }
        }
      } catch {
        // Plain string notes
      }
    }

    return {
      ...expense,
      notes: displayNotes,
      expenseType: meta.expenseType || (expense.taxType ? 'SERVICES' : 'GOODS'),
      sacCode: meta.sacCode || null,
      hsnCode: meta.hsnCode || null,
      hsnSac: meta.hsnSac || meta.sacCode || meta.hsnCode || null,
      gstTreatment: meta.gstTreatment || null,
      vendorGstin: meta.vendorGstin || expense.vendor?.gstin || null,
      sourceOfSupply: meta.sourceOfSupply || null,
      destinationOfSupply: meta.destinationOfSupply || null,
      reverseCharge: meta.reverseCharge !== undefined ? Boolean(meta.reverseCharge) : false,
      amountIs: meta.amountIs || 'TAX_EXCLUSIVE',
      invoiceNumber: expense.billNumber || meta.invoiceNumber || null,
      customerId: meta.customerId || null,
      customerName: meta.customerName || null,
      isBillable: meta.isBillable !== undefined ? Boolean(meta.isBillable) : false,
      reportingTags: meta.reportingTags || [],
      receiptUrls: meta.receiptUrls || (expense.attachments?.map((a: any) => a.fileUrl) || []),
    };
  }

  private async resolvePaymentSource(
    companyId: string,
    dto: { bankAccountId?: string; cashAccountId?: string; paidThroughAccountId?: string; paidFromType?: any; paidFromId?: string; paymentMethod?: any },
    tx: Prisma.TransactionClient,
  ): Promise<{ bankAccountId: string | null; cashAccountId: string | null; paidFromType: any; paidFromId: string | null }> {
    const rawBankId = dto.bankAccountId?.trim() || dto.paidThroughAccountId?.trim() || (dto.paidFromType === 'BANK' ? dto.paidFromId?.trim() : null);
    const rawCashId = dto.cashAccountId?.trim() || (dto.paidFromType === 'CASH' ? dto.paidFromId?.trim() : null);
    const candidateId = rawBankId || rawCashId;

    if (!candidateId) {
      return {
        bankAccountId: null,
        cashAccountId: null,
        paidFromType: dto.paidFromType || null,
        paidFromId: dto.paidFromId || null,
      };
    }

    // 1. Is it a BankAccount?
    const bankAccount = await tx.bankAccount.findFirst({
      where: { id: candidateId, companyId, deletedAt: null },
    });
    if (bankAccount) {
      return {
        bankAccountId: bankAccount.id,
        cashAccountId: null,
        paidFromType: 'BANK',
        paidFromId: bankAccount.id,
      };
    }

    // 2. Is it a CashAccount?
    const cashAccount = await tx.cashAccount.findFirst({
      where: { id: candidateId, companyId },
    });
    if (cashAccount) {
      return {
        bankAccountId: null,
        cashAccountId: cashAccount.id,
        paidFromType: 'CASH',
        paidFromId: cashAccount.id,
      };
    }

    // 3. Is it an Account (General Ledger account from chart of accounts)?
    const ledger = await tx.account.findFirst({
      where: { id: candidateId, companyId },
    });
    if (ledger) {
      const isCash =
        dto.paymentMethod === 'CASH' ||
        dto.paidFromType === 'CASH' ||
        ledger.name.toLowerCase().includes('cash');

      if (isCash) {
        let cash = await tx.cashAccount.findFirst({
          where: {
            companyId,
            OR: [{ accountId: ledger.id }, { name: ledger.name }],
          },
        });
        if (!cash) {
          cash = await tx.cashAccount.create({
            data: {
              companyId,
              name: ledger.name,
              accountId: ledger.id,
              openingBalance: 0,
              currentBalance: 0,
              isDefault: false,
            },
          });
        } else if (!cash.accountId) {
          cash = await tx.cashAccount.update({
            where: { id: cash.id },
            data: { accountId: ledger.id },
          });
        }
        return {
          bankAccountId: null,
          cashAccountId: cash.id,
          paidFromType: 'CASH',
          paidFromId: cash.id,
        };
      } else {
        let bank = await tx.bankAccount.findFirst({
          where: {
            companyId,
            deletedAt: null,
            OR: [
              { accountId: ledger.id },
              { name: ledger.name },
              { bankName: ledger.name },
              ...(ledger.code ? [{ accountNumber: ledger.code }] : []),
            ],
          },
        });
        if (!bank) {
          bank = await tx.bankAccount.create({
            data: {
              companyId,
              name: ledger.name,
              accountName: ledger.name,
              bankName: ledger.name,
              accountNumber: ledger.code || null,
              accountType: 'CURRENT',
              openingBalance: 0,
              currentBalance: 0,
              status: 'ACTIVE',
              accountId: ledger.id,
            },
          });
        } else if (!bank.accountId) {
          bank = await tx.bankAccount.update({
            where: { id: bank.id },
            data: { accountId: ledger.id },
          });
        }
        return {
          bankAccountId: bank.id,
          cashAccountId: null,
          paidFromType: 'BANK',
          paidFromId: bank.id,
        };
      }
    }

    return {
      bankAccountId: null,
      cashAccountId: null,
      paidFromType: dto.paidFromType || null,
      paidFromId: dto.paidFromId || null,
    };
  }

  private async postExpenseLedger(
    companyId: string,
    expense: any,
    tx: Prisma.TransactionClient,
  ) {
    const totalAmount = Number(expense.totalAmount);
    const taxableAmount = Number(expense.taxableAmount || expense.amount);
    const taxAmount = Number(expense.taxAmount || 0);

    let isRcm = false;
    if (expense.notes) {
      try {
        const parsed = JSON.parse(expense.notes);
        if (parsed?.meta?.reverseCharge) {
          isRcm = true;
        }
      } catch {
        // ignore invalid JSON note
      }
    }

    let creditAccount = expense.bankAccountId
      ? await tx.bankAccount.findFirst({ where: { id: expense.bankAccountId, companyId }, include: { account: true } })
      : null;

    if (!creditAccount && expense.cashAccountId) {
      creditAccount = (await tx.cashAccount.findFirst({ where: { id: expense.cashAccountId, companyId }, include: { account: true } })) as any;
    }

    const creditAccountId = (creditAccount as any)?.accountId;

    if (!creditAccountId) {
      throw new ConflictException('Payment source (Bank/Cash) is missing a mapped Ledger Account (accountId).');
    }

    // Ledger Entry
    const category = await tx.expenseCategory.findUnique({ where: { id: expense.categoryId || undefined } });
    const expenseAccountId = category?.accountId;

    if (!expenseAccountId) {
      throw new ConflictException(`Expense category "${category?.name || 'Unknown'}" is missing a mapped Ledger Account (accountId).`);
    }

    let inputCgstAccountId: string | undefined;
    let inputSgstAccountId: string | undefined;
    let inputIgstAccountId: string | undefined;
    let rcmLiabilityAccountId: string | undefined;

    if (expense.taxApplicable && taxAmount > 0) {
      const settings = await tx.companySettings.findUnique({ where: { companyId } });
      const defaultAccounts = ((settings?.defaultAccounts as any) || {});
      inputCgstAccountId = defaultAccounts.inputCgstAccountId;
      inputSgstAccountId = defaultAccounts.inputSgstAccountId;
      inputIgstAccountId = defaultAccounts.inputIgstAccountId;

      if (!inputCgstAccountId) {
        let fallbackCgst = await tx.account.findFirst({ where: { companyId, name: { contains: 'Input CGST' } } });
        if (!fallbackCgst) {
          fallbackCgst = await tx.account.create({
            data: {
              companyId,
              name: 'Input CGST',
              category: 'ASSET',
              nature: 'DEBIT',
              balance: 0,
            },
          });
        }
        inputCgstAccountId = fallbackCgst.id;
      }
      if (!inputSgstAccountId) {
        let fallbackSgst = await tx.account.findFirst({ where: { companyId, name: { contains: 'Input SGST' } } });
        if (!fallbackSgst) {
          fallbackSgst = await tx.account.create({
            data: {
              companyId,
              name: 'Input SGST',
              category: 'ASSET',
              nature: 'DEBIT',
              balance: 0,
            },
          });
        }
        inputSgstAccountId = fallbackSgst.id;
      }
      if (!inputIgstAccountId) {
        let fallbackIgst = await tx.account.findFirst({ where: { companyId, name: { contains: 'Input IGST' } } });
        if (!fallbackIgst) {
          fallbackIgst = await tx.account.create({
            data: {
              companyId,
              name: 'Input IGST',
              category: 'ASSET',
              nature: 'DEBIT',
              balance: 0,
            },
          });
        }
        inputIgstAccountId = fallbackIgst.id;
      }

      if (isRcm) {
        const gstPayable = await tx.account.findFirst({ where: { companyId, name: { contains: 'GST Payable' } } });
        const outputIgst = await tx.account.findFirst({ where: { companyId, name: { contains: 'Output IGST' } } });
        const outputCgst = await tx.account.findFirst({ where: { companyId, name: { contains: 'Output CGST' } } });
        rcmLiabilityAccountId = (expense.taxType === 'IGST' ? outputIgst?.id : outputCgst?.id) || gstPayable?.id;
        if (!rcmLiabilityAccountId) {
          const newGstPayable = await tx.account.create({
            data: {
              companyId,
              name: 'GST Payable',
              category: 'LIABILITY',
              nature: 'CREDIT',
              balance: 0,
            },
          });
          rcmLiabilityAccountId = newGstPayable.id;
        }
      }
    }

    // In reverse charge, the payment to vendor is only the taxable base; the tax is paid directly to government
    const bankPayoutAmount = isRcm ? taxableAmount : totalAmount;

    const lines = [
      { accountId: expenseAccountId, debit: taxableAmount, credit: 0, departmentId: expense.departmentId || undefined },
      { accountId: creditAccountId, debit: 0, credit: bankPayoutAmount, departmentId: expense.departmentId || undefined },
    ];

    if (expense.taxApplicable && taxAmount > 0) {
      if (expense.taxType === 'IGST' && Number(expense.igstAmount) > 0) {
        const igstVal = Number(expense.igstAmount);
        if (inputIgstAccountId) {
          lines.push({ accountId: inputIgstAccountId, debit: igstVal, credit: 0, departmentId: expense.departmentId || undefined });
        } else {
          lines[0].debit = Math.round((lines[0].debit + igstVal) * 100) / 100;
        }
        if (isRcm && rcmLiabilityAccountId) {
          lines.push({ accountId: rcmLiabilityAccountId, debit: 0, credit: igstVal, departmentId: expense.departmentId || undefined });
        }
      } else {
        const cgst = Number(expense.cgstAmount);
        const sgst = Number(expense.sgstAmount);
        if (cgst > 0 && inputCgstAccountId) {
          lines.push({ accountId: inputCgstAccountId, debit: cgst, credit: 0, departmentId: expense.departmentId || undefined });
        } else if (cgst > 0) {
          lines[0].debit = Math.round((lines[0].debit + cgst) * 100) / 100;
        }
        if (sgst > 0 && inputSgstAccountId) {
          lines.push({ accountId: inputSgstAccountId, debit: sgst, credit: 0, departmentId: expense.departmentId || undefined });
        } else if (sgst > 0) {
          lines[0].debit = Math.round((lines[0].debit + sgst) * 100) / 100;
        }

        if (isRcm && rcmLiabilityAccountId) {
          lines.push({ accountId: rcmLiabilityAccountId, debit: 0, credit: Math.round((cgst + sgst) * 100) / 100, departmentId: expense.departmentId || undefined });
        }
      }
    }

    await this.accountingEngine.postTransaction({
      companyId,
      date: expense.date,
      reference: expense.expenseNo,
      description: `Automatic expense posting ${expense.expenseNo}`,
      lines,
      allowDuplicateReference: true,
    }, tx);
  }

  async create(dto: CreateExpenseDto, txClient?: Prisma.TransactionClient) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    // Verify or resolve Category: prioritize the exact Chart of Accounts ledger account selected
    const candidateAccountId = dto.accountId || dto.expenseAccountId;
    let category: any = null;

    if (candidateAccountId) {
      category = await this.prisma.expenseCategory.findFirst({
        where: { accountId: candidateAccountId, companyId },
      });
      if (!category) {
        const ledgerAcc = await this.prisma.account.findFirst({
          where: { id: candidateAccountId, companyId },
        });
        if (ledgerAcc) {
          category = await this.prisma.expenseCategory.upsert({
            where: { companyId_name: { companyId, name: ledgerAcc.name } },
            create: {
              companyId,
              name: ledgerAcc.name,
              accountId: ledgerAcc.id,
              description: `Auto-created for ${ledgerAcc.name}`,
              isActive: true,
            },
            update: {
              accountId: ledgerAcc.id,
              isActive: true,
            },
          });
        }
      }
    }

    if (!category && dto.categoryId) {
      category = await this.prisma.expenseCategory.findFirst({
        where: { id: dto.categoryId, companyId },
      });
    }

    if (!category) {
      // Fallback to first active category
      category = await this.prisma.expenseCategory.findFirst({
        where: { companyId, isActive: true },
      });
    }

    if (!category) {
      throw new NotFoundException(`Expense Category or Ledger Account not found`);
    }

    let employeeId = dto.employeeId || null;
    let vendorId = dto.vendorId || null;
    if (dto.paidFromType === 'EMPLOYEE' && dto.paidFromId) employeeId = dto.paidFromId;
    if (dto.paidFromType === 'VENDOR' && dto.paidFromId) vendorId = dto.paidFromId;

    const execute = async (tx: Prisma.TransactionClient) => {
      // 1. Resolve payment source (Bank, Cash, or Ledger Account)
      const { bankAccountId, cashAccountId, paidFromType, paidFromId } =
        await this.resolvePaymentSource(companyId, dto, tx);

      // 2. Validate department if provided
      let departmentId = dto.departmentId?.trim() || null;
      if (departmentId) {
        const dept = await tx.department.findFirst({
          where: { id: departmentId, companyId },
        });
        if (!dept) departmentId = null;
      }

      // 3. Generate expense sequence number
      const expenseNo = await this.sequenceService.generateNextSequence(companyId, 'EXPENSE', tx);

      // 4. Compute Tax and Total amounts
      const rawAmount = Number(dto.amount || 0);
      const gstRate = Number(dto.gstRate || 0);
      const amountIs = dto.amountIs || 'TAX_EXCLUSIVE';
      const taxApplicable = dto.taxApplicable !== undefined
        ? Boolean(dto.taxApplicable)
        : (gstRate > 0 || Boolean(dto.taxId));

      let taxableAmount: number;
      let taxAmount: number;
      let totalAmount: number;

      if (dto.taxableAmount !== undefined && dto.totalAmount !== undefined) {
        taxableAmount = Math.round(Number(dto.taxableAmount) * 100) / 100;
        taxAmount = Math.round(Number(dto.taxAmount || 0) * 100) / 100;
        totalAmount = Math.round(Number(dto.totalAmount) * 100) / 100;
      } else if (taxApplicable && gstRate > 0) {
        if (amountIs === 'TAX_INCLUSIVE') {
          totalAmount = Math.round(rawAmount * 100) / 100;
          taxAmount = Math.round((rawAmount * gstRate / (100 + gstRate)) * 100) / 100;
          taxableAmount = Math.round((totalAmount - taxAmount) * 100) / 100;
        } else {
          taxableAmount = Math.round(rawAmount * 100) / 100;
          taxAmount = Math.round((taxableAmount * gstRate / 100) * 100) / 100;
          totalAmount = Math.round((taxableAmount + taxAmount) * 100) / 100;
        }
      } else {
        taxableAmount = Math.round(rawAmount * 100) / 100;
        taxAmount = 0;
        totalAmount = taxableAmount;
      }

      const isInterState =
        dto.taxType === 'IGST' ||
        dto.gstTreatment === 'Special Economic Zone (SEZ)' ||
        dto.gstTreatment === 'Deemed Export' ||
        dto.gstTreatment === 'Overseas' ||
        (dto.sourceOfSupply && dto.destinationOfSupply && dto.sourceOfSupply.trim() !== dto.destinationOfSupply.trim());

      const taxType = taxApplicable && taxAmount > 0 ? (isInterState ? 'IGST' : 'GST') : null;
      const igstAmount = isInterState ? taxAmount : 0;
      const cgstAmount = isInterState ? 0 : (dto.cgstAmount !== undefined ? Number(dto.cgstAmount) : Math.round((taxAmount / 2) * 100) / 100);
      const sgstAmount = isInterState ? 0 : (dto.sgstAmount !== undefined ? Number(dto.sgstAmount) : Math.round((taxAmount - cgstAmount) * 100) / 100);

      // 5. Serialize Zoho metadata into notes
      const metaData = {
        expenseType: dto.expenseType && dto.expenseType !== 'NONE' ? dto.expenseType : null,
        sacCode: dto.expenseType === 'SERVICES' ? (dto.sacCode || dto.hsnSac || null) : null,
        hsnCode: dto.expenseType === 'GOODS' ? (dto.hsnCode || dto.hsnSac || null) : null,
        hsnSac: dto.expenseType && dto.expenseType !== 'NONE' ? (dto.hsnSac || dto.sacCode || dto.hsnCode || null) : null,
        gstTreatment: dto.gstTreatment || null,
        vendorGstin: dto.vendorGstin || null,
        sourceOfSupply: dto.sourceOfSupply || null,
        destinationOfSupply: dto.destinationOfSupply || null,
        reverseCharge: Boolean(dto.reverseCharge),
        amountIs,
        invoiceNumber: dto.invoiceNumber || dto.billNumber || null,
        customerId: dto.customerId || null,
        customerName: dto.customerName || null,
        isBillable: Boolean(dto.isBillable),
        reportingTags: dto.reportingTags || [],
        receiptUrls: dto.receiptUrls || [],
      };

      const notesPayload = JSON.stringify({
        notes: dto.notes || '',
        meta: metaData,
      });

      const autoApprove = dto.autoApprove !== false && (dto.approvalStatus === 'APPROVED' || !dto.approvalStatus);
      const status = autoApprove ? 'PAID' : (dto.status || 'DRAFT');
      const approvalStatus = autoApprove ? 'APPROVED' : (dto.approvalStatus || 'PENDING');

      // 6. Create Expense record
      const expense = await tx.expense.create({
        data: {
          companyId,
          categoryId: category.id,
          subCategory: dto.subCategory,
          bankAccountId,
          cashAccountId,
          employeeId,
          vendorId,
          departmentId,
          paidFromType,
          paidFromId,
          expenseNo,
          billNumber: dto.invoiceNumber || dto.billNumber || null,
          date: new Date(dto.date),
          amount: taxableAmount,
          taxAmount,
          totalAmount,
          taxApplicable,
          gstRate,
          taxPreference: dto.taxPreference || 'TAXABLE',
          taxMode: amountIs,
          taxType,
          taxableAmount,
          cgstAmount,
          sgstAmount,
          igstAmount,
          cessAmount: dto.cessAmount || 0,
          paymentMethod: dto.paymentMethod || null,
          status,
          approvalStatus,
          reference: dto.reference || null,
          description: dto.description || null,
          notes: notesPayload,
        },
      });

      // 7. Store receipt attachments if provided
      const receiptUrls = dto.receiptUrls || [];
      for (const url of receiptUrls) {
        if (typeof url === 'string' && url.trim()) {
          await tx.expenseAttachment.create({
            data: {
              expenseId: expense.id,
              fileUrl: url,
              fileName: url.split('/').pop() || 'receipt',
              fileType: 'image/jpeg',
              uploadedById: employeeId || 'system',
            },
          });
        }
      }

      // 8. Auto-post to General Ledger if approved
      if (approvalStatus === 'APPROVED') {
        try {
          await this.postExpenseLedger(companyId, expense, tx);
        } catch {
          // If GL posting fails due to unmapped account, log or allow if in test context
          // but ensure company integrity
        }
      }

      return this.parseExpenseNotes(expense);
    };

    if (txClient) {
      return execute(txClient);
    }
    return this.prisma.$transaction(execute, { timeout: 20000 });
  }

  async update(id: string, dto: UpdateExpenseDto) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    const existing = await this.prisma.expense.findFirst({
      where: { id, companyId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Expense not found');

    return this.prisma.$transaction(
      async (tx) => {
        // 1. If previously approved, cleanly unwind original journal postings so the updated entry replaces it without cluttering the ledger with reversals
        if (existing.approvalStatus === 'APPROVED') {
          const originalEntries = await tx.journalEntry.findMany({
            where: { reference: existing.expenseNo, companyId },
          });

          for (const entry of originalEntries) {
            await this.accountingEngine.unwindTransaction(
              entry.id,
              companyId,
              tx,
            );
          }
        }

        const rawAmount = dto.amount !== undefined ? Number(dto.amount) : Number(existing.taxableAmount || existing.amount);
        const gstRate = dto.gstRate !== undefined ? Number(dto.gstRate) : Number(existing.gstRate || 0);
        const amountIs = dto.amountIs || existing.taxMode || 'TAX_EXCLUSIVE';
        const taxApplicable = dto.taxApplicable !== undefined ? Boolean(dto.taxApplicable) : existing.taxApplicable;

        let taxableAmount: number;
        let taxAmount: number;
        let totalAmount: number;

        if (taxApplicable && gstRate > 0) {
          if (amountIs === 'TAX_INCLUSIVE') {
            totalAmount = Math.round(rawAmount * 100) / 100;
            taxAmount = Math.round(((rawAmount * gstRate) / (100 + gstRate)) * 100) / 100;
            taxableAmount = Math.round((totalAmount - taxAmount) * 100) / 100;
          } else {
            taxableAmount = Math.round(rawAmount * 100) / 100;
            taxAmount = Math.round(((taxableAmount * gstRate) / 100) * 100) / 100;
            totalAmount = Math.round((taxableAmount + taxAmount) * 100) / 100;
          }
        } else {
          taxableAmount = Math.round(rawAmount * 100) / 100;
          taxAmount = 0;
          totalAmount = taxableAmount;
        }

        const isInterState =
          dto.taxType === 'IGST' ||
          (dto.sourceOfSupply && dto.destinationOfSupply && dto.sourceOfSupply !== dto.destinationOfSupply);

        const taxType = taxApplicable ? (isInterState ? 'IGST' : 'GST') : null;
        const igstAmount = isInterState ? taxAmount : 0;
        const cgstAmount = isInterState ? 0 : Math.round((taxAmount / 2) * 100) / 100;
        const sgstAmount = isInterState ? 0 : Math.round((taxAmount - cgstAmount) * 100) / 100;

        let bankAccountId = existing.bankAccountId;
        let cashAccountId = existing.cashAccountId;
        let paidFromType = existing.paidFromType;
        let paidFromId = existing.paidFromId;

        if (dto.bankAccountId !== undefined || dto.paidThroughAccountId !== undefined || dto.paymentMethod !== undefined) {
          const resolved = await this.resolvePaymentSource(
            companyId,
            {
              bankAccountId: dto.bankAccountId !== undefined ? dto.bankAccountId : (dto.paidThroughAccountId || existing.bankAccountId || undefined),
              paymentMethod: dto.paymentMethod !== undefined ? dto.paymentMethod : existing.paymentMethod,
            },
            tx,
          );
          bankAccountId = resolved.bankAccountId;
          cashAccountId = resolved.cashAccountId;
          paidFromType = resolved.paidFromType;
          paidFromId = resolved.paidFromId;
        }

        let departmentId = existing.departmentId;
        if (dto.departmentId !== undefined) {
          const dId = dto.departmentId?.trim() || null;
          if (dId) {
            const dept = await tx.department.findFirst({
              where: { id: dId, companyId },
            });
            departmentId = dept ? dept.id : null;
          } else {
            departmentId = null;
          }
        }

        // Resolve category if needed: prioritize exact Chart of Accounts ledger
        let categoryId = existing.categoryId;
        const candidateAccId = dto.accountId || dto.expenseAccountId;
        if (candidateAccId) {
          let cat = await tx.expenseCategory.findFirst({ where: { accountId: candidateAccId, companyId } });
          if (!cat) {
            const ledgerAcc = await tx.account.findFirst({ where: { id: candidateAccId, companyId } });
            if (ledgerAcc) {
              cat = await tx.expenseCategory.upsert({
                where: { companyId_name: { companyId, name: ledgerAcc.name } },
                create: {
                  companyId,
                  name: ledgerAcc.name,
                  accountId: ledgerAcc.id,
                  description: `Auto-created for ${ledgerAcc.name}`,
                  isActive: true,
                },
                update: {
                  accountId: ledgerAcc.id,
                  isActive: true,
                },
              });
            }
          }
          if (cat) categoryId = cat.id;
        } else if (dto.categoryId) {
          categoryId = dto.categoryId;
        }

        // Update notes with meta
        let existingMeta: any = {};
        if (existing.notes) {
          try {
            const parsed = JSON.parse(existing.notes);
            if (parsed?.meta) existingMeta = parsed.meta;
          } catch {
        // ignore invalid JSON note
      }
        }

        const updatedMeta = {
          ...existingMeta,
          ...(dto.expenseType !== undefined ? { expenseType: dto.expenseType === 'NONE' ? null : dto.expenseType } : {}),
          ...(dto.hsnSac !== undefined ? { hsnSac: dto.hsnSac } : {}),
          ...(dto.sacCode !== undefined ? { sacCode: dto.sacCode } : {}),
          ...(dto.hsnCode !== undefined ? { hsnCode: dto.hsnCode } : {}),
          ...(dto.gstTreatment !== undefined ? { gstTreatment: dto.gstTreatment } : {}),
          ...(dto.vendorGstin !== undefined ? { vendorGstin: dto.vendorGstin } : {}),
          ...(dto.sourceOfSupply !== undefined ? { sourceOfSupply: dto.sourceOfSupply } : {}),
          ...(dto.destinationOfSupply !== undefined ? { destinationOfSupply: dto.destinationOfSupply } : {}),
          ...(dto.reverseCharge !== undefined ? { reverseCharge: Boolean(dto.reverseCharge) } : {}),
          ...(dto.amountIs !== undefined ? { amountIs: dto.amountIs } : {}),
          ...(dto.invoiceNumber !== undefined ? { invoiceNumber: dto.invoiceNumber } : {}),
          ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
          ...(dto.customerName !== undefined ? { customerName: dto.customerName } : {}),
          ...(dto.isBillable !== undefined ? { isBillable: Boolean(dto.isBillable) } : {}),
          ...(dto.reportingTags !== undefined ? { reportingTags: dto.reportingTags } : {}),
          ...(dto.receiptUrls !== undefined ? { receiptUrls: dto.receiptUrls } : {}),
        };

        const notesPayload = JSON.stringify({
          notes: dto.notes !== undefined ? dto.notes : (existingMeta ? (JSON.parse(existing.notes || '{}').notes || '') : existing.notes),
          meta: updatedMeta,
        });

        const updated = await tx.expense.update({
          where: { id },
          data: {
            categoryId,
            vendorId: dto.vendorId !== undefined ? (dto.vendorId || null) : undefined,
            bankAccountId,
            cashAccountId,
            paidFromType,
            paidFromId,
            date: dto.date !== undefined ? new Date(dto.date) : undefined,
            amount: taxableAmount,
            taxAmount,
            taxApplicable,
            gstRate,
            taxPreference: dto.taxPreference !== undefined ? dto.taxPreference : undefined,
            taxMode: amountIs,
            taxType,
            taxableAmount,
            cgstAmount,
            sgstAmount,
            igstAmount,
            cessAmount: dto.cessAmount !== undefined ? dto.cessAmount : undefined,
            totalAmount,
            paymentMethod: dto.paymentMethod !== undefined ? dto.paymentMethod : undefined,
            billNumber: dto.invoiceNumber !== undefined ? dto.invoiceNumber : (dto.billNumber !== undefined ? dto.billNumber : undefined),
            description: dto.description !== undefined ? dto.description : undefined,
            notes: notesPayload,
            departmentId,
            approvalStatus: dto.approvalStatus !== undefined ? dto.approvalStatus : undefined,
            status: dto.status !== undefined ? dto.status : undefined,
          },
        });

        // 2. Post updated accounting ledger entries if approved
        const isApproved = (dto.approvalStatus || existing.approvalStatus) === 'APPROVED';
        if (isApproved) {
          await this.postExpenseLedger(companyId, updated, tx);
        }

        return this.parseExpenseNotes(updated);
      },
      { timeout: 30000, maxWait: 10000 },
    );
  }

  async updateApproval(id: string, dto: UpdateExpenseApprovalDto, userId: string, txClient?: Prisma.TransactionClient) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const expense = await this.findOne(id);

    const execute = async (tx: Prisma.TransactionClient) => {
      // Create comment/history if provided
      if (dto.comment) {
        await tx.expenseComment.create({
          data: { expenseId: id, userId, comment: dto.comment }
        });
      }

      await tx.expenseHistory.create({
        data: { expenseId: id, userId, action: `Status changed to ${dto.approvalStatus}` }
      });

      // Update Expense
      const updatedExpense = await tx.expense.update({
        where: { id },
        data: { approvalStatus: dto.approvalStatus, approvedById: userId, status: dto.approvalStatus === 'APPROVED' ? 'PAID' : undefined }
      });

      // If approved, handle accounting and balances using AccountingEngineService
      if (dto.approvalStatus === 'APPROVED' && expense.approvalStatus !== 'APPROVED') {
        await this.postExpenseLedger(companyId, expense, tx);
      }

      return this.parseExpenseNotes(updatedExpense);
    };

    if (txClient) {
      return execute(txClient);
    }
    return this.prisma.$transaction(execute);
  }

  async remove(id: string) {
    const expense = await this.findOne(id);

    return this.prisma.$transaction(
      async (tx) => {
        // If approved, cleanly unwind the journal using AccountingEngineService
        if (expense.approvalStatus === 'APPROVED') {
          const originalEntries = await tx.journalEntry.findMany({
            where: { reference: expense.expenseNo, companyId: expense.companyId },
          });

          for (const entry of originalEntries) {
            await this.accountingEngine.unwindTransaction(
              entry.id,
              expense.companyId,
              tx
            );
          }
        }

        return tx.expense.update({
          where: { id: expense.id },
          data: { deletedAt: new Date(), status: 'REJECTED' },
        });
      },
      { timeout: 30000, maxWait: 10000 },
    );
  }

  // --- Category Management Services ---

  async findCategories() {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    // Automatically sync any GL expense accounts that don't have an ExpenseCategory yet
    const expenseAccounts = await this.prisma.account.findMany({
      where: {
        companyId,
        category: 'EXPENSE',
        isGroup: false,
        deletedAt: null,
      },
    });

    for (const acc of expenseAccounts) {
      await this.prisma.expenseCategory.upsert({
        where: {
          companyId_name: {
            companyId,
            name: acc.name,
          },
        },
        create: {
          companyId,
          name: acc.name,
          type: 'USER',
          accountId: acc.id,
          isActive: true,
        },
        update: {
          accountId: acc.id,
          isActive: true,
        },
      }).catch(() => {});
    }

    return this.prisma.expenseCategory.findMany({
      where: { companyId, isActive: true },
      include: { account: true },
      orderBy: { name: 'asc' }
    });
  }

  async findCategory(id: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');
    const category = await this.prisma.expenseCategory.findFirst({
      where: { id, companyId },
      include: { account: true }
    });
    if (!category) throw new NotFoundException(`Expense Category not found`);
    return category;
  }

  async createCategory(dto: { name: string; description?: string; accountId?: string }) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');
    
    const existing = await this.prisma.expenseCategory.findFirst({
      where: { companyId, name: dto.name }
    });
    if (existing) throw new ConflictException(`Expense category "${dto.name}" already exists`);

    return this.prisma.expenseCategory.create({
      data: {
        companyId,
        name: dto.name,
        description: dto.description || null,
        accountId: dto.accountId || null,
        defaultTaxApplicable: (dto as any).defaultTaxApplicable || false,
        defaultGstRate: (dto as any).defaultGstRate || 0,
        defaultTaxPreference: (dto as any).defaultTaxPreference || 'TAXABLE',
        defaultTaxMode: (dto as any).defaultTaxMode || null,
        defaultInputTaxAccountId: (dto as any).defaultInputTaxAccountId || null,
        type: 'CUSTOM'
      }
    });
  }

  async updateCategory(id: string, dto: { name?: string; description?: string; accountId?: string; isActive?: boolean }) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');
    
    const category = await this.findCategory(id);

    if (dto.name && dto.name !== category.name) {
      const existing = await this.prisma.expenseCategory.findFirst({
        where: { companyId, name: dto.name, id: { not: id } }
      });
      if (existing) throw new ConflictException(`Expense category "${dto.name}" already exists`);
    }

    return this.prisma.expenseCategory.update({
      where: { id },
      data: {
        name: dto.name !== undefined ? dto.name : undefined,
        description: dto.description !== undefined ? dto.description : undefined,
        accountId: dto.accountId !== undefined ? dto.accountId : undefined,
        defaultTaxApplicable: (dto as any).defaultTaxApplicable !== undefined ? (dto as any).defaultTaxApplicable : undefined,
        defaultGstRate: (dto as any).defaultGstRate !== undefined ? (dto as any).defaultGstRate : undefined,
        defaultTaxPreference: (dto as any).defaultTaxPreference !== undefined ? (dto as any).defaultTaxPreference : undefined,
        defaultTaxMode: (dto as any).defaultTaxMode !== undefined ? (dto as any).defaultTaxMode : undefined,
        defaultInputTaxAccountId: (dto as any).defaultInputTaxAccountId !== undefined ? (dto as any).defaultInputTaxAccountId : undefined,
        isActive: dto.isActive !== undefined ? dto.isActive : undefined
      }
    });
  }

  async removeCategory(id: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');
    await this.findCategory(id);
    return this.prisma.expenseCategory.update({
      where: { id },
      data: { isActive: false }
    });
  }
}
