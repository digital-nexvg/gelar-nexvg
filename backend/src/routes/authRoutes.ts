import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticate } from "../middleware/authenticate.js";
import { validateBody } from "../middleware/validateBody.js";
import type { AuthService } from "../services/AuthService.js";
import {
  changePasswordSchema,
  credentialsSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
} from "../validators/schemas.js";
import { createAuthController } from "../controllers/authController.js";

function createLoginLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  });
}

function createPasswordResetLimiter(limit: number) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  });
}

export function createAdminAuthRouter(authService: AuthService) {
  const router = Router();
  const controller = createAuthController(authService);

  router.post(
    "/login",
    createLoginLimiter(),
    validateBody(credentialsSchema),
    controller.adminLogin,
  );
  router.post("/refresh", controller.adminRefresh);
  router.post("/logout", controller.adminLogout);
  router.get("/me", authenticate(authService, "admin"), controller.me);
  return router;
}

export function createClientAuthRouter(authService: AuthService) {
  const router = Router();
  const controller = createAuthController(authService);
  const authenticateClient = authenticate(authService, "client");

  router.post(
    "/login",
    createLoginLimiter(),
    validateBody(credentialsSchema),
    controller.clientLogin,
  );
  router.post(
    "/forgot-password",
    createPasswordResetLimiter(5),
    validateBody(requestPasswordResetSchema),
    controller.requestClientPasswordReset,
  );
  router.post(
    "/reset-password",
    createPasswordResetLimiter(10),
    validateBody(resetPasswordSchema),
    controller.resetClientPassword,
  );
  router.post("/refresh", controller.clientRefresh);
  router.post("/logout", controller.clientLogout);
  router.get("/me", authenticateClient, controller.me);
  router.post(
    "/change-password",
    authenticateClient,
    validateBody(changePasswordSchema),
    controller.changeClientPassword,
  );
  return router;
}
