import { scopeInternal } from './internal-scope';
import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { rootCertificates } from "node:tls";
import { SUPABASE_CA } from "./supabase-ca";
import { CompanyContext } from "../common/context/company-context";
import { auditExtension } from "./audit.extension";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool;
  private extendedClient: any;

  constructor(config: ConfigService) {
    const databaseUrl = config.getOrThrow<string>("DATABASE_URL");
    const maxPool = Number(config.get<string>("DB_POOL_MAX") || 3);
    const idleTimeoutMillis = Number(config.get<string>("DB_IDLE_TIMEOUT_MS") || 30_000);
    const connectionTimeoutMillis = Number(config.get<string>("DB_CONNECT_TIMEOUT_MS") || 10_000);
    const isProduction = config.get<string>("NODE_ENV") === "production";
    const hostname = new URL(databaseUrl).hostname.toLowerCase();
    const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
    const isSupabase = hostname.endsWith(".pooler.supabase.com") || /^db\.[a-z0-9-]+\.supabase\.co$/.test(hostname);
    const sslCa = config.get<string>("DB_SSL_CA")?.trim().replace(/\\n/g, "\n") ||
      (isSupabase ? [...rootCertificates, SUPABASE_CA] : undefined);
    let poolConnectionString = databaseUrl;
    if (!isLocal) {
      try {
        const u = new URL(databaseUrl);
        // pg parses these after Pool options and can replace the trusted CA.
        for (const key of ["ssl", "sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]) {
          u.searchParams.delete(key);
        }
        poolConnectionString = u.toString();
      } catch {
        // fallback to original string if URL parsing fails
      }
    }
    const pool = new Pool({
      connectionString: poolConnectionString,
      max: Number.isFinite(maxPool) && maxPool > 0 ? maxPool : 3,
      min: 0,
      idleTimeoutMillis: Number.isFinite(idleTimeoutMillis) && idleTimeoutMillis > 0 ? idleTimeoutMillis : 30_000,
      connectionTimeoutMillis: Number.isFinite(connectionTimeoutMillis) && connectionTimeoutMillis > 0 ? connectionTimeoutMillis : 10_000,
      ssl: isLocal
        ? undefined
        : isProduction || sslCa
          ? { rejectUnauthorized: true, ...(sslCa ? { ca: sslCa } : {}) }
          : { rejectUnauthorized: false },
    });
    const adapter = new PrismaPg(pool);
    super({
      adapter,
      // Profile fields (including base64 images) are opt-in, even on nested reads and UPDATE RETURNING.
      omit: { user: { avatarUrl: true, platformAdminEmails: true, promotionalEmails: true, supportUpdateEmails: true } },
      log:
        config.get<string>("NODE_ENV") === "development"
          ? ["query", "error", "warn"]
          : ["error", "warn"],
    });
    this.pool = pool;

    try {
      const parsed = new URL(databaseUrl);
      const port = parsed.port || "5432";
      this.logger.log(`Database target configured: host=${parsed.hostname} port=${port}`);
      if (parsed.hostname.includes("db.prisma.io")) {
        this.logger.warn("DATABASE_URL points to legacy db.prisma.io host.");
      }
      if (port === "6543" && !parsed.searchParams.has("pgbouncer")) {
        this.logger.warn("Transaction pooler (:6543) URL is missing ?pgbouncer=true.");
      }
    } catch {
      this.logger.warn("Could not parse DATABASE_URL host/port for startup log.");
    }

    const globalModels = [
      'User',
      'SystemSetting',
      'SubscriptionPlan',
      'Company',
      'PaymentAllocation',
      'PurchasePaymentAllocation',
      'JournalLine',
      'InvoiceItem',
      'PurchaseItem',
      'RolePermission',
      'LoginHistory',
      'QuotationItem',
      'SalesOrderItem',
      'DeliveryNoteItem',
      'DeliveryChallanItem',
      'PurchaseOrderItem',
      'GoodsReceiptItem',
      'RecurringInvoiceItem',
      'SalesReturnItem',
      'PurchaseReturnItem',
      'ExpenseHistory',
      'ExpenseComment',
      'ExpenseAttachment',
      'BOMItem',
      'ReceiptAllocation',
      'ReceiptAttachment',
      'ReceiptAudit',
      'ReceiptPayment',
      'FeatureLimit',
      'AttendanceAuditLog',
      'AttendanceCorrection',
      'PayrollAuditLog',
      'BankStatementLine',
      'EmployeeSalaryComponent',
    ];

    this.extendedClient = this.$extends({
      query: {
        $allModels: {
          async $allOperations({ model, operation, args, query }: any) {
            const companyId = CompanyContext.getCompanyId();

            if (companyId && !globalModels.includes(model)) {
              // Scope write operations
              if (operation === 'create') {
                args.data = args.data || {};
                args.data.companyId = companyId;
              } else if (operation === 'createMany') {
                if (args.data) {
                  if (Array.isArray(args.data)) {
                    args.data = args.data.map((item: any) => ({
                      ...item,
                      companyId,
                    }));
                  } else {
                    args.data.companyId = companyId;
                  }
                }
              }

              // Scope read/update/delete operations
              if (
                [
                  'findUnique',
                  'findFirst',
                  'findMany',
                  'count',
                  'aggregate',
                  'groupBy',
                  'update',
                  'updateMany',
                  'delete',
                  'deleteMany',
                ].includes(operation)
              ) {
                args.where = args.where || {};
                args.where.companyId = companyId;
              }
            }
            scopeInternal(model, operation, args);
            return query(args);
          },
        },
      },
    }).$extends(auditExtension);

    return new Proxy(this, {
      get(target, prop, receiver) {
        if (prop in target.extendedClient) {
          const val = target.extendedClient[prop];
          if (typeof val === 'function') {
            return val.bind(target.extendedClient);
          }
          return val;
        }
        const val = Reflect.get(target, prop, receiver);
        if (typeof val === 'function') {
          return val.bind(target);
        }
        return val;
      },
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
    await this.pool.end();
  }
}
