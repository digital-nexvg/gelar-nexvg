import { Router } from "express";
import { createOperationalController } from "../controllers/operationalController.js";
import {
  createAppointmentSchema,
  createAestheticServiceOrderSchema,
  createAutomotiveFinancialEntrySchema,
  createAutomotiveServiceOrderSchema,
  createCustomerSchema,
  createFinancialEntrySchema,
  createInventoryItemSchema,
  createInventoryMovementSchema,
  createServiceOrderSchema,
  updateFinancialEntrySchema,
  updateFinancialStatusSchema,
  updateFinancialEntryServiceDateSchema,
  updateServiceOrderStatusSchema,
} from "../domain/operations.js";
import { validateBody } from "../middleware/validateBody.js";
import type { OperationalService } from "../services/OperationalService.js";

export function createOperationalRouter(operationalService: OperationalService) {
  const router = Router();
  const controller = createOperationalController(operationalService);

  router.get("/dashboard", controller.dashboard);

  router.get("/customers", controller.listCustomers);
  router.post(
    "/customers",
    validateBody(createCustomerSchema),
    controller.createCustomer,
  );
  router.patch(
    "/customers/:customerId",
    validateBody(createCustomerSchema),
    controller.updateCustomer,
  );
  router.get(
    "/customers/:customerId/service-history",
    controller.listCustomerServiceHistory,
  );

  router.get("/financial-entries", controller.listFinancialEntries);
  router.post(
    "/financial-entries",
    validateBody((request) => {
      const principal = request.authContext?.principal;
      return principal?.type === "client" &&
        principal.company.segment === "automotive"
        ? createAutomotiveFinancialEntrySchema
        : createFinancialEntrySchema;
    }),
    controller.createFinancialEntry,
  );
  router.patch(
    "/financial-entries/:entryId",
    validateBody(updateFinancialEntrySchema),
    controller.updateFinancialEntry,
  );
  router.delete(
    "/financial-entries/:entryId",
    controller.deleteFinancialEntry,
  );
  router.patch(
    "/financial-entries/:entryId/status",
    validateBody(updateFinancialStatusSchema),
    controller.updateFinancialStatus,
  );
  router.patch(
    "/financial-entries/:entryId/service-date",
    validateBody(updateFinancialEntryServiceDateSchema),
    controller.updateFinancialEntryServiceDate,
  );

  router.get("/service-orders", controller.listServiceOrders);
  router.get("/service-orders/:orderId/report", controller.getServiceOrderReport);
  router.post(
    "/service-orders",
    validateBody((request) => {
      const principal = request.authContext?.principal;
      if (principal?.type !== "client") {
        return createServiceOrderSchema;
      }
      if (principal.company.segment === "automotive") {
        return createAutomotiveServiceOrderSchema;
      }
      if (principal.company.segment === "aesthetics") {
        return createAestheticServiceOrderSchema;
      }
      return createServiceOrderSchema;
    }),
    controller.createServiceOrder,
  );
  router.patch(
    "/service-orders/:orderId/status",
    validateBody(updateServiceOrderStatusSchema),
    controller.updateServiceOrderStatus,
  );

  router.get("/appointments", controller.listAppointments);
  router.post(
    "/appointments",
    validateBody(createAppointmentSchema),
    controller.createAppointment,
  );

  router.get("/inventory/items", controller.listInventoryItems);
  router.post(
    "/inventory/items",
    validateBody(createInventoryItemSchema),
    controller.createInventoryItem,
  );
  router.get("/inventory/movements", controller.listInventoryMovements);
  router.post(
    "/inventory/items/:itemId/movements",
    validateBody(createInventoryMovementSchema),
    controller.createInventoryMovement,
  );

  return router;
}
