import { randomUUID } from 'node:crypto';
import { salesTotals, savedSalesRoundOff } from '../common/utils/round-off.util';
import { supplyLocation } from '../common/utils/supply-state';
import { invoiceSeries, isInvoiceSeries, matchesInternalInvoiceNumber } from '../shared/sequence/invoice-series';
import { Injectable, NotFoundException, ConflictException, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { Response } from 'express';
import { PrismaService } from '../database/prisma.service';
import { CreateInvoiceDto, InvoiceQueryDto, UpdateInvoiceDto, CancelInvoiceDto } from './dto/invoice.dto';
import { getPagination, toPaginatedResult } from '../common/pagination';
import { CompanyContext } from '../common/context/company-context';
import { GSTEngine } from '../common/utils/gst-engine.util';
import { InvoiceType, Prisma } from '@prisma/client';
import { AccountingEngineService } from '../accounting/accounting-engine.service';
import { CommissionsService } from '../commissions/commissions.service';
import { SequenceService } from '../shared/sequence/sequence.service';
import { PdfEngineService } from './pdf-engine.service';
import { validateTaxClassification } from '../security/tax-classification.util';

@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingEngine: AccountingEngineService,
    private readonly commissionsService: CommissionsService,
    private readonly sequenceService: SequenceService,
    private readonly pdfEngineService: PdfEngineService,
  ) { }

  async getFilterOptions() {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');
    const invoiceTypes = this.prisma.invoice.groupBy({
      by: ['invoiceType'],
      where: { companyId, deletedAt: null },
      orderBy: { invoiceType: 'asc' },
    });
    const [categories, customers, types] = await this.prisma.$transaction([
      this.prisma.invoiceCategory.findMany({
        where: { companyId },
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.businessPartner.findMany({
        where: { companyId, invoices: { some: { companyId, deletedAt: null } } },
        select: { id: true, name: true, bpCode: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      invoiceTypes,
    ]);
    return { categories, customers, types: types.map(row => row.invoiceType).sort() };
  }

  private buildInvoiceWhere(companyId: string, query: InvoiceQueryDto): Prisma.InvoiceWhereInput {
    const isArchived = query.status === 'ARCHIVED' || query.archived === 'true' || query.archived === '1';
    const where: Prisma.InvoiceWhereInput = {
      companyId,
      deletedAt: isArchived ? { not: null } : null,
    };

    // 1. Full-text search across invoice number, customer name, phone, and GSTIN
    if (query.search && query.search.trim()) {
      const term = query.search.trim();
      where.OR = [
        { invoiceNo: { contains: term, mode: 'insensitive' } },
        { businessPartner: { name: { contains: term, mode: 'insensitive' } } },
        { businessPartner: { phone: { contains: term, mode: 'insensitive' } } },
        { businessPartner: { gstin: { contains: term, mode: 'insensitive' } } },
      ];
    }

    // 2. Specific customer filter
    if (query.customerId && query.customerId.trim()) {
      where.businessPartnerId = query.customerId.trim();
    }

    // 3. Document / Invoice type filter
    const docType = query.invoiceType || query.documentType;
    if (docType && docType.trim()) {
      const upper = docType.trim().toUpperCase();
      if (upper === 'INVOICE') {
        where.invoiceType = { in: ['TAX_INVOICE', 'RETAIL_INVOICE', 'BILL_OF_SUPPLY'] };
      } else {
        where.invoiceType = this.normalizeInvoiceType(upper);
      }
    }

    // 4. Tax mode filter
    if (query.taxMode && query.taxMode.trim()) {
      where.taxMode = query.taxMode.trim() as any;
    }

    // An explicit category wins. Legacy invoices without a category use their issued series.
    const cat = query.invoiceCategoryId?.trim();
    if (cat === 'B2B' || cat === 'B2C') {
      where.AND = [{ OR: [
        { invoiceCategory: { code: { equals: cat, mode: 'insensitive' } } },
        { invoiceCategoryId: null, invoiceType: cat === 'B2B' ? 'TAX_INVOICE' : 'RETAIL_INVOICE' },
      ] }];
    } else if (cat === 'OTHER') {
      where.AND = [{ OR: [
        { invoiceCategory: { code: { notIn: ['B2B', 'B2C'], mode: 'insensitive' } } },
        { invoiceCategoryId: null, invoiceType: { notIn: ['TAX_INVOICE', 'RETAIL_INVOICE'] } },
      ] }];
    } else if (cat === 'UNCATEGORIZED') {
      where.invoiceCategoryId = null;
    } else if (cat) {
      where.invoiceCategoryId = cat;
    }

    // 5. Document status filter
    if (query.status && query.status.trim() && query.status !== 'ARCHIVED') {
      const s = query.status.trim().toUpperCase();
      if (s === 'OVERDUE') {
        where.dueDate = { lt: new Date() };
        where.status = { notIn: ['PAID', 'CANCELLED'] as any };
      } else {
        where.status = s as any;
      }
    }

    // 6. Payment status filter
    if (query.paymentStatus && query.paymentStatus.trim()) {
      const ps = query.paymentStatus.trim().toUpperCase();
      const now = new Date();
      if (ps === 'PAID') {
        where.status = 'PAID';
      } else if (ps === 'PARTIAL' || ps === 'PARTIALLY_PAID') {
        where.status = 'PARTIAL';
      } else if (ps === 'UNPAID') {
        where.amountPaid = 0;
        where.status = { notIn: ['PAID', 'CANCELLED'] as any };
      } else if (ps === 'OVERDUE') {
        where.dueDate = { lt: now };
        where.status = { notIn: ['PAID', 'CANCELLED'] as any };
      }
    }

    // 7. Date range filter
    if (query.fromDate || query.toDate) {
      where.date = {};
      if (query.fromDate) {
        where.date.gte = new Date(`${query.fromDate}T00:00:00.000Z`);
      }
      if (query.toDate) {
        where.date.lte = new Date(`${query.toDate}T23:59:59.999Z`);
      }
    }

    // 8. Amount range filter
    if (query.minAmount !== undefined || query.maxAmount !== undefined) {
      where.grandTotal = {};
      if (query.minAmount !== undefined && !isNaN(Number(query.minAmount))) {
        where.grandTotal.gte = Number(query.minAmount);
      }
      if (query.maxAmount !== undefined && !isNaN(Number(query.maxAmount))) {
        where.grandTotal.lte = Number(query.maxAmount);
      }
    }

    return where;
  }

  private buildInvoiceOrderBy(query: InvoiceQueryDto): Prisma.InvoiceOrderByWithRelationInput {
    const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
    const sortBy = query.sortBy || 'date';

    switch (sortBy) {
      case 'invoiceNo':
        return { invoiceNo: sortOrder };
      case 'customer':
      case 'customerName':
        return { businessPartner: { name: sortOrder } };
      case 'category':
        return { invoiceCategory: { name: sortOrder } };
      case 'subTotal':
        return { subTotal: sortOrder };
      case 'taxTotal':
        return { taxTotal: sortOrder };
      case 'grandTotal':
        return { grandTotal: sortOrder };
      case 'dueDate':
        return { dueDate: sortOrder };
      case 'status':
        return { status: sortOrder };
      case 'createdAt':
        return { createdAt: sortOrder };
      case 'date':
      default:
        return { date: sortOrder };
    }
  }

  async findAll(query: InvoiceQueryDto) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const { skip, take } = getPagination(query);
    const where = this.buildInvoiceWhere(companyId, query);
    const orderBy: Prisma.InvoiceOrderByWithRelationInput[] = [this.buildInvoiceOrderBy(query), { id: 'asc' }];

    const [data, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        skip,
        take,
        include: { businessPartner: true, items: { include: { product: true } } },
        orderBy,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    const isArchived = query.status === 'ARCHIVED' || query.archived === 'true' || query.archived === '1';
    if (isArchived && data.length > 0) {
      const auditLogs = await this.prisma.auditLog.findMany({
        where: {
          companyId,
          tableName: 'invoices',
          action: { in: ['DELETE_INVOICE', 'ARCHIVE_INVOICE'] },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });

      const userIds = Array.from(new Set(auditLogs.map((l) => l.userId).filter(Boolean)));
      const users = userIds.length > 0 ? await this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, email: true },
      }) : [];
      const userMap = new Map(users.map((u) => [u.id, u.name || u.email]));

      const enriched = data.map((inv) => {
        const log = auditLogs.find((l) => {
          const oldV = l.oldValues as any;
          const newV = l.newValues as any;
          return oldV?.id === inv.id || oldV?.invoiceNo === inv.invoiceNo || newV?.id === inv.id;
        });
        const actorName = log?.userId ? (userMap.get(log.userId) || log.userId) : null;
        return {
          ...inv,
          archivedAt: log?.createdAt || inv.deletedAt,
          archiveReason: (log?.newValues as any)?.reason || (log?.oldValues as any)?.reason || null,
          archiveActor: actorName,
        };
      });

      return toPaginatedResult(enriched, total, query);
    }

    return toPaginatedResult(data, total, query);
  }

  async getSummary(query: InvoiceQueryDto) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const where = this.buildInvoiceWhere(companyId, query);

    const invoices = await this.prisma.invoice.findMany({
      where,
      select: {
        id: true,
        grandTotal: true,
        amountPaid: true,
        dueDate: true,
        status: true,
      },
    });

    const now = new Date();
    const totalInvoices = invoices.length;
    let totalAmount = 0;
    let paidAmount = 0;
    let unpaidAmount = 0;
    let overdueCount = 0;

    for (const inv of invoices) {
      const g = Number(inv.grandTotal || 0);
      const p = Number(inv.amountPaid || 0);
      const balance = Math.max(0, g - p);

      totalAmount += g;
      paidAmount += p;
      unpaidAmount += balance;

      if (inv.status !== 'PAID' && inv.status !== 'CANCELLED' && inv.dueDate && new Date(inv.dueDate) < now) {
        overdueCount++;
      }
    }

    // Compute live status counts across active documents for quick tabs
    const tabWhere = this.buildInvoiceWhere(companyId, { ...query, status: undefined, archived: undefined });
    const archivedWhere = this.buildInvoiceWhere(companyId, { ...query, status: 'ARCHIVED' });

    const [allActiveInvoices, archivedCount] = await Promise.all([
      this.prisma.invoice.findMany({
        where: tabWhere,
        select: {
          id: true,
          grandTotal: true,
          amountPaid: true,
          dueDate: true,
          status: true,
        },
      }),
      this.prisma.invoice.count({ where: archivedWhere }),
    ]);

    const statusCounts = {
      ALL: allActiveInvoices.length,
      SENT: 0,
      PARTIAL: 0,
      PAID: 0,
      OVERDUE: 0,
      DRAFT: 0,
      ARCHIVED: archivedCount,
    };

    for (const inv of allActiveInvoices) {
      const g = Number(inv.grandTotal || 0);
      const p = Number(inv.amountPaid || 0);

      if (inv.status === 'SENT') statusCounts.SENT++;
      else if (inv.status === 'PARTIAL') statusCounts.PARTIAL++;
      else if (inv.status === 'PAID') statusCounts.PAID++;
      else if (inv.status === 'DRAFT') statusCounts.DRAFT++;

      if (inv.status !== 'PAID' && inv.status !== 'CANCELLED' && inv.dueDate && new Date(inv.dueDate) < now && p < g) {
        statusCounts.OVERDUE++;
      }
    }

    return {
      totalInvoices,
      totalAmount: Math.round(totalAmount * 100) / 100,
      paidAmount: Math.round(paidAmount * 100) / 100,
      unpaidAmount: Math.round(unpaidAmount * 100) / 100,
      overdueCount,
      statusCounts,
    };
  }

  async getExportData(query: InvoiceQueryDto) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const where = this.buildInvoiceWhere(companyId, query);
    const orderBy: Prisma.InvoiceOrderByWithRelationInput[] = [this.buildInvoiceOrderBy(query), { id: 'asc' }];

    const invoices = await this.prisma.invoice.findMany({
      where,
      include: { businessPartner: true },
      orderBy,
      take: 2000,
    });

    const headers = [
      'Invoice No',
      'Date',
      'Customer Name',
      'Customer Phone',
      'Customer GSTIN',
      'Document Type',
      'Tax Mode',
      'Subtotal (INR)',
      'Tax Total (INR)',
      'Grand Total (INR)',
      'Amount Paid (INR)',
      'Balance Due (INR)',
      'Status',
      'Due Date',
    ];

    const escapeCsv = (val: any) => {
      if (val == null) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = invoices.map((inv) => {
      const g = Number(inv.grandTotal || 0);
      const p = Number(inv.amountPaid || 0);
      const balance = Math.max(0, g - p);
      const dateStr = inv.date ? new Date(inv.date).toISOString().split('T')[0] : '';
      const dueStr = inv.dueDate ? new Date(inv.dueDate).toISOString().split('T')[0] : '';

      return [
        escapeCsv(inv.invoiceNo),
        escapeCsv(dateStr),
        escapeCsv(inv.businessPartner?.name || ''),
        escapeCsv(inv.businessPartner?.phone || ''),
        escapeCsv(inv.businessPartner?.gstin || ''),
        escapeCsv(inv.invoiceType),
        escapeCsv(inv.taxMode),
        escapeCsv(Number(inv.subTotal || 0).toFixed(2)),
        escapeCsv(Number(inv.taxTotal || 0).toFixed(2)),
        escapeCsv(g.toFixed(2)),
        escapeCsv(p.toFixed(2)),
        escapeCsv(balance.toFixed(2)),
        escapeCsv(inv.status),
        escapeCsv(dueStr),
      ].join(',');
    });

    // Return with UTF-8 BOM for Microsoft Excel compatibility
    return '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  }

  async bulkDownloadPdf(invoiceIds: string[], companyId: string, res: Response) {
    if (!invoiceIds || invoiceIds.length === 0) {
      throw new BadRequestException('At least one invoice ID must be specified');
    }
    if (invoiceIds.length > 100) {
      throw new BadRequestException('Maximum 100 invoices can be exported in a single bulk request');
    }

    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    const companyFolder = (company?.companyName || 'Company').replace(/[\\/:*?"<>|]/g, '').trim() || 'Company';

    // Tenant isolation: fetch only invoices belonging to the authenticated companyId
    const invoices = await this.prisma.invoice.findMany({
      where: {
        id: { in: invoiceIds },
        companyId,
        deletedAt: null,
      },
      include: { businessPartner: true },
    });

    if (invoices.length === 0) {
      throw new NotFoundException('No valid invoices found for current tenant');
    }

    // Single invoice download: direct PDF stream
    if (invoices.length === 1) {
      const inv = invoices[0];
      const pdfBuffer = await this.pdfEngineService.generateInvoicePdf(inv.id, companyId);
      const safeNo = (inv.invoiceNo || inv.id).replace(/[\\/:*?"<>|]/g, '_').trim();
      const safeCustomer = (inv.businessPartner?.name || 'Customer').replace(/[\\/:*?"<>|]/g, '_').trim();
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeNo} - ${safeCustomer}.pdf"`,
        'Content-Length': String(pdfBuffer.length),
      });
      res.end(pdfBuffer);
      return;
    }

    // Multiple invoices: stream ZIP archive with folder structure <CompanyName>/Invoices/<InvoiceNo - CustomerName>.pdf
    const archiverModule: any = await import('archiver');
    const archiverFactory = archiverModule.default || archiverModule;
    const archive = archiverFactory('zip', { zlib: { level: 6 } });

    const todayStr = new Date().toISOString().split('T')[0];
    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${companyFolder}_Invoices_${todayStr}.zip"`,
    });

    archive.pipe(res);

    archive.on('error', (err: any) => {
      console.error('Error during ZIP generation:', err);
      if (!res.headersSent) {
        res.status(500).send({ success: false, message: 'Failed to generate ZIP archive' });
      }
    });

    for (const inv of invoices) {
      try {
        const pdfBuffer = await this.pdfEngineService.generateInvoicePdf(inv.id, companyId);
        const safeNo = (inv.invoiceNo || inv.id).replace(/[\\/:*?"<>|]/g, '_').trim();
        const safeCustomer = (inv.businessPartner?.name || 'Customer').replace(/[\\/:*?"<>|]/g, '_').trim();
        const entryPath = `${companyFolder}/Invoices/${safeNo} - ${safeCustomer}.pdf`;
        archive.append(pdfBuffer, { name: entryPath });
      } catch (err) {
        console.error(`Failed to generate PDF for invoice ${inv.id}:`, err);
      }
    }

    await archive.finalize();
  }

  async findOne(id: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const invoice = await this.prisma.invoice.findFirst({
      where: {
        companyId,
        OR: [{ id }, { invoiceNo: id }],
      },
      include: {
        company: true,
        businessPartner: true,
        items: {
          include: { product: true },
          orderBy: { createdAt: 'asc' },
        },
        receiptAllocations: {
          include: { receipt: true },
          orderBy: { createdAt: 'asc' },
        },
        taxTreatment: true,
        numberingSeries: true,
        template: true,
        salesReturns: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${id} not found`);
    }

    // Authoritative double-entry ledger journals for this invoice
    const journalEntries = await this.prisma.journalEntry.findMany({
      where: {
        companyId,
        OR: [
          { reference: invoice.invoiceNo },
          { description: { contains: invoice.invoiceNo } },
        ],
      },
      include: {
        lines: {
          include: { account: true },
        },
      },
      orderBy: { date: 'asc' },
    });

    // Audit trail records for this invoice
    const auditLogs = await this.prisma.auditLog.findMany({
      where: {
        companyId,
        OR: [
          { tableName: 'invoices' },
          { tableName: 'INVOICES' },
          { tableName: 'Invoice' },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const relatedAuditLogs = auditLogs.filter((log: any) => {
      const newV = log.newValues as any;
      const oldV = log.oldValues as any;
      return (
        newV?.id === invoice.id ||
        newV?.invoiceNo === invoice.invoiceNo ||
        oldV?.id === invoice.id ||
        oldV?.invoiceNo === invoice.invoiceNo
      );
    });

    let archiveInfo: any = {};
    if (invoice.deletedAt) {
      const archiveLog = relatedAuditLogs.find((l: any) => 
        l.action === 'DELETE_INVOICE' || l.action === 'ARCHIVE_INVOICE'
      );
      let actorName = archiveLog?.userId || null;
      if (archiveLog?.userId && archiveLog.userId !== 'system') {
        const user = await this.prisma.user.findUnique({
          where: { id: archiveLog.userId },
          select: { name: true, email: true },
        });
        if (user) actorName = user.name || user.email;
      }
      archiveInfo = {
        archivedAt: archiveLog?.createdAt || invoice.deletedAt,
        archiveReason: (archiveLog?.newValues as any)?.reason || (archiveLog?.oldValues as any)?.reason || null,
        archiveActor: actorName,
      };
    }

    const gstBreakupParsed =
      typeof invoice.gstBreakup === 'string'
        ? (() => {
            try {
              return JSON.parse(invoice.gstBreakup);
            } catch {
              return {};
            }
          })()
        : invoice.gstBreakup || {};

    return {
      ...invoice,
      ...savedSalesRoundOff(Number(invoice.subTotal), Number(invoice.taxTotal), Number(invoice.grandTotal), gstBreakupParsed),
      paymentTerms: (invoice as any).paymentTerms || gstBreakupParsed?.paymentTerms || 'Due on Receipt',
      ...archiveInfo,
      journalEntries,
      auditLogs: relatedAuditLogs,
    };
  }

  /**
   * Concurrency-safe, atomic double-entry journal posting for sales invoices.
   * Resolves product-specific sales accounts, Output GST (CGST/SGST/IGST/Cess),
   * round-off balancing, Accounts Receivable, and immediate payment receipts.
   */
  private async postInvoiceJournal(
    tx: Prisma.TransactionClient,
    companyId: string,
    invoice: { id: string; invoiceNo: string; invoiceType: string; gstBreakup?: unknown },
    lineAccountingDetails: {
      productId?: string | null;
      productName?: string;
      salesAccountId?: string | null;
      taxableAmount: number;
    }[],
    subTotal: number,
    grandTotal: number,
    totalCgst: number,
    totalSgst: number,
    totalIgst: number,
    totalCess: number,
    isInterState: boolean,
    isCreditNote: boolean,
    categorySnapshot: any,
    invoiceDate: Date,
    description: string,
    amountPaid: number = 0,
    paymentMode?: string,
    paymentReference?: string,
    userId?: string,
    partnerId?: string,
  ) {
    let arAccount = await tx.account.findFirst({
      where: { companyId, name: { in: ['Accounts Receivable', 'Trade Receivables'] } },
    });
    if (!arAccount) {
      arAccount = await tx.account.create({
        data: {
          companyId,
          name: 'Accounts Receivable',
          category: 'ASSET',
          subCategory: 'CURRENT_ASSET' as any,
          balance: 0,
        },
      });
    }

    const defaultRevenueName = invoice.invoiceType === 'FEE_RECEIPT' ? 'Fee Revenue' : 'Sales Revenue';
    let defaultRevenueAccount = await tx.account.findFirst({
      where: { companyId, name: { in: [defaultRevenueName, 'Sales Revenue'] } },
    });

    if (categorySnapshot?.salesAccountId) {
      const specificAcc = await tx.account.findFirst({
        where: { id: categorySnapshot.salesAccountId, companyId },
      });
      if (specificAcc) defaultRevenueAccount = specificAcc;
    } else if (categorySnapshot?.defaultSalesAccountId) {
      const catAccount = await tx.account.findFirst({
        where: { id: categorySnapshot.defaultSalesAccountId, companyId },
      });
      if (catAccount) defaultRevenueAccount = catAccount;
    }

    if (!defaultRevenueAccount) {
      defaultRevenueAccount = await tx.account.create({
        data: {
          companyId,
          name: defaultRevenueName,
          category: 'REVENUE',
          subCategory: 'SALES_REVENUE' as any,
          balance: 0,
        },
      });
    }

    // Resolve revenue accounts per line item (product-specific mapping with fallback)
    const accountRevenueMap = new Map<string, number>();
    for (const line of lineAccountingDetails) {
      let lineAccountId = defaultRevenueAccount.id;
      if (line.salesAccountId) {
        const specificAcc = await tx.account.findFirst({
          where: { id: line.salesAccountId, companyId },
        });
        if (!specificAcc) {
          throw new BadRequestException(
            `Sales account configured for product "${line.productName}" (ID: ${line.salesAccountId}) does not exist or does not belong to this company.`
          );
        }
        lineAccountId = specificAcc.id;
      }
      const prev = accountRevenueMap.get(lineAccountId) || 0;
      accountRevenueMap.set(lineAccountId, prev + line.taxableAmount);
    }

    const revenueEntries: { accountId: string; amount: number }[] = [];
    let accumulatedRevenue = 0;
    const entriesArray = Array.from(accountRevenueMap.entries());
    for (let i = 0; i < entriesArray.length; i++) {
      const [accId, rawAmt] = entriesArray[i];
      if (i === entriesArray.length - 1) {
        const finalAmt = Number((subTotal - accumulatedRevenue).toFixed(2));
        if (finalAmt > 0) {
          revenueEntries.push({ accountId: accId, amount: finalAmt });
        }
      } else {
        const roundedAmt = Number(rawAmt.toFixed(2));
        accumulatedRevenue += roundedAmt;
        if (roundedAmt > 0) {
          revenueEntries.push({ accountId: accId, amount: roundedAmt });
        }
      }
    }
    if (revenueEntries.length === 0 && subTotal > 0) {
      revenueEntries.push({ accountId: defaultRevenueAccount.id, amount: subTotal });
    }

    const getTaxAccount = async (name: string, altName?: string) => {
      let acc = await tx.account.findFirst({
        where: { companyId, name: { in: [name, altName || ''].filter(Boolean) } },
      });
      if (!acc) {
        acc = await tx.account.create({
          data: {
            companyId,
            name,
            category: 'LIABILITY',
            subCategory: 'CURRENT_LIABILITY' as any,
            balance: 0,
          },
        });
      }
      return acc;
    };

    const cgstAccount = isInterState ? null : await getTaxAccount('Output CGST', 'CGST Output Payable');
    const sgstAccount = isInterState ? null : await getTaxAccount('Output SGST', 'SGST Output Payable');
    const igstAccount = isInterState ? await getTaxAccount('Output IGST', 'IGST Output Payable') : null;
    const cessAccount = totalCess > 0 ? await getTaxAccount('Output Cess') : null;

    const journalLines: any[] = isCreditNote
      ? [
          ...revenueEntries.map((rev) => ({ accountId: rev.accountId, debit: rev.amount, credit: 0 })),
          { accountId: arAccount.id, debit: 0, credit: grandTotal },
        ]
      : [
          { accountId: arAccount.id, debit: grandTotal, credit: 0 },
          ...revenueEntries.map((rev) => ({ accountId: rev.accountId, debit: 0, credit: rev.amount })),
        ];

    if (!isInterState && totalCgst > 0 && cgstAccount && sgstAccount) {
      journalLines.push({
        accountId: cgstAccount.id,
        debit: isCreditNote ? totalCgst : 0,
        credit: isCreditNote ? 0 : totalCgst,
      });
      journalLines.push({
        accountId: sgstAccount.id,
        debit: isCreditNote ? totalSgst : 0,
        credit: isCreditNote ? 0 : totalSgst,
      });
    }
    if (isInterState && totalIgst > 0 && igstAccount) {
      journalLines.push({
        accountId: igstAccount.id,
        debit: isCreditNote ? totalIgst : 0,
        credit: isCreditNote ? 0 : totalIgst,
      });
    }
    if (totalCess > 0 && cessAccount) {
      journalLines.push({
        accountId: cessAccount.id,
        debit: isCreditNote ? totalCess : 0,
        credit: isCreditNote ? 0 : totalCess,
      });
    }

    const exactTaxSum = isInterState ? totalIgst + totalCess : totalCgst + totalSgst + totalCess;
    const meta = (invoice.gstBreakup || {}) as { adjustment?: number; tdsTcsType?: string; tdsTcsAmount?: number };
    const adjustment = Number(meta.adjustment || 0);
    const withholding = meta.tdsTcsType === 'TDS' ? -Number(meta.tdsTcsAmount || 0)
      : meta.tdsTcsType === 'TCS' ? Number(meta.tdsTcsAmount || 0) : 0;
    for (const [name, value] of [['Sales Adjustments', adjustment], [meta.tdsTcsType === 'TDS' ? 'TDS Receivable' : 'TCS Payable', withholding]] as const) {
      if (!value) continue;
      let account = await tx.account.findFirst({ where: { companyId, name } });
      if (!account) {
        const category = name === 'TDS Receivable' ? 'ASSET' : name === 'TCS Payable' ? 'LIABILITY' : 'REVENUE';
        account = await tx.account.create({ data: { companyId, name, category, balance: 0 } });
      }
      const credit = isCreditNote ? -value : value;
      journalLines.push({ accountId: account.id, debit: Math.max(0, -credit), credit: Math.max(0, credit) });
    }
    const exactSum = Number((subTotal + exactTaxSum + adjustment + withholding).toFixed(2));
    const roundOff = Number((grandTotal - exactSum).toFixed(2));

    if (roundOff !== 0) {
      let roundOffAcc = await tx.account.findFirst({
        where: {
          companyId,
          name: { in: ['Round Off', 'Rounding Off', 'Round Off Account', 'Rounding Adjustment'] },
        },
      });
      if (!roundOffAcc) {
        roundOffAcc = await tx.account.create({
          data: {
            companyId,
            name: 'Round Off',
            category: 'EXPENSE',
            subCategory: 'OTHER_EXPENSE' as any,
            balance: 0,
          },
        });
      }
      if (roundOff > 0) {
        journalLines.push({
          accountId: roundOffAcc.id,
          debit: isCreditNote ? roundOff : 0,
          credit: isCreditNote ? 0 : roundOff,
        });
      } else {
        journalLines.push({
          accountId: roundOffAcc.id,
          debit: isCreditNote ? 0 : Math.abs(roundOff),
          credit: isCreditNote ? Math.abs(roundOff) : 0,
        });
      }
    }

    // Immediate payment receipt if paid on issue
    if (amountPaid > 0 && !isCreditNote) {
      const isCash = (paymentMode || '').toUpperCase() === 'CASH';
      const defaultPaymentAccName = isCash ? 'Cash' : 'Bank Accounts';
      let paymentAccount = await tx.account.findFirst({
        where: { companyId, name: defaultPaymentAccName },
      });
      if (!paymentAccount) {
        paymentAccount = await tx.account.create({
          data: {
            companyId,
            name: defaultPaymentAccName,
            category: 'ASSET',
            subCategory: 'CURRENT_ASSET' as any,
            balance: 0,
          },
        });
      }

      journalLines.push({
        accountId: paymentAccount.id,
        debit: amountPaid,
        credit: 0,
      });
      journalLines.push({
        accountId: arAccount.id,
        debit: 0,
        credit: amountPaid,
      });

      // Create Receipt and Allocation record for payment history traceability if not already created
      if (partnerId) {
        const existingAllocation = await tx.receiptAllocation.findFirst({
          where: { invoiceId: invoice.id },
        });

        if (!existingAllocation) {
          let receiptNo = await this.sequenceService.generateUniversalSequence(
            companyId,
            'PAYMENT_RECEIPT',
            {},
            tx
          );

          // Guard against out-of-sync sequence collisions
          let collision = await tx.receipt.findFirst({
            where: { companyId, receiptNo },
            select: { id: true },
          });
          let suffix = 1;
          while (collision) {
            const candidate = `${receiptNo}-${suffix++}`;
            collision = await tx.receipt.findFirst({
              where: { companyId, receiptNo: candidate },
              select: { id: true },
            });
            if (!collision) receiptNo = candidate;
          }

        let validUserId = userId;
        if (!validUserId) {
          const companyUser = await tx.companyUser.findFirst({ where: { companyId } });
          validUserId = companyUser?.userId;
        }
        if (!validUserId) {
          const fallbackUser = await tx.user.findFirst();
          validUserId = fallbackUser?.id;
        }

        if (validUserId) {
          await tx.receipt.create({
            data: {
              companyId,
              receiptNo,
              date: invoiceDate,
              businessPartnerId: partnerId,
              amount: amountPaid,
              currency: 'INR',
              exchangeRate: 1.0,
              receivedById: validUserId,
              status: 'COMPLETED',
              payments: {
                create: [
                  {
                    account: { connect: { id: paymentAccount.id } },
                    paymentMethod: (paymentMode as any) || (isCash ? 'CASH' : 'BANK_TRANSFER'),
                    amount: amountPaid,
                    referenceNo: paymentReference || null,
                    notes: `Payment for invoice ${invoice.invoiceNo}`,
                  },
                ],
              },
              allocations: {
                create: [
                  {
                    invoiceId: invoice.id,
                    amount: amountPaid,
                  },
                ],
              },
            },
          });
        }
        }
      }
    }

    await this.accountingEngine.postTransaction(
      {
        companyId,
        date: invoiceDate,
        reference: invoice.invoiceNo,
        description,
        lines: journalLines,
      },
      tx
    );
  }

  /**
   * Concurrency-safe, atomic inventory stock deduction and ledger logging for sales invoices.
   * Enforces strict multi-tenancy, negative stock prevention, duplicate deduction protection,
   * service-item exclusion, and audit ledger integrity.
   */
  private async deductInventoryStock(
    tx: Prisma.TransactionClient,
    companyId: string,
    invoice: { id: string; invoiceNo: string },
    items: { productId?: string | null; qty: number; description?: string }[],
    docType: string,
    isCreditNote: boolean,
    specifiedWarehouseId?: string,
    allowNegativeStock: boolean = false,
  ) {
    // 1. Idempotency check: has stock already been deducted for this invoice?
    const existingMovement = (tx.stockLedger as any)?.findFirst
      ? await tx.stockLedger.findFirst({
          where: {
            companyId,
            referenceId: invoice.id,
            referenceType: 'INVOICE',
            type: isCreditNote ? 'RETURN' : 'SALE',
          },
        })
      : null;
    if (existingMovement) {
      this.logger.warn(`Stock already posted for invoice ${invoice.invoiceNo} (${invoice.id}). Skipping duplicate deduction.`);
      return;
    }

    // 2. Identify default / fallback warehouse
    let defaultWarehouse: { id: string; name: string } | null = null;
    if (specifiedWarehouseId) {
      defaultWarehouse = await tx.warehouse.findFirst({
        where: { id: specifiedWarehouseId, companyId },
      });
    }
    if (!defaultWarehouse) {
      defaultWarehouse = await tx.warehouse.findFirst({
        where: { companyId, isDefault: true },
      });
    }
    if (!defaultWarehouse) {
      defaultWarehouse = await tx.warehouse.findFirst({
        where: { companyId },
      });
    }
    if (!defaultWarehouse) {
      defaultWarehouse = await tx.warehouse.create({
        data: { companyId, name: 'Main Warehouse', isDefault: true },
      });
    }

    const warehouseId = defaultWarehouse.id;

    // 3. Filter for physical stock-tracked products and aggregate requested quantities
    const physicalItems: { item: typeof items[0]; product: any }[] = [];
    const aggregatedQtyPerProduct = new Map<string, { totalQty: number; product: any }>();

    for (const item of items) {
      if (!item.productId) continue;
      const product = await tx.product.findFirst({
        where: { id: item.productId, companyId, deletedAt: null },
      });
      if (!product) continue;

      // Exclude services, non-inventory items, and products where stock tracking is disabled
      if (product.isService || !product.isInventoryItem || !product.isTrackStock) {
        continue;
      }

      physicalItems.push({ item, product });

      const existing = aggregatedQtyPerProduct.get(product.id) || { totalQty: 0, product };
      existing.totalQty += Number(item.qty);
      aggregatedQtyPerProduct.set(product.id, existing);
    }

    if (physicalItems.length === 0) {
      return; // No physical stock items to deduct
    }

    // 4. Pre-validate stock availability for outgoing sales
    if (!isCreditNote && !allowNegativeStock) {
      for (const [_productId, { totalQty, product }] of aggregatedQtyPerProduct.entries()) {
        const stock = await tx.stock.findFirst({
          where: { companyId, productId: product.id, warehouseId },
        });

        const availableQty = stock ? Number(stock.availableQuantity ?? stock.quantity) : 0;
        if (availableQty < totalQty) {
          throw new BadRequestException(
            `Insufficient stock for product "${product.name}". Available: ${availableQty}, Requested: ${totalQty}`
          );
        }
      }
    }

    // 5. Execute atomic updates and ledger creation
    for (const { item, product } of physicalItems) {
      const itemQty = Number(item.qty);
      const qtyDelta = isCreditNote ? itemQty : -itemQty;

      let stock = await tx.stock.findFirst({
        where: { companyId, productId: product.id, warehouseId },
      });

      if (!stock) {
        if (!isCreditNote && !allowNegativeStock) {
          throw new BadRequestException(
            `Insufficient stock for product "${product.name}". Available: 0, Requested: ${itemQty}`
          );
        }
        stock = await tx.stock.create({
          data: {
            companyId,
            productId: product.id,
            warehouseId,
            quantity: 0,
            availableQuantity: 0,
          },
        });
      }

      const currentQty = Number(stock.quantity);

      if (!isCreditNote) {
        if (allowNegativeStock) {
          // Force continue authorized: deduct stock directly, allowing negative balance
          await tx.stock.update({
            where: { id: stock.id },
            data: {
              quantity: { decrement: itemQty },
              availableQuantity: { decrement: itemQty },
            },
          });
        } else {
          // Atomic deduction with conditional lock to eliminate race conditions
          let updateResult = { count: 1 };
          if ((tx.stock as any)?.updateMany) {
            updateResult = await tx.stock.updateMany({
              where: {
                id: stock.id,
                companyId,
                quantity: { gte: itemQty },
                availableQuantity: { gte: itemQty },
              },
              data: {
                quantity: { decrement: itemQty },
                availableQuantity: { decrement: itemQty },
              },
            });
          } else {
            await tx.stock.update({
              where: { id: stock.id },
              data: {
                quantity: currentQty - itemQty,
                availableQuantity: currentQty - itemQty,
              },
            });
          }

          if (updateResult.count === 0) {
            const refreshed = (tx.stock as any)?.findUnique
              ? await tx.stock.findUnique({ where: { id: stock.id } })
              : null;
            const refreshedQty = refreshed ? Number(refreshed.availableQuantity ?? refreshed.quantity) : 0;
            throw new BadRequestException(
              `Insufficient stock for product "${product.name}". Available: ${refreshedQty}, Requested: ${itemQty}`
            );
          }
        }
      } else {
        // Return / Credit Note: increment stock
        await tx.stock.update({
          where: { id: stock.id },
          data: {
            quantity: { increment: itemQty },
            availableQuantity: { increment: itemQty },
          },
        });
      }

      // Authoritative post-update balance
      const updatedStock = (tx.stock as any)?.findUnique
        ? await tx.stock.findUnique({ where: { id: stock.id } })
        : null;
      const newQty = updatedStock ? Number(updatedStock.quantity) : currentQty + qtyDelta;

      // Create auditable StockLedger entry
      await tx.stockLedger.create({
        data: {
          companyId,
          productId: product.id,
          type: isCreditNote ? 'RETURN' : 'SALE',
          quantityBefore: currentQty,
          quantityChange: qtyDelta,
          quantityAfter: newQty,
          notes: `Issued via ${docType} ${invoice.invoiceNo} [Warehouse: ${warehouseId}]`,
          referenceId: invoice.id,
          referenceType: 'INVOICE',
        },
      });
    }

    // 6. Post Cost of Goods Sold and Inventory Asset accounting integration
    let totalCogsValue = 0;
    for (const { item, product } of physicalItems) {
      const itemQty = Number(item.qty);
      const unitCost = Number(product.purchasePrice || 0);
      totalCogsValue += Number((itemQty * unitCost).toFixed(2));
    }

    if (totalCogsValue > 0 && this.accountingEngine) {
      const cogsAcc = typeof this.accountingEngine.resolveAccount === 'function'
        ? await this.accountingEngine.resolveAccount(companyId, 'COST_OF_GOODS_SOLD', tx)
        : await tx.account.findFirst({ where: { companyId, name: 'Cost of Goods Sold' } });
      const invAcc = typeof this.accountingEngine.resolveAccount === 'function'
        ? await this.accountingEngine.resolveAccount(companyId, 'INVENTORY_ASSET', tx)
        : await tx.account.findFirst({ where: { companyId, name: 'Inventory Asset' } });

      if (cogsAcc && invAcc) {
        await this.accountingEngine.postTransaction({
          companyId,
          date: new Date(),
          reference: isCreditNote ? `COGS-RET-${invoice.invoiceNo}` : `COGS-${invoice.invoiceNo}`,
          description: isCreditNote
            ? `Cost of Sales Reversal for Credit Note ${invoice.invoiceNo}`
            : `Cost of Goods Sold for Invoice ${invoice.invoiceNo}`,
          lines: isCreditNote
            ? [
                { accountId: invAcc.id, debit: totalCogsValue, credit: 0 },
                { accountId: cogsAcc.id, debit: 0, credit: totalCogsValue },
              ]
            : [
                { accountId: cogsAcc.id, debit: totalCogsValue, credit: 0 },
                { accountId: invAcc.id, debit: 0, credit: totalCogsValue },
              ],
        }, tx);
      }
    }
  }

  async create(dto: CreateInvoiceDto, txClient?: Prisma.TransactionClient, userId?: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const partnerId = (dto.businessPartnerId || dto.customerId)?.trim();
    if (!partnerId) {
      throw new BadRequestException('Customer / Business Partner ID is required');
    }

    // Validate customer exists, belongs to tenant, and is active
    const customer = await this.prisma.businessPartner.findFirst({
      where: { id: partnerId, companyId, deletedAt: null },
    });
    if (!customer) {
      throw new NotFoundException(`Customer with ID "${partnerId}" not found`);
    }
    if ((customer as any).status === 'INACTIVE') {
      throw new BadRequestException(`Customer "${customer.name}" is inactive`);
    }

    if (dto.taxClassification) {
      const hasTaxItem = (dto.items || []).some((it) => Number(it.taxPercent ?? 0) > 0);
      const maxRate = Math.max(0, ...(dto.items || []).map((it) => Number(it.taxPercent ?? 0)));
      const approxTax = hasTaxItem ? 1 : 0;
      validateTaxClassification(dto.taxClassification, maxRate, approxTax, true);
    }

    // Validate date format
    const invoiceDate = new Date(dto.date);
    if (isNaN(invoiceDate.getTime())) {
      throw new BadRequestException('Invalid invoice date provided');
    }
    let dueDate: Date | null = null;
    if (dto.dueDate) {
      dueDate = new Date(dto.dueDate);
      if (isNaN(dueDate.getTime())) {
        throw new BadRequestException('Invalid due date provided');
      }
    }

    // Validate line items
    if (!dto.items || !Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('At least one line item is required');
    }

    const execute = async (tx: Prisma.TransactionClient) => {
      const docType = this.normalizeInvoiceType(dto.invoiceType || dto.documentType);

      if (dto.sourceDocumentType?.toUpperCase() === 'QUOTATION') {
        if (!dto.sourceDocumentId || !['TAX_INVOICE', 'RETAIL_INVOICE'].includes(docType)) {
          throw new BadRequestException('Select a quotation to convert into an invoice.');
        }
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'quote-invoice:' + companyId + ':' + dto.sourceDocumentId}, 0))`;
        const quote = await tx.quotation.findFirst({
          where: { id: dto.sourceDocumentId, companyId, deletedAt: null },
          select: { businessPartnerId: true, status: true },
        });
        if (!quote) throw new NotFoundException('Source quotation was not found.');
        if (quote.businessPartnerId !== partnerId) {
          throw new BadRequestException('Use the customer from the source quotation.');
        }
        const converted = await CompanyContext.withCompleteNumbers(() => tx.invoice.findFirst({
          where: {
            companyId,
            gstBreakup: { path: ['sourceDocumentId'], equals: dto.sourceDocumentId },
            AND: { gstBreakup: { path: ['sourceDocumentType'], equals: 'QUOTATION' } },
          },
          select: { id: true },
        }));
        if (converted || quote.status === 'CONVERTED') {
          throw new ConflictException('This quotation has already been converted into an invoice.');
        }
      }

      // 1. Concurrency-Safe Document Sequence Allocation
      let invoiceNo = (dto.invoiceNo || dto.documentNo || dto.docNo)?.trim();
      if (dto.internalDepartmentId) {
        if (!CompanyContext.access()?.unlocked) throw new ForbiddenException('Internal access required');
        if (!['TAX_INVOICE', 'RETAIL_INVOICE'].includes(docType) || invoiceNo) {
          throw new BadRequestException('Department numbers are assigned automatically to B2B and B2C invoices.');
        }
        invoiceNo = (await invoiceSeries(tx, companyId, `INTERNAL:${dto.internalDepartmentId}`, 'allocate')).nextNumber;
      } else if (!invoiceNo && isInvoiceSeries(docType)) {
        invoiceNo = (await invoiceSeries(tx, companyId, docType, 'allocate')).nextNumber;
      } else if (!invoiceNo) {
        const nextResult = await this.getNextInvoiceNumber(
          docType,
          (dto as any).salesAccountId,
          (dto as any).prefix
        );
        invoiceNo = nextResult.nextNumber;
      } else {
        if (CompanyContext.access()?.unlocked === false &&
          (/^INT-/i.test(invoiceNo) || await matchesInternalInvoiceNumber(tx, companyId, invoiceNo))) {
          throw new ForbiddenException('Internal access required');
        }
        // Validate uniqueness if manually provided (including archived/soft-deleted records due to statutory audit trail)
        const existing = await tx.invoice.findFirst({
          where: { companyId, invoiceNo },
        });
        if (existing) {
          if (existing.deletedAt) {
            throw new ConflictException(
              `Document number "${invoiceNo}" has already been used on an archived invoice. Due to statutory tax requirements, document numbers cannot be reused. Please specify a new number.`
            );
          }
          throw new ConflictException(`Document number "${invoiceNo}" already exists`);
        }
      }

      // Synchronize documentSequence currentNumber for next invoice auto-increment
      const seqMatch = invoiceNo.match(/^(.*?)(\d+)$/);
      if (seqMatch && !dto.internalDepartmentId && !isInvoiceSeries(docType)) {
        const numPart = parseInt(seqMatch[2], 10);
        if (!isNaN(numPart)) {
          await tx.documentSequence.upsert({
            where: { companyId_documentType: { companyId, documentType: docType as any } },
            update: {
              currentNumber: numPart,
              prefix: seqMatch[1],
              padding: seqMatch[2].length,
              lastGeneratedAt: new Date(),
            },
            create: {
              companyId,
              documentType: docType as any,
              prefix: seqMatch[1],
              padding: seqMatch[2].length,
              currentNumber: numPart,
              sequenceType: 'SEQUENTIAL',
              lastGeneratedAt: new Date(),
            },
          });
        }
      }

      // 2. Fetch category & tax treatment configurations
      let categorySnapshot = null;
      let taxSnapshot = null;
      let overrideTaxPref = dto.taxPreference;

      if (dto.invoiceCategoryId) {
        const category = await tx.invoiceCategory.findUnique({
          where: { id: dto.invoiceCategoryId },
          include: { taxTreatment: true, numberingSeries: true },
        });
        if (category) {
          categorySnapshot = category;
          if (category.taxTreatment?.treatmentType && !overrideTaxPref) {
            overrideTaxPref = category.taxTreatment.treatmentType;
          }
        }
      }

      if (dto.taxTreatmentId) {
        const taxTreatment = await tx.taxTreatment.findUnique({
          where: { id: dto.taxTreatmentId },
        });
        if (taxTreatment) {
          taxSnapshot = taxTreatment;
          overrideTaxPref = taxTreatment.treatmentType;
        }
      }

      // Fetch company profile for GST state routing
      const company = await tx.company.findUnique({
        where: { id: companyId },
      });
      const companyState = supplyLocation(company?.state).toLowerCase();
      const supplyState = supplyLocation(dto.placeOfSupply, customer.placeOfSupply, customer.state, companyState).toLowerCase();
      const isInterState = Boolean(supplyState && companyState && supplyState !== companyState);

      const bpTaxPreference = customer?.taxPreference || 'TAXABLE';

      // Document Type Policy: Define capabilities
      const isNonPostingDocType = ['QUOTATION', 'ESTIMATE', 'PROFORMA_INVOICE', 'DELIVERY_CHALLAN'].includes(docType);
      const isReceipt = ['FEE_RECEIPT', 'PAYMENT_RECEIPT', 'OTHER_RECEIPT'].includes(docType);
      const isCreditNote = docType === 'CREDIT_NOTE';

      // 3. Process items and calculate authoritative totals via GSTEngine
      let subTotal = 0;
      let totalCgst = 0;
      let totalSgst = 0;
      let totalIgst = 0;
      let totalCess = 0;
      const itemsToCreate = [];
      const lineDetails: Record<string, Prisma.InputJsonObject> = {};
      const lineAccountingDetails: {
        productId?: string | null;
        productName?: string;
        salesAccountId?: string | null;
        taxableAmount: number;
      }[] = [];

      for (const item of dto.items) {
        if (!item || typeof item !== 'object') {
          throw new BadRequestException('Invalid item payload');
        }

        const qty = Number(item.qty);
        if (isNaN(qty) || qty <= 0) {
          throw new BadRequestException(`Item quantity must be greater than zero. Received: ${item.qty}`);
        }

        const rate = Number(item.rate);
        if (isNaN(rate) || rate < 0) {
          throw new BadRequestException(`Item rate cannot be negative. Received: ${item.rate}`);
        }

        let product: any = null;
        if (item.productId) {
          product = await tx.product.findFirst({
            where: { id: item.productId, companyId, deletedAt: null },
          });
          if (!product) {
            throw new BadRequestException(`Product with ID "${item.productId}" not found or has been deleted`);
          }
        }

        const rawLineTotal = Number((qty * rate).toFixed(2));
        const lineDiscount = item.discount
          ? item.discountType === 'amount'
            ? Number(item.discount)
            : Number(((rawLineTotal * Number(item.discount)) / 100).toFixed(2))
          : 0;
        const lineTotal = Math.max(0, Number((rawLineTotal - lineDiscount).toFixed(2)));

        // Resolve item-level tax preference
        let lineTaxPref = item.taxPreference || overrideTaxPref || product?.taxPreference || bpTaxPreference;
        if (docType === 'BILL_OF_SUPPLY') {
          lineTaxPref = 'EXEMPT';
        } else if (docType === 'FEE_RECEIPT' && !item.taxPreference && !overrideTaxPref) {
          lineTaxPref = 'NOT_APPLICABLE';
        }

        const taxRate =
          item.taxPercent !== undefined
            ? Number(item.taxPercent)
            : product?.gstRate !== undefined
            ? Number(product.gstRate)
            : lineTaxPref === 'NOT_APPLICABLE' || lineTaxPref === 'EXEMPT' || lineTaxPref === 'NON_GST'
            ? 0
            : 18;

        const cessRate = item.cessPercent !== undefined ? Number(item.cessPercent) : 0;

        const gstResult = GSTEngine.calculate({
          taxableAmount: lineTotal,
          gstRate: taxRate,
          cessRate,
          taxPreference: lineTaxPref as any,
          companyStateCode: companyState,
          customerStateCode: supplyState,
        });

        subTotal += gstResult.taxableAmount;
        totalCgst += gstResult.cgstAmount;
        totalSgst += gstResult.sgstAmount;
        totalIgst += gstResult.igstAmount;
        totalCess += gstResult.cessAmount;

        const lineId = randomUUID();
        lineDetails[lineId] = {
          discount: Number(item.discount || 0),
          discountType: item.discountType === 'amount' ? 'amount' : '%',
          taxPreference: lineTaxPref,
          unit: item.unit || null,
        };
        itemsToCreate.push({
          id: lineId,
          productId: product?.id || null,
          description: item.description || product?.name || 'Item',
          qty,
          rate,
          taxPercent: taxRate,
          taxAmount: gstResult.totalTax,
          total: gstResult.grandTotal,
          cgstAmount: gstResult.cgstAmount,
          sgstAmount: gstResult.sgstAmount,
          igstAmount: gstResult.igstAmount,
          cessAmount: gstResult.cessAmount,
        });

        lineAccountingDetails.push({
          productId: product?.id || null,
          productName: product?.name || item.description || 'Item',
          salesAccountId: item.accountId || product?.salesAccountId || null,
          taxableAmount: gstResult.taxableAmount,
        });
      }

      subTotal = Number(subTotal.toFixed(2));
      totalCgst = Number(totalCgst.toFixed(2));
      totalSgst = Number(totalSgst.toFixed(2));
      totalIgst = Number(totalIgst.toFixed(2));
      totalCess = Number(totalCess.toFixed(2));
      const taxTotal = isInterState
        ? Number((totalIgst + totalCess).toFixed(2))
        : Number((totalCgst + totalSgst + totalCess).toFixed(2));
      const totals = salesTotals(subTotal, taxTotal, { ...dto, roundOff: undefined });
      let grandTotal = totals.grandTotal;
      // Older clients sent a total or an explicit adjustment instead of the switch.
      if (dto.autoRoundOff == null) {
        if (dto.grandTotal !== undefined && Math.abs(Number(dto.grandTotal) - grandTotal) <= 1) {
          grandTotal = Number(Number(dto.grandTotal).toFixed(2));
        } else if (dto.grandTotal === undefined && Number.isFinite(dto.roundOff)) {
          grandTotal = Number((grandTotal + Number(dto.roundOff)).toFixed(2));
        }
        totals.metadata.roundOff = Number((grandTotal - totals.grandTotal).toFixed(2));
        totals.metadata.autoRoundOff = grandTotal !== totals.grandTotal && grandTotal === Math.round(totals.grandTotal);
      }

      // Validate payment amount
      let amountPaid = Number(dto.amountPaid || (isReceipt ? grandTotal : 0));
      if (isNaN(amountPaid) || amountPaid < 0) {
        throw new BadRequestException('Amount paid cannot be negative');
      }
      if (amountPaid > grandTotal + 0.01) {
        throw new BadRequestException(`Amount paid (₹${amountPaid.toFixed(2)}) cannot exceed grand total (₹${grandTotal.toFixed(2)})`);
      }
      amountPaid = Math.min(grandTotal, Number(amountPaid.toFixed(2)));

      // Authoritative status calculation
      let invoiceStatus = (dto.status as any);
      if (!invoiceStatus) {
        if (isReceipt || (amountPaid >= grandTotal && grandTotal > 0)) {
          invoiceStatus = 'PAID';
        } else if (amountPaid > 0) {
          invoiceStatus = 'PARTIAL';
        } else if (isNonPostingDocType) {
          invoiceStatus = 'DRAFT';
        } else {
          invoiceStatus = 'SENT';
        }
      } else if (invoiceStatus === 'SENT' && amountPaid >= grandTotal && grandTotal > 0) {
        invoiceStatus = 'PAID';
      } else if (invoiceStatus === 'SENT' && amountPaid > 0) {
        invoiceStatus = 'PARTIAL';
      }

      const isNonPosting = isNonPostingDocType || invoiceStatus === 'DRAFT';

      // 4. Commission evaluation if requested
      let commissionRecordId: string | null = null;
      if (dto.referralSourceType && !isNonPosting) {
        const commission = await this.commissionsService.evaluateCommission({
          companyId,
          referenceType: 'INVOICE',
          referenceId: invoiceNo || '',
          referralSourceType: dto.referralSourceType as any,
          employeeId: dto.employeeId,
          businessPartnerId: dto.referralPartnerId,
          baseAmount: subTotal,
        });
        if (commission) {
          commissionRecordId = commission.id;
        }
      }

      let invoice;
      try {
        invoice = await tx.invoice.create({
          data: {
            companyId,
            businessPartnerId: partnerId,
            commissionRecordId,
            templateId: dto.templateId || undefined,
            invoiceNo: invoiceNo || '',
            billingAddress: dto.billingAddress,
            shippingAddress: dto.shippingAddress,
            invoiceType: docType,
            placeOfSupply: supplyLocation(dto.placeOfSupply, customer.placeOfSupply, customer.state, company?.state),
            date: invoiceDate,
            dueDate: dueDate,
            status: invoiceStatus,
            subTotal,
            taxTotal,
            grandTotal,
            amountPaid,
            cgstAmount: totalCgst,
            sgstAmount: totalSgst,
            igstAmount: totalIgst,
            cessAmount: totalCess,
            totalTaxAmount: taxTotal,
            gstBreakup: {
              notes: dto.notes || dto.customerNotes,
              termsConditions: dto.termsConditions,
              documentType: docType,
              salesAccountId: dto.salesAccountId,
              paymentMode: dto.paymentMode,
              paymentReference: dto.paymentReference,
              paymentTerms: dto.paymentTerms,
              sourceDocumentId: dto.sourceDocumentId,
              sourceDocumentType: dto.sourceDocumentType?.toUpperCase(),
              currency: dto.currency,
              lineDetails,
              reason: dto.reason,
              subject: dto.subject,
              salesperson: dto.salesperson,
              referenceNo: dto.referenceNo || dto.orderNumber,
              ...totals.metadata,
              tdsTcsTaxId: dto.tdsTcsTaxId,
              originalInvoiceNo: dto.originalInvoiceNo,
            },
            invoiceCategoryId: dto.invoiceCategoryId || null,
            taxTreatmentId: dto.taxTreatmentId || null,
            numberingSeriesId: dto.numberingSeriesId || null,
            taxExemptionReason: dto.taxExemptionReason || null,
            categorySnapshot: categorySnapshot as unknown as Prisma.InputJsonValue,
            taxSnapshot: (taxSnapshot || {
              taxPreference: overrideTaxPref || bpTaxPreference,
              subTotal,
              taxTotal,
            }) as unknown as Prisma.InputJsonValue,
            items: {
              create: itemsToCreate,
            },
          },
          include: { items: true },
        });
      } catch (err: any) {
        if (err.code === 'P2002') {
          throw new ConflictException(
            `Document number "${invoiceNo}" already exists. Please choose a different document number.`
          );
        }
        throw err;
      }

      // 6. Execute Accounting Policy per Document Type
      if (!isNonPosting) {
        const netReceivableDelta = isCreditNote
          ? -grandTotal
          : Number((grandTotal - amountPaid).toFixed(2));

        // A. Update customer outstanding balance
        if (customer && netReceivableDelta !== 0) {
          await tx.businessPartner.update({
            where: { id: partnerId },
            data: {
              receivableBalance: {
                increment: netReceivableDelta,
              },
            },
          });
        }

        // B. Create Customer Statement record
        await tx.customerStatement.create({
          data: {
            companyId,
            businessPartnerId: partnerId,
            date: invoiceDate,
            type: docType,
            reference: invoiceNo || '',
            debit: isCreditNote ? 0 : grandTotal,
            credit: isCreditNote ? grandTotal : amountPaid,
            balance: Number((Number(customer?.receivableBalance || 0) + netReceivableDelta).toFixed(2)),
          },
        });

        // C. Concurrency-safe atomic inventory deduction for physical items
        await this.deductInventoryStock(
          tx,
          companyId,
          invoice,
          itemsToCreate,
          docType,
          isCreditNote,
          dto.warehouseId,
          dto.allowNegativeStock === true,
        );

        // D. Post Balanced Journal Entry to General Ledger with product-level revenue accounts
        const effectiveCategorySnapshot = {
          ...categorySnapshot,
          salesAccountId: dto.salesAccountId,
        };
        await this.postInvoiceJournal(
          tx,
          companyId,
          invoice,
          lineAccountingDetails,
          subTotal,
          grandTotal,
          totalCgst,
          totalSgst,
          totalIgst,
          totalCess,
          isInterState,
          isCreditNote,
          effectiveCategorySnapshot,
          invoiceDate,
          `Automatic ${docType} posting ${invoiceNo}`,
          amountPaid,
          dto.paymentMode,
          dto.paymentReference,
          userId,
          partnerId,
        );
      }

      // Update commission record with actual invoice ID
      if (commissionRecordId) {
        await tx.commissionRecord.update({
          where: { id: commissionRecordId },
          data: { referenceId: invoice.id },
        });
      }

      return invoice;
    };

    if (txClient) {
      return execute(txClient);
    }
    return this.prisma.$transaction(execute, { maxWait: 10000, timeout: 35000 });
  }

  async remove(id: string, userId?: string, options?: { allowPurge?: boolean }) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const invoice = await this.findOne(id);
    if (!invoice) {
      throw new NotFoundException(`Invoice with ID "${id}" not found`);
    }

    if (invoice.companyId !== companyId) {
      throw new ForbiddenException('Unauthorized access to invoice of another tenant.');
    }

    // Statutory compliance lock: Check if IRN is registered on the invoice
    if ((invoice as any).irn) {
      throw new BadRequestException(
        'Statutory tax invoice with registered IRN cannot be permanently deleted. Please issue a Credit Note according to GST compliance regulations.'
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Payment allocations & Receipts
      const allocations = await tx.receiptAllocation.findMany({
        where: { invoiceId: invoice.id },
        include: {
          receipt: {
            include: {
              allocations: true,
              payments: true,
            },
          },
        },
      });

      for (const alloc of allocations) {
        const receipt = alloc.receipt;
        const otherAllocations = (receipt?.allocations || []).filter((a: any) => a.id !== alloc.id);

        // Delete allocation link
        await tx.receiptAllocation.delete({
          where: { id: alloc.id },
        });

        // Do not delete shared receipts or receipts where real money was received.
        // If money was received, preserving the receipt preserves real bank movements
        // and leaves the funds credited as unallocated customer advance on the customer's account.
        const hasRealMoney = Boolean((receipt?.payments && receipt.payments.length > 0) || Number(receipt?.amount || 0) > 0);

        if (receipt && otherAllocations.length === 0 && !hasRealMoney) {
          // Pure dummy / unfunded receipt without money movements
          await tx.customerStatement.deleteMany({
            where: {
              companyId: invoice.companyId,
              reference: receipt.receiptNo,
            },
          });
          await tx.receipt.delete({ where: { id: receipt.id } });
        }
      }

      // 2. Customer statements & Authoritative Receivable Recalculation
      await tx.customerStatement.deleteMany({
        where: {
          companyId: invoice.companyId,
          reference: invoice.invoiceNo,
        },
      });

      if (invoice.businessPartnerId) {
        const remainingInvoices = await tx.invoice.findMany({
          where: {
            businessPartnerId: invoice.businessPartnerId,
            companyId: invoice.companyId,
            deletedAt: null,
            id: { not: invoice.id },
            status: { notIn: ['CANCELLED', 'DRAFT'] },
          },
        });
        const totalInvoiced = remainingInvoices.reduce((sum, inv) => {
          const isCredit = inv.invoiceType === 'CREDIT_NOTE';
          return isCredit ? sum - Number(inv.grandTotal) : sum + Number(inv.grandTotal);
        }, 0);

        const receipts = await tx.receipt.findMany({
          where: {
            businessPartnerId: invoice.businessPartnerId,
            companyId: invoice.companyId,
            deletedAt: null,
            status: { not: 'VOID' },
          },
        });
        const totalReceipts = receipts.reduce((sum, rec) => sum + Number(rec.amount), 0);

        const payments = await tx.transactionPayment.findMany({
          where: {
            businessPartnerId: invoice.businessPartnerId,
            companyId: invoice.companyId,
          },
        });
        const totalPayments = payments.reduce((sum, p) => sum + Number(p.amount), 0);

        const bp = await tx.businessPartner.findUnique({
          where: { id: invoice.businessPartnerId },
        });

        let openingBal = 0;
        if (bp?.openingBalanceType === 'DEBIT') {
          openingBal = Number(bp.openingBalanceAmount || 0);
        } else if (bp?.openingBalanceType === 'CREDIT') {
          openingBal = -Number(bp.openingBalanceAmount || 0);
        }

        const authoritativeReceivable = Number(
          (openingBal + totalInvoiced - (totalReceipts + totalPayments)).toFixed(2)
        );

        await tx.businessPartner.update({
          where: { id: invoice.businessPartnerId },
          data: { receivableBalance: authoritativeReceivable },
        });
      }

      // 3. General Ledger Journal entries
      const journalEntries = await tx.journalEntry.findMany({
        where: {
          companyId: invoice.companyId,
          OR: [
            { reference: invoice.invoiceNo },
            { description: { contains: invoice.invoiceNo } },
          ],
        },
        include: { lines: true },
      });

      // Compute net account balance impacts across all lines of these entries
      const accountDeltas = new Map<string, number>();
      for (const je of journalEntries) {
        for (const line of je.lines || []) {
          const current = accountDeltas.get(line.accountId) || 0;
          const delta = Number(line.debit || 0) - Number(line.credit || 0);
          accountDeltas.set(line.accountId, current + delta);
        }
      }

      // Undo net unreversed debits/credits on general ledger accounts
      for (const [accountId, netImpact] of accountDeltas.entries()) {
        if (Math.abs(netImpact) > 0.001) {
          await tx.account.update({
            where: { id: accountId },
            data: { balance: { decrement: netImpact } },
          });
        }
      }

      for (const je of journalEntries) {
        await tx.journalLine.deleteMany({ where: { journalEntryId: je.id } });
        await tx.journalEntry.delete({ where: { id: je.id } });
      }

      // 4. Stock ledger & Physical inventory
      const stockLedgers = await tx.stockLedger.findMany({
        where: { referenceId: invoice.id },
      });

      const alreadyCancelled =
        invoice.status === 'CANCELLED' ||
        stockLedgers.some((l) => l.referenceType === 'INVOICE_CANCELLATION');

      if (!alreadyCancelled) {
        for (const ledger of stockLedgers) {
          if (ledger.referenceType === 'INVOICE' || ledger.referenceType === 'SALE') {
            const qtyToRestore = Number(ledger.quantityChange) * -1;

            let whId: string | null = null;
            if (ledger.notes) {
              const match = ledger.notes.match(/\[Warehouse:\s*([^\]]+)\]/);
              if (match && match[1]) whId = match[1].trim();
            }

            const stock = whId
              ? await tx.stock.findFirst({
                  where: { companyId: invoice.companyId, productId: ledger.productId, warehouseId: whId },
                })
              : await tx.stock.findFirst({
                  where: { companyId: invoice.companyId, productId: ledger.productId },
                });

            if (stock) {
              const newQty = Number(stock.quantity) + qtyToRestore;
              await tx.stock.update({
                where: { id: stock.id },
                data: { quantity: newQty, availableQuantity: newQty },
              });
            }
          }
        }
      }

      await tx.stockLedger.deleteMany({
        where: { referenceId: invoice.id },
      });

      // 5. Commission record
      if (invoice.commissionRecordId) {
        await tx.commissionRecord.delete({
          where: { id: invoice.commissionRecordId },
        }).catch(() => {});
      }

      // 6. Invoice items & Invoice header row
      await tx.invoiceItem.deleteMany({ where: { invoiceId: invoice.id } });

      // 7. Audit Log
      const auditAction = options?.allowPurge
        ? 'PERMANENT_DELETE_INVOICE_PURGE'
        : invoice.status === 'DRAFT'
        ? (invoice.deletedAt ? 'DELETE_ARCHIVED_INVOICE' : 'DELETE_DRAFT_INVOICE')
        : 'PERMANENT_DELETE_INVOICE';

      await tx.auditLog.create({
        data: {
          companyId: invoice.companyId,
          userId: userId || 'system',
          action: auditAction,
          tableName: 'invoices',
          oldValues: {
            id: invoice.id,
            invoiceNo: invoice.invoiceNo,
            grandTotal: Number(invoice.grandTotal || 0),
            amountPaid: Number(invoice.amountPaid || 0),
            status: invoice.status,
            deletedAt: invoice.deletedAt,
          },
          newValues: Prisma.DbNull,
        },
      });

      await tx.invoice.delete({ where: { id: invoice.id } });

      return {
        success: true,
        message: 'Invoice deleted successfully. Related balances updated.',
      };
    }, { timeout: 35000, maxWait: 10000 });
  }

  async cancel(id: string, dto: CancelInvoiceDto, userId?: string, archiveOnComplete: boolean = false) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const invoice = await this.findOne(id);
    if (!invoice) {
      throw new NotFoundException(`Invoice with ID "${id}" not found`);
    }

    if (invoice.status === 'CANCELLED' && !archiveOnComplete) {
      throw new BadRequestException(`Invoice ${invoice.invoiceNo} is already cancelled.`);
    }

    if (!dto?.reason || !dto.reason.trim()) {
      throw new BadRequestException('A mandatory reason is required to cancel an issued invoice.');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Unlink payment allocations without deleting receipts or refunding money silently
      const allocations = await tx.receiptAllocation.findMany({
        where: { invoiceId: invoice.id },
        include: { receipt: true },
      });

      for (const alloc of allocations) {
        await tx.receiptAllocation.delete({
          where: { id: alloc.id },
        });
      }

      const wasPosted = invoice.status !== 'DRAFT';

      // 2. Revert customer receivable balance (only for posted invoices):
      if (invoice.businessPartnerId && wasPosted) {
        const customer = await tx.businessPartner.findUnique({
          where: { id: invoice.businessPartnerId },
        });
        const currentBal = Number(customer?.receivableBalance || 0);
        const newBal = Number((currentBal - Number(invoice.grandTotal)).toFixed(2));

        await tx.businessPartner.update({
          where: { id: invoice.businessPartnerId },
          data: {
            receivableBalance: {
              decrement: Number(invoice.grandTotal),
            },
          },
        });

        await tx.customerStatement.create({
          data: {
            companyId: invoice.companyId,
            businessPartnerId: invoice.businessPartnerId,
            date: new Date(),
            type: 'INVOICE_CANCELLATION',
            reference: invoice.invoiceNo,
            debit: 0,
            credit: Number(invoice.grandTotal),
            balance: newBal,
          },
        });
      }

      // 3. Find original journal entries and create reversals using AccountingEngineService
      if (wasPosted) {
        const originalEntries = await tx.journalEntry.findMany({
          where: { reference: invoice.invoiceNo, companyId: invoice.companyId },
        });

        for (const entry of originalEntries) {
          // Prevent duplicate reversals
          const alreadyReversed = await tx.journalEntry.findFirst({
            where: { companyId: invoice.companyId, reference: `REV-${entry.id}` },
          });
          if (!alreadyReversed) {
            await this.accountingEngine.reverseTransaction(
              entry.id,
              invoice.companyId,
              tx,
              `Cancellation reversal for invoice ${invoice.invoiceNo}: ${dto.reason.trim()}`
            );
          }
        }
      }

      // 4. Revert Stock Ledger / physical stock
      if (wasPosted) {
        const stockLedgers = await tx.stockLedger.findMany({
          where: {
            referenceId: invoice.id,
            referenceType: { in: ['INVOICE', 'INVOICE_RESTORE', 'SALE'] },
          },
        });

        const existingCancellations = await tx.stockLedger.findMany({
          where: {
            companyId: invoice.companyId,
            referenceId: invoice.id,
            referenceType: 'INVOICE_CANCELLATION',
          },
        });

        if (existingCancellations.length === 0) {
          for (const ledger of stockLedgers) {
            const changeQty = Number(ledger.quantityChange) * -1; // reverse the decrement

            let whId: string | null = null;
            if (ledger.notes) {
              const match = ledger.notes.match(/\[Warehouse:\s*([^\]]+)\]/);
              if (match && match[1]) whId = match[1].trim();
            }

            const stock = whId
              ? await tx.stock.findFirst({
                  where: { companyId: invoice.companyId, productId: ledger.productId, warehouseId: whId },
                })
              : await tx.stock.findFirst({
                  where: { companyId: invoice.companyId, productId: ledger.productId },
                });

            if (stock) {
              const currentQty = Number(stock.quantity);
              const newQty = currentQty + changeQty;

              await tx.stock.update({
                where: { id: stock.id },
                data: { quantity: newQty, availableQuantity: newQty },
              });

              await tx.stockLedger.create({
                data: {
                  companyId: invoice.companyId,
                  productId: ledger.productId,
                  type: 'ADJUSTMENT',
                  quantityBefore: currentQty,
                  quantityChange: changeQty,
                  quantityAfter: newQty,
                  notes: `Cancellation of Invoice ${invoice.invoiceNo}: ${dto.reason.trim()}${whId ? ` [Warehouse: ${whId}]` : ''}`,
                  referenceId: invoice.id,
                  referenceType: 'INVOICE_CANCELLATION',
                },
              });
            }
          }
        }
      }

      // 5. Update invoice record (preserve document number and history)
      const invoiceDataToUpdate: any = {
        amountPaid: 0,
      };
      if (archiveOnComplete) {
        invoiceDataToUpdate.deletedAt = new Date();
      } else {
        invoiceDataToUpdate.status = 'CANCELLED';
      }

      const updated = await tx.invoice.update({
        where: { id },
        data: invoiceDataToUpdate,
      });

      // 6. Record in Audit Log
      await tx.auditLog.create({
        data: {
          companyId: invoice.companyId,
          userId: userId || 'system',
          action: archiveOnComplete ? 'ARCHIVE_INVOICE' : 'CANCEL_INVOICE',
          tableName: 'invoices',
          oldValues: {
            id: invoice.id,
            invoiceNo: invoice.invoiceNo,
            grandTotal: Number(invoice.grandTotal),
            amountPaid: Number(invoice.amountPaid),
            status: invoice.status,
            receiptAllocations: allocations.map((a) => ({
              receiptId: a.receiptId,
              receiptNo: a.receipt?.receiptNo,
              amount: Number(a.amount),
            })),
          },
          newValues: {
            id: updated.id,
            status: updated.status,
            deletedAt: updated.deletedAt,
            reason: dto.reason.trim(),
            ...(archiveOnComplete
              ? { archivedAt: new Date().toISOString() }
              : { cancelledAt: new Date().toISOString() }),
          },
        },
      });

      return {
        success: true,
        message: archiveOnComplete
          ? 'Invoice archived successfully. Document number is preserved.'
          : 'Invoice corrected successfully. You can now create the replacement invoice.',
        data: updated,
      };
    }, { timeout: 35000, maxWait: 10000 });
  }

  async correct(id: string, dto?: { reason?: string; archiveOnComplete?: boolean }, userId?: string) {
    return this.cancel(
      id,
      { reason: dto?.reason || 'Invoice correction and financial reversal' },
      userId,
      Boolean(dto?.archiveOnComplete)
    );
  }

  async archive(id: string, dto?: { reason?: string }, userId?: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const invoice = await this.findOne(id);
    if (!invoice) {
      throw new NotFoundException(`Invoice with ID "${id}" not found`);
    }

    if (invoice.deletedAt) {
      throw new BadRequestException('Invoice is already archived.');
    }

    const amountPaid = Number(invoice.amountPaid || 0);
    const hasAllocations = Boolean(invoice.receiptAllocations && invoice.receiptAllocations.length > 0);
    const hasJournals = Boolean(invoice.journalEntries && invoice.journalEntries.length > 0);
    const hasFinancialRecords = amountPaid > 0 || hasAllocations || hasJournals || (invoice.status !== 'DRAFT' && invoice.status !== 'CANCELLED');

    if (!hasFinancialRecords) {
      return this.prisma.$transaction(async (tx) => {
        const archived = await tx.invoice.update({
          where: { id },
          data: { deletedAt: new Date() },
        });

        await tx.auditLog.create({
          data: {
            companyId,
            userId: userId || 'system',
            action: 'ARCHIVE_INVOICE',
            tableName: 'invoices',
            oldValues: { id: invoice.id, invoiceNo: invoice.invoiceNo, status: invoice.status },
            newValues: { id: invoice.id, deletedAt: archived.deletedAt, reason: dto?.reason || 'Archived draft' },
          },
        });

        return {
          success: true,
          message: 'Invoice archived successfully.',
          data: archived,
        };
      });
    }

    // For issued invoices with financial records, perform statutory correction and archive
    return this.cancel(id, { reason: dto?.reason || 'Archived by user' }, userId, true);
  }

  async update(id: string, dto: UpdateInvoiceDto, userId?: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const invoice = await this.findOne(id);
    if (!invoice) {
      throw new NotFoundException(`Invoice with ID "${id}" not found`);
    }

    if (invoice.deletedAt) {
      throw new BadRequestException('Cannot edit an archived invoice. Please restore it first.');
    }

    if (invoice.status === 'CANCELLED') {
      throw new BadRequestException('Cannot edit a cancelled invoice.');
    }

    const partnerId = (dto.businessPartnerId || dto.customerId || invoice.businessPartnerId)?.trim();
    const customer = await this.prisma.businessPartner.findFirst({
      where: { id: partnerId, companyId, deletedAt: null },
    });
    if (!customer) {
      throw new NotFoundException(`Customer with ID "${partnerId}" not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      const docType = this.normalizeInvoiceType(dto.invoiceType || dto.documentType || invoice.invoiceType);
      const isCreditNote = docType === 'CREDIT_NOTE';
      const invoiceDate = dto.date ? new Date(dto.date) : invoice.date;
      const dueDate = dto.dueDate ? new Date(dto.dueDate) : invoice.dueDate;

      // Category & Tax Treatment
      let categorySnapshot = invoice.categorySnapshot;
      const taxSnapshot = invoice.taxSnapshot;
      let overrideTaxPref = dto.taxPreference;

      if (dto.invoiceCategoryId) {
        const category = await tx.invoiceCategory.findUnique({
          where: { id: dto.invoiceCategoryId },
          include: { taxTreatment: true, numberingSeries: true },
        });
        if (category) {
          categorySnapshot = category as any;
          if (category.taxTreatment?.treatmentType && !overrideTaxPref) {
            overrideTaxPref = category.taxTreatment.treatmentType;
          }
        }
      }

      const company = await tx.company.findUnique({ where: { id: companyId } });
      const companyState = supplyLocation(company?.state).toLowerCase();
      const supplyState = supplyLocation(dto.placeOfSupply, invoice.placeOfSupply, companyState).toLowerCase();
      const isInterState = supplyState !== companyState;
      const bpTaxPreference = customer?.taxPreference || 'TAXABLE';

      // Process Items
      const itemsSource = dto.items || (invoice.items?.map((it: any) => ({
        productId: it.productId,
        description: it.description,
        qty: Number(it.qty),
        rate: Number(it.rate),
        taxPercent: Number(it.taxPercent),
        ...((invoice.gstBreakup as any)?.lineDetails?.[it.id] || {}),
        taxPreference: (invoice.gstBreakup as any)?.lineDetails?.[it.id]?.taxPreference ?? it.taxPreference,
      }))) || [];

      if (!itemsSource || itemsSource.length === 0) {
        throw new BadRequestException('At least one line item is required');
      }

      const itemsToCreate: any[] = [];
      const lineDetails: Record<string, Prisma.InputJsonObject> = {};
      const lineAccountingDetails: {
        productId?: string | null;
        productName?: string;
        salesAccountId?: string | null;
        taxableAmount: number;
      }[] = [];
      let subTotal = 0;
      let totalCgst = 0;
      let totalSgst = 0;
      let totalIgst = 0;
      let totalCess = 0;

      for (const item of itemsSource) {
        const qty = Number(item.qty);
        if (isNaN(qty) || qty <= 0) {
          throw new BadRequestException(`Item quantity must be greater than zero. Received: ${item.qty}`);
        }
        const rate = Number(item.rate);
        if (isNaN(rate) || rate < 0) {
          throw new BadRequestException(`Item rate cannot be negative. Received: ${item.rate}`);
        }

        let product: any = null;
        if (item.productId) {
          product = await tx.product.findFirst({
            where: { id: item.productId, companyId, deletedAt: null },
          });
        }

        const rawLineTotal = Number((qty * rate).toFixed(2));
        const discount = 'discount' in item ? Number(item.discount || 0) : 0;
        const lineDiscount = 'discountType' in item && item.discountType === 'amount'
          ? discount
          : Number((rawLineTotal * discount / 100).toFixed(2));
        const lineTotal = Math.max(0, Number((rawLineTotal - lineDiscount).toFixed(2)));
        let lineTaxPref = item.taxPreference || overrideTaxPref || product?.taxPreference || bpTaxPreference;
        if (docType === 'BILL_OF_SUPPLY') {
          lineTaxPref = 'EXEMPT';
        }

        const taxRate = item.taxPercent !== undefined
          ? Number(item.taxPercent)
          : product?.gstRate !== undefined
          ? Number(product.gstRate)
          : 18;
        const cessRate = item.cessPercent !== undefined ? Number(item.cessPercent) : 0;

        const gstResult = GSTEngine.calculate({
          taxableAmount: lineTotal,
          gstRate: taxRate,
          cessRate,
          taxPreference: lineTaxPref as any,
          companyStateCode: companyState,
          customerStateCode: supplyState,
        });

        subTotal += gstResult.taxableAmount;
        totalCgst += gstResult.cgstAmount;
        totalSgst += gstResult.sgstAmount;
        totalIgst += gstResult.igstAmount;
        totalCess += gstResult.cessAmount;

        const lineId = randomUUID();
        lineDetails[lineId] = {
          discount: Number(item.discount || 0),
          discountType: item.discountType === 'amount' ? 'amount' : '%',
          taxPreference: lineTaxPref,
          unit: item.unit || null,
        };
        itemsToCreate.push({
          id: lineId,
          productId: product?.id || null,
          description: item.description || product?.name || 'Item',
          qty,
          rate,
          taxPercent: taxRate,
          taxAmount: gstResult.totalTax,
          total: gstResult.grandTotal,
          cgstAmount: gstResult.cgstAmount,
          sgstAmount: gstResult.sgstAmount,
          igstAmount: gstResult.igstAmount,
          cessAmount: gstResult.cessAmount,
        });

        lineAccountingDetails.push({
          productId: product?.id || null,
          productName: product?.name || item.description || 'Item',
          salesAccountId: product?.salesAccountId || null,
          taxableAmount: gstResult.taxableAmount,
        });
      }

      subTotal = Number(subTotal.toFixed(2));
      totalCgst = Number(totalCgst.toFixed(2));
      totalSgst = Number(totalSgst.toFixed(2));
      totalIgst = Number(totalIgst.toFixed(2));
      totalCess = Number(totalCess.toFixed(2));
      const taxTotal = isInterState
        ? Number((totalIgst + totalCess).toFixed(2))
        : Number((totalCgst + totalSgst + totalCess).toFixed(2));
      const { grandTotal, metadata } = salesTotals(subTotal, taxTotal, dto, {
        ...((invoice.gstBreakup as any) || {}),
        autoRoundOff: invoice.autoRoundOff,
        roundOff: invoice.roundOff,
      });

      if (Number(invoice.amountPaid) > 0 && grandTotal < Number(invoice.amountPaid)) {
        throw new BadRequestException(
          `Cannot reduce invoice grand total (₹${grandTotal}) below the amount already paid (₹${Number(invoice.amountPaid)}). Please adjust or refund payments first.`
        );
      }

      let targetStatus = dto.status || invoice.status;
      const amountPaid = Number(dto.amountPaid !== undefined ? dto.amountPaid : invoice.amountPaid);
      if (targetStatus === 'SENT' || targetStatus === 'PAID' || targetStatus === 'PARTIAL') {
        if (amountPaid >= grandTotal && grandTotal > 0) {
          targetStatus = 'PAID';
        } else if (amountPaid > 0) {
          targetStatus = 'PARTIAL';
        } else {
          targetStatus = 'SENT';
        }
      }

      // Replace items
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });

      const updated = await tx.invoice.update({
        where: { id },
        data: {
          businessPartnerId: partnerId,
          templateId: dto.templateId !== undefined ? dto.templateId : undefined,
          billingAddress: dto.billingAddress,
          shippingAddress: dto.shippingAddress,
          placeOfSupply: dto.placeOfSupply || invoice.placeOfSupply,
          date: invoiceDate,
          dueDate: dueDate,
          status: targetStatus as any,
          subTotal,
          taxTotal,
          grandTotal,
          amountPaid,
          cgstAmount: totalCgst,
          sgstAmount: totalSgst,
          igstAmount: totalIgst,
          cessAmount: totalCess,
          totalTaxAmount: taxTotal,
          gstBreakup: {
            ...(typeof invoice.gstBreakup === 'object' && invoice.gstBreakup !== null ? invoice.gstBreakup : {}),
            ...metadata,
            salesperson: dto.salesperson ?? (invoice.gstBreakup as any)?.salesperson,
            referenceNo: dto.referenceNo ?? dto.orderNumber ?? (invoice.gstBreakup as any)?.referenceNo,
            notes: dto.notes ?? (invoice.gstBreakup as any)?.notes,
            termsConditions: dto.termsConditions ?? (invoice.gstBreakup as any)?.termsConditions,
            paymentTerms: dto.paymentTerms ?? (invoice.gstBreakup as any)?.paymentTerms,
            currency: dto.currency ?? (invoice.gstBreakup as any)?.currency,
            lineDetails,
          },
          categorySnapshot: categorySnapshot as unknown as Prisma.InputJsonValue,
          taxSnapshot: (taxSnapshot || {
            taxPreference: overrideTaxPref || bpTaxPreference,
            subTotal,
            taxTotal,
          }) as unknown as Prisma.InputJsonValue,
          items: {
            create: itemsToCreate,
          },
        },
        include: { items: true, businessPartner: true },
      });

      // If transitioning to an issued status or updating an issued invoice, execute accounting and inventory policies
      const wasDraft = invoice.status === 'DRAFT';
      const willBeDraft = targetStatus === 'DRAFT';
      const isInitialIssue = wasDraft && !willBeDraft;
      const isAlreadyIssued = !wasDraft && !willBeDraft;

      if (isInitialIssue) {
        const netReceivableDelta = isCreditNote ? -grandTotal : Number((grandTotal - amountPaid).toFixed(2));

        if (customer && netReceivableDelta !== 0) {
          await tx.businessPartner.update({
            where: { id: partnerId },
            data: { receivableBalance: { increment: netReceivableDelta } },
          });
        }

        await tx.customerStatement.create({
          data: {
            companyId,
            businessPartnerId: partnerId,
            date: invoiceDate,
            type: docType,
            reference: invoice.invoiceNo,
            debit: isCreditNote ? 0 : grandTotal,
            credit: isCreditNote ? grandTotal : amountPaid,
            balance: Number((Number(customer?.receivableBalance || 0) + netReceivableDelta).toFixed(2)),
          },
        });

        // Concurrency-safe atomic inventory stock deduction
        await this.deductInventoryStock(
          tx,
          companyId,
          updated,
          itemsToCreate,
          docType,
          isCreditNote,
          dto.warehouseId,
          dto.allowNegativeStock === true,
        );

        // Post balanced Journal Entry with product-specific revenue accounts
        await this.postInvoiceJournal(
          tx,
          companyId,
          updated,
          lineAccountingDetails,
          subTotal,
          grandTotal,
          totalCgst,
          totalSgst,
          totalIgst,
          totalCess,
          isInterState,
          isCreditNote,
          categorySnapshot,
          invoiceDate,
          `Invoice ${invoice.invoiceNo} issued`,
          amountPaid,
          dto.paymentMode,
          dto.paymentReference,
          userId,
          partnerId,
        );
      } else if (isAlreadyIssued) {
        // Controlled adjustment for already-issued invoice:
        const oldNetReceivable = isCreditNote
          ? -Number(invoice.grandTotal)
          : Number((Number(invoice.grandTotal) - Number(invoice.amountPaid)).toFixed(2));
        const newNetReceivable = isCreditNote
          ? -grandTotal
          : Number((grandTotal - amountPaid).toFixed(2));
        const receivableDelta = Number((newNetReceivable - oldNetReceivable).toFixed(2));

        if (customer && receivableDelta !== 0) {
          await tx.businessPartner.update({
            where: { id: partnerId },
            data: { receivableBalance: { increment: receivableDelta } },
          });

          await tx.customerStatement.create({
            data: {
              companyId,
              businessPartnerId: partnerId,
              date: invoiceDate,
              type: 'INVOICE_ADJUSTMENT',
              reference: invoice.invoiceNo,
              debit: receivableDelta > 0 ? receivableDelta : 0,
              credit: receivableDelta < 0 ? Math.abs(receivableDelta) : 0,
              balance: Number((Number(customer?.receivableBalance || 0) + receivableDelta).toFixed(2)),
            },
          });
        }

        // Check if financial details or items changed
        const financialChanged =
          Math.abs(Number(invoice.grandTotal) - grandTotal) > 0.001 ||
          Math.abs(Number(invoice.subTotal) - subTotal) > 0.001 ||
          Math.abs(Number(invoice.taxTotal) - taxTotal) > 0.001 ||
          new Date(invoice.date).getTime() !== new Date(invoiceDate).getTime() ||
          itemsToCreate.length !== (invoice.items?.length || 0);

        if (financialChanged) {
          // Reversal of existing journal entries before re-posting updated entry
          const existingJournals = await tx.journalEntry.findMany({
            where: { companyId, reference: invoice.invoiceNo, deletedAt: null },
            include: { lines: true },
          });

          for (const entry of existingJournals) {
            const alreadyReversed = await tx.journalEntry.findFirst({
              where: { companyId, reference: `REV-${entry.id}` },
            });
            if (!alreadyReversed) {
              await this.accountingEngine.reverseTransaction(
                entry.id,
                companyId,
                tx,
                `Adjustment reversal for updated invoice ${invoice.invoiceNo}`
              );
            }
            await tx.journalEntry.update({
              where: { id: entry.id },
              data: { deletedAt: new Date() },
            });
            await tx.journalLine.updateMany({
              where: { journalEntryId: entry.id },
              data: { deletedAt: new Date() },
            });
          }

          // Post updated balanced journal entry
          await this.postInvoiceJournal(
            tx,
            companyId,
            updated,
            lineAccountingDetails,
            subTotal,
            grandTotal,
            totalCgst,
            totalSgst,
            totalIgst,
            totalCess,
            isInterState,
            isCreditNote,
            categorySnapshot,
            invoiceDate,
            `Invoice ${invoice.invoiceNo} updated`,
            amountPaid,
            dto.paymentMode,
            dto.paymentReference,
            userId,
            partnerId,
          );
        }
      }

      return updated;
    }, { timeout: 35000, maxWait: 10000 });
  }

  async restore(id: string, userId?: string, reason?: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const invoice = await this.findOne(id);
    if (!invoice) {
      throw new NotFoundException(`Invoice with ID "${id}" not found`);
    }

    if (!invoice.deletedAt) {
      throw new BadRequestException('Invoice is not archived.');
    }

    // Check whether another record conflicts with its document number
    const activeConflict = await this.prisma.invoice.findFirst({
      where: {
        companyId,
        invoiceNo: invoice.invoiceNo,
        deletedAt: null,
        id: { not: id },
      },
    });
    if (activeConflict) {
      throw new ConflictException(
        `Cannot restore invoice: Document number "${invoice.invoiceNo}" is already in use by an active invoice. Due to statutory tax requirements, document numbers cannot be duplicated.`
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const restored = await tx.invoice.update({
        where: { id },
        data: { deletedAt: null },
        include: { items: true, businessPartner: true },
      });

      // If it was an issued invoice prior to deletion, restore accounting and stock
      if (invoice.status !== 'DRAFT' && invoice.status !== 'CANCELLED') {
        const netReceivableDelta = Number((Number(invoice.grandTotal) - Number(invoice.amountPaid)).toFixed(2));
        if (invoice.businessPartnerId && netReceivableDelta !== 0) {
          await tx.businessPartner.update({
            where: { id: invoice.businessPartnerId },
            data: { receivableBalance: { increment: netReceivableDelta } },
          });
        }

        // Re-deduct physical inventory with stock validation
        await this.deductInventoryStock(
          tx,
          companyId,
          restored,
          invoice.items.map((it: any) => ({
            productId: it.productId,
            qty: Number(it.qty),
            description: it.description,
          })),
          invoice.invoiceType,
          false,
        );

        // Check if journal entry already exists for this invoice (prevent duplicate entries on retries)
        const existingJournal = await tx.journalEntry.findFirst({
          where: { companyId, reference: invoice.invoiceNo },
        });

        if (!existingJournal) {
          const lineAccountingDetails = (invoice.items || []).map((it: any) => ({
            productId: it.productId,
            productName: it.description || 'Item',
            salesAccountId: it.product?.salesAccountId || null,
            taxableAmount: Number((Number(it.qty) * Number(it.rate)).toFixed(2)),
          }));

          const grandTotal = Number(Number(invoice.grandTotal || 0).toFixed(2));
          const subTotal = Number(Number(invoice.subTotal || 0).toFixed(2));
          const cgst = Number(Number(invoice.cgstAmount || 0).toFixed(2));
          const sgst = Number(Number(invoice.sgstAmount || 0).toFixed(2));
          const igst = Number(Number(invoice.igstAmount || 0).toFixed(2));
          const cess = Number(Number(invoice.cessAmount || 0).toFixed(2));
          const isInterState = Boolean(
            invoice.placeOfSupply &&
            invoice.company?.state &&
            invoice.placeOfSupply.trim().toLowerCase() !== invoice.company.state.trim().toLowerCase()
          );

          try {
            await this.postInvoiceJournal(
              tx,
              companyId,
              restored,
              lineAccountingDetails,
              subTotal,
              grandTotal,
              cgst,
              sgst,
              igst,
              cess,
              isInterState,
              invoice.invoiceType === 'CREDIT_NOTE',
              invoice.categorySnapshot,
              invoice.date,
              `Restored invoice ${invoice.invoiceNo}`
            );
          } catch (postErr: any) {
            this.logger.error(
              `Failed to post balanced journal for restored invoice ${invoice.invoiceNo}: ${postErr?.message}`,
              postErr?.stack
            );
            throw new BadRequestException(
              'Invoice could not be restored because its accounting entries do not balance. Please try again after the accounting issue is fixed.'
            );
          }
        }
      }

      // Record in Audit Log
      await tx.auditLog.create({
        data: {
          companyId,
          userId: userId || 'system',
          action: 'RESTORE_INVOICE',
          tableName: 'invoices',
          oldValues: {
            id: invoice.id,
            invoiceNo: invoice.invoiceNo,
            deletedAt: invoice.deletedAt,
          },
          newValues: {
            id: restored.id,
            deletedAt: null,
            reason: reason || 'Restored by user',
            restoredAt: new Date().toISOString(),
          },
        },
      });

      return {
        success: true,
        message: 'Invoice restored successfully.',
        data: restored,
      };
    });
  }

  async getNextInvoiceNumber(type?: string, _salesAccountId?: string, customPrefix?: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const requestedType = (type || 'TAX_INVOICE').toUpperCase();
    const docType = ['INVOICE', 'B2B', 'B2C'].includes(requestedType) ? this.normalizeInvoiceType(requestedType) : requestedType;
    if (isInvoiceSeries(docType)) {
      const series = await invoiceSeries(this.prisma, companyId, docType, 'preview');
      return { ...series, prefix: series.resolvedPrefix };
    }
    const typePrefixes: Record<string, string> = {
      TAX_INVOICE: 'INV',
      INVOICE: 'INV',
      BILL_OF_SUPPLY: 'BOS',
      RETAIL_INVOICE: 'RET',
      PROFORMA: 'PI',
      PROFORMA_INVOICE: 'PI',
      QUOTATION: 'QT',
      ESTIMATE: 'EST',
      CREDIT_NOTE: 'CN',
      DEBIT_NOTE: 'DN',
      DELIVERY_CHALLAN: 'DC',
      FEE_RECEIPT: 'FEE',
      PAYMENT_RECEIPT: 'REC',
      OTHER_RECEIPT: 'OREC',
    };

    const defaultPrefix = typePrefixes[docType] || docType.substring(0, 3);

    // 1. Fetch document sequence if present
    const sequence =
      typeof this.prisma.documentSequence?.findFirst === 'function'
        ? await this.prisma.documentSequence.findFirst({
            where: { companyId, documentType: docType as any },
          })
        : null;

    // Tenant numbering rules are independent of revenue account display names.
    const detectedPrefix = customPrefix?.trim() || sequence?.prefix || `${defaultPrefix}-`;

    // 3. Scan existing invoices for this tenant starting with detectedPrefix
    const matchingInvoices =
      typeof this.prisma.invoice?.findMany === 'function'
        ? await this.prisma.invoice.findMany({
            where: {
              companyId,
              invoiceNo: { startsWith: detectedPrefix },
            },
            select: { invoiceNo: true },
            orderBy: { invoiceNo: 'desc' },
            take: 500,
          })
        : [];

    let padding = sequence?.padding || 5;
    let maxNum = 0;

    for (const inv of matchingInvoices) {
      if (inv.invoiceNo && inv.invoiceNo.startsWith(detectedPrefix)) {
        const cleanNo = inv.invoiceNo.split('-DELETED')[0];
        const numPart = parseInt(cleanNo.slice(detectedPrefix.length), 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
        const digits = cleanNo.slice(detectedPrefix.length).length;
        if (digits > padding) {
          padding = digits;
        }
      }
    }

    // If sequence matches this specific prefix and is higher, respect it
    if (sequence && sequence.prefix === detectedPrefix && sequence.currentNumber > maxNum) {
      maxNum = sequence.currentNumber;
    }

    let nextNum = maxNum + 1;
    let candidate = `${detectedPrefix}${String(nextNum).padStart(padding, '0')}`;
    if (typeof this.prisma.invoice.findMany === 'function') {
      const existingCandidates = await this.prisma.invoice.findMany({
        where: { companyId, invoiceNo: { startsWith: detectedPrefix } },
        select: { invoiceNo: true },
      });
      const existingSet = new Set(existingCandidates.map((i) => i.invoiceNo));
      while (existingSet.has(candidate)) {
        nextNum++;
        candidate = `${detectedPrefix}${String(nextNum).padStart(padding, '0')}`;
      }
    } else {
      while (await this.prisma.invoice.findFirst({ where: { companyId, invoiceNo: candidate } })) {
        nextNum++;
        candidate = `${detectedPrefix}${String(nextNum).padStart(padding, '0')}`;
      }
    }

    return { nextNumber: candidate, prefix: detectedPrefix };
  }

  normalizeInvoiceType(raw?: string): InvoiceType {
    if (!raw) return 'TAX_INVOICE';
    const norm = raw.trim().toUpperCase();
    switch (norm) {
      case 'INVOICE':
      case 'B2B':
      case 'TAX_INVOICE':
        return 'TAX_INVOICE';
      case 'RETAIL_INVOICE':
      case 'B2C':
        return 'RETAIL_INVOICE';
      case 'BILL_OF_SUPPLY':
      case 'NO_TAX':
      case 'EXEMPT_SUPPLY':
      case 'NIL_RATED_INVOICE':
      case 'EXPORT_INVOICE':
      case 'SEZ_INVOICE':
        return 'BILL_OF_SUPPLY';
      case 'PROFORMA':
      case 'PROFORMA_INVOICE':
        return 'PROFORMA_INVOICE';
      case 'CREDIT_NOTE':
        return 'CREDIT_NOTE';
      case 'DEBIT_NOTE':
        return 'DEBIT_NOTE';
      case 'DELIVERY_CHALLAN':
      case 'DELIVERY_NOTE':
        return 'DELIVERY_CHALLAN';
      case 'QUOTATION':
        return 'QUOTATION';
      case 'ESTIMATE':
        return 'ESTIMATE';
      case 'PURCHASE_INVOICE':
        return 'PURCHASE_INVOICE';
      case 'PURCHASE_RETURN':
        return 'PURCHASE_RETURN';
      case 'FEE_RECEIPT':
        return 'FEE_RECEIPT';
      case 'PAYMENT_RECEIPT':
      case 'RECEIPT':
        return 'PAYMENT_RECEIPT';
      case 'OTHER_RECEIPT':
        return 'OTHER_RECEIPT';
      default:
        return 'TAX_INVOICE';
    }
  }
}
