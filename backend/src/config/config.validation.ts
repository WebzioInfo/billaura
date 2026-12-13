import * as Joi from "joi";

export const appConfigValidationSchema = Joi.object({
  API_PREFIX: Joi.string().default("api"),
  DATABASE_URL: Joi.string().required(),
  ALLOWED_ORIGINS: Joi.string().optional().allow(""),
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default("7d"),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default("30d"),
  COOKIE_DOMAIN: Joi.string().optional().allow(""),
  NODE_ENV: Joi.string()
    .valid("development", "test", "production")
    .default("development"),
  STEP_UP_PEPPER: Joi.string().when("NODE_ENV", {
    is: "production",
    then: Joi.string().min(32).required().messages({
      "any.required": "STEP_UP_PEPPER is required when NODE_ENV=production.",
      "string.empty": "STEP_UP_PEPPER is required when NODE_ENV=production.",
    }),
    otherwise: Joi.string().optional().allow(""),
  }),
  STEP_UP_JWT_SECRET: Joi.string().when("NODE_ENV", {
    is: "production",
    then: Joi.string().min(32).required().messages({
      "any.required": "STEP_UP_JWT_SECRET is required when NODE_ENV=production.",
      "string.empty": "STEP_UP_JWT_SECRET is required when NODE_ENV=production.",
    }),
    otherwise: Joi.string().optional().allow(""),
  }),
  CONFIDENTIAL_ENFORCEMENT: Joi.string().valid("off", "report", "enforce").when("NODE_ENV", {
    is: "production",
    then: Joi.string().valid("enforce").default("enforce"),
    otherwise: Joi.string().valid("off", "report", "enforce").default("off"),
  }),
  PORT: Joi.number().port().default(4000),
  SMTP_HOST: Joi.string().optional().allow(""),
  SMTP_PORT: Joi.number().optional().allow(""),
  SMTP_USER: Joi.string().optional().allow(""),
  SMTP_PASSWORD: Joi.string().optional().allow(""),
  CLOUDINARY_NAME: Joi.string().optional().allow(""),
  CLOUDINARY_KEY: Joi.string().optional().allow(""),
  CLOUDINARY_SECRET: Joi.string().optional().allow(""),
});
