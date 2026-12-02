import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { env, dataFilePath } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { JsonIdentityRepository } from "./repositories/JsonIdentityRepository.js";
import { AdminCompanyService } from "./services/AdminCompanyService.js";
import { AuthService } from "./services/AuthService.js";
import { createAdminAuthRouter, createClientAuthRouter } from "./routes/authRoutes.js";
import { createAdminCompanyRouter } from "./routes/adminCompanyRoutes.js";
import { createClientPortalRouter } from "./routes/clientPortalRoutes.js";
import { AppError } from "./domain/errors.js";
import type { IdentityRepository } from "./repositories/IdentityRepository.js";

export function createApp(
  repository: IdentityRepository = new JsonIdentityRepository(dataFilePath),
) {
  const app = express();
  const authService = new AuthService(repository);
  const companyService = new AdminCompanyService(repository);

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "32kb" }));
  app.use(cookieParser());

  app.get("/api/v1/health", (_request, response) => {
    response.json({ status: "ok", environment: env.NODE_ENV });
  });
  app.use("/api/v1/admin/auth", createAdminAuthRouter(authService));
  app.use("/api/v1/client/auth", createClientAuthRouter(authService));
  app.use(
    "/api/v1/admin/companies",
    createAdminCompanyRouter(authService, companyService),
  );
  app.use("/api/v1/client", createClientPortalRouter(authService));
  app.use((_request, _response, next) => {
    next(new AppError(404, "NOT_FOUND", "Rota não encontrada."));
  });
  app.use(errorHandler);

  return app;
}
