import { computeRoundOff } from '../common/utils/round-off.util';
import { tenantLocation } from '../common/utils/supply-state';
import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateReceiptDto, UpdateReceiptDto, ReceiptQueryDto } from './dto/receipt.dto';
import { CompanyContext } from '../common/context/company-context';
import { getPagination, toPaginatedResult } from '../common/pagination';
import type { Prisma } from '@prisma/client';
import { InvoicesService } from './invoices.service';
import { PurchasesService } from '../purchases/purchases.service';
import { PurchasePaymentsService } from '../purchases/purchase-payments.service';
import { ExpensesService } from '../expenses/expenses.service';
import { AccountingEngineService } from '../accounting/accounting-engine.service';
import { SequenceService } from '../shared/sequence/sequence.service';

@Injectable()
export class ReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoicesService: InvoicesService,
    private readonly purchasesService: PurchasesService,
    private readonly purchasePaymentsService: PurchasePaymentsService,
    private readonly expensesService: ExpensesService,
    private readonly accountingEngine: AccountingEngineService,
    private readonly sequenceService: SequenceService,
  ) {}

  async findAll(query: ReceiptQueryDto) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const { skip, take } = getPagination(query);

    const where: Prisma.ReceiptWhereInput = {
      companyId,
      ...(query.search
        ? {
            OR: [
              { receiptNo: { contains: query.search } },
              { businessPartner: { name: { contains: query.search } } },
              { payments: { some: { referenceNo: { contains: query.search } } } },
            ],
          }
        : {}),
      ...(query.customerId ? { businessPartnerId: query.customerId } : {}),
      ...(query.paymentMethod ? { payments: { some: { paymentMethod: query.paymentMethod } } } : {}),
      ...(query.status
        ? {
            status:
              query.status === 'PAID'
                ? { in: ['PAID', 'COMPLETED'] }
                : query.status,
          }
        : {}),
      ...(query.startDate && query.endDate
        ? {
            date: {
              gte: new Date(query.startDate),
              lte: new Date(query.endDate),
            },
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.receipt.findMany({
        where,
        skip,
        take,
        include: { businessPartner: true, payments: { include: { account: true } }, receivedBy: true },
        orderBy: { date: 'desc' },
      }),
      this.prisma.receipt.count({ where }),
    ]);

    return toPaginatedResult(data, total, query);
  }

  async findOne(id: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const receipt = await this.prisma.receipt.findFirst({
      where: { id, companyId },
      include: {
        businessPartner: true,
        receivedBy: true,
        payments: { include: { account: true } },
        allocations: { include: { invoice: true } },
        attachments: true,
        audits: { include: { user: true } },
        account: true,
      },
    });

    if (!receipt) {
      throw new NotFoundException(`Receipt with ID ${id} not found`);
    }

    const payment = receipt.payments?.[0];
    const createAudit = receipt.audits?.find((a) => a.action === 'CREATE');
    const details = (createAudit?.details as any) || {};

    return {
      ...receipt,
      paymentMethod: payment?.paymentMethod ?? 'CASH',
      referenceNo: payment?.referenceNo,
      chequeNo: payment?.chequeNo,
      transactionId: payment?.transactionId,
      clearanceDate: payment?.clearanceDate,
      notes: payment?.notes,
      cashier: details.cashier,
      isAdvance: details.isAdvance ?? (receipt.allocations?.length === 0),
      placeOfSupply: details.placeOfSupply ?? null,
      descriptionOfSupply: details.descriptionOfSupply ?? null,
      taxRate: details.taxRate ?? null,
      taxAmount: details.taxAmount ?? null,
      bankCharges: details.bankCharges ?? (receipt.payments?.[0]?.bankCharges ? Number(receipt.payments[0].bankCharges) : 0),
      tdsAmount: details.tdsAmount ?? 0,
    };
  }

  async getSummary() {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const activeWhere = { companyId, status: 'COMPLETED' };

    const [totalReceipts, totalAmountRes, paymentMethodsGroup, recent] = await Promise.all([
      this.prisma.receipt.count({ where: activeWhere }),
      this.prisma.receipt.aggregate({
        where: activeWhere,
        _sum: { amount: true },
      }),
      this.prisma.receiptPayment.groupBy({
        where: { receipt: activeWhere },
        by: ['paymentMethod'],
        _sum: { amount: true },
        _count: { id: true },
      }),
      this.prisma.receipt.findMany({
        where: { companyId },
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: { businessPartner: true },
      }),
    ]);

    return {
      totalReceipts,
      totalAmount: totalAmountRes._sum.amount || 0,
      paymentMethods: paymentMethodsGroup.map((g) => ({
        method: g.paymentMethod,
        amount: g._sum.amount || 0,
        count: g._count.id,
      })),
      recent,
    };
  }


  async create(dto: CreateReceiptDto, userId: string, txClient?: Prisma.TransactionClient) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const customer = await this.prisma.businessPartner.findFirst({
      where: { id: dto.businessPartnerId, companyId },
    });
    if (!customer) {
      throw new NotFoundException(`Customer with ID ${dto.businessPartnerId} not found`);
    }

    const isAdvance = dto.isAdvance || (dto as any).type === 'ADVANCE';
    if (!isAdvance && !dto.allocations?.length) {
      const unpaidInvoices = await this.prisma.invoice.findMany({
        where: {
          companyId, businessPartnerId: dto.businessPartnerId, deletedAt: null,
          NOT: { status: { in: ['PAID', 'DRAFT', 'CANCELLED'] } },
        },
        select: { grandTotal: true, amountPaid: true },
      });
      const outstanding = unpaidInvoices.reduce(
        (sum, inv) => sum + Number(inv.grandTotal) - Number(inv.amountPaid), 0,
      );
      if (Number(dto.amount) > outstanding + 0.01) {
        throw new BadRequestException('Receipt amount exceeds outstanding balance');
      }
    }

    if (dto.allocations && dto.allocations.length > 0) {
      if (isAdvance) throw new BadRequestException('Apply advances to invoices after posting');
      if (new Set(dto.allocations.map(a => a.invoiceId)).size !== dto.allocations.length) {
        throw new BadRequestException('An invoice may only appear once per receipt');
      }
      if (dto.allocations.some(a => !Number.isFinite(a.amount) || a.amount <= 0)) {
        throw new BadRequestException('Invoice allocations must be positive');
      }
      const totalAllocated = dto.allocations.reduce((sum, a) => sum + Number(a.amount), 0);
      const totalCustomerCredit = Number(dto.amount) + (dto.tdsAmount && Number(dto.tdsAmount) > 0 ? Number(dto.tdsAmount) : 0);
      if (Math.round(totalAllocated * 100) > Math.round(totalCustomerCredit * 100)) {
        throw new BadRequestException(
          `Total allocated amount (₹${totalAllocated.toFixed(2)}) cannot exceed total receipt amount with TDS (₹${totalCustomerCredit.toFixed(2)})`
        );
      }
    }

    const normalizedSplits = dto.splitPayments && dto.splitPayments.length > 0
      ? dto.splitPayments
      : [
          {
            paymentMethod: dto.paymentMethod,
            amount: dto.amount,
            accountId: dto.accountId,
            referenceNo: dto.referenceNo,
            chequeNo: dto.chequeNo,
            transactionId: dto.transactionId,
            clearanceDate: dto.clearanceDate,
            bankCharges: dto.bankCharges,
          }
        ];

    const sumSplits = normalizedSplits.reduce((sum, sp) => sum + Number(sp.amount), 0);
    if (Math.abs(sumSplits - Number(dto.amount)) > 0.01) {
      throw new BadRequestException('Sum of split payments must equal total receipt amount');
    }

    for (const split of normalizedSplits) {
      if (!split.accountId) {
        const isCash = split.paymentMethod === 'CASH';
        const ledgerName = isCash ? 'Cash' : 'Bank Accounts';
        let resolvedAccount = await this.prisma.account.findFirst({
          where: { companyId, name: ledgerName },
        });
        if (!resolvedAccount) {
          resolvedAccount = await this.prisma.account.create({
            data: { companyId, name: ledgerName, category: 'ASSET', subCategory: 'CURRENT_ASSET', balance: 0 },
          });
        }
        split.accountId = resolvedAccount.id;
      } else {
        let account = await this.prisma.account.findFirst({
          where: { id: split.accountId, companyId },
        });
        if (!account) {
          const bankAccount = await this.prisma.bankAccount.findFirst({
            where: { id: split.accountId, companyId },
          });
          if (bankAccount) {
            if (bankAccount.accountId) {
              account = await this.prisma.account.findFirst({
                where: { id: bankAccount.accountId, companyId },
              });
            }
            if (!account) {
              const ledgerName = bankAccount.bankName || bankAccount.name || 'Bank Accounts';
              let resolved = await this.prisma.account.findFirst({
                where: { companyId, name: ledgerName },
              });
              if (!resolved) {
                resolved = await this.prisma.account.create({
                  data: {
                    companyId,
                    name: ledgerName,
                    category: 'ASSET',
                    subCategory: 'CURRENT_ASSET',
                    balance: 0,
                  },
                });
              }
              await this.prisma.bankAccount.update({
                where: { id: bankAccount.id },
                data: { accountId: resolved.id },
              });
              account = resolved;
            }
            split.accountId = account.id;
          }
        }
        if (!account) {
          const cashAccount = await this.prisma.cashAccount.findFirst({
            where: { id: split.accountId, companyId },
          });
          if (cashAccount) {
            if (cashAccount.accountId) {
              account = await this.prisma.account.findFirst({
                where: { id: cashAccount.accountId, companyId },
              });
            }
            if (!account) {
              const ledgerName = cashAccount.name || 'Cash';
              let resolved = await this.prisma.account.findFirst({
                where: { companyId, name: ledgerName },
              });
              if (!resolved) {
                resolved = await this.prisma.account.create({
                  data: {
                    companyId,
                    name: ledgerName,
                    category: 'ASSET',
                    subCategory: 'CURRENT_ASSET',
                    balance: 0,
                  },
                });
              }
              await this.prisma.cashAccount.update({
                where: { id: cashAccount.id },
                data: { accountId: resolved.id },
              });
              account = resolved;
            }
            split.accountId = account.id;
          }
        }
        if (!account) {
          throw new NotFoundException(`Account with ID ${split.accountId} not found`);
        }
      }
    }

    const execute = async (tx: Prisma.TransactionClient) => {
      const receiptNo = await this.sequenceService.receiptNumber(companyId, tx, dto.receiptNo?.trim());
      const isDraft = dto.status === 'DRAFT';

      // 2. Create Receipt record and Payments
      const receipt = await tx.receipt.create({
        data: {
          companyId,
          receiptNo,
          date: new Date(dto.date),
          businessPartnerId: dto.businessPartnerId,
          amount: dto.amount,
          currency: dto.currency || 'INR',
          exchangeRate: dto.exchangeRate || 1.0,
          receivedById: userId,
          accountId: normalizedSplits[0]?.accountId || dto.accountId || null,
          status: isDraft ? 'DRAFT' : 'COMPLETED',
          payments: {
            create: normalizedSplits.map(split => ({
              account: { connect: { id: split.accountId! } },
              paymentMethod: split.paymentMethod || 'CASH',
              amount: split.amount,
              referenceNo: split.referenceNo || null,
              chequeNo: split.chequeNo || null,
              transactionId: split.transactionId || null,
              clearanceDate: split.clearanceDate ? new Date(split.clearanceDate) : null,
              bankCharges: split.bankCharges || 0,
              notes: dto.notes || null,
            })),
          },
        },
      });

      // 2b. Persist Attachments if provided
      if (dto.attachments && Array.isArray(dto.attachments) && dto.attachments.length > 0) {
        await tx.receiptAttachment.createMany({
          data: dto.attachments.map((att: any) => ({
            receiptId: receipt.id,
            fileName: att.fileName || att.name || 'attachment',
            fileUrl: att.fileUrl || att.url || '',
            fileSize: Number(att.fileSize || att.size || 0),
            mimeType: att.mimeType || att.type || 'application/octet-stream',
          })),
        });
      }

      if (isDraft) {
        return receipt;
      }

      // 3. Invoice Allocation
      let remainingAmount = Number(dto.amount);
      let allocatedAmount = 0;

      if (dto.allocations && dto.allocations.length > 0) {
        // Manual allocation - batch fetch invoices to avoid N+1
        const allocInvoices = await tx.invoice.findMany({
          where: {
            id: { in: dto.allocations.map(a => a.invoiceId) }, companyId,
            businessPartnerId: dto.businessPartnerId, deletedAt: null,
            status: { notIn: ['PAID', 'DRAFT', 'CANCELLED'] },
          },
          select: { id: true, amountPaid: true, grandTotal: true, invoiceNo: true, status: true },
        });
        const allocInvoiceMap = new Map(allocInvoices.map((inv) => [inv.id, inv]));

        const allocationsToCreate: Array<{ receiptId: string; invoiceId: string; amount: number }> = [];
        const invoiceUpdates: Promise<any>[] = [];

        for (const alloc of dto.allocations) {
          const inv = allocInvoiceMap.get(alloc.invoiceId);
          if (!inv) throw new NotFoundException(`Invoice with ID ${alloc.invoiceId} not found`);

          const unpaid = Number(inv.grandTotal) - Number(inv.amountPaid);
          if (Math.round(alloc.amount * 100) > Math.round(unpaid * 100)) {
            throw new BadRequestException(`Payment amount ₹${Number(alloc.amount).toFixed(2)} exceeds remaining balance of ₹${unpaid.toFixed(2)} on Invoice ${inv.invoiceNo}.`);
          }

          const newPaid = Number(inv.amountPaid) + alloc.amount;
          const status = newPaid >= Number(inv.grandTotal) - 0.005 ? 'PAID' : 'PARTIAL';

          invoiceUpdates.push(
            tx.invoice.update({
              where: { id: inv.id, amountPaid: inv.amountPaid, status: inv.status, deletedAt: null },
              data: { amountPaid: newPaid, status: status as any },
            }),
          );
          allocationsToCreate.push({
            receiptId: receipt.id,
            invoiceId: inv.id,
            amount: alloc.amount,
          });
          allocatedAmount += alloc.amount;
        }

        if (invoiceUpdates.length > 0) {
          await Promise.all(invoiceUpdates);
        }
        if (allocationsToCreate.length > 0) {
          if (typeof tx.receiptAllocation.createMany === 'function') {
            await tx.receiptAllocation.createMany({ data: allocationsToCreate });
          } else {
            await Promise.all(allocationsToCreate.map((data) => tx.receiptAllocation.create({ data })));
          }
        }
      } else if (!isAdvance) {
        // FIFO Auto allocation
        const invoices = await tx.invoice.findMany({
          where: {
            companyId,
            businessPartnerId: dto.businessPartnerId, deletedAt: null,
            NOT: { status: { in: ['PAID', 'DRAFT', 'CANCELLED'] } },
          },
          orderBy: { date: 'asc' },
        });

        const allocationsToCreate: Array<{ receiptId: string; invoiceId: string; amount: number }> = [];
        const invoiceUpdates: Promise<any>[] = [];

        for (const inv of invoices) {
          if (remainingAmount <= 0) break;

          const unpaid = Number(inv.grandTotal) - Number(inv.amountPaid);
          const allocate = Math.min(remainingAmount, unpaid);

          if (allocate > 0) {
            const newPaid = Number(inv.amountPaid) + allocate;
            const status = newPaid >= Number(inv.grandTotal) - 0.005 ? 'PAID' : 'PARTIAL';

            invoiceUpdates.push(
              tx.invoice.update({
                where: { id: inv.id, amountPaid: inv.amountPaid, status: inv.status, deletedAt: null },
                data: { amountPaid: newPaid, status: status as any },
              }),
            );
            allocationsToCreate.push({
              receiptId: receipt.id,
              invoiceId: inv.id,
              amount: allocate,
            });

            remainingAmount -= allocate;
            allocatedAmount += allocate;
          }
        }

        if (invoiceUpdates.length > 0) {
          await Promise.all(invoiceUpdates);
        }
        if (allocationsToCreate.length > 0) {
          if (typeof tx.receiptAllocation.createMany === 'function') {
            await tx.receiptAllocation.createMany({ data: allocationsToCreate });
          } else {
            await Promise.all(allocationsToCreate.map((data) => tx.receiptAllocation.create({ data })));
          }
        }
      }

      const tdsAmount = dto.tdsAmount && Number(dto.tdsAmount) > 0 ? Number(dto.tdsAmount) : 0;
      const bankCharges = dto.bankCharges && Number(dto.bankCharges) > 0 ? Number(dto.bankCharges) : 0;
      const totalCustomerCredit = Number(dto.amount) + tdsAmount;
      const unappliedAmount = isAdvance
        ? totalCustomerCredit
        : Math.max(0, totalCustomerCredit - allocatedAmount);

      // 4. Update Customer Receivable balance
      await tx.businessPartner.update({
        where: { id: dto.businessPartnerId },
        data: {
          receivableBalance: {
            decrement: totalCustomerCredit,
          },
        },
      });

      // postTransaction below synchronizes linked bank and cash balances.
      // Write Customer Statement
      await tx.customerStatement.create({
        data: {
          companyId,
          businessPartnerId: dto.businessPartnerId,
          date: new Date(dto.date),
          type: isAdvance ? 'ADVANCE' : 'PAYMENT',
          reference: receiptNo,
          debit: 0,
          credit: totalCustomerCredit,
          balance: Number(customer.receivableBalance) - totalCustomerCredit,
        },
      });

      // 7. Write Double Entry Journal Post
      let arAccount = await tx.account.findFirst({
        where: { companyId, name: 'Accounts Receivable' },
      });
      if (!arAccount) {
        arAccount = await tx.account.create({
          data: { companyId, name: 'Accounts Receivable', category: 'ASSET', balance: 0 },
        });
      }

      let advanceAccount = await tx.account.findFirst({
        where: {
          companyId,
          OR: [
            { name: 'Customer Advances' },
            { name: 'Unearned Revenue' },
            { name: 'Advance from Customers' },
          ],
        },
      });
      if (!advanceAccount) {
        advanceAccount = await tx.account.create({
          data: {
            companyId,
            name: 'Customer Advances',
            category: 'LIABILITY',
            subCategory: 'CURRENT_LIABILITY',
            balance: 0,
          },
        });
      }

      const journalLines: Array<{ accountId: string; debit: number; credit: number }> = [];

      // Debits to Bank / Cash accounts (Net deposited into bank/cash)
      normalizedSplits.forEach((split) => {
        const splitBankCharges = Number(split.bankCharges || 0);
        const netDeposit = Number(split.amount) - splitBankCharges;
        if (netDeposit > 0) {
          journalLines.push({
            accountId: split.accountId!,
            debit: netDeposit,
            credit: 0,
          });
        }
      });

      // TDS Receivable debit if applicable
      if (tdsAmount > 0) {
        let tdsAccount = await tx.account.findFirst({
          where: { companyId, name: 'TDS Receivable' },
        });
        if (!tdsAccount) {
          tdsAccount = await tx.account.create({
            data: { companyId, name: 'TDS Receivable', category: 'ASSET', subCategory: 'CURRENT_ASSET', balance: 0 },
          });
        }
        journalLines.push({
          accountId: tdsAccount.id,
          debit: tdsAmount,
          credit: 0,
        });
      }

      // Bank charges expense debit if recorded
      if (bankCharges > 0) {
        let bankChargesAccount = await tx.account.findFirst({
          where: { companyId, name: 'Bank Charges' },
        });
        if (!bankChargesAccount) {
          bankChargesAccount = await tx.account.create({
            data: { companyId, name: 'Bank Charges', category: 'EXPENSE', balance: 0 },
          });
        }
        journalLines.push({
          accountId: bankChargesAccount.id,
          debit: bankCharges,
          credit: 0,
        });
      }

      // Credits:
      // 1. Credit Accounts Receivable for amount allocated to invoices
      const arCredit = isAdvance ? 0 : Math.min(totalCustomerCredit, allocatedAmount);
      if (arCredit > 0) {
        journalLines.push({
          accountId: arAccount.id,
          debit: 0,
          credit: arCredit,
        });
      }

      // 2. Credit Customer Advances liability for unapplied balance or full advance
      if (unappliedAmount > 0) {
        journalLines.push({
          accountId: advanceAccount.id,
          debit: 0,
          credit: unappliedAmount,
        });
      }

      await this.accountingEngine.postTransaction({
        companyId,
        date: new Date(dto.date),
        reference: receiptNo,
        throwOnDuplicateReference: true,
        description: isAdvance
          ? `Customer advance received ${receiptNo}`
          : `Receipt payment received ${receiptNo}`,
        lines: journalLines,
      }, tx);

      const placeOfSupply = dto.placeOfSupply || (isAdvance
        ? customer.placeOfSupply || customer.state || await tenantLocation(tx, companyId)
        : undefined);
      // Create Audit Log
      await tx.receiptAudit.create({
        data: {
          receiptId: receipt.id,
          userId,
          action: 'CREATE',
          details: JSON.parse(
            JSON.stringify({
              isAdvance,
              cashier: dto.cashier,
              placeOfSupply,
              descriptionOfSupply: dto.descriptionOfSupply,
              taxRate: dto.taxRate,
              taxAmount: dto.taxAmount,
              bankCharges,
              tdsAmount,
              accountId: dto.accountId,
              allocations: dto.allocations,
              excessAmount: unappliedAmount,
            })
          ),
        },
      });

      return receipt;
    };

    if (txClient) {
      return execute(txClient);
    }
    return this.prisma.$transaction(execute, { timeout: 30000 });
  }

  async update(id: string, dto: UpdateReceiptDto, userId: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const receipt = await this.findOne(id);

    if (dto.cashier !== undefined && dto.cashier !== receipt.cashier) {
      throw new BadRequestException('The original cashier cannot be changed');
    }
    const voiding = dto.status === 'VOID' && receipt.status === 'COMPLETED';
    if (dto.status !== undefined && dto.status !== receipt.status && !voiding) {
      throw new BadRequestException('This receipt status change requires a new posting');
    }
    if (dto.amount !== undefined || dto.accountId !== undefined || dto.bankCharges !== undefined ||
        dto.paymentMethod !== undefined || dto.date !== undefined || dto.splitPayments !== undefined) {
      throw new BadRequestException('Void and re-enter the receipt to change posting details');
    }
    const hasReference = [dto.referenceNo, dto.chequeNo, dto.transactionId, dto.clearanceDate]
      .some(value => value !== undefined);
    if (hasReference && receipt.payments.length !== 1) {
      throw new BadRequestException('A split receipt has separate payment references');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.receipt.update({
        where: { id, updatedAt: receipt.updatedAt, deletedAt: null },
        data: { status: dto.status ?? receipt.status, updatedAt: new Date() },
      });
      if (voiding) await this.undoPosting(receipt, tx);
      if (hasReference || dto.notes !== undefined) {
        await tx.receiptPayment.updateMany({
          where: { receiptId: id },
          data: {
            referenceNo: dto.referenceNo, chequeNo: dto.chequeNo, transactionId: dto.transactionId,
            clearanceDate: dto.clearanceDate === undefined ? undefined : dto.clearanceDate ? new Date(dto.clearanceDate) : null,
            notes: dto.notes,
          },
        });
      }

      await tx.receiptAudit.create({
        data: {
          receiptId: id,
          userId,
          action: 'UPDATE',
          details: JSON.parse(JSON.stringify({ dto })),
        },
      });

      return updated;
    }, { timeout: 30000 });
  }

  private async undoPosting(receipt: Awaited<ReturnType<ReceiptsService['findOne']>>, tx: Prisma.TransactionClient) {
    if (receipt.status !== 'COMPLETED') return;
    const { companyId, id } = receipt;
    // 1. Revert Allocations on Invoices
    for (const alloc of receipt.allocations) {
      const inv = await tx.invoice.findFirst({
        where: { id: alloc.invoiceId, companyId },
      });

      if (inv) {
        const revertedPaid = Number(inv.amountPaid) - Number(alloc.amount);
        const status = revertedPaid <= 0 ? 'SENT' : 'PARTIAL'; // Set back to SENT or partial

        await tx.invoice.update({
          where: { id: inv.id, amountPaid: inv.amountPaid },
          data: {
            amountPaid: Math.max(0, revertedPaid),
            status,
          },
        });
      }
    }

    // Restore the full credit, including any withholding.
    await tx.businessPartner.update({
      where: { id: receipt.businessPartnerId },
      data: {
        receivableBalance: {
          increment: Number(receipt.amount) + Number(receipt.tdsAmount),
        },
      },
    });

    // 3. Delete customer statement for this receipt
    await tx.customerStatement.deleteMany({
      where: { companyId, reference: receipt.receiptNo },
    });

    // 4. Unwind General Ledger Journal entries cleanly using AccountingEngineService
    // (This automatically unwinds account balances, linked bank/cash balances, and deletes bank/cash transactions)
    const originalEntries = await tx.journalEntry.findMany({
      where: {
        companyId, deletedAt: null,
        reference: { in: [receipt.receiptNo, ...receipt.allocations.map(a => 'ALLOC-' + a.id)] },
      },
    });

    for (const entry of originalEntries) {
      await this.accountingEngine.unwindTransaction(entry.id, receipt.companyId, tx);
    }

    await tx.receiptAllocation.deleteMany({ where: { receiptId: id } });
  }

  async remove(id: string, _userId: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const receipt = await this.findOne(id);
    if (receipt.deletedAt) {
      throw new BadRequestException('Receipt already deleted');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.receipt.update({
        where: { id, updatedAt: receipt.updatedAt, deletedAt: null },
        data: { updatedAt: new Date() },
      });
      await this.undoPosting(receipt, tx);
      await tx.receiptPayment.deleteMany({ where: { receiptId: id } });
      await tx.receiptAttachment.deleteMany({ where: { receiptId: id } });
      await tx.receiptAudit.deleteMany({ where: { receiptId: id } });
      await tx.receipt.delete({ where: { id } });

      return { success: true };
    }, { timeout: 30000 });
  }

  async createUnifiedSales(dto: any, userId: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    return this.prisma.$transaction(async (tx) => {
      // 1. Create Invoice
      const invoiceDto: any = {
        autoRoundOff: true,
        customerId: dto.businessPartnerId,
        businessPartnerId: dto.businessPartnerId,
        date: dto.date,
        invoiceType: 'TAX_INVOICE',
        placeOfSupply: dto.placeOfSupply || null,
        notes: dto.notes || null,
        items: dto.items.map((item: any) => ({
          productId: item.productId,
          qty: item.qty,
          rate: item.rate,
          taxPercent: item.taxPercent
        }))
      };
      
      const invoice = await this.invoicesService.create(invoiceDto, tx);

      // 2. If paid, create receipt allocation
      if (dto.paymentMethod !== 'CREDIT') {
        const receiptDto = {
          date: dto.date,
          businessPartnerId: dto.businessPartnerId,
          amount: Number(invoice.grandTotal),
          splitPayments: [
            {
              paymentMethod: dto.paymentMethod,
              amount: Number(invoice.grandTotal),
              accountId: dto.accountId,
              referenceNo: dto.referenceNo,
              chequeNo: dto.chequeNo,
              transactionId: dto.transactionId,
              clearanceDate: dto.clearanceDate,
              bankCharges: dto.bankCharges
            }
          ],
          cashier: dto.cashier,
          notes: dto.notes,
          allocations: [
            {
              invoiceId: invoice.id,
              amount: Number(invoice.grandTotal)
            }
          ]
        };

        await this.create(receiptDto, userId, tx);
      }

      return invoice;
    }, { timeout: 40000 });
  }

  async createUnifiedPurchase(dto: any, _userId: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    return this.prisma.$transaction(async (tx) => {
      // 1. Create Purchase Bill
      const purchaseDto = {
        autoRoundOff: true,
        vendorId: dto.businessPartnerId,
        date: dto.date,
        reference: dto.referenceNo || null,
        placeOfSupply: dto.placeOfSupply || null,
        items: dto.items.map((item: any) => ({
          productId: item.productId,
          qty: item.qty,
          rate: item.rate,
          taxPercent: item.taxPercent
        }))
      };

      const purchase = await this.purchasesService.create(purchaseDto, tx);

      // 2. If paid, create purchase payment
      if (dto.paymentMethod !== 'CREDIT') {
        // Map payment method enum
        let method = 'BANK_TRANSFER';
        if (dto.paymentMethod === 'CASH') method = 'CASH';
        else if (dto.paymentMethod === 'UPI') method = 'UPI';
        else if (dto.paymentMethod === 'CHEQUE') method = 'CHEQUE';
        else if (dto.paymentMethod === 'CREDIT_CARD') method = 'CREDIT_CARD';

        const paymentDto = {
          vendorId: dto.businessPartnerId,
          purchaseId: purchase.id,
          bankAccountId: dto.accountId,
          date: dto.date,
          amount: Number(purchase.grandTotal),
          method: method as any,
          reference: dto.referenceNo || null
        };

        await this.purchasePaymentsService.create(paymentDto, tx);
      }

      return purchase;
    }, { timeout: 40000 });
  }

  async createUnifiedExpense(dto: any, userId: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    return this.prisma.$transaction(async (tx) => {
      // 1. Resolve default branch
      const defaultBranch = await tx.branch.findFirst({
        where: { companyId, isDefault: true }
      });
      const branchId = defaultBranch?.id || null;

      // 2. Create Expense claim (Net Amount becomes the base amount, tax is 0)
      const expenseDto = {
        categoryId: dto.categoryId,
        subCategory: undefined,
        date: dto.date,
        amount: Number(dto.amount),
        taxAmount: 0,
        paymentMethod: dto.paymentMethod || 'BANK_TRANSFER',
        paidFromType: (dto.paymentMethod === 'CASH' ? 'CASH' : 'BANK') as any,
        paidFromId: dto.accountId,
        bankAccountId: dto.paymentMethod !== 'CASH' ? dto.accountId : undefined,
        cashAccountId: dto.paymentMethod === 'CASH' ? dto.accountId : undefined,
        employeeId: undefined,
        vendorId: dto.businessPartnerId || null,
        billNumber: dto.referenceNo || null,
        description: dto.notes || null,
        notes: dto.notes || null,
        branchId
      };

      const expense = await this.expensesService.create(expenseDto, tx);

      // 3. Approve Expense immediately to post ledger entries
      await this.expensesService.updateApproval(expense.id, { approvalStatus: 'APPROVED' }, userId, tx);

      return expense;
    }, { timeout: 40000 });
  }

  async getNextNumber(type?: string): Promise<string> {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    let docType: string;
    let prefix: string;
    if (type === 'SALES') {
      docType = 'INVOICE';
      prefix = 'INV';
    } else if (type === 'PURCHASE') {
      docType = 'PURCHASE';
      prefix = 'PUR';
    } else if (type === 'EXPENSE') {
      docType = 'EXPENSE';
      prefix = 'EXP';
    } else if (type?.toUpperCase() === 'ADVANCE' || type === 'customer_advance') {
      docType = 'ADVANCE';
      prefix = 'ADV';
    } else {
      return this.sequenceService.receiptNumber(companyId);
    }

    // Generate receipt number preview without actually consuming it
    const config = await this.sequenceService.getConfig(companyId, docType);
    if (config) {
      const nextNumber = config.currentNumber + 1;
      return `${config.prefix || prefix + '-'}${String(nextNumber).padStart(config.padding || 5, '0')}`;
    }

    const lastReceipt = await this.prisma.receipt.findFirst({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      select: { receiptNo: true },
    });
    if (lastReceipt?.receiptNo) {
      const match = lastReceipt.receiptNo.match(/^(.*?)(\d+)$/);
      if (match) {
        const p = match[1];
        const num = parseInt(match[2], 10) + 1;
        return `${p}${num.toString().padStart(match[2].length, '0')}`;
      }
    }

    return `${prefix}-1001`;
  }

  async preview(dto: any) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const previewLines: { ledgerName: string; debit: number; credit: number }[] = [];
    const paymentMethod = dto.paymentMethod || 'CREDIT';
    
    let targetAccountName = 'Cash/Bank Account';
    if (dto.accountId) {
      const acc = await this.prisma.account.findFirst({
        where: { id: dto.accountId, companyId }
      });
      if (acc) targetAccountName = acc.name;
    }

    if (dto.type === 'SALES') {
      let subTotal = 0;
      let taxTotal = 0;
      if (dto.items && Array.isArray(dto.items)) {
        for (const item of dto.items) {
          const rate = Number(item.rate || 0);
          const qty = Number(item.qty || 0);
          const lineTotal = rate * qty;
          const taxRate = Number(item.taxPercent ?? 18);
          const taxAmount = (lineTotal * taxRate) / 100;
          subTotal += Number(lineTotal.toFixed(2));
          taxTotal += Number(taxAmount.toFixed(2));
        }
      }
      const { finalTotal: grandTotal, roundOff } = computeRoundOff(subTotal + taxTotal);
      if (roundOff) {
        const debit = dto.type === 'SALES' ? -roundOff : roundOff;
        previewLines.push({ ledgerName: 'Round Off', debit: Math.max(0, debit), credit: Math.max(0, -debit) });
      }

      const debitAccount = paymentMethod === 'CREDIT' ? 'Accounts Receivable' : targetAccountName;
      previewLines.push({ ledgerName: debitAccount, debit: grandTotal, credit: 0 });
      previewLines.push({ ledgerName: 'Sales Revenue', debit: 0, credit: subTotal });

      if (taxTotal > 0) {
        previewLines.push({ ledgerName: 'Output GST', debit: 0, credit: taxTotal });
      }
    } else if (dto.type === 'PURCHASE') {
      let subTotal = 0;
      let taxTotal = 0;
      if (dto.items && Array.isArray(dto.items)) {
        for (const item of dto.items) {
          const rate = Number(item.rate || 0);
          const qty = Number(item.qty || 0);
          const lineTotal = rate * qty;
          const taxRate = Number(item.taxPercent ?? 18);
          const taxAmount = (lineTotal * taxRate) / 100;
          subTotal += Number(lineTotal.toFixed(2));
          taxTotal += Number(taxAmount.toFixed(2));
        }
      }
      const { finalTotal: grandTotal, roundOff } = computeRoundOff(subTotal + taxTotal);
      if (roundOff) {
        const debit = dto.type === 'SALES' ? -roundOff : roundOff;
        previewLines.push({ ledgerName: 'Round Off', debit: Math.max(0, debit), credit: Math.max(0, -debit) });
      }

      let purchaseAccountName = 'Purchases';
      if (dto.accountId) {
        const acc = await this.prisma.account.findFirst({
          where: { id: dto.accountId, companyId }
        });
        if (acc) purchaseAccountName = acc.name;
      }
      previewLines.push({ ledgerName: purchaseAccountName, debit: subTotal, credit: 0 });

      if (taxTotal > 0) {
        previewLines.push({ ledgerName: 'Input GST', debit: taxTotal, credit: 0 });
      }

      const creditAccount = paymentMethod === 'CREDIT' ? 'Accounts Payable' : targetAccountName;
      previewLines.push({ ledgerName: creditAccount, debit: 0, credit: grandTotal });
    } else if (dto.type === 'EXPENSE') {
      const amount = Number(dto.amount || 0);
      const taxAmount = Number(dto.taxAmount || 0);
      const totalAmount = amount + taxAmount;

      let expenseAccountName = 'Expense Ledger';
      if (dto.categoryId) {
        const cat = await this.prisma.expenseCategory.findFirst({
          where: { id: dto.categoryId, companyId }
        });
        if (cat) {
          if (cat.accountId) {
            const acc = await this.prisma.account.findFirst({ where: { id: cat.accountId, companyId } });
            if (acc) expenseAccountName = acc.name;
          } else {
            expenseAccountName = cat.name;
          }
        }
      }

      previewLines.push({ ledgerName: expenseAccountName, debit: totalAmount, credit: 0 });

      const creditAccount = paymentMethod === 'CREDIT' ? 'Accounts Payable' : targetAccountName;
      previewLines.push({ ledgerName: creditAccount, debit: 0, credit: totalAmount });
    }

    return {
      success: true,
      data: {
        lines: previewLines
      }
    };
  }

  async findAllUnified(query: any) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const type = query.type; // 'SALES' | 'PURCHASE' | 'EXPENSE'
    const search = query.search || '';
    const status = query.status;
    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;
    const minAmount = query.minAmount ? Number(query.minAmount) : undefined;
    const maxAmount = query.maxAmount ? Number(query.maxAmount) : undefined;

    const unified: any[] = [];

    // 1. Fetch Sales Receipts (Receipt table)
    if (!type || type === 'SALES') {
      const sales = await this.prisma.receipt.findMany({
        where: {
          companyId,
          deletedAt: null,
          ...(status ? { status: status === 'PAID' ? { in: ['PAID', 'COMPLETED'] } : status } : {}),
          ...(startDate || endDate ? {
            date: {
              ...(startDate ? { gte: startDate } : {}),
              ...(endDate ? { lte: endDate } : {}),
            }
          } : {}),
          ...(minAmount || maxAmount ? {
            amount: {
              ...(minAmount ? { gte: minAmount } : {}),
              ...(maxAmount ? { lte: maxAmount } : {}),
            }
          } : {}),
        },
        include: {
          businessPartner: true,
          account: true,
          payments: { include: { account: true } },
          allocations: { include: { invoice: true } },
        }
      });

      sales.forEach((s: any) => {
        const invNos = s.allocations?.map((a: any) => a.invoice?.invoiceNo).filter(Boolean).join(', ');
        const mode = s.payments?.[0]?.paymentMethod || 'CASH';
        unified.push({
          id: `SALES-${s.id}`,
          rawId: s.id,
          type: 'SALES',
          receiptNo: s.receiptNo,
          date: s.date,
          customerName: s.businessPartner?.name || 'N/A',
          partyName: s.businessPartner?.name || 'N/A',
          businessPartnerName: s.businessPartner?.name || 'N/A',
          invoiceNo: invNos || '—',
          allocatedInvoiceNos: invNos || '—',
          paymentMethod: mode,
          paymentLedgerName: s.account?.name || s.payments?.[0]?.account?.name || 'Cash/Bank',
          expenseLedgerName: '—',
          amount: Number(s.amount),
          unusedAmount: 0,
          status: s.status,
          notes: s.notes || s.description || '—',
          createdBy: 'System'
        });
      });
    }

    // 2. Fetch Purchase Payments (TransactionPayment table)
    if (!type || type === 'PURCHASE') {
      const purchases = await this.prisma.transactionPayment.findMany({
        where: {
          companyId,
          deletedAt: null,
          ...(startDate || endDate ? {
            date: {
              ...(startDate ? { gte: startDate } : {}),
              ...(endDate ? { lte: endDate } : {}),
            }
          } : {}),
          ...(minAmount || maxAmount ? {
            amount: {
              ...(minAmount ? { gte: minAmount } : {}),
              ...(maxAmount ? { lte: maxAmount } : {}),
            }
          } : {}),
        },
        include: {
          businessPartner: true,
          bankAccount: true,
        }
      });

      purchases.forEach((p: any) => {
        unified.push({
          id: `PURCHASE-${p.id}`,
          rawId: p.id,
          type: 'PURCHASE',
          receiptNo: p.paymentNo,
          date: p.date,
          partyName: p.businessPartner?.name || 'N/A',
          paymentLedgerName: p.bankAccount?.name || 'N/A',
          expenseLedgerName: '—',
          amount: Number(p.amount),
          status: p.deletedAt ? 'VOID' : 'COMPLETED',
          notes: p.notes || p.reference || '—',
          createdBy: 'System'
        });
      });
    }

    // 3. Fetch Expenses (Expense table)
    if (!type || type === 'EXPENSE') {
      const expenses = await this.prisma.expense.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: 'APPROVED',
          ...(startDate || endDate ? {
            date: {
              ...(startDate ? { gte: startDate } : {}),
              ...(endDate ? { lte: endDate } : {}),
            }
          } : {}),
          ...(minAmount || maxAmount ? {
            amount: {
              ...(minAmount ? { gte: minAmount } : {}),
              ...(maxAmount ? { lte: maxAmount } : {}),
            }
          } : {}),
        },
        include: {
          category: true,
          bankAccount: true,
          cashAccount: true,
          vendor: true,
          employee: true,
        }
      });

      expenses.forEach((e: any) => {
        const paymentLedgerName = e.bankAccount?.name || e.cashAccount?.name || 'N/A';
        const partyName = e.vendor?.name || e.employee?.name || '—';
        unified.push({
          id: `EXPENSE-${e.id}`,
          rawId: e.id,
          type: 'EXPENSE',
          receiptNo: e.expenseNo,
          date: e.date,
          partyName,
          paymentLedgerName,
          expenseLedgerName: e.category?.name || 'N/A',
          amount: Number(e.amount),
          status: 'COMPLETED',
          notes: e.notes || e.description || '—',
          createdBy: 'System'
        });
      });
    }

    // Apply global text search in-memory
    let filtered = unified;
    if (search) {
      const q = search.toLowerCase();
      filtered = unified.filter((u: any) =>
        u.receiptNo.toLowerCase().includes(q) ||
        u.partyName.toLowerCase().includes(q) ||
        u.paymentLedgerName.toLowerCase().includes(q) ||
        u.expenseLedgerName.toLowerCase().includes(q) ||
        u.notes.toLowerCase().includes(q)
      );
    }

    // Sort by date desc
    filtered.sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const total = filtered.length;
    const page = Number(query.page || 1);
    const limit = Number(query.limit || 20);
    const startIndex = (page - 1) * limit;
    const items = filtered.slice(startIndex, startIndex + limit);

    return {
      success: true,
      data: {
        items,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      }
    };
  }

  async allocate(
    receiptId: string,
    dto: { invoiceId: string; amount: number; notes?: string },
    userId?: string
  ) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const receipt = await this.prisma.receipt.findFirst({
      where: { id: receiptId, companyId, deletedAt: null, status: 'COMPLETED' },
      include: { allocations: true },
    });
    if (!receipt) {
      throw new NotFoundException(`Receipt with ID "${receiptId}" not found or void`);
    }

    const invoice = await this.prisma.invoice.findFirst({
      where: { id: dto.invoiceId, companyId, deletedAt: null, NOT: { status: { in: ['CANCELLED', 'DRAFT'] } } },
    });
    if (!invoice) {
      throw new NotFoundException(`Target invoice with ID "${dto.invoiceId}" not found or ineligible`);
    }

    if (receipt.businessPartnerId !== invoice.businessPartnerId) {
      throw new BadRequestException('Receipt customer does not match invoice customer');
    }

    const allocateAmount = Number(Number(dto.amount).toFixed(2));
    if (isNaN(allocateAmount) || allocateAmount <= 0) {
      throw new BadRequestException('Allocation amount must be greater than zero');
    }

    // Check currently allocated amount across active allocations
    const currentAllocated = receipt.allocations.reduce((sum, a) => sum + Number(a.amount), 0);
    const availableOnReceipt = Number((Number(receipt.amount) - currentAllocated).toFixed(2));
    if (allocateAmount > availableOnReceipt) {
      throw new BadRequestException(
        `Allocation amount ₹${allocateAmount.toFixed(2)} exceeds available unallocated receipt balance of ₹${availableOnReceipt.toFixed(2)}`
      );
    }

    // Check remaining unpaid balance on invoice
    const unpaidOnInvoice = Number((Number(invoice.grandTotal) - Number(invoice.amountPaid)).toFixed(2));
    if (allocateAmount > unpaidOnInvoice) {
      throw new BadRequestException(
        `Allocation amount ₹${allocateAmount.toFixed(2)} exceeds unpaid balance of ₹${unpaidOnInvoice.toFixed(2)} on Invoice ${invoice.invoiceNo}`
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // Only one allocation can spend the same snapshot of available receipt credit.
      await tx.receipt.update({
        where: { id: receipt.id, updatedAt: receipt.updatedAt, deletedAt: null },
        data: { updatedAt: new Date() },
      });
      const newAmountPaid = Number((Number(invoice.amountPaid) + allocateAmount).toFixed(2));
      const newStatus = newAmountPaid >= Number(invoice.grandTotal) - 0.005 ? 'PAID' : 'PARTIAL';

      await tx.invoice.update({
        where: { id: invoice.id, amountPaid: invoice.amountPaid, status: invoice.status, deletedAt: null },
        data: {
          amountPaid: newAmountPaid,
          status: newStatus as any,
        },
      });

      const allocation = await tx.receiptAllocation.create({
        data: {
          receiptId: receipt.id,
          invoiceId: invoice.id,
          amount: allocateAmount,
        },
      });

      // Reclassification from Customer Advances (Liability) to Accounts Receivable (Asset)
      let arAccount = await tx.account.findFirst({
        where: { companyId, name: 'Accounts Receivable' },
      });
      if (!arAccount) {
        arAccount = await tx.account.create({
          data: { companyId, name: 'Accounts Receivable', category: 'ASSET', balance: 0 },
        });
      }

      let advanceAccount = await tx.account.findFirst({
        where: {
          companyId,
          OR: [
            { name: 'Customer Advances' },
            { name: 'Unearned Revenue' },
            { name: 'Advance from Customers' },
          ],
        },
      });
      if (!advanceAccount) {
        advanceAccount = await tx.account.create({
          data: {
            companyId,
            name: 'Customer Advances',
            category: 'LIABILITY',
            subCategory: 'CURRENT_LIABILITY',
            balance: 0,
          },
        });
      }

      await this.accountingEngine.postTransaction({
        companyId,
        date: new Date(),
        reference: `ALLOC-${allocation.id}`,
        description: `Apply advance ${receipt.receiptNo} to Invoice ${invoice.invoiceNo}`,
        lines: [
          { accountId: advanceAccount.id, debit: allocateAmount, credit: 0 },
          { accountId: arAccount.id, debit: 0, credit: allocateAmount },
        ],
      }, tx);

      await tx.receiptAudit.create({
        data: {
          receiptId: receipt.id,
          userId: userId || 'system',
          action: 'ALLOCATE',
          details: {
            invoiceId: invoice.id,
            invoiceNo: invoice.invoiceNo,
            amount: allocateAmount,
            notes: dto.notes,
          },
        },
      });

      return {
        success: true,
        message: `Allocated ₹${allocateAmount.toFixed(2)} from Receipt ${receipt.receiptNo} to Invoice ${invoice.invoiceNo}`,
        data: {
          allocationId: allocation.id,
          receiptNo: receipt.receiptNo,
          invoiceNo: invoice.invoiceNo,
          amountAllocated: allocateAmount,
          invoiceAmountPaid: newAmountPaid,
          invoiceStatus: newStatus,
          invoiceBalanceDue: Math.max(0, Number((Number(invoice.grandTotal) - newAmountPaid).toFixed(2))),
        },
      };
    });
  }

  async removeAllocation(
    allocationId: string,
    options?: { deleteReceipt?: boolean },
    userId?: string
  ) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) {
      throw new ConflictException('Company context is required');
    }

    const allocation = await this.prisma.receiptAllocation.findUnique({
      where: { id: allocationId },
      include: {
        receipt: {
          include: {
            allocations: true,
            payments: true,
            businessPartner: true,
          },
        },
        invoice: true,
      },
    });

    if (!allocation || allocation.invoice.companyId !== companyId) {
      throw new NotFoundException(`Receipt allocation with ID "${allocationId}" not found`);
    }

    // Option B: User chose to delete the entire receipt as an erroneous entry
    if (options?.deleteReceipt) {
      const otherAllocations = (allocation.receipt.allocations || []).filter(
        (a) => a.id !== allocation.id
      );

      if (otherAllocations.length > 0) {
        throw new BadRequestException(
          `Cannot delete entire receipt: it has ${otherAllocations.length} other allocation(s) linked to other invoices. Remove those allocations first or choose "Remove allocation only".`
        );
      }

      await this.remove(allocation.receiptId, userId || 'system');
      return {
        success: true,
        message: 'Payment record removed and balances updated.',
        data: {
          allocationId,
          receiptId: allocation.receiptId,
          invoiceId: allocation.invoiceId,
          receiptDeleted: true,
        },
      };
    }

    // Option A: Remove allocation only, preserving the receipt on customer account
    return this.prisma.$transaction(
      async (tx) => {
        // 1. Delete this allocation
        await tx.receiptAllocation.delete({
          where: { id: allocation.id },
        });

        // 2. Recalculate invoice amountPaid and status
        const remainingAllocs = await tx.receiptAllocation.findMany({
          where: { invoiceId: allocation.invoiceId },
        });

        const newAmountPaid = remainingAllocs.reduce((sum, a) => sum + Number(a.amount), 0);
        const grandTotal = Number(allocation.invoice.grandTotal);
        const newStatus =
          newAmountPaid <= 0
            ? 'SENT'
            : newAmountPaid >= grandTotal - 0.005
            ? 'PAID'
            : 'PARTIAL';

        await tx.invoice.update({
          where: { id: allocation.invoiceId },
          data: {
            amountPaid: newAmountPaid,
            status: newStatus as any,
          },
        });

        // Reverse reclassification journal entry if present
        const allocJournal = (tx.journalEntry as any)?.findFirst
            ? await tx.journalEntry.findFirst({
                where: { companyId, reference: `ALLOC-${allocation.id}` },
              })
            : null;
        if (allocJournal) {
          await this.accountingEngine.reverseTransaction(
            allocJournal.id,
            companyId,
            tx,
            `Reversal of advance allocation ${allocation.id}`
          );
        }

        // 3. Log receipt audit
        await tx.receiptAudit.create({
          data: {
            receiptId: allocation.receiptId,
            userId: userId || 'system',
            action: 'UNALLOCATE',
            details: {
              allocationId: allocation.id,
              invoiceId: allocation.invoiceId,
              invoiceNo: allocation.invoice.invoiceNo,
              amount: Number(allocation.amount),
              reason: 'Allocation removed from invoice',
            },
          },
        });

        return {
          success: true,
          message: 'Payment allocation removed. The receipt remains available for other invoices.',
          data: {
            allocationId: allocation.id,
            receiptId: allocation.receiptId,
            receiptNo: allocation.receipt.receiptNo,
            invoiceId: allocation.invoiceId,
            invoiceNo: allocation.invoice.invoiceNo,
            amountRemoved: Number(allocation.amount),
            newAmountPaid,
            newStatus,
            balanceDue: Math.max(0, grandTotal - newAmountPaid),
            receiptDeleted: false,
          },
        };
      },
      { timeout: 30000 }
    );
  }
}
