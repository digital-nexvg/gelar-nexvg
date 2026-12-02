import "dotenv/config";
import path from "node:path";
import { z } from "zod";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  JWT_SECRET: z.string().min(32, "JWT_SECRET deve conter pelo menos 32 caracteres."),
  DATA_FILE: z.string().default("data/dev-store.json"),
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_PROVISIONER_URL: z.string().min(1).optional(),
  COOKIE_SECURE: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
}).superRefine((value, context) => {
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
});

const parsedEnvironment = environmentSchema.safeParse(process.env);
if (!parsedEnvironment.success) {
  throw new Error(
    `Configuração inválida: ${parsedEnvironment.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ")}`,
  );
}

export const env = parsedEnvironment.data;
export const dataFilePath = path.resolve(process.cwd(), env.DATA_FILE);
