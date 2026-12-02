import { readFile } from "node:fs/promises";
import { dataFilePath } from "../config/env.js";
import { dataStoreSchema } from "../domain/models.js";
import { createRepository } from "../repositories/createRepository.js";
import { PostgresRepository } from "../repositories/PostgresRepository.js";

async function migrateJsonToPostgres() {
  const repository = createRepository();
  if (!(repository instanceof PostgresRepository)) {
    throw new Error(
      "Configure DATABASE_URL e DATABASE_PROVISIONER_URL antes de migrar o JSON.",
    );
  }

  try {
    const raw = await readFile(dataFilePath, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("O arquivo JSON atual não contém JSON válido.");
    }

    const result = dataStoreSchema.safeParse(parsed);
    if (!result.success) {
      throw new Error(
        "O arquivo JSON atual não corresponde ao formato esperado pelo backend.",
      );
    }

    await repository.initialize();
    await repository.importDataStore(result.data);
    console.info(
      `Migração concluída: ${result.data.companies.length} empresas, ` +
        `${result.data.users.length} usuários e dados operacionais preservados.`,
    );
    console.info(`O arquivo original foi mantido em ${dataFilePath}.`);
  } finally {
    await repository.close();
  }
}

void migrateJsonToPostgres().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Falha ao migrar o armazenamento JSON.",
  );
  process.exitCode = 1;
});
