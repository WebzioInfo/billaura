import { PrismaClient } from '@prisma/client';
import { assertDisposableTestDbUrl, assertSyntheticDatabase } from './db-guard';
import { SYNTHETIC_COMPANIES } from './seed-synthetic';

const BATCH_SIZE = 5000;

async function batchInsert<T>(
  items: T[],
  insertFn: (chunk: T[]) => Promise<unknown>,
  label: string,
): Promise<void> {
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const chunk = items.slice(i, i + BATCH_SIZE);
    await insertFn(chunk);
  }
  console.log(`[LARGE-SEED] Inserted ${items.length} ${label}`);
}

export async function seedLargeSyntheticDataset(): Promise<void> {
  const { url, host, database } = assertDisposableTestDbUrl();
  const prisma = new PrismaClient({ datasources: { db: { url } } });

  try {
    await assertSyntheticDatabase(prisma, { allowEmptyDb: false });

    const customersPerCompany = 10_000; // 20k total
    const productsPerCompany = 10_000; // 20k total
    const invoicesPerCompany = 25_000; // 50k total (4 lines each = 200k lines)
    const ledgerRowsPerCompany = 50_000; // 100k total

    for (const comp of SYNTHETIC_COMPANIES) {
      const customers = Array.from({ length: customersPerCompany }, (_, idx) => ({
        id: `${comp.id.slice(0, 24)}c${String(idx).padStart(11, '0')}`,
        companyId: comp.id,
        name: `Synth Customer ${comp.prefix}-${idx + 1}`,
        type: 'CUSTOMER' as const,
        email: `cust.${comp.prefix.toLowerCase()}.${idx + 1}@synth.test`,
        phone: `90000${String(idx).padStart(5, '0')}`,
        state: comp.state,
        stateCode: comp.stateCode,
      }));
      await batchInsert(
        customers,
        (chunk) => prisma.businessPartner.createMany({ data: chunk, skipDuplicates: true }),
        `customers (${comp.prefix})`,
      );

      const products = Array.from({ length: productsPerCompany }, (_, idx) => ({
        id: `${comp.id.slice(0, 24)}p${String(idx).padStart(11, '0')}`,
        companyId: comp.id,
        name: `Synth Product ${comp.prefix}-${idx + 1}`,
        sku: `SKU-${comp.prefix}-${String(idx + 1).padStart(6, '0')}`,
        unitPrice: 100 + (idx % 500),
        taxRate: idx % 2 === 0 ? 18 : 12,
        isTaxable: true,
        isService: false,
      }));
      await batchInsert(
        products,
        (chunk) => prisma.product.createMany({ data: chunk, skipDuplicates: true }),
        `products (${comp.prefix})`,
      );

      const baseDate = new Date('2026-01-01T00:00:00Z').getTime();
      const invoices = Array.from({ length: invoicesPerCompany }, (_, idx) => {
        const custIdx = idx % customersPerCompany;
        const date = new Date(baseDate + (idx % 365) * 86_400_000);
        return {
          id: `${comp.id.slice(0, 24)}i${String(idx).padStart(11, '0')}`,
          companyId: comp.id,
          businessPartnerId: customers[custIdx].id,
          invoiceNo: `SYN-${comp.prefix}-${String(idx + 1).padStart(6, '0')}`,
          date,
          subTotal: 1000,
          totalTaxAmount: 180,
          cgstAmount: 90,
          sgstAmount: 90,
          igstAmount: 0,
          grandTotal: 1180,
          status: 'SENT' as const,
          taxClassification: 'GST_TAXABLE' as const,
        };
      });
      await batchInsert(
        invoices,
        (chunk) => prisma.invoice.createMany({ data: chunk, skipDuplicates: true }),
        `invoices (${comp.prefix})`,
      );

      const lines = invoices.flatMap((inv, invIdx) =>
        [0, 1, 2, 3].map((lineOffset) => ({
          id: `${comp.id.slice(0, 20)}l${String(invIdx * 4 + lineOffset).padStart(15, '0')}`,
          invoiceId: inv.id,
          productId: products[(invIdx + lineOffset) % productsPerCompany].id,
          description: `Line ${lineOffset + 1}`,
          qty: 1,
          rate: 250,
          taxPercent: 18,
          taxAmount: 45,
          total: 295,
        })),
      );
      await batchInsert(
        lines,
        (chunk) => prisma.invoiceItem.createMany({ data: chunk, skipDuplicates: true }),
        `invoice lines (${comp.prefix})`,
      );

      const journals = Array.from({ length: ledgerRowsPerCompany / 2 }, (_, idx) => ({
        id: `${comp.id.slice(0, 24)}j${String(idx).padStart(11, '0')}`,
        companyId: comp.id,
        date: new Date(baseDate + (idx % 365) * 86_400_000),
        reference: `JV-SYN-${comp.prefix}-${idx + 1}`,
        description: `Synthetic ledger entry ${idx + 1}`,
        status: 'POSTED' as const,
      }));
      await batchInsert(
        journals,
        (chunk) => prisma.journalEntry.createMany({ data: chunk, skipDuplicates: true }),
        `journal entries (${comp.prefix})`,
      );
    }

    console.log(`[LARGE-SEED] Completed large synthetic dataset on ${host}/${database}.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  seedLargeSyntheticDataset().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
