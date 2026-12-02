import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { hashPassword } from "../auth/passwords.js";
import { createRepository } from "../repositories/createRepository.js";

const login = z.string().trim().min(3).max(80).parse(
  process.argv[2] ?? "admin",
);
const email = z.string().email().parse(
  process.argv[3] ?? "admin@nexvg.local",
);
const configuredPassword = process.env.ADMIN_INITIAL_PASSWORD;
delete process.env.ADMIN_INITIAL_PASSWORD;
const initialPassword =
  configuredPassword === undefined
    ? undefined
    : z
        .string()
        .min(1)
        .max(72)
        .refine((value) => Buffer.byteLength(value, "utf8") <= 72, {
          message: "A senha inicial não pode exceder 72 bytes.",
        })
        .parse(configuredPassword);

async function bootstrapAdmin() {
  const repository = createRepository();
  try {
    await repository.initialize?.();
    if ((await repository.countAdmins()) > 0) {
      throw new Error(
        "Já existe um administrador. O bootstrap inicial não pode ser executado novamente.",
      );
    }

    const password = initialPassword ?? randomBytes(24).toString("base64url");
    await repository.createAdmin({
      id: randomUUID(),
      login,
      email,
      passwordHash: await hashPassword(password),
      status: "active",
      createdAt: new Date().toISOString(),
    });

    console.info(`Administrador criado para ${login}.`);
    if (initialPassword === undefined) {
      console.info("Senha inicial (copie agora; ela não será salva em texto puro):");
      console.info(password);
    } else {
      console.info("Senha definida pelo ambiente e armazenada somente como hash.");
    }
  } finally {
    await repository.close?.();
  }
}

void bootstrapAdmin().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Falha ao criar administrador.",
  );
  process.exitCode = 1;
});
