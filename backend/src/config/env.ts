import "dotenv/config";
import path from "node:path";
import { z } from "zod";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().optional(),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  JWT_SECRET: z.string().min(32, "JWT_SECRET deve conter pelo menos 32 caracteres."),
  DATA_FILE: z.string().default("data/dev-store.json"),
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_PROVISIONER_URL: z.string().min(1).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  RESEND_FROM_EMAIL: z.string().trim().min(1).optional(),
  APP_BASE_URL: z.string().url().optional(),
  VAPID_PUBLIC_KEY: z.string().trim().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().trim().min(1).optional(),
  VAPID_SUBJECT: z.string().trim().min(1).optional(),
  ADMIN_INITIAL_LOGIN: z.string().trim().min(3).max(80).optional(),
  ADMIN_INITIAL_EMAIL: z.string().email().optional(),
  ADMIN_INITIAL_PASSWORD: z
    .string()
    .min(1)
    .max(72)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72, {
      message: "A senha inicial não pode exceder 72 bytes.",
    })
    .optional(),
  COOKIE_SECURE: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
}).superRefine((value, context) => {
  const hasVapidKeys = value.VAPID_PUBLIC_KEY !== undefined || value.VAPID_PRIVATE_KEY !== undefined;
  if (Boolean(value.VAPID_PUBLIC_KEY) !== Boolean(value.VAPID_PRIVATE_KEY)) {
    context.addIssue({
      code: "custom",
      path: ["VAPID_PRIVATE_KEY"],
      message: "VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY devem ser configuradas juntas.",
    });
  }
  if (hasVapidKeys && !value.VAPID_SUBJECT) {
    context.addIssue({
      code: "custom",
      path: ["VAPID_SUBJECT"],
      message: "VAPID_SUBJECT é obrigatório quando as chaves VAPID estão configuradas.",
    });
  }
  if (value.DATABASE_URL && !value.DATABASE_PROVISIONER_URL) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_PROVISIONER_URL"],
      message: "DATABASE_PROVISIONER_URL é obrigatório quando DATABASE_URL está configurado.",
    });
  }
  if (!value.DATABASE_URL && value.DATABASE_PROVISIONER_URL) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_URL"],
      message: "DATABASE_URL é obrigatório quando DATABASE_PROVISIONER_URL está configurado.",
    });
  }
  if (value.NODE_ENV === "production" && !value.DATABASE_URL) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_URL"],
      message: "O PostgreSQL deve ser configurado para executar em produção.",
    });
  }
  const hasInitialAdminConfig =
    value.ADMIN_INITIAL_LOGIN !== undefined ||
    value.ADMIN_INITIAL_EMAIL !== undefined ||
    value.ADMIN_INITIAL_PASSWORD !== undefined;
  if (
    hasInitialAdminConfig &&
    (!value.ADMIN_INITIAL_LOGIN || !value.ADMIN_INITIAL_PASSWORD)
  ) {
    context.addIssue({
      code: "custom",
      path: ["ADMIN_INITIAL_PASSWORD"],
      message:
        "ADMIN_INITIAL_LOGIN e ADMIN_INITIAL_PASSWORD devem ser configurados juntos.",
    });
  }
});

const parsedEnvironment = environmentSchema.safeParse(process.env);
if (!parsedEnvironment.success) {
  throw new Error(
    `Configuração inválida: ${parsedEnvironment.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ")}`,
  );
}

export const env = {
  ...parsedEnvironment.data,
  HOST:
    parsedEnvironment.data.HOST ??
    (parsedEnvironment.data.NODE_ENV === "production"
      ? "0.0.0.0"
      : "127.0.0.1"),
  PORT:
    parsedEnvironment.data.PORT ??
    (parsedEnvironment.data.NODE_ENV === "production" ? 8080 : 3001),
};
export const dataFilePath = path.resolve(process.cwd(), env.DATA_FILE);
