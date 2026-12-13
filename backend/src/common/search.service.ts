import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(companyId: string, query: string) {
    if (!companyId || typeof query !== 'string' || query.trim().length < 2) return [];

    const q = query.trim();

    // Search summaries have no record-level verification step.
    const visible = { companyId, deletedAt: null, confidentialityLevel: "NONE" as const };
    const [customers, vendors, invoices, products, accounts] =
      await Promise.all([
        this.prisma.businessPartner.findMany({
          where: {
            ...visible,
            bpType: "CUSTOMER",
            name: { contains: q, mode: "insensitive" },
          },
          select: { id: true, name: true },
          take: 5,
        }),
        this.prisma.businessPartner.findMany({
          where: {
            ...visible,
            bpType: "VENDOR",
            name: { contains: q, mode: "insensitive" },
          },
          select: { id: true, name: true },
          take: 5,
        }),
        this.prisma.invoice.findMany({
          where: { ...visible, invoiceNo: { contains: q, mode: "insensitive" } },
          select: { id: true, invoiceNo: true },
          take: 5,
        }),
        this.prisma.product.findMany({
          where: { ...visible, name: { contains: q, mode: "insensitive" } },
          select: { id: true, name: true },
          take: 5,
        }),
        this.prisma.account.findMany({
          where: { companyId, deletedAt: null, name: { contains: q, mode: "insensitive" } },
          select: { id: true, name: true },
          take: 5,
        }),
      ]);

    const results = [
      ...customers.map((c) => ({
        id: c.id,
        title: c.name,
        type: "Customer",
        url: `/customers/${c.id}`,
      })),
      ...vendors.map((v) => ({
        id: v.id,
        title: v.name,
        type: "Vendor",
        url: `/vendors/${v.id}`,
      })),
      ...invoices.map((i) => ({
        id: i.id,
        title: `Invoice #${i.invoiceNo}`,
        type: "Invoice",
        url: `/invoices/${i.id}`,
      })),
      ...products.map((p) => ({
        id: p.id,
        title: p.name,
        type: "Product",
        url: `/products/${p.id}`,
      })),
      ...accounts.map((a) => ({
        id: a.id,
        title: a.name,
        type: "Account",
        url: `/accounting/ledger/${a.id}`,
      })),
    ];

    return results;
  }
}
