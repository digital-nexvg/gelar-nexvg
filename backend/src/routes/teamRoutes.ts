import { Router, json, type Request, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { SESSION_COOKIE_OPTIONS } from "../auth/tokens.js";
import { AppError } from "../domain/errors.js";
import { attendanceClosureInputSchema, attendancePhotoSchema, teamAttendanceClosureInputSchema, teamPermissionsSchema, teamPushSubscriptionInputSchema } from "../domain/team.js";
import { teamEmployeeIdsSchema } from "../domain/operations.js";
import { passwordSchema } from "../validators/schemas.js";
import type { ApplicationRepository } from "../repositories/ApplicationRepository.js";
import { safeEmployee, type TeamService } from "../services/TeamService.js";

const employeeFields = {
  name: z.string().trim().min(2).max(120),
  login: z.string().trim().min(3).max(80),
  jobTitle: z.string().trim().min(2).max(80),
  permissions: teamPermissionsSchema,
};
const employeeCreate = z.object({ ...employeeFields, password: passwordSchema }).strict();
const employeeUpdate = z.object({
  ...employeeFields,
  status: z.enum(["active", "blocked"]),
}).strict();
const attendanceFields = {
  description: z.string().trim().min(1).max(2000),
  photos: z.array(attendancePhotoSchema).max(5).refine(
    (photos) => new Set(photos.map((photo) => photo.id)).size === photos.length,
  ),
  previousRevision: z.string().uuid().nullable(),
};
const attendanceSubmissionSchema = z.discriminatedUnion("close", [
  z.object({ ...attendanceFields, close: z.literal(false) }).strict(),
  z.object({ ...attendanceFields, close: z.literal(true), closure: attendanceClosureInputSchema }).strict(),
]);
const teamAttendanceSubmissionSchema = z.discriminatedUnion("close", [
  z.object({ ...attendanceFields, close: z.literal(false) }).strict(),
  z.object({ ...attendanceFields, close: z.literal(true), closure: teamAttendanceClosureInputSchema }).strict(),
]);
const uuid = z.string().uuid();
const cookieName = "nexvg_team_access";

function companyPrincipal(request: Request) {
  const principal = request.authContext?.principal;
  if (principal?.type !== "client") throw new AppError(401, "AUTH_REQUIRED", "Autenticação empresarial necessária.");
  return principal;
}

function idParam(request: Request, key: string) {
  return uuid.parse(request.params[key]);
}

function teamContext(request: Request) {
  if (!request.teamContext) throw new AppError(401, "AUTH_REQUIRED", "Autenticação necessária.");
  return request.teamContext;
}

export function createTeamManagementRouter(service: TeamService, repository: ApplicationRepository) {
  const router = Router();
  router.use(async (request, _response, next) => {
    try {
      await service.requireCompany(companyPrincipal(request).company.id);
      next();
    } catch (error) {
      next(error);
    }
  });
  router.get("/", async (request, response) => {
    response.json(await service.listEmployees(companyPrincipal(request).company.id));
  });
  router.post("/", async (request, response) => {
    const employee = await service.createEmployee(
      companyPrincipal(request).company.id, employeeCreate.parse(request.body),
    );
    response.status(201).json({ employee });
  });
  router.put("/:employeeId", async (request, response) => {
    const employee = await service.updateEmployee(
      companyPrincipal(request).company.id, idParam(request, "employeeId"),
      employeeUpdate.parse(request.body),
    );
    response.json({ employee });
  });
  router.post("/:employeeId/password", async (request, response) => {
    const { password } = z.object({ password: passwordSchema }).strict().parse(request.body);
    await service.resetPassword(companyPrincipal(request).company.id, idParam(request, "employeeId"), password);
    response.status(204).end();
  });
  router.get("/orders/:orderId/assignments", async (request, response) => {
    const employeeIds = await repository.listTeamOrderAssignments(
      companyPrincipal(request).company.id, idParam(request, "orderId"),
    );
    response.json({ employeeIds });
  });
  router.put("/orders/:orderId/assignments", async (request, response) => {
    const { employeeIds } = z.object({
      employeeIds: teamEmployeeIdsSchema,
    }).strict().parse(request.body);
    const principal = companyPrincipal(request);
    await service.setAssignments(principal.company.id, idParam(request, "orderId"), employeeIds, principal.user);
    response.status(204).end();
  });
  router.get("/orders/:orderId/events", async (request, response) => {
    const events = await repository.listTeamOrderEvents(
      companyPrincipal(request).company.id, idParam(request, "orderId"),
    );
    response.json({ events });
  });
  router.get("/orders/:orderId/attendance", async (request, response) => {
    response.set("Cache-Control", "no-store");
    response.json({ attendance: await repository.getTeamAttendance(
      companyPrincipal(request).company.id, idParam(request, "orderId"),
    ) });
  });
  router.put("/orders/:orderId/attendance", json({ limit: "35mb" }), async (request, response) => {
    const input = attendanceSubmissionSchema.parse(request.body);
    const principal = companyPrincipal(request);
    const attendance = await service.saveManagementAttendance(
      principal.company.id,
      idParam(request, "orderId"),
      principal.user,
      {
        description: input.description,
        photos: input.photos,
        previousRevision: input.previousRevision,
        closure: input.close ? input.closure : null,
      },
    );
    response.json({ attendance });
  });
  return router;
}

export function createTeamPortalRouter(service: TeamService, repository: ApplicationRepository) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Muitas tentativas. Tente novamente mais tarde." } },
  });
  router.post("/auth/login", limiter, async (request, response) => {
    const input = z.object({
      companyCode: z.string().trim().regex(/^[a-f0-9]{16}$/i),
      login: z.string().trim().min(1).max(80),
      password: z.string().min(1).max(72),
    }).strict().parse(request.body);
    const result = await service.login(input.companyCode, input.login, input.password);
    response.cookie(cookieName, result.token, { ...SESSION_COOKIE_OPTIONS, maxAge: 12 * 60 * 60 * 1000 });
    response.json({ employee: result.employee, company: result.company });
  });
  router.get("/push/public-key", (_request, response) => {
    response.json({ publicKey: service.getPushPublicKey() });
  });

  const authenticateTeam: RequestHandler = async (request, _response, next) => {
    try {
      const token = request.cookies?.[cookieName];
      if (typeof token !== "string") throw new AppError(401, "AUTH_REQUIRED", "Autenticação necessária.");
      request.teamContext = await service.authenticate(token);
      next();
    } catch (error) {
      next(error);
    }
  };
  router.use(authenticateTeam);
  router.get("/auth/me", (request, response) => {
    const context = teamContext(request);
    response.json({
      employee: safeEmployee(context.employee),
      company: { id: context.company.id, name: context.company.name },
    });
  });
  router.post("/auth/logout", async (request, response) => {
    const context = teamContext(request);
    await repository.deleteTeamSession(context.company.id, context.session.id);
    response.clearCookie(cookieName, SESSION_COOKIE_OPTIONS);
    response.status(204).end();
  });
  router.post("/push/subscriptions", async (request, response) => {
    const subscription = teamPushSubscriptionInputSchema.parse(request.body);
    const context = teamContext(request);
    await service.savePushSubscription(context.company.id, context.employee.id, subscription);
    response.status(204).end();
  });
  router.delete("/push/subscriptions", async (request, response) => {
    const { endpoint } = z.object({
      endpoint: teamPushSubscriptionInputSchema.shape.endpoint,
    }).strict().parse(request.body);
    const context = teamContext(request);
    await service.removePushSubscription(context.company.id, context.employee.id, endpoint);
    response.status(204).end();
  });
  router.get("/orders", async (request, response) => {
    const context = teamContext(request);
    response.json({ orders: await service.listOrders(context.company.id, context.employee.id) });
  });
  router.get("/orders/:orderId/events", async (request, response) => {
    const context = teamContext(request);
    const events = await repository.listTeamOrderEvents(
      context.company.id, idParam(request, "orderId"), context.employee.id,
    );
    response.json({ events });
  });
  router.get("/orders/:orderId/attendance", async (request, response) => {
    const context = teamContext(request);
    response.set("Cache-Control", "no-store");
    response.json({ attendance: await repository.getTeamAttendance(
      context.company.id, idParam(request, "orderId"), context.employee.id,
    ) });
  });
  router.put("/orders/:orderId/attendance", json({ limit: "35mb" }), async (request, response) => {
    const input = teamAttendanceSubmissionSchema.parse(request.body);
    const context = teamContext(request);
    const attendance = await service.saveAttendance(
      context.company.id, context.employee.id, context.session.id, idParam(request, "orderId"),
      { ...input, closure: input.close ? input.closure : null },
    );
    response.json({ attendance });
  });
  router.patch("/orders/:orderId/status", async (request, response) => {
    const { status } = z.object({
      status: z.enum(["in_progress", "waiting_parts", "completed", "cancelled"]),
    }).strict().parse(request.body);
    const context = teamContext(request);
    await service.updateOrder(context.company.id, context.employee.id, context.session.id, idParam(request, "orderId"), { status });
    response.status(204).end();
  });
  router.post("/orders/:orderId/notes", async (request, response) => {
    const { note } = z.object({ note: z.string().trim().min(1).max(2000) }).strict().parse(request.body);
    const context = teamContext(request);
    await service.updateOrder(context.company.id, context.employee.id, context.session.id, idParam(request, "orderId"), { note });
    response.status(204).end();
  });
  return router;
}
