import type { Request, RequestHandler } from "express";
import { AppError } from "../domain/errors.js";
import type { AdminCompanyService } from "../services/AdminCompanyService.js";
import {
  accountStatusSchema,
  createCompanySchema,
  createCompanyUserSchema,
  temporaryPasswordBodySchema,
  updateCompanySchema,
} from "../validators/schemas.js";

export function createAdminCompanyController(
  companyService: AdminCompanyService,
) {
  return {
    list: async (_request: Request, response: Parameters<RequestHandler>[1]) => {
      response.json({ companies: await companyService.listCompanies() });
    },
    get: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      response.json({
        company: await companyService.getCompany(param(request, "companyId")),
      });
    },
    create: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const input = createCompanySchema.parse(request.body);
      response
        .status(201)
        .json(await companyService.createCompany(input));
    },
    updateProfile: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const input = updateCompanySchema.parse(request.body);
      response.json({
        company: await companyService.updateCompanyProfile(
          param(request, "companyId"),
          input,
        ),
      });
    },
    setCompanyStatus: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const { status } = accountStatusSchema.parse(request.body);
      response.json({
        company: await companyService.setCompanyStatus(
          param(request, "companyId"),
          status,
        ),
      });
    },
    delete: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      await companyService.deleteCompany(param(request, "companyId"));
      response.status(204).end();
    },
    listUsers: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const company = await companyService.getCompany(
        param(request, "companyId"),
      );
      response.json({ users: company.users });
    },
    createUser: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const input = createCompanyUserSchema.parse(request.body);
      response
        .status(201)
        .json({
          user: await companyService.createUser(
            param(request, "companyId"),
            input,
          ),
        });
    },
    setUserStatus: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const { status } = accountStatusSchema.parse(request.body);
      response.json({
        company: await companyService.setUserStatus(
          param(request, "companyId"),
          param(request, "userId"),
          status,
        ),
      });
    },
    resetUserPassword: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const { temporaryPassword } = temporaryPasswordBodySchema.parse(
        request.body,
      );
      response.json({
        company: await companyService.resetUserPassword(
          param(request, "companyId"),
          param(request, "userId"),
          temporaryPassword,
        ),
      });
    },
  };
}

function param(request: Request, name: string) {
  const value = request.params[name];
  if (typeof value !== "string") {
    throw new AppError(400, "INVALID_ROUTE_PARAMETER", "Parâmetro inválido.");
  }
  return value;
}
