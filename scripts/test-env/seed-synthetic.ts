import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { assertDisposableTestDbUrl, assertSyntheticDatabase } from './db-guard';

const DEMO_PASSWORD = process.env.TEST_DEMO_PASSWORD ?? 'SynthDemo!2026';

export const SYNTHETIC_COMPANIES = [
  {
    id: '00000000-0000-4000-a000-000000000001',
    name: 'Alpha Synthetic Traders Pvt Ltd',
    gstin: '27AABCS0001A1Z5',
    state: 'Maharashtra',
    stateCode: '27',
    prefix: 'A',
  },
  {
    id: '00000000-0000-4000-b000-000000000002',
    name: 'Beta Synthetic Manufacturing Pvt Ltd',
    gstin: '29AABCS0002B1Z5',
    state: 'Karnataka',
    stateCode: '29',
    prefix: 'B',
  },
] as const;

async function main() {
  const { url, host, database } = assertDisposableTestDbUrl();
  const prisma = new PrismaClient({ datasources: { db: { url } } });

  try {
    await assertSyntheticDatabase(prisma, { allowEmptyDb: true });

    // Create synthetic marker table
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "_test_env_marker" (
        marker_key TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await prisma.$executeRawUnsafe(`
      INSERT INTO "_test_env_marker" (marker_key)
      VALUES ('SYNTHETIC_TEST_DB_V1')
      ON CONFLICT (marker_key) DO NOTHING
    `);

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

    // Ensure platform SUPER_ADMIN
    await prisma.user.upsert({
      where: { email: 'superadmin@synth.test' },
      update: { passwordHash, isActive: true, platformRole: 'SUPER_ADMIN' },
      create: {
        id: '00000000-0000-4000-9000-000000000001',
        email: 'superadmin@synth.test',
        name: 'Synthetic Super Admin',
        passwordHash,
        isActive: true,
        platformRole: 'SUPER_ADMIN',
      },
    });

    for (const comp of SYNTHETIC_COMPANIES) {
      await prisma.company.upsert({
        where: { id: comp.id },
        update: { name: comp.name, gstin: comp.gstin },
        create: {
          id: comp.id,
          name: comp.name,
          gstin: comp.gstin,
          state: comp.state,
          stateCode: comp.stateCode,
          country: 'India',
          currency: 'INR',
        },
      });

      const roles = [
        { key: 'admin', role: 'ADMIN', email: `admin.${comp.prefix.toLowerCase()}@synth.test`, name: `Admin ${comp.prefix}` },
        { key: 'accountant', role: 'ACCOUNTANT', email: `accountant.${comp.prefix.toLowerCase()}@synth.test`, name: `Accountant ${comp.prefix}` },
        { key: 'staff', role: 'STAFF', email: `staff.${comp.prefix.toLowerCase()}@synth.test`, name: `Staff ${comp.prefix}` },
        { key: 'sales', role: 'STAFF', email: `sales.${comp.prefix.toLowerCase()}@synth.test`, name: `SalesOnly ${comp.prefix}` },
        { key: 'purchases', role: 'STAFF', email: `purchases.${comp.prefix.toLowerCase()}@synth.test`, name: `PurchasesOnly ${comp.prefix}` },
        { key: 'reports', role: 'STAFF', email: `reports.${comp.prefix.toLowerCase()}@synth.test`, name: `ReportsViewer ${comp.prefix}` },
        { key: 'nogrants', role: 'STAFF', email: `nogrants.${comp.prefix.toLowerCase()}@synth.test`, name: `NoGrants ${comp.prefix}` },
      ];

      for (const r of roles) {
        const user = await prisma.user.upsert({
          where: { email: r.email },
          update: { passwordHash, isActive: true, companyId: comp.id },
          create: {
            email: r.email,
            name: r.name,
            passwordHash,
            isActive: true,
            companyId: comp.id,
          },
        });

        await prisma.companyUser.upsert({
          where: {
            companyId_userId: { companyId: comp.id, userId: user.id },
          },
          update: { role: r.role as any },
          create: {
            companyId: comp.id,
            userId: user.id,
            role: r.role as any,
          },
        });
      }
    }

    console.log(`[SEED] Synthetic test data seeded to ${host}/${database} (Companies A & B).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
