import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../config/env.js";
import { hashPassword, verifyPassword } from "../auth/passwords.js";
import { AppError } from "../domain/errors.js";
import { companyTeamCode, createTeamAssignmentEvent, type AttendanceClosureInput, type TeamAttendance, type TeamEmployee } from "../domain/team.js";
import type { ServiceOrder } from "../domain/operations.js";
import type { ApplicationRepository } from "../repositories/ApplicationRepository.js";

const SESSION_TTL_SECONDS = 12 * 60 * 60;
const secret = new TextEncoder().encode(env.JWT_SECRET);

export class TeamService {
  constructor(private readonly repository: ApplicationRepository) {}

  async requireCompany(companyId: string) {
    const company = await this.repository.findCompanyById(companyId);
    if (!company || company.status !== "active" || company.segment !== "climatization") {
      throw new AppError(403, "TEAM_UNAVAILABLE", "O Portal da Equipe não está disponível para esta empresa.");
    }
    return company;
  }

  async listEmployees(companyId: string) {
    await this.requireCompany(companyId);
    return {
      companyCode: companyTeamCode(companyId),
      employees: (await this.repository.listTeamEmployees(companyId)).map(safeEmployee),
    };
  }

  async createEmployee(
    companyId: string,
    input: Pick<TeamEmployee, "name" | "login" | "jobTitle" | "permissions"> & { password: string },
  ) {
    await this.requireCompany(companyId);
    const employee: TeamEmployee = {
      id: randomUUID(), companyId, name: input.name, login: input.login,
      jobTitle: input.jobTitle, passwordHash: await hashPassword(input.password),
      status: "active",
      permissions: { ...input.permissions, viewAllOrders: false },
      createdAt: new Date().toISOString(),
    };
    await this.repository.createTeamEmployee(employee);
    return safeEmployee(employee);
  }

  async updateEmployee(
    companyId: string,
    employeeId: string,
    input: Pick<TeamEmployee, "name" | "login" | "jobTitle" | "permissions" | "status">,
  ) {
    await this.requireCompany(companyId);
    const employee = await this.repository.findTeamEmployee(companyId, employeeId);
    if (!employee) throw new AppError(404, "EMPLOYEE_NOT_FOUND", "Funcionário não encontrado.");
    const updated = {
      ...employee,
      ...input,
      permissions: { ...input.permissions, viewAllOrders: false },
    };
    await this.repository.updateTeamEmployee(updated);
    return safeEmployee(updated);
  }

  async resetPassword(companyId: string, employeeId: string, password: string) {
    await this.requireCompany(companyId);
    await this.repository.resetTeamPassword(companyId, employeeId, await hashPassword(password));
  }

  async login(companyCode: string, login: string, password: string) {
    const company = await this.repository.findCompanyByTeamCode(companyCode.toLowerCase());
    if (!company || company.status !== "active" || company.segment !== "climatization") {
      throw invalidCredentials();
    }
    const employee = await this.repository.findTeamEmployeeByLogin(company.id, login);
    if (!employee || employee.status !== "active" || !(await verifyPassword(password, employee.passwordHash))) {
      throw invalidCredentials();
    }
    const session = {
      id: randomUUID(), companyId: company.id, employeeId: employee.id,
      expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString(),
    };
    await this.repository.createTeamSession(session, employee.passwordHash);
    const token = await new SignJWT({
      sid: session.id, companyId: company.id, companyVersion: company.teamSessionVersion ?? 0,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer("nexvg-backend")
      .setAudience("team")
      .setSubject(employee.id)
      .setIssuedAt()
      .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
      .sign(secret);
    return { token, employee: safeEmployee(employee), company: { id: company.id, name: company.name } };
  }

  async authenticate(token: string) {
    let companyId: string;
    let employeeId: string;
    let sessionId: string;
    let companyVersion: number;
    try {
      const { payload } = await jwtVerify(token, secret, {
        algorithms: ["HS256"], issuer: "nexvg-backend", audience: "team",
      });
      if (typeof payload.companyId !== "string" || typeof payload.sub !== "string" ||
        typeof payload.sid !== "string" || typeof payload.companyVersion !== "number") {
        throw invalidSession();
      }
      companyId = payload.companyId;
      employeeId = payload.sub;
      sessionId = payload.sid;
      companyVersion = payload.companyVersion;
    } catch {
      throw invalidSession();
    }
    const company = await this.repository.findCompanyById(companyId);
    if (!company || company.status !== "active" || company.segment !== "climatization" ||
      (company.teamSessionVersion ?? 0) !== companyVersion) throw invalidSession();
    const [session, employee] = await Promise.all([
      this.repository.findTeamSession(companyId, sessionId),
      this.repository.findTeamEmployee(companyId, employeeId),
    ]);
    if (!session || session.employeeId !== employeeId || Date.parse(session.expiresAt) <= Date.now() ||
      !employee || employee.status !== "active") throw invalidSession();
    return { company, employee, session };
  }

  async listOrders(companyId: string, employeeId: string) {
    const [orders, customers] = await Promise.all([
      this.repository.listTeamOrders(companyId, employeeId),
      this.repository.listCustomers(companyId),
    ]);
    const names = new Map(customers.map((customer) => [customer.id, customer.name]));
    return orders.map((order) => ({
      ...order,
      customerName: names.get(order.customerId) ?? "Cliente não encontrado",
    }));
  }

  async setAssignments(companyId: string, orderId: string, employeeIds: string[], actor: { id: string; login: string }) {
    await this.requireCompany(companyId);
    const event = createTeamAssignmentEvent(companyId, orderId, employeeIds, actor);
    await this.repository.setTeamOrderAssignments(companyId, orderId, employeeIds, event);
  }

  updateOrder(companyId: string, employeeId: string, sessionId: string, orderId: string, action: { status: ServiceOrder["status"] } | { note: string }) {
    return this.repository.updateTeamOrder(companyId, employeeId, sessionId, orderId, action, randomUUID(), new Date().toISOString());
  }

  async saveAttendance(
    companyId: string, employeeId: string, sessionId: string, orderId: string,
    input: Pick<TeamAttendance, "description" | "photos"> & { previousRevision: string | null; closure: AttendanceClosureInput | null },
  ) {
    const attendance: Omit<TeamAttendance, "closures"> = {
      companyId, orderId, description: input.description, photos: input.photos, revision: randomUUID(),
    };
    return this.repository.saveTeamAttendance(
      attendance, input.previousRevision, employeeId, sessionId, input.closure,
      randomUUID(), randomUUID(), new Date().toISOString(),
    );
  }

  async saveManagementAttendance(
    companyId: string,
    orderId: string,
    actor: { id: string; login: string },
    input: Pick<TeamAttendance, "description" | "photos"> & {
      previousRevision: string | null;
      closure: AttendanceClosureInput | null;
    },
  ) {
    const attendance: Omit<TeamAttendance, "closures"> = {
      companyId,
      orderId,
      description: input.description,
      photos: input.photos,
      revision: randomUUID(),
    };
    return this.repository.saveManagedTeamAttendance(
      attendance,
      input.previousRevision,
      actor,
      input.closure,
      randomUUID(),
      randomUUID(),
      new Date().toISOString(),
    );
  }
}

export function safeEmployee(employee: TeamEmployee) {
  const { passwordHash: _passwordHash, ...safe } = employee;
  return {
    ...safe,
    permissions: { ...employee.permissions, viewAllOrders: false },
  };
}

function invalidCredentials() {
  return new AppError(401, "INVALID_CREDENTIALS", "Empresa, usuário ou senha inválidos, ou acesso desativado.");
}

function invalidSession() {
  return new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
}
