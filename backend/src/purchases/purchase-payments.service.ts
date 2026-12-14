import { tenantLocation } from '../common/utils/supply-state';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  HttpException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  CreatePurchasePaymentDto,
  UpdatePurchasePaymentDto,
} from './dto/purchase-payment.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { getPagination, toPaginatedResult } from '../common/pagination';
import { CompanyContext } from '../common/context/company-context';
import type { Prisma } from '@prisma/client';
import { AccountingEngineService } from '../accounting/accounting-engine.service';
import { SequenceService } from '../shared/sequence/sequence.service';

export interface PaymentMetadata {
  status?: 'DRAFT' | 'PAID';
  type?: 'BILL_PAYMENT' | 'VENDOR_ADVANCE';
  sourceOfSupply?: string;
  destinationOfSupply?: string;
  descriptionOfSupply?: string;
  isRcm?: boolean;
  tdsTaxId?: string;
  tdsRate?: number;
  tdsAmount?: number;
  depositToAccountId?: string;
  attachedFiles?: any[];
  notes?: string;
}

function parsePaymentMetadata(payment: any) {
  if (!payment) return null;
  let meta: PaymentMetadata = {};
  let cleanNotes = payment.notes || '';
  if (payment.notes && typeof payment.notes === 'string') {
    try {
      if (payment.notes.startsWith('{') && payment.notes.endsWith('}')) {
        meta = JSON.parse(payment.notes);
        cleanNotes = meta.notes || '';
      }
    } catch {
      // plain text note
    }
  }

  const allocations = payment.allocations || [];
  const allocatedTotal = allocations.reduce(
    (sum: number, a: any) => sum + Number(a.amount || 0),
    0
  );
  const amountNum = Number(payment.amount || 0);
  const unusedAmount =
    meta.type === 'VENDOR_ADVANCE'
      ? amountNum
      : Math.max(0, Number((amountNum - allocatedTotal).toFixed(2)));

  return {
    ...payment,
    paymentNumber: payment.paymentNo,
    paymentMode: payment.method,
    status: meta.status || 'PAID',
    type: meta.type || 'BILL_PAYMENT',
    sourceOfSupply: meta.sourceOfSupply || null,
    destinationOfSupply: meta.destinationOfSupply || null,
    descriptionOfSupply: meta.descriptionOfSupply || null,
    isRcm: meta.isRcm ?? false,
    tdsTaxId: meta.tdsTaxId || null,
    tdsRate: meta.tdsRate || 0,
    tdsAmount: meta.tdsAmount || 0,
    depositToAccountId: meta.depositToAccountId || null,
    attachedFiles: meta.attachedFiles || [],
    unusedAmount,
    allocatedAmount: allocatedTotal,
    billNo:
      allocations
        .map((a: any) => a.purchase?.purchaseNo)
        .filter(Boolean)
        .join(', ') || undefined,
    notes: cleanNotes,
  };
}

@Injectable()
export class PurchasePaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingEngine: AccountingEngineService,
    private readonly sequenceService: SequenceService
  ) {}

  async getNextNumber() {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    if (this.sequenceService) {
      const nextNumber = await this.sequenceService.previewNextSequence(
        companyId,
        'PAYMENT'
      );
      if (nextNumber) {
        const existing = await this.prisma.transactionPayment?.findFirst({
          where: { companyId, paymentNo: nextNumber, deletedAt: null },
        });
        if (!existing) {
          return { nextNumber };
        }
      }
    }

    const seq = await this.prisma.documentSequence?.findUnique({
      where: { companyId_documentType: { companyId, documentType: 'PAYMENT' } },
    });
    const prefix = seq?.prefix || 'PAYMENT-';
    const padding = seq?.padding || 5;

    const existingPayments =
      (await this.prisma.transactionPayment?.findMany({
        where: { companyId },
        select: { paymentNo: true },
      })) || [];

    let maxNum = seq?.currentNumber || 0;
    for (const p of existingPayments) {
      if (p.paymentNo && p.paymentNo.startsWith(prefix)) {
        // Strip any -DELETED suffix if present
        const cleanNo = p.paymentNo.split('-DELETED')[0];
        const numPart = parseInt(cleanNo.slice(prefix.length), 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    }

    const nextNumber = `${prefix}${(maxNum + 1).toString().padStart(padding, '0')}`;
    return { nextNumber };
  }

  async findAll(query: PaginationQueryDto & { vendorId?: string; status?: string }) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const { skip, take } = getPagination(query);

    const where: Prisma.TransactionPaymentWhereInput = {
      companyId,
      deletedAt: null,
      paymentType: 'OUTBOUND',
      ...(query.vendorId ? { businessPartnerId: query.vendorId } : {}),
      ...(query.search
        ? {
            OR: [
              { paymentNo: { contains: query.search } },
              { reference: { contains: query.search } },
              { businessPartner: { name: { contains: query.search } } },
              {
                allocations: {
                  some: {
                    purchase: { purchaseNo: { contains: query.search } },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.transactionPayment.findMany({
        where,
        skip,
        take,
        include: {
          businessPartner: true,
          bankAccount: true,
          allocations: {
            include: { purchase: true },
          },
        },
        orderBy: { date: 'desc' },
      }),
      this.prisma.transactionPayment.count({ where }),
    ]);

    const enriched = data.map((p) => parsePaymentMetadata(p));

    // Optional in-memory status filter if query specifies
    const filtered = query.status
      ? enriched.filter(
          (p) =>
            (p?.status || 'PAID').toUpperCase() === query.status?.toUpperCase()
        )
      : enriched;

    return toPaginatedResult(filtered, total, query);
  }

  async findOne(id: string, client: Prisma.TransactionClient = this.prisma) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const payment = await client.transactionPayment.findFirst({
      where: { id, companyId, deletedAt: null, paymentType: 'OUTBOUND' },
      include: {
        businessPartner: true,
        bankAccount: true,
        allocations: { include: { purchase: true } },
      },
    });

    if (!payment) {
      throw new NotFoundException(`Purchase Payment with ID ${id} not found`);
    }

    return parsePaymentMetadata(payment);
  }

  async create(
    dto: CreatePurchasePaymentDto,
    txClient?: Prisma.TransactionClient
  ) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const client = txClient ?? this.prisma;
    const vendor = await client.businessPartner.findFirst({
      where: { id: dto.vendorId, companyId },
    });
    if (!vendor) {
      throw new NotFoundException(`Vendor with ID ${dto.vendorId} not found`);
    }

    const isDraft = dto.status === 'DRAFT';
    const isVendorAdvance = dto.type === 'VENDOR_ADVANCE';

    if (!Number.isFinite(dto.amount) || dto.amount <= 0 || Number(dto.tdsAmount || 0) < 0 || Number(dto.tdsAmount || 0) > dto.amount) {
      throw new BadRequestException('Invalid payment or withholding amount');
    }

    // 1. Resolve Bank and Ledger Account
    const isCashPayment = dto.method === 'CASH';
    const ledgerId = dto.bankAccountId?.trim() || undefined;

    let bank: any = null;
    let ledger: any = null;

    if (ledgerId) {
      // Check if ID is a BankAccount
      bank = await client.bankAccount.findFirst({
        where: { id: ledgerId, companyId, deletedAt: null },
      });
      if (bank) {
        ledger = bank.accountId
          ? await client.account.findFirst({
              where: { id: bank.accountId, companyId },
            })
          : await client.account.findFirst({
              where: { companyId, name: bank.name },
            });
      } else {
        // ID may be an Account ID from Chart of Accounts
        ledger = await client.account.findFirst({
          where: { id: ledgerId, companyId },
        });
        if (ledger) {
          bank = await client.bankAccount.findFirst({
            where: {
              companyId,
              deletedAt: null,
              OR: [
                { name: ledger.name },
                { bankName: ledger.name },
                ...(ledger.code ? [{ accountNumber: ledger.code }] : []),
              ],
            },
          });
        }
      }
    }

    // Ensure ledger is a leaf account (isGroup: false)
    if (ledger && ledger.isGroup) {
      const leafAccount = await client.account.findFirst({
        where: {
          companyId,
          parentId: ledger.id,
          isGroup: false,
          deletedAt: null,
        },
      });
      if (leafAccount) {
        ledger = leafAccount;
      }
    }

    if (!ledger || ledger.isGroup) {
      // Fallback for Cash / Bank leaf account
      ledger = await client.account.findFirst({
        where: {
          companyId,
          isGroup: false,
          category: 'ASSET',
          deletedAt: null,
          OR: [
            { name: { contains: isCashPayment ? 'cash' : 'bank', mode: 'insensitive' } },
            { parent: { name: { contains: isCashPayment ? 'cash' : 'bank', mode: 'insensitive' } } },
          ],
        },
        orderBy: { name: 'asc' },
      });
      if (!ledger) {
        ledger = await client.account.create({
          data: {
            companyId,
            name: isCashPayment ? 'Cash' : 'Bank',
            category: 'ASSET',
            balance: 0,
            isGroup: false,
          },
        });
      }
    }

    if (!bank) {
      if (isCashPayment) {
        bank = await client.bankAccount.findFirst({
          where: {
            companyId,
            deletedAt: null,
            OR: [
              { name: { contains: 'cash', mode: 'insensitive' } },
              { bankName: { contains: 'cash', mode: 'insensitive' } },
            ],
          },
        });
      }

      if (!bank) {
        bank = await client.bankAccount.create({
          data: {
            companyId,
            name: ledger.name,
            accountName: ledger.name,
            bankName: ledger.name,
            accountId: ledger.id,
            accountNumber: ledger.code || null,
            accountType: 'CURRENT',
            openingBalance: 0,
            currentBalance: 0,
            status: 'ACTIVE',
            isDefault: isCashPayment,
          },
        });
      }
    }

    // 2. Prepare allocations (for BILL_PAYMENT)
    const rawAllocations = Array.isArray(dto.allocations) && dto.allocations.length > 0
      ? dto.allocations
      : dto.purchaseId && dto.amount > 0
      ? [{ purchaseId: dto.purchaseId, amount: dto.amount }]
      : [];

    const allocations = isVendorAdvance ? [] : rawAllocations.filter(a => Number(a.amount) > 0);
    if (new Set(allocations.map(a => a.purchaseId)).size !== allocations.length) {
      throw new BadRequestException('A bill may only appear once per payment');
    }
    const allocatedCents = allocations.reduce((sum, a) => sum + Math.round(Number(a.amount) * 100), 0);
    if (allocatedCents > Math.round(Number(dto.amount) * 100)) {
      throw new BadRequestException('Total allocations exceed the payment amount');
    }

    const execute = async (tx: Prisma.TransactionClient) => {
      // 3. Payment Number: Custom or auto-generated
      let paymentNo = (dto.paymentNumber || dto.paymentNo)?.trim();
      if (paymentNo) {
        // Check for active payment collision
        const activeExisting = await tx.transactionPayment.findFirst({
          where: { companyId, paymentNo, deletedAt: null },
        });
        if (activeExisting) {
          throw new ConflictException(
            `Payment number "${paymentNo}" already exists in this company`
          );
        }

        // If a soft-deleted payment has this paymentNo, rename it to release the unique key
        const deletedExisting = await tx.transactionPayment.findFirst({
          where: { companyId, paymentNo, deletedAt: { not: null } },
        });
        if (deletedExisting) {
          await tx.transactionPayment.update({
            where: { id: deletedExisting.id },
            data: { paymentNo: `${paymentNo}-DELETED-${Date.now()}` },
          });
        }
      } else {
        paymentNo = await this.sequenceService.generateNextSequence(
          companyId,
          'PAYMENT',
          tx
        );
      }

      const destination = dto.destinationOfSupply?.trim() || (isVendorAdvance ? await tenantLocation(tx, companyId) : undefined);
      // Metadata packing into notes JSON
      const metadataPayload: PaymentMetadata = {
        status: isDraft ? 'DRAFT' : 'PAID',
        type: isVendorAdvance ? 'VENDOR_ADVANCE' : 'BILL_PAYMENT',
        sourceOfSupply: dto.sourceOfSupply || (isVendorAdvance ? vendor.placeOfSupply || vendor.state || destination : undefined),
        destinationOfSupply: destination,
        descriptionOfSupply: dto.descriptionOfSupply,
        isRcm: dto.isRcm,
        tdsTaxId: dto.tdsTaxId,
        tdsRate: dto.tdsRate,
        tdsAmount: dto.tdsAmount,
        depositToAccountId: dto.depositToAccountId,
        attachedFiles: dto.attachedFiles,
        notes: dto.notes,
      };

      // 4. Create TransactionPayment record
      const payment = await tx.transactionPayment.create({
        data: {
          companyId,
          businessPartnerId: dto.vendorId,
          bankAccountId: bank.id,
          paymentNo,
          paymentType: 'OUTBOUND',
          date: new Date(dto.date),
          amount: dto.amount,
          method: dto.method,
          reference: dto.reference || null,
          chequeNumber: dto.chequeNumber || null,
          notes: JSON.stringify(metadataPayload),
        },
      });

      const bills = allocations.length ? await tx.purchase.findMany({
        where: {
          id: { in: allocations.map(a => a.purchaseId) }, companyId,
          businessPartnerId: dto.vendorId, deletedAt: null,
          status: { notIn: ['DRAFT', 'CANCELLED', 'PAID'] },
        },
        select: { id: true, purchaseNo: true, grandTotal: true, amountPaid: true, status: true },
      }) : [];
      const byId = new Map(bills.map(bill => [bill.id, bill]));
      if (allocations.some(a => !byId.has(a.purchaseId))) {
        throw new BadRequestException('Bill not found or unavailable for this vendor');
      }
      const rows = allocations.map(a => ({
        transactionPaymentId: payment.id, purchaseId: a.purchaseId, amount: Number(a.amount),
      }));
      if (isDraft) {
        if (rows.length) await tx.paymentAllocation.createMany({ data: rows });
        return parsePaymentMetadata({ ...payment, allocations: rows });
      }

      // 6. IF PAID:
      if (isVendorAdvance) {
        // --- VENDOR ADVANCE WORKFLOW ---
        const tdsAmt = Number(dto.tdsAmount || 0);
        const netCashPayout = Math.max(0, Number(dto.amount) - tdsAmt);

        // The journal synchronizes linked bank accounts.
        if (bank.accountId !== ledger.id) await tx.bankAccount.update({
          where: { id: bank.id },
          data: {
            currentBalance: { decrement: netCashPayout },
          },
        });

        // Determine Deposit To account (Prepaid Expenses / Vendor Advances asset)
        let advanceAccount: any = null;
        if (dto.depositToAccountId) {
          advanceAccount = await tx.account.findFirst({
            where: { id: dto.depositToAccountId, companyId, isGroup: false },
          });
        }
        if (!advanceAccount) {
          advanceAccount = await tx.account.findFirst({
            where: {
              companyId,
              isGroup: false,
              deletedAt: null,
              name: { in: ['Vendor Advances', 'Prepaid Expenses', 'Advance to Vendors'] },
            },
          });
          if (!advanceAccount) {
            advanceAccount = await tx.account.create({
              data: {
                companyId,
                name: 'Vendor Advances',
                category: 'ASSET',
                balance: 0,
                isGroup: false,
              },
            });
          }
        }

        // Post balanced Journal Entries for Vendor Advance
        const journalLines: Array<{ accountId: string; debit: number; credit: number }> = [];
        // Debit: Vendor Advances (Full amount)
        journalLines.push({ accountId: advanceAccount.id, debit: Number(dto.amount), credit: 0 });

        // If TDS: Credit TDS Payable
        if (tdsAmt > 0) {
          let tdsPayable = await tx.account.findFirst({
            where: { companyId, name: 'TDS Payable', isGroup: false, deletedAt: null },
          });
          if (!tdsPayable) {
            tdsPayable = await tx.account.create({
              data: {
                companyId,
                name: 'TDS Payable',
                category: 'LIABILITY',
                balance: 0,
                isGroup: false,
              },
            });
          }
          journalLines.push({ accountId: tdsPayable.id, debit: 0, credit: tdsAmt });
        }

        // Credit: Bank / Cash (Net payout)
        journalLines.push({ accountId: ledger.id, debit: 0, credit: netCashPayout });

        await this.accountingEngine.postTransaction(
          {
            companyId,
            date: new Date(dto.date),
            reference: paymentNo,
            throwOnDuplicateReference: true,
            description: `Vendor Advance Payment ${paymentNo} - ${vendor.name}`,
            lines: journalLines,
          },
          tx
        );

        return parsePaymentMetadata(payment);
      }

      // --- BILL PAYMENT WORKFLOW ---
      let totalAllocated = 0;
      const validAllocations: Array<{ purchaseId: string; amount: number }> = [];

      for (const alloc of rows) {
        const allocAmt = alloc.amount;
        const purchase = byId.get(alloc.purchaseId)!;
        const remainingDue = Math.max(
          0,
          Number(purchase.grandTotal) - Number(purchase.amountPaid)
        );
        if (Math.round(allocAmt * 100) > Math.round(remainingDue * 100)) {
          throw new BadRequestException(
            `Allocation ₹${allocAmt} exceeds balance due ₹${remainingDue} on bill ${purchase.purchaseNo || purchase.id}`
          );
        }

        const newPaid = Number((Number(purchase.amountPaid) + allocAmt).toFixed(2));
        const newStatus =
          newPaid >= Number(purchase.grandTotal) ? 'PAID' : 'PARTIAL';

        await tx.purchase.update({
          where: { id: purchase.id, status: purchase.status, amountPaid: purchase.amountPaid, deletedAt: null },
          data: {
            amountPaid: newPaid,
            status: newStatus,
          },
        });

        totalAllocated += allocAmt;
        validAllocations.push({ purchaseId: purchase.id, amount: allocAmt });
      }

      if (rows.length) await tx.paymentAllocation.createMany({ data: rows });
      const totalPaidNum = Number(dto.amount);
      const unusedAmount = Math.max(0, Number((totalPaidNum - totalAllocated).toFixed(2)));

      // Update Vendor Payable Balance
      await tx.businessPartner.update({
        where: { id: dto.vendorId },
        data: {
          payableBalance: {
            decrement: totalAllocated,
          },
        },
      });

      // The journal synchronizes linked bank accounts.
      if (bank.accountId !== ledger.id) await tx.bankAccount.update({
        where: { id: bank.id },
        data: {
          currentBalance: {
            decrement: totalPaidNum,
          },
        },
      });

      // If it's a cash payment, synchronize the CashAccount
      if (isCashPayment && tx.cashAccount) {
        const cashAcc = await tx.cashAccount.findFirst({
          where: { companyId, deletedAt: null },
        });
        if (cashAcc) {
          if (!cashAcc.accountId) {
            await tx.cashAccount.update({
              where: { id: cashAcc.id },
              data: { accountId: ledger.id },
            });
          } else if (cashAcc.accountId !== ledger.id) {
            await tx.cashAccount.update({
              where: { id: cashAcc.id },
              data: {
                currentBalance: {
                  decrement: totalPaidNum,
                },
              },
            });
          }
        }
      }

      // Post balanced General Ledger Journal Entry
      let apAccount = await tx.account.findFirst({
        where: {
          companyId,
          name: { in: ['Accounts Payable', 'Trade Payables', 'Sundry Creditors'] },
          isGroup: false,
          deletedAt: null,
        },
      });
      if (!apAccount) {
        apAccount = await tx.account.findFirst({
          where: {
            companyId,
            category: 'LIABILITY',
            isGroup: false,
            deletedAt: null,
            OR: [
              { name: { contains: 'Payable', mode: 'insensitive' } },
              { name: { contains: 'Creditor', mode: 'insensitive' } },
            ],
          },
        });
      }
      if (!apAccount) {
        apAccount = await tx.account.create({
          data: {
            companyId,
            name: 'Accounts Payable',
            category: 'LIABILITY',
            balance: 0,
            isGroup: false,
          },
        });
      }

      const glLines: Array<{ accountId: string; debit: number; credit: number }> = [];

      if (totalAllocated > 0) {
        glLines.push({ accountId: apAccount.id, debit: totalAllocated, credit: 0 });
      }

      if (unusedAmount > 0) {
        let advAccount = await tx.account.findFirst({
          where: { companyId, name: 'Vendor Advances', isGroup: false, deletedAt: null },
        });
        if (!advAccount) {
          advAccount = await tx.account.create({
            data: {
              companyId,
              name: 'Vendor Advances',
              category: 'ASSET',
              balance: 0,
              isGroup: false,
            },
          });
        }
        glLines.push({ accountId: advAccount.id, debit: unusedAmount, credit: 0 });
      }

      // Credit: Cash/Bank Account (Full payment amount)
      glLines.push({ accountId: ledger.id, debit: 0, credit: totalPaidNum });

      await this.accountingEngine.postTransaction(
        {
          companyId,
          date: new Date(dto.date),
          reference: paymentNo,
          throwOnDuplicateReference: true,
          description: `Vendor Bill Payment ${paymentNo} - ${vendor.name}`,
          lines: glLines,
        },
        tx
      );

      return parsePaymentMetadata({
        ...payment,
        allocations: validAllocations,
      });
    };

    try {
      if (txClient) {
        return await execute(txClient);
      }
      return await this.prisma.$transaction(execute, { timeout: 25000 });
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new BadRequestException(
        error?.message || 'Failed to process purchase payment'
      );
    }
  }

  async update(id: string, dto: UpdatePurchasePaymentDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.reversePayment(id, tx);
      return this.create(dto, tx);
    }, { timeout: 30000 });
  }

  async remove(id: string) {
    return this.prisma.$transaction(tx => this.reversePayment(id, tx), { timeout: 30000 });
  }

  private async reversePayment(id: string, tx: Prisma.TransactionClient) {
    const payment = await this.findOne(id, tx);
    // Only revert financial records if the payment was actually posted (PAID)
    if (payment.status === 'PAID') {
      const allocations = payment.allocations || [];
      for (const alloc of allocations) {
        if (!alloc.purchaseId) continue;
        const pur = await tx.purchase.findFirst({
          where: { id: alloc.purchaseId },
        });
        if (pur) {
          const revertedPaid = Math.max(
            0,
            Number((Number(pur.amountPaid) - Number(alloc.amount)).toFixed(2))
          );
          const status = revertedPaid <= 0 ? 'SENT' : 'PARTIAL';
          await tx.purchase.update({
            where: { id: pur.id, amountPaid: pur.amountPaid },
            data: { amountPaid: revertedPaid, status },
          });
        }
      }

      const allocatedTotal = Number(payment.allocatedAmount || 0);
      if (allocatedTotal > 0 && payment.businessPartnerId) {
        await tx.businessPartner.update({
          where: { id: payment.businessPartnerId },
          data: {
            payableBalance: {
              increment: allocatedTotal,
            },
          },
        });
      }

      const netPaid = Number(payment.amount) - (payment.type === 'VENDOR_ADVANCE' ? Number(payment.tdsAmount || 0) : 0);
      if (payment.bankAccountId && netPaid > 0) {
        const bank = await tx.bankAccount.findFirst({
          where: { id: payment.bankAccountId },
        });
        if (bank) {
          await tx.bankAccount.update({
            where: { id: bank.id },
            data: {
              currentBalance: {
                increment: netPaid,
              },
            },
          });
        }

        if (!bank && tx.cashAccount) {
          const cash = await tx.cashAccount.findFirst({
            where: { id: payment.bankAccountId },
          });
          if (cash) {
            await tx.cashAccount.update({
              where: { id: cash.id },
              data: {
                currentBalance: {
                  increment: netPaid,
                },
              },
            });
          }
        }
      }

      // Reverse Journal Entries and restore GL account balances directly
      const originalEntries = await tx.journalEntry.findMany({
        where: { reference: payment.paymentNo, companyId: payment.companyId, deletedAt: null },
        include: { lines: true },
      });

      for (const entry of originalEntries) {
        const lines = entry.lines || [];
        for (const line of lines) {
          const debit = Number(line.debit || 0);
          const credit = Number(line.credit || 0);
          const netImpact = debit - credit;
          if (netImpact !== 0 && line.accountId) {
            await tx.account.update({
              where: { id: line.accountId },
              data: {
                balance: {
                  decrement: netImpact,
                },
              },
            });
          }
        }

        await tx.journalEntry.update({
          where: { id: entry.id },
          data: { deletedAt: new Date() },
        });

        if (tx.journalLine) {
          await tx.journalLine.updateMany({
            where: { journalEntryId: entry.id },
            data: { deletedAt: new Date() },
          });
        }
      }
    }

    // Soft delete payment and release its paymentNo so it can be re-recorded or edited
    return tx.transactionPayment.update({
      where: { id, deletedAt: null },
      data: {
        deletedAt: new Date(),
        paymentNo: `${payment.paymentNo}-DELETED-${Date.now()}`,
      },
    });
  }
}
