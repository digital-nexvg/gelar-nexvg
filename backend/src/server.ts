import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { createRepository } from "./repositories/createRepository.js";

async function startServer() {
  const repository = createRepository();
  try {
    await repository.initialize?.();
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
