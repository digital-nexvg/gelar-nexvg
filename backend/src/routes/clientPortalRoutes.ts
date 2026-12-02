import { Router } from "express";
import { authenticate, requirePasswordChanged } from "../middleware/authenticate.js";
import type { AuthService } from "../services/AuthService.js";
import type { OperationalService } from "../services/OperationalService.js";
import { createOperationalRouter } from "./operationalRoutes.js";

export function createClientPortalRouter(
  authService: AuthService,
  operationalService: OperationalService,
) {
  const router = Router();
  router.use(authenticate(authService, "client"), requirePasswordChanged);

  router.get("/profile", (request, response) => {
    const principal = request.authContext?.principal;
    if (principal?.type !== "client") {
      response.status(401).json({
        error: { code: "AUTH_REQUIRED", message: "Autenticação necessária." },
      });
      return;
    }

    response.json({
      user: {
        id: principal.user.id,
        login: principal.user.login,
        email: principal.user.email,
      },
      company: {
        id: principal.company.id,
        name: principal.company.name,
        email: principal.company.email,
      },
    });
  });
  router.use(createOperationalRouter(operationalService));
  return router;
}
