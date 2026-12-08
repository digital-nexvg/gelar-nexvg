import { Router } from "express";
import type { AuthService } from "../services/AuthService.js";
import type { AdminCompanyService } from "../services/AdminCompanyService.js";
import { authenticate } from "../middleware/authenticate.js";
import { validateBody } from "../middleware/validateBody.js";
import { createAdminCompanyController } from "../controllers/adminCompanyController.js";
import {
  accountStatusSchema,
  createCompanySchema,
  createCompanyUserSchema,
  temporaryPasswordBodySchema,
  updateCompanySchema,
} from "../validators/schemas.js";

export function createAdminCompanyRouter(
  authService: AuthService,
  companyService: AdminCompanyService,
) {
  const router = Router();
  const controller = createAdminCompanyController(companyService);

  router.use(authenticate(authService, "admin"));
  router.get("/", controller.list);
  router.post("/", validateBody(createCompanySchema), controller.create);
  router.get("/:companyId", controller.get);
  router.patch(
    "/:companyId",
    validateBody(updateCompanySchema),
    controller.updateProfile,
  );
  router.patch(
    "/:companyId/status",
    validateBody(accountStatusSchema),
    controller.setCompanyStatus,
  );
  router.delete("/:companyId", controller.delete);
  router.get("/:companyId/users", controller.listUsers);
  router.post(
    "/:companyId/users",
    validateBody(createCompanyUserSchema),
    controller.createUser,
  );
  router.patch(
    "/:companyId/users/:userId/status",
    validateBody(accountStatusSchema),
    controller.setUserStatus,
  );
  router.post(
    "/:companyId/users/:userId/temporary-password",
    validateBody(temporaryPasswordBodySchema),
    controller.resetUserPassword,
  );
  return router;
}
