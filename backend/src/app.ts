import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import type { ApplicationRepository } from "./repositories/ApplicationRepository.js";
import { createRepository } from "./repositories/createRepository.js";
import { AdminCompanyService } from "./services/AdminCompanyService.js";
import { AuthService } from "./services/AuthService.js";
import { ResendPasswordResetEmailSender } from "./services/PasswordResetEmailSender.js";
import type { PasswordResetEmailSender } from "./services/PasswordResetEmailSender.js";
import { OperationalService } from "./services/OperationalService.js";
import { createAdminAuthRouter, createClientAuthRouter } from "./routes/authRoutes.js";
import { createAdminCompanyRouter } from "./routes/adminCompanyRoutes.js";
import { createClientPortalRouter } from "./routes/clientPortalRoutes.js";
import { AppError } from "./domain/errors.js";
import { TeamService } from "./services/TeamService.js";
import { TeamPushNotificationService } from "./services/TeamPushNotificationService.js";
import { createTeamPortalRouter } from "./routes/teamRoutes.js";

export function createApp(
  repository: ApplicationRepository = createRepository(),
  passwordResetEmailSender: PasswordResetEmailSender =
    new ResendPasswordResetEmailSender(
      env.RESEND_API_KEY,
      env.RESEND_FROM_EMAIL,
      env.APP_BASE_URL,
    ),
  configuredTeamPushNotifications?: TeamPushNotificationService,
) {
  const app = express();
  const authService = new AuthService(repository, passwordResetEmailSender);
  const companyService = new AdminCompanyService(repository);
  const teamPushNotifications = configuredTeamPushNotifications ?? new TeamPushNotificationService(repository, {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT,
  });
  const teamService = new TeamService(repository, teamPushNotifications);
  const operationalService = new OperationalService(
    repository,
    (companyId, order, employeeIds) =>
      teamService.notifyAssignedOrder(companyId, order, employeeIds),
  );

  app.disable("x-powered-by");
  app.use(helmet());
  const jsonParser = express.json({ limit: "32kb" });
  const companyJsonParser = express.json({ limit: "2mb" });
  app.use((request, response, next) => {
    if (request.method === "PUT" && (
      /^\/api\/v1\/team\/orders\/[^/]+\/attendance$/.test(request.path) ||
      /^\/api\/v1\/client\/team\/orders\/[^/]+\/attendance$/.test(request.path)
    )) {
      return next();
    }
    if (
      (request.method === "POST" && request.path === "/api/v1/admin/companies") ||
      (request.method === "PATCH" &&
        /^\/api\/v1\/admin\/companies\/[^/]+$/.test(request.path))
    ) {
      return companyJsonParser(request, response, next);
    }
    return jsonParser(request, response, next);
  });
  app.use(cookieParser());

  app.get("/api/v1/health", (_request, response) => {
    response.json({ status: "ok", environment: env.NODE_ENV });
  });
  app.use("/api/v1/admin/auth", createAdminAuthRouter(authService));
  app.use("/api/v1/client/auth", createClientAuthRouter(authService));
  app.use("/api/v1/team", createTeamPortalRouter(teamService, repository));
  app.use(
    "/api/v1/admin/companies",
    createAdminCompanyRouter(authService, companyService),
  );
  app.use(
    "/api/v1/client",
    createClientPortalRouter(authService, operationalService, teamService, repository),
  );
  app.use((_request, _response, next) => {
    next(new AppError(404, "NOT_FOUND", "Rota não encontrada."));
  });
  app.use(errorHandler);

  return app;
}
