import type { Request, RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../domain/errors.js";
import type { OperationalService } from "../services/OperationalService.js";

export function createOperationalController(service: OperationalService) {
  return {
    dashboard: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional()
        .parse(request.query.month);
      response.json({
        summary: await service.getDashboard(getCompanyId(request), month),
      });
    },
    listCustomers: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      response.json({
        customers: await service.listCustomers(getCompanyId(request)),
      });
    },
    createCustomer: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      const customer = await service.createCustomer(
        getCompanyId(request),
        request.body,
      );
      response.status(201).json({ customer });
    },
    updateCustomer: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      const customer = await service.updateCustomer(
        getCompanyId(request),
        routeId(request, "customerId"),
        request.body,
      );
      response.json({ customer });
    },
    listCustomerServiceHistory: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      response.json({
        history: await service.listCustomerServiceHistory(
          getCompanyId(request),
          routeId(request, "customerId"),
        ),
      });
    },
    listFinancialEntries: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      response.set("Cache-Control", "no-store");
      response.json({
        entries: await service.listFinancialEntries(getCompanyId(request)),
      });
    },
    createFinancialEntry: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const entry = await service.createFinancialEntry(
        getCompanyId(request),
        request.body,
      );
      response.status(201).json({ entry });
    },
    updateFinancialEntry: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const entry = await service.updateFinancialEntry(
        getCompanyId(request),
        routeId(request, "entryId"),
        request.body,
      );
      response.json({ entry });
    },
    deleteFinancialEntry: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      await service.deleteFinancialEntry(
        getCompanyId(request),
        routeId(request, "entryId"),
      );
      response.status(204).end();
    },
    updateFinancialStatus: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const result = await service.updateFinancialEntryStatus(
        getCompanyId(request),
        routeId(request, "entryId"),
        request.body.status,
      );
      response.json(result);
    },
    updateFinancialEntryServiceDate: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      await service.updateFinancialEntryServiceDate(
        getCompanyId(request),
        routeId(request, "entryId"),
        request.body.serviceDate,
      );
      response.status(204).end();
    },
    listServiceOrders: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      response.json({
        orders: await service.listServiceOrders(getCompanyId(request)),
      });
    },
    getServiceOrderReport: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      response.set("Cache-Control", "no-store");
      response.json({
        report: await service.getServiceOrderReport(getCompanyId(request), routeId(request, "orderId")),
      });
    },
    createServiceOrder: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const principal = request.authContext?.principal;
      if (principal?.type !== "client") {
        throw new AppError(401, "AUTH_REQUIRED", "Autenticação empresarial necessária.");
      }
      const order = await service.createServiceOrder(
        principal.company.id,
        request.body,
        isAutomotiveCompany(request),
        principal.user,
      );
      response.status(201).json({ order });
    },
    updateServiceOrderStatus: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const principal = request.authContext?.principal;
      if (principal?.type !== "client") {
        throw new AppError(401, "AUTH_REQUIRED", "Autenticação empresarial necessária.");
      }
      await service.updateServiceOrderStatus(
        getCompanyId(request),
        routeId(request, "orderId"),
        request.body.status,
        principal.user,
      );
      response.status(204).end();
    },
    listAppointments: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      response.json({
        appointments: await service.listAppointments(getCompanyId(request)),
      });
    },
    createAppointment: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const appointment = await service.createAppointment(
        getCompanyId(request),
        request.body,
      );
      response.status(201).json({ appointment });
    },
    listInventoryItems: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      response.json({
        items: await service.listInventoryItems(getCompanyId(request)),
      });
    },
    createInventoryItem: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const item = await service.createInventoryItem(
        getCompanyId(request),
        request.body,
      );
      response.status(201).json({ item });
    },
    listInventoryMovements: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      response.json({
        movements: await service.listInventoryMovements(getCompanyId(request)),
      });
    },
    createInventoryMovement: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      await service.createInventoryMovement(
        getCompanyId(request),
        routeId(request, "itemId"),
        request.body,
      );
      response.status(201).json({ message: "Movimentação registrada." });
    },
  };
}

function getCompanyId(request: Request) {
  const principal = request.authContext?.principal;
  if (principal?.type !== "client") {
    throw new AppError(401, "AUTH_REQUIRED", "Autenticação empresarial necessária.");
  }
  return principal.company.id;
}

function isAutomotiveCompany(request: Request) {
  const principal = request.authContext?.principal;
  return principal?.type === "client" &&
    principal.company.segment === "automotive";
}

function routeId(request: Request, name: string) {
  return z.string().uuid().parse(request.params[name]);
}
