import { createApp } from "./app.js";
import { env } from "./config/env.js";

const server = createApp().listen(env.PORT, env.HOST, () => {
  console.info(`NEXVG API disponível em http://localhost:${env.PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close((error) => {
      if (error) {
        console.error("Erro ao encerrar o servidor:", error);
        process.exitCode = 1;
      }
    });
  });
}
