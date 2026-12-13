import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { appConfigValidationSchema } from "./config.validation";

const envFilePath = process.env.NODE_ENV === "production"
  ? [".env.production.local", ".env.production", ".env.local", ".env", "apps/backend/.env.production.local", "apps/backend/.env.production", "apps/backend/.env.local", "apps/backend/.env", "../../.env"]
  : [".env.local", ".env", "apps/backend/.env.local", "apps/backend/.env", "../../.env"];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath,
      validationSchema: appConfigValidationSchema,
      validationOptions: {
        allowUnknown: true,
        abortEarly: false,
      },
      load: [
        () => ({
          API_PREFIX: process.env.API_PREFIX ?? "api",
          DATABASE_URL: process.env.DATABASE_URL,
          ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
          JWT_SECRET: process.env.JWT_SECRET,
          JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
          JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN ?? "7d",
          JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN ?? "30d",
          COOKIE_DOMAIN: process.env.COOKIE_DOMAIN,
          NODE_ENV: process.env.NODE_ENV ?? "development",
          STEP_UP_PEPPER: process.env.STEP_UP_PEPPER,
          STEP_UP_JWT_SECRET: process.env.STEP_UP_JWT_SECRET,
          CONFIDENTIAL_ENFORCEMENT: process.env.CONFIDENTIAL_ENFORCEMENT,
          PORT: Number(process.env.PORT ?? 4000),
          SMTP_HOST: process.env.SMTP_HOST,
          SMTP_PORT: Number(process.env.SMTP_PORT),
          SMTP_USER: process.env.SMTP_USER,
          SMTP_PASSWORD: process.env.SMTP_PASSWORD,
          CLOUDINARY_NAME: process.env.CLOUDINARY_NAME,
          CLOUDINARY_KEY: process.env.CLOUDINARY_KEY,
          CLOUDINARY_SECRET: process.env.CLOUDINARY_SECRET,
        }),
      ],
    }),
  ],
})
export class AppConfigModule {}
