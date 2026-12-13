import "reflect-metadata";
import express from "express";
import { ValidationPipe, ValidationError, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import compression from "compression";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { AppModule } from "./app.module";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { ResponseEnvelopeInterceptor } from "./common/interceptors/response-envelope.interceptor";
import { RequestContextInterceptor } from "./common/interceptors/request-context.interceptor";
import { NoCacheInterceptor } from "./common/interceptors/no-cache.interceptor";
import { AuditInterceptor } from "./common/interceptors/audit.interceptor";
import { AppLogger } from "./logging/app-logger.service";
import { PrismaService } from "./database/prisma.service";
import { analyzeDatabaseTarget } from "./common/utils/database-safety.util";

import { corsOptions } from "./config/cors.config";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const logger = app.get(AppLogger);
  const config = app.get(ConfigService);

  app.useLogger(logger);
  
  const dbSafety = analyzeDatabaseTarget(config.get<string>("DATABASE_URL"));
  logger.log(
    `[Database Safety] Environment: ${dbSafety.environment.toUpperCase()} | Host: ${dbSafety.host} | Production Locked: ${dbSafety.isProduction}`,
    "Bootstrap"
  );

  app.setGlobalPrefix(config.getOrThrow<string>("API_PREFIX"));
  
  const rawOrigins = config.get<string>("ALLOWED_ORIGINS") || "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000,https://billaura.webziotech.in,https://billaura.webziointernational.in,https://billaura-sage.vercel.app";
  const allowedOrigins = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors(corsOptions(allowedOrigins));

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));

  app.use(helmet());
  app.use(compression());
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.use(
    '/api/auth/login',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 30,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  app.use(
    '/api/auth/login',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      keyGenerator: (req: any) =>
        String(req.body?.email || req.body?.username || ipKeyGenerator(req.ip || 'unknown')).toLowerCase(),
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  app.use(
    '/api/security/verify',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 15,
      keyGenerator: (req: any) =>
        String(req.user?.userId || req.headers?.['x-company-id'] || ipKeyGenerator(req.ip || 'unknown')).toLowerCase(),
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  app.use(
    '/api/security/reset',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      keyGenerator: (req: any) =>
        String(req.user?.userId || ipKeyGenerator(req.ip || 'unknown')).toLowerCase(),
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 1000, // limit each IP to 1000 requests per windowMs
    })
  );
  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: (validationErrors: ValidationError[] = []) => {
        const errors: Record<string, string[]> = {};
        validationErrors.forEach((error) => {
          errors[error.property] = Object.values(error.constraints || {});
        });
        return new BadRequestException({
          message: 'Validation failed',
          errors,
        });
      },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter(logger));
  const prismaService = app.get(PrismaService);

  app.useGlobalInterceptors(
    new RequestContextInterceptor(),
    new ResponseEnvelopeInterceptor(),
    new NoCacheInterceptor(),
    new AuditInterceptor(prismaService)
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle("Bill Aura API")
    .setDescription("Enterprise migration API foundation")
    .setVersion("0.1.0")
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup("docs", app, document);

  const rawPort = Number(config.get<string>("PORT") || 4000);
  const port = rawPort === 5432 || !Number.isFinite(rawPort) ? 4000 : rawPort;
  if (rawPort === 5432) {
    logger.warn("PORT=5432 conflicts with PostgreSQL; falling back to HTTP port 4000", "Bootstrap");
  }
  await app.listen(port, "0.0.0.0");
  logger.log(`Backend foundation listening on port ${port} (IPv4)`, "Bootstrap");
  if (
    process.env.NODE_ENV === "production" &&
    (process.env.CONFIDENTIAL_ENFORCEMENT || "off").toLowerCase() === "off"
  ) {
    logger.warn(
      "SECURITY WARNING: CONFIDENTIAL_ENFORCEMENT is 'off' in production; route-policy RBAC enforcement is disabled.",
      "Bootstrap",
    );
  }
}

void bootstrap();
