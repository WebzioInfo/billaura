import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { StorageService } from "../storage/storage.service";
import { ConfigService } from "@nestjs/config";
import { SchedulerRegistry } from "@nestjs/schedule";

type SchemaRow = { kind: 'column' | 'table' | 'type'; name: string };

const REQUIRED_CONFIDENTIAL_COLUMNS = [
  ['business_partners', 'confidentialityLevel'],
  ['products', 'confidentialityLevel'],
  ['invoices', 'confidentialityLevel'],
  ['invoices', 'taxClassification'],
  ['purchases', 'confidentialityLevel'],
  ['purchases', 'taxClassification'],
  ['expenses', 'confidentialityLevel'],
  ['expenses', 'taxClassification'],
  ['journal_entries', 'confidentialityLevel'],
] as const;

const REQUIRED_CONFIDENTIAL_TABLES = [
  'security_policies',
  'user_verification_secrets',
  'verification_attempts',
  'security_audit_logs',
  'confidential_access_grants',
  'security_report_denials',
] as const;

const REQUIRED_CONFIDENTIAL_TYPES = ['ConfidentialityLevel', 'TaxClassification'] as const;

@Injectable()
export class HealthService implements OnModuleInit {
  private readonly logger = new Logger(HealthService.name);
  private schemaBehindMessageLogged = false;

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private config: ConfigService,
    private schedulerRegistry: SchedulerRegistry,
  ) {}

  async onModuleInit(): Promise<void> {
    // This is deliberately read-only. It turns a confusing Prisma 500 after a
    // mismatched deployment into an actionable readiness failure.
    // Test suites exercise this method directly with a mocked Prisma client;
    // do not initiate a real connection merely because a Nest test module starts.
    if (this.config.get<string>('NODE_ENV') === 'test') {
      return;
    }
    await this.checkConfidentialSchemaReadiness();
  }

  async checkConfidentialSchemaReadiness(): Promise<{ status: 'up' | 'down'; message: string; missing: string[] }> {
    try {
      const rows = await this.prisma.$queryRaw<SchemaRow[]>`
        SELECT 'column'::text AS kind, concat(table_name, '.', column_name) AS name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (table_name, column_name) IN (
            ('business_partners', 'confidentialityLevel'),
            ('products', 'confidentialityLevel'),
            ('invoices', 'confidentialityLevel'),
            ('invoices', 'taxClassification'),
            ('purchases', 'confidentialityLevel'),
            ('purchases', 'taxClassification'),
            ('expenses', 'confidentialityLevel'),
            ('expenses', 'taxClassification'),
            ('journal_entries', 'confidentialityLevel')
          )
        UNION ALL
        SELECT 'table'::text AS kind, table_name AS name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN (
            'security_policies',
            'user_verification_secrets',
            'verification_attempts',
            'security_audit_logs',
            'confidential_access_grants',
            'security_report_denials'
          )
        UNION ALL
        SELECT 'type'::text AS kind, typname AS name
        FROM pg_type
        JOIN pg_namespace ON pg_namespace.oid = pg_type.typnamespace
        WHERE pg_namespace.nspname = 'public'
          AND typname IN ('ConfidentialityLevel', 'TaxClassification')
      `;

      const found = new Set(rows.map((row) => `${row.kind}:${row.name}`));
      const missing = [
        ...REQUIRED_CONFIDENTIAL_COLUMNS
          .map(([table, column]) => `column:${table}.${column}`)
          .filter((item) => !found.has(item))
          .map((item) => item.slice('column:'.length)),
        ...REQUIRED_CONFIDENTIAL_TABLES
          .map((table) => `table:${table}`)
          .filter((item) => !found.has(item))
          .map((item) => item.slice('table:'.length)),
        ...REQUIRED_CONFIDENTIAL_TYPES
          .map((type) => `type:${type}`)
          .filter((item) => !found.has(item))
          .map((item) => item.slice('type:'.length)),
      ];

      if (missing.length > 0) {
        const message = `Database schema is behind the application: apply scripts/db-migration/09-apply-confidential-migrations.ps1. Missing: ${missing.join(', ')}`;
        if (!this.schemaBehindMessageLogged) {
          this.logger.error(message);
          this.schemaBehindMessageLogged = true;
        }
        return { status: 'down', message, missing };
      }

      return { status: 'up', message: 'Confidential-data schema is ready', missing: [] };
    } catch {
      const message = 'Database schema readiness check could not be completed';
      // Do not include driver error text: connection errors can contain a URL.
      this.logger.error(message);
      return { status: 'down', message, missing: [] };
    }
  }

  async checkDatabase() {
    const start = performance.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      const latency = Math.round(performance.now() - start);
      return {
        status: "up",
        message: "Database is reachable",
        latencyMs: latency,
      };
    } catch (e) {
      this.logger.error(`Database health check failed: ${(e as Error).message}`);
      return {
        status: "down",
        message: "Database unreachable or Prisma initialization failed",
        error: (e as Error).message,
        latencyMs: Math.round(performance.now() - start),
      };
    }
  }

  async checkSystem() {
    const memUsage = process.memoryUsage();
    
    // Check Storage
    let storageStatus: string;
    try {
      // Just check if the bucket/local dir is configured, no need to actually write a file every ping
      // The storageService itself does this on init, but we can verify fileExists on a dummy file
      await this.storage.fileExists('health-check-dummy.tmp');
      storageStatus = "up";
    } catch {
      // fileExists might throw if it can't reach S3 or if directory doesn't exist
      storageStatus = "down";
    }

    // Check Scheduler
    let schedulerStatus: string;
    try {
      const crons = this.schedulerRegistry.getCronJobs();
      schedulerStatus = crons.size > 0 ? "up" : "idle";
    } catch {
      // getCronJobs throws if no jobs are registered
      schedulerStatus = "idle";
    }

    return {
      status: "up",
      storage: storageStatus,
      scheduler: schedulerStatus,
      environment: this.config.get("NODE_ENV") || "development",
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memoryUsageMB: {
        rss: Math.round(memUsage.rss / 1024 / 1024),
        heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
        heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
      },
    };
  }

  async checkAll() {
    const db = await this.checkDatabase();
    const schema = await this.checkConfidentialSchemaReadiness();
    const sys = await this.checkSystem();

    const isHealthy = db.status === "up" && schema.status === "up" && sys.status === "up";

    return {
      isHealthy,
      database: db,
      schema,
      system: sys
    };
  }
}
