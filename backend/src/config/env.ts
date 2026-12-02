import "dotenv/config";
import path from "node:path";
import { z } from "zod";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  JWT_SECRET: z.string().min(32, "JWT_SECRET deve conter pelo menos 32 caracteres."),
  DATA_FILE: z.string().default("data/dev-store.json"),
  COOKIE_SECURE: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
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
