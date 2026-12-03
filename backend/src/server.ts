import { createApp } from "./app.js";
import { createInitialAdminIfMissing } from "./auth/initialAdmin.js";
import { env } from "./config/env.js";
import { createRepository } from "./repositories/createRepository.js";

async function startServer() {
  const repository = createRepository();
  try {
    await repository.initialize?.();
    if (env.ADMIN_INITIAL_LOGIN && env.ADMIN_INITIAL_PASSWORD) {
      try {
        const created = await createInitialAdminIfMissing(repository, {
          login: env.ADMIN_INITIAL_LOGIN,
          email: env.ADMIN_INITIAL_EMAIL ?? "admin@nexvg.local",
          password: env.ADMIN_INITIAL_PASSWORD,
        });
        console.info(
          created
            ? `Administrador inicial criado para ${env.ADMIN_INITIAL_LOGIN}.`
            : "Bootstrap inicial ignorado: já existe um administrador.",
        );
      } finally {
        delete process.env.ADMIN_INITIAL_PASSWORD;
        env.ADMIN_INITIAL_PASSWORD = undefined;
      }
    }
  } catch (error) {
    try {
      await repository.close?.();
    } catch (closeError) {
      throw new AggregateError(
        [error, closeError],
        "A inicialização do armazenamento e o encerramento das conexões falharam.",
      );
    }
    throw error;
  }

  const server = createApp(repository).listen(env.PORT, env.HOST, () => {
    console.info(`NEXVG API disponível em http://localhost:${env.PORT}`);
  });

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      server.close(async (error) => {
        try {
          await repository.close?.();
        } catch (closeError) {
          console.error("Erro ao encerrar as conexões do banco:", closeError);
          process.exitCode = 1;
        }
        if (error) {
          console.error("Erro ao encerrar o servidor:", error);
          process.exitCode = 1;
        }
      });
    });
  }
}

void startServer().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Não foi possível iniciar a API.",
  );
  process.exitCode = 1;
});
