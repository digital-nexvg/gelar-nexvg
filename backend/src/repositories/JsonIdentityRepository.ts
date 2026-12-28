import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  dataStoreSchema,
  newDataStore,
  type AccountStatus,
  type AdminAccount,
  type AuthSession,
  type Company,
  type CompanyUser,
  type CompanyWithUsers,
  type DataStore,
  type PasswordResetToken,
} from "../domain/models.js";
import type {
  Appointment,
  Customer,
  CustomerServiceHistory,
  FinancialEntry,
  InventoryItem,
  InventoryMovement,
  ServiceOrder,
} from "../domain/operations.js";
import type { CreateServiceOrderMaterial } from "../domain/operations.js";
import { AppError, ConflictError } from "../domain/errors.js";
import {
  companyTeamCode,
  isTeamStatusTransition,
  type TeamAssignmentUpdate,
  type TeamAttendance,
  type AttendanceClosureInput,
  type TeamEmployee,
  type TeamOrderEvent,
  type TeamPushSubscription,
  type TeamSession,
} from "../domain/team.js";
import type { ApplicationRepository } from "./ApplicationRepository.js";

export class JsonIdentityRepository implements ApplicationRepository {
  private writeQueue: Promise<void> = Promise.resolve();
  private initialized?: Promise<void>;

  constructor(private readonly filePath: string) {}

  async countAdmins() {
    return (await this.readStore()).admins.length;
  }

  async findAdminByLogin(login: string) {
    const normalizedLogin = normalize(login);
    return (await this.readStore()).admins.find(
      (admin) =>
        normalize(admin.login) === normalizedLogin ||
        normalize(admin.email) === normalizedLogin,
    );
  }

  async findAdminById(id: string) {
    return (await this.readStore()).admins.find((admin) => admin.id === id);
  }

  async createAdmin(admin: AdminAccount) {
    await this.mutate((store) => {
      if (
        store.admins.some(
          (existing) => normalize(existing.login) === normalize(admin.login),
        )
      ) {
        throw new ConflictError("Já existe um administrador com este login.");
      }
      store.admins.push(admin);
    });
  }

  async findClientUserByLogin(login: string) {
    const normalizedLogin = normalize(login);
    return (await this.readStore()).users.find(
      (user) =>
        normalize(user.login) === normalizedLogin ||
        normalize(user.email) === normalizedLogin,
    );
  }

  async findClientUserByEmail(email: string) {
    const normalizedEmail = normalize(email);
    return (await this.readStore()).users.find(
      (user) => normalize(user.email) === normalizedEmail,
    );
  }

  async findClientUserById(id: string) {
    return (await this.readStore()).users.find((user) => user.id === id);
  }

  async updateClientLastSeen(id: string, lastSeenAt: string) {
    await this.mutate((store) => {
      const user = store.users.find((item) => item.id === id);
      if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
      }
      user.lastSeenAt = lastSeenAt;
    });
  }

  async createCompanyWithOwner(company: Company, user: CompanyUser) {
    await this.mutate((store) => {
      assertUniqueClientIdentity(store, user);
      if (store.companies.some((item) => companyTeamCode(item.id) === companyTeamCode(company.id))) {
        throw new ConflictError("Não foi possível gerar o código da empresa. Tente novamente.");
      }
      store.companies.push(company);
      store.users.push(user);
    });
  }

  async createCompanyUser(user: CompanyUser) {
    await this.mutate((store) => {
      if (!store.companies.some((company) => company.id === user.companyId)) {
        throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
      }
      assertUniqueClientIdentity(store, user);
      store.users.push(user);
    });
  }

  async listCompaniesWithUsers(): Promise<CompanyWithUsers[]> {
    const store = await this.readStore();
    return store.companies.map((company) => ({
      company,
      users: store.users.filter((user) => user.companyId === company.id),
    }));
  }

  async findCompanyById(id: string) {
    return (await this.readStore()).companies.find(
      (company) => company.id === id,
    );
  }

  async updateCompanyProfile(
    id: string,
    profile: Pick<Company, "name" | "email" | "segment" | "logoDataUrl">,
  ) {
    await this.mutate((store) => {
      const company = store.companies.find((item) => item.id === id);
      if (!company) {
        throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
      }
      Object.assign(company, profile);
    });
  }

  async updateCompanyStatus(id: string, status: AccountStatus) {
    await this.mutate((store) => {
      const company = store.companies.find((item) => item.id === id);
      if (!company) {
        throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
      }
      company.status = status;
      if (status === "blocked") {
        company.teamSessionVersion = (company.teamSessionVersion ?? 0) + 1;
        store.teamSessions = store.teamSessions.filter((session) => session.companyId !== id);
        revokeCompanySessions(store, id, new Date().toISOString());
      }
    });
  }

  async deleteCompany(id: string) {
    await this.mutate((store) => {
      if (!store.companies.some((company) => company.id === id)) {
        throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
      }

      const userIds = new Set(
        store.users
          .filter((user) => user.companyId === id)
          .map((user) => user.id),
      );
      store.companies = store.companies.filter((company) => company.id !== id);
      store.users = store.users.filter((user) => user.companyId !== id);
      store.passwordResetTokens = store.passwordResetTokens.filter(
        (token) => !userIds.has(token.userId),
      );
      store.teamEmployees = store.teamEmployees.filter((item) => item.companyId !== id);
      store.teamSessions = store.teamSessions.filter((item) => item.companyId !== id);
      store.teamAssignments = store.teamAssignments.filter((item) => item.companyId !== id);
      store.teamOrderEvents = store.teamOrderEvents.filter((item) => item.companyId !== id);
      store.teamAttendances = store.teamAttendances.filter((item) => item.companyId !== id);
      store.sessions = store.sessions.filter(
        (session) =>
          session.companyId !== id &&
          !(session.principalType === "client" && userIds.has(session.principalId)),
      );
      store.customers = store.customers.filter(
        (record) => record.companyId !== id,
      );
      store.financialEntries = store.financialEntries.filter(
        (record) => record.companyId !== id,
      );
      store.serviceOrders = store.serviceOrders.filter(
        (record) => record.companyId !== id,
      );
      store.appointments = store.appointments.filter(
        (record) => record.companyId !== id,
      );
      store.inventoryItems = store.inventoryItems.filter(
        (record) => record.companyId !== id,
      );
      store.inventoryMovements = store.inventoryMovements.filter(
        (record) => record.companyId !== id,
      );
      store.serviceOrderMaterials = store.serviceOrderMaterials.filter(
        (record) => record.companyId !== id,
      );
      store.customerServiceHistory = store.customerServiceHistory.filter(
        (record) => record.companyId !== id,
      );
    });
  }

  async updateUserStatus(id: string, status: AccountStatus) {
    await this.mutate((store) => {
      const user = store.users.find((item) => item.id === id);
      if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
      }
      user.status = status;
      if (status === "blocked") {
        revokePrincipalSessions(store, user.id, "client", new Date().toISOString());
      }
    });
  }

  async updateUserPassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
  ) {
    await this.mutate((store) => {
      const user = store.users.find((item) => item.id === id);
      if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
      }
      user.passwordHash = passwordHash;
      user.mustChangePassword = mustChangePassword;
      revokePrincipalSessions(store, user.id, "client", new Date().toISOString());
    });
  }

  async createPasswordResetToken(token: PasswordResetToken) {
    await this.mutate((store) => {
      if (!store.users.some((user) => user.id === token.userId)) {
        throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
      }
      store.passwordResetTokens = store.passwordResetTokens.filter(
        (existing) => existing.userId !== token.userId,
      );
      store.passwordResetTokens.push(token);
    });
  }

  async resetClientPassword(
    tokenHash: string,
    passwordHash: string,
    now: string,
  ) {
    return this.mutate((store) => {
      const token = store.passwordResetTokens.find(
        (item) =>
          item.tokenHash === tokenHash &&
          Date.parse(item.expiresAt) > Date.parse(now),
      );
      if (!token) {
        return false;
      }

      const user = store.users.find(
        (item) => item.id === token.userId && item.status === "active",
      );
      const company = user
        ? store.companies.find(
            (item) => item.id === user.companyId && item.status === "active",
          )
        : undefined;
      if (!user || !company) {
        return false;
      }

      user.passwordHash = passwordHash;
      user.mustChangePassword = false;
      revokePrincipalSessions(store, user.id, "client", now);
      store.passwordResetTokens = store.passwordResetTokens.filter(
        (item) => item.userId !== user.id,
      );
      return true;
    });
  }

  async findSessionById(id: string) {
    return (await this.readStore()).sessions.find((session) => session.id === id);
  }

  async findSessionByRefreshHash(hash: string) {
    return (await this.readStore()).sessions.find(
      (session) => session.refreshTokenHash === hash,
    );
  }

  async createSession(session: AuthSession) {
    await this.mutate((store) => {
      store.sessions.push(session);
    });
  }

  async rotateSession(
    id: string,
    currentRefreshTokenHash: string,
    refreshTokenHash: string,
    expiresAt: string,
  ) {
    await this.mutate((store) => {
      const session = store.sessions.find((item) => item.id === id);
      if (
        !session ||
        session.revokedAt ||
        session.refreshTokenHash !== currentRefreshTokenHash
      ) {
        throw new AppError(401, "SESSION_INVALID", "Sessão inválida.");
      }
      session.refreshTokenHash = refreshTokenHash;
      session.expiresAt = expiresAt;
    });
  }

  async revokeSession(id: string, revokedAt: string) {
    await this.mutate((store) => {
      const session = store.sessions.find((item) => item.id === id);
      if (session && !session.revokedAt) {
        session.revokedAt = revokedAt;
      }
    });
  }

  async revokeSessionsForPrincipal(
    principalId: string,
    principalType: AuthSession["principalType"],
    revokedAt: string,
  ) {
    await this.mutate((store) => {
      revokePrincipalSessions(store, principalId, principalType, revokedAt);
    });
  }

  async listCustomers(companyId: string) {
    return (await this.readStore()).customers
      .filter((customer) => customer.companyId === companyId)
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  async findCustomer(companyId: string, customerId: string) {
    return (await this.readStore()).customers.find(
      (customer) =>
        customer.id === customerId && customer.companyId === companyId,
    );
  }

  async createCustomer(customer: Customer) {
    await this.mutate((store) => {
      assertCompanyExists(store, customer.companyId);
      if (
        store.customers.some(
          (existing) =>
            existing.companyId === customer.companyId &&
            (normalize(existing.email) === normalize(customer.email) ||
              (customer.document !== "" &&
                existing.document === customer.document)),
        )
      ) {
        throw new ConflictError(
          "Já existe um cliente com este e-mail ou documento nesta empresa.",
        );
      }
      store.customers.push(customer);
    });
  }

  async updateCustomer(customer: Customer) {
    await this.mutate((store) => {
      const index = store.customers.findIndex(
        (existing) =>
          existing.id === customer.id && existing.companyId === customer.companyId,
      );
      if (index < 0) {
        throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
      }
      if (
        store.customers.some(
          (existing) =>
            existing.id !== customer.id &&
            existing.companyId === customer.companyId &&
            (normalize(existing.email) === normalize(customer.email) ||
              (customer.document !== "" &&
                existing.document === customer.document)),
        )
      ) {
        throw new ConflictError(
          "Já existe um cliente com este e-mail ou documento nesta empresa.",
        );
      }
      store.customers[index] = customer;
    });
  }

  async listFinancialEntries(companyId: string) {
    return (await this.readStore()).financialEntries
      .filter((entry) => entry.companyId === companyId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async findFinancialEntry(companyId: string, entryId: string) {
    return (await this.readStore()).financialEntries.find(
      (entry) => entry.id === entryId && entry.companyId === companyId,
    );
  }

  async createFinancialEntry(
    entry: FinancialEntry,
    materials: CreateServiceOrderMaterial[],
  ) {
    await this.mutate((store) => {
      assertCompanyExists(store, entry.companyId);
      if (
        entry.customerId &&
        !store.customers.some(
          (customer) =>
            customer.id === entry.customerId &&
            customer.companyId === entry.companyId,
        )
      ) {
        throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
      }

      const orderId = materials[0]?.serviceOrderId;
      const order = orderId
        ? store.serviceOrders.find(
            (item) =>
              item.id === orderId && item.companyId === entry.companyId,
          )
        : undefined;
      if (materials.length > 0 && !order) {
        throw new AppError(
          404,
          "SERVICE_ORDER_NOT_FOUND",
          "Ordem de serviço não encontrada.",
        );
      }

      const items = new Map(
        materials.map((material) => {
          const item = store.inventoryItems.find(
            (record) =>
              record.id === material.itemId &&
              record.companyId === entry.companyId,
          );
          if (!item) {
            throw new AppError(
              404,
              "INVENTORY_ITEM_NOT_FOUND",
              "Item não encontrado no estoque.",
            );
          }
          return [material.itemId, item] as const;
        }),
      );
      const requiredQuantities = new Map<string, number>();
      for (const material of materials) {
        requiredQuantities.set(
          material.itemId,
          Number(
            (
              (requiredQuantities.get(material.itemId) ?? 0) +
              material.quantity
            ).toFixed(3),
          ),
        );
      }
      for (const [itemId, quantity] of requiredQuantities) {
        const item = items.get(itemId)!;
        if (quantity > item.quantity) {
          throw new AppError(
            409,
            "INSUFFICIENT_STOCK",
            `Estoque insuficiente para ${item.name}.`,
          );
        }
      }

      store.financialEntries.push(entry);
      for (const material of materials) {
        const item = items.get(material.itemId)!;
        item.quantity = Number((item.quantity - material.quantity).toFixed(3));
        store.inventoryMovements.push({
          id: randomUUID(),
          companyId: entry.companyId,
          itemId: item.id,
          kind: "out",
          quantity: material.quantity,
          reference: `Consumo de material - ${order!.number}`,
          createdAt: entry.createdAt,
        });
        store.serviceOrderMaterials.push({
          ...material,
          unitCost: item.unitCost,
        });
      }
    });
  }

  async updateFinancialEntry(
    entry: FinancialEntry,
    serviceHistory?: CustomerServiceHistory,
  ) {
    await this.mutate((store) => {
      const index = store.financialEntries.findIndex(
        (item) => item.id === entry.id && item.companyId === entry.companyId,
      );
      if (index < 0) {
        throw new AppError(
          404,
          "FINANCIAL_ENTRY_NOT_FOUND",
          "Lançamento financeiro não encontrado.",
        );
      }
      store.financialEntries[index] = entry;
      for (const material of store.serviceOrderMaterials) {
        if (material.financialEntryId === entry.id) {
          material.date = entry.dueDate;
        }
      }
      store.customerServiceHistory = store.customerServiceHistory.filter(
        (history) => history.financialEntryId !== entry.id,
      );
      if (serviceHistory) {
        store.customerServiceHistory.push(serviceHistory);
      }
    });
  }

  async deleteFinancialEntry(companyId: string, entryId: string) {
    await this.mutate((store) => {
      const index = store.financialEntries.findIndex(
        (item) => item.id === entryId && item.companyId === companyId,
      );
      if (index < 0) {
        throw new AppError(
          404,
          "FINANCIAL_ENTRY_NOT_FOUND",
          "Lançamento financeiro não encontrado.",
        );
      }
      const materials = store.serviceOrderMaterials.filter(
        (material) => material.financialEntryId === entryId,
      );
      for (const material of materials) {
        const item = store.inventoryItems.find(
          (record) =>
            record.id === material.itemId && record.companyId === companyId,
        );
        if (!item) continue;
        const order = store.serviceOrders.find(
          (record) => record.id === material.serviceOrderId,
        );
        item.quantity = Number((item.quantity + material.quantity).toFixed(3));
        store.inventoryMovements.push({
          id: randomUUID(),
          companyId,
          itemId: item.id,
          kind: "in",
          quantity: material.quantity,
          reference: `Estorno de material - ${order?.number ?? "lançamento excluído"}`,
          createdAt: new Date().toISOString(),
        });
      }
      store.serviceOrderMaterials = store.serviceOrderMaterials.filter(
        (material) => material.financialEntryId !== entryId,
      );
      store.customerServiceHistory = store.customerServiceHistory.filter(
        (history) => history.financialEntryId !== entryId,
      );
      store.financialEntries.splice(index, 1);
    });
  }

  async updateFinancialEntryStatus(
    companyId: string,
    entryId: string,
    status: "pending" | "paid",
    paidAt: string | null,
    serviceHistory?: CustomerServiceHistory,
  ) {
    await this.mutate((store) => {
      const entry = store.financialEntries.find(
        (item) => item.id === entryId && item.companyId === companyId,
      );
      if (!entry) {
        throw new AppError(
          404,
          "FINANCIAL_ENTRY_NOT_FOUND",
          "Lançamento financeiro não encontrado.",
        );
      }
      entry.status = status;
      entry.paidAt = paidAt;
      if (
        serviceHistory &&
        !store.customerServiceHistory.some(
          (history) =>
            history.financialEntryId === serviceHistory.financialEntryId,
        )
      ) {
        store.customerServiceHistory.push(serviceHistory);
      }
    });
  }

  async updateFinancialEntryServiceDate(
    companyId: string,
    entryId: string,
    serviceDate: string,
    serviceHistory?: CustomerServiceHistory,
  ) {
    await this.mutate((store) => {
      const entry = store.financialEntries.find(
        (item) => item.id === entryId && item.companyId === companyId,
      );
      if (!entry) {
        throw new AppError(
          404,
          "FINANCIAL_ENTRY_NOT_FOUND",
          "Lançamento financeiro não encontrado.",
        );
      }
      entry.serviceDate = serviceDate;
      if (
        serviceHistory &&
        !store.customerServiceHistory.some(
          (history) =>
            history.financialEntryId === serviceHistory.financialEntryId,
        )
      ) {
        store.customerServiceHistory.push(serviceHistory);
      }
    });
  }

  async listCustomerServiceHistory(companyId: string, customerId: string) {
    return (await this.readStore()).customerServiceHistory
      .filter(
        (record) =>
          record.companyId === companyId && record.customerId === customerId,
      )
      .sort((left, right) =>
        right.serviceDate.localeCompare(left.serviceDate) ||
        right.paidAt.localeCompare(left.paidAt),
      );
  }

  async listServiceOrders(companyId: string) {
    const store = await this.readStore();
    const completedAtByOrder = completionTimes(store, companyId);
    return store.serviceOrders
      .filter((order) => order.companyId === companyId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map((order) => ({
        ...order,
        completedAt: order.status === "completed" ? completedAtByOrder.get(order.id) ?? null : null,
      }));
  }

  async findServiceOrder(companyId: string, orderId: string) {
    return (await this.readStore()).serviceOrders.find(
      (order) => order.id === orderId && order.companyId === companyId,
    );
  }

  async createServiceOrder(order: Omit<ServiceOrder, "number">, assignment?: TeamAssignmentUpdate) {
    return this.mutate((store) => {
      assertCompanyExists(store, order.companyId);
      if (
        !store.customers.some(
          (customer) =>
            customer.id === order.customerId &&
            customer.companyId === order.companyId,
        )
      ) {
        throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
      }
      const sequence =
        store.serviceOrders.filter(
          (existing) => existing.companyId === order.companyId,
        ).length + 1;
      const createdOrder = {
        ...order,
        number: `OS-${String(sequence).padStart(4, "0")}`,
      };
      store.serviceOrders.push(createdOrder);
      if (assignment) {
        replaceTeamAssignments(store, order.companyId, order.id, assignment.employeeIds, assignment.event);
      }
      return createdOrder;
    });
  }

  async updateServiceOrderStatus(
    companyId: string,
    orderId: string,
    status: ServiceOrder["status"],
    event: TeamOrderEvent,
  ) {
    await this.mutate((store) => {
      const order = store.serviceOrders.find(
        (item) => item.id === orderId && item.companyId === companyId,
      );
      if (!order) {
        throw new AppError(
          404,
          "SERVICE_ORDER_NOT_FOUND",
          "Ordem de serviço não encontrada.",
        );
      }
      if (order.status !== status) {
        store.teamOrderEvents.push({ ...event, previousStatus: order.status });
        order.status = status;
      }
    });
  }

  async findCompanyByTeamCode(code: string) {
    return (await this.readStore()).companies.find(
      (company) => companyTeamCode(company.id) === code,
    );
  }

  async listTeamEmployees(companyId: string) {
    return (await this.readStore()).teamEmployees.filter(
      (employee) => employee.companyId === companyId,
    );
  }

  async findTeamEmployee(companyId: string, employeeId: string) {
    return (await this.readStore()).teamEmployees.find(
      (employee) => employee.companyId === companyId && employee.id === employeeId,
    );
  }

  async findTeamEmployeeByLogin(companyId: string, login: string) {
    return (await this.readStore()).teamEmployees.find(
      (employee) =>
        employee.companyId === companyId && normalize(employee.login) === normalize(login),
    );
  }

  async createTeamEmployee(employee: TeamEmployee) {
    await this.mutate((store) => {
      assertCompanyExists(store, employee.companyId);
      if (store.teamEmployees.some((item) =>
        item.companyId === employee.companyId && normalize(item.login) === normalize(employee.login),
      )) {
        throw new ConflictError("Já existe um funcionário com este identificador.");
      }
      store.teamEmployees.push(employee);
    });
  }

  async updateTeamEmployee(employee: TeamEmployee) {
    await this.mutate((store) => {
      const index = store.teamEmployees.findIndex(
        (item) => item.companyId === employee.companyId && item.id === employee.id,
      );
      if (index < 0) throw new AppError(404, "EMPLOYEE_NOT_FOUND", "Funcionário não encontrado.");
      if (store.teamEmployees.some((item) =>
        item.companyId === employee.companyId &&
        item.id !== employee.id &&
        normalize(item.login) === normalize(employee.login),
      )) {
        throw new ConflictError("Já existe um funcionário com este identificador.");
      }
      store.teamEmployees[index] = {
        ...employee,
        passwordHash: store.teamEmployees[index]!.passwordHash,
      };
      if (employee.status === "blocked") {
        store.teamSessions = store.teamSessions.filter(
          (session) => session.companyId !== employee.companyId || session.employeeId !== employee.id,
        );
      }
    });
  }

  async resetTeamPassword(companyId: string, employeeId: string, passwordHash: string) {
    await this.mutate((store) => {
      const employee = store.teamEmployees.find(
        (item) => item.companyId === companyId && item.id === employeeId,
      );
      if (!employee) throw new AppError(404, "EMPLOYEE_NOT_FOUND", "Funcionário não encontrado.");
      employee.passwordHash = passwordHash;
      store.teamSessions = store.teamSessions.filter(
        (session) => session.companyId !== companyId || session.employeeId !== employeeId,
      );
    });
  }

  async createTeamSession(session: TeamSession, expectedPasswordHash: string) {
    await this.mutate((store) => {
      const employee = store.teamEmployees.find((item) =>
        item.companyId === session.companyId && item.id === session.employeeId &&
        item.status === "active" && item.passwordHash === expectedPasswordHash,
      );
      if (!employee) throw new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
      store.teamSessions = store.teamSessions.filter(
        (item) => Date.parse(item.expiresAt) > Date.now(),
      );
      store.teamSessions.push(session);
    });
  }

  async findTeamSession(companyId: string, sessionId: string) {
    return (await this.readStore()).teamSessions.find(
      (session) => session.companyId === companyId && session.id === sessionId,
    );
  }

  async deleteTeamSession(companyId: string, sessionId: string) {
    await this.mutate((store) => {
      store.teamSessions = store.teamSessions.filter(
        (session) => session.companyId !== companyId || session.id !== sessionId,
      );
    });
  }

  async saveTeamPushSubscription(subscription: TeamPushSubscription) {
    await this.mutate((store) => {
      const employee = store.teamEmployees.find((item) =>
        item.companyId === subscription.companyId &&
        item.id === subscription.employeeId &&
        item.status === "active",
      );
      if (!employee) throw new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
      const index = store.teamPushSubscriptions.findIndex((item) =>
        item.companyId === subscription.companyId && item.endpoint === subscription.endpoint,
      );
      if (index < 0) store.teamPushSubscriptions.push(subscription);
      else store.teamPushSubscriptions[index] = subscription;
    });
  }

  async deleteTeamPushSubscription(companyId: string, employeeId: string, endpoint: string) {
    await this.mutate((store) => {
      store.teamPushSubscriptions = store.teamPushSubscriptions.filter((item) =>
        item.companyId !== companyId || item.employeeId !== employeeId || item.endpoint !== endpoint,
      );
    });
  }

  async listTeamPushSubscriptions(companyId: string, employeeIds: string[]) {
    if (employeeIds.length === 0) return [];
    const store = await this.readStore();
    const activeEmployeeIds = new Set(store.teamEmployees
      .filter((employee) => employee.companyId === companyId && employee.status === "active")
      .map((employee) => employee.id));
    return store.teamPushSubscriptions.filter((subscription) =>
      subscription.companyId === companyId &&
      activeEmployeeIds.has(subscription.employeeId) &&
      employeeIds.includes(subscription.employeeId),
    );
  }

  async listTeamOrderAssignments(companyId: string, orderId: string) {
    const store = await this.readStore();
    assertTeamOrderExists(store, companyId, orderId);
    return store.teamAssignments
      .filter((item) => item.companyId === companyId && item.orderId === orderId)
      .map((item) => item.employeeId);
  }

  async setTeamOrderAssignments(
    companyId: string,
    orderId: string,
    employeeIds: string[],
    event: TeamOrderEvent,
  ) {
    await this.mutate((store) => {
      replaceTeamAssignments(store, companyId, orderId, employeeIds, event);
    });
  }

  async listTeamOrders(companyId: string, employeeId: string) {
    const store = await this.readStore();
    activeTeamEmployee(store, companyId, employeeId);
    const completedAtByOrder = completionTimes(store, companyId);
    return store.serviceOrders.filter((order) =>
      order.companyId === companyId &&
      store.teamAssignments.some((item) =>
        item.companyId === companyId && item.orderId === order.id && item.employeeId === employeeId,
      ),
    ).map((order) => {
      const assigned = new Set(store.teamAssignments
        .filter((item) => item.companyId === companyId && item.orderId === order.id)
        .map((item) => item.employeeId));
      const responsibleNames = store.teamEmployees
        .filter((item) => item.companyId === companyId && assigned.has(item.id))
        .map((item) => item.name)
        .sort((left, right) => left.localeCompare(right));
      return {
        ...order, responsibleNames,
        completedAt: order.status === "completed" ? completedAtByOrder.get(order.id) ?? null : null,
      };
    });
  }

  async listTeamOrderEvents(companyId: string, orderId: string, employeeId?: string) {
    const store = await this.readStore();
    assertTeamOrderExists(store, companyId, orderId);
    if (employeeId) assertTeamOrderAccess(store, companyId, orderId, employeeId);
    return store.teamOrderEvents.filter(
      (item) => item.companyId === companyId && item.orderId === orderId,
    ).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async getTeamAttendance(companyId: string, orderId: string, employeeId?: string) {
    const store = await this.readStore();
    assertTeamOrderExists(store, companyId, orderId);
    if (employeeId) assertTeamOrderAccess(store, companyId, orderId, employeeId);
    return store.teamAttendances.find((item) => item.companyId === companyId && item.orderId === orderId) ?? null;
  }

  async saveTeamAttendance(
    attendance: Omit<TeamAttendance, "closures">, previousRevision: string | null, employeeId: string,
    sessionId: string, closure: AttendanceClosureInput | null, eventId: string, statusEventId: string, now: string,
  ) {
    return this.mutate((store) => {
      const { companyId, orderId } = attendance;
      const employee = assertTeamOrderAccess(store, companyId, orderId, employeeId);
      if (!store.teamSessions.some((session) =>
        session.companyId === companyId && session.employeeId === employeeId &&
        session.id === sessionId && Date.parse(session.expiresAt) > Date.parse(now),
      )) throw new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
      const order = assertTeamOrderExists(store, companyId, orderId);
      if (!employee.permissions.addNotes || (closure && !employee.permissions.updateStatus)) {
        throw new AppError(403, "PERMISSION_DENIED", "Você não possui permissão para esta ação.");
      }
      if (order.status !== "in_progress") {
        throw new AppError(409, "INVALID_STATUS_TRANSITION", "O atendimento só pode ser salvo enquanto a OS estiver em andamento.");
      }
      const index = store.teamAttendances.findIndex((item) => item.companyId === companyId && item.orderId === orderId);
      if ((index < 0 ? null : store.teamAttendances[index]!.revision) !== previousRevision) {
        throw new ConflictError("O atendimento foi alterado por outra pessoa. Atualize a página antes de salvar.");
      }
      const closures = index < 0 ? [] : store.teamAttendances[index]!.closures;
      const updated: TeamAttendance = {
        ...attendance,
        closures: closure ? [...closures, {
          ...closure, id: statusEventId, description: attendance.description,
          employeeId, employeeName: employee.name, closedAt: now,
        }] : closures,
      };
      if (index < 0) store.teamAttendances.push(updated);
      else store.teamAttendances[index] = updated;
      store.teamOrderEvents.push({
        id: eventId, companyId, orderId, actorId: employeeId, actorType: "employee",
        actorName: employee.name, kind: "note", previousStatus: null, newStatus: null,
        note: "Atendimento salvo.", createdAt: now,
      });
      if (closure) {
        store.teamOrderEvents.push({
          id: statusEventId, companyId, orderId, actorId: employeeId, actorType: "employee",
          actorName: employee.name, kind: "status", previousStatus: order.status,
          newStatus: "completed", note: null, createdAt: now,
        });
        order.status = "completed";
        order.warrantyDays = closure.warrantyDays;
      }
      return updated;
    });
  }

  async saveManagedTeamAttendance(
    attendance: Omit<TeamAttendance, "closures">,
    previousRevision: string | null,
    actor: { id: string; login: string },
    closure: AttendanceClosureInput | null,
    eventId: string,
    statusEventId: string,
    now: string,
  ) {
    return this.mutate((store) => {
      const { companyId, orderId } = attendance;
      const order = assertTeamOrderExists(store, companyId, orderId);
      if (order.status === "completed" || order.status === "cancelled") {
        throw new AppError(409, "INVALID_STATUS_TRANSITION", "Não é possível registrar atendimento em uma OS encerrada.");
      }
      const index = store.teamAttendances.findIndex(
        (item) => item.companyId === companyId && item.orderId === orderId,
      );
      if ((index < 0 ? null : store.teamAttendances[index]!.revision) !== previousRevision) {
        throw new ConflictError("O atendimento foi alterado por outra pessoa. Atualize a página antes de salvar.");
      }
      const closures = index < 0 ? [] : store.teamAttendances[index]!.closures;
      const updated: TeamAttendance = {
        ...attendance,
        closures: closure ? [...closures, {
          ...closure,
          id: statusEventId,
          description: attendance.description,
          employeeId: actor.id,
          employeeName: actor.login,
          closedAt: now,
        }] : closures,
      };
      if (index < 0) store.teamAttendances.push(updated);
      else store.teamAttendances[index] = updated;
      store.teamOrderEvents.push({
        id: eventId,
        companyId,
        orderId,
        actorId: actor.id,
        actorType: "client",
        actorName: actor.login,
        kind: "note",
        previousStatus: null,
        newStatus: null,
        note: "Atendimento salvo pela operação.",
        createdAt: now,
      });
      if (closure) {
        store.teamOrderEvents.push({
          id: statusEventId,
          companyId,
          orderId,
          actorId: actor.id,
          actorType: "client",
          actorName: actor.login,
          kind: "status",
          previousStatus: order.status,
          newStatus: "completed",
          note: null,
          createdAt: now,
        });
        order.status = "completed";
        order.warrantyDays = closure.warrantyDays;
      }
      return updated;
    });
  }

  async updateTeamOrder(
    companyId: string,
    employeeId: string,
    sessionId: string,
    orderId: string,
    action: { status: ServiceOrder["status"] } | { note: string },
    eventId: string,
    now: string,
  ) {
    await this.mutate((store) => {
      const employee = assertTeamOrderAccess(store, companyId, orderId, employeeId);
      if (!store.teamSessions.some((session) =>
        session.companyId === companyId && session.employeeId === employeeId &&
        session.id === sessionId && Date.parse(session.expiresAt) > Date.parse(now),
      )) {
        throw new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
      }
      const order = assertTeamOrderExists(store, companyId, orderId);
      const isStatus = "status" in action;
      if ((isStatus && !employee.permissions.updateStatus) || (!isStatus && !employee.permissions.addNotes)) {
        throw new AppError(403, "PERMISSION_DENIED", "Você não possui permissão para esta ação.");
      }
      if (isStatus && action.status === "completed") {
        throw new AppError(409, "ATTENDANCE_REQUIRED", "Para encerrar a OS, salve o atendimento e colete a assinatura do cliente.");
      }
      if (isStatus && !isTeamStatusTransition(order.status, action.status)) {
        throw new AppError(409, "INVALID_STATUS_TRANSITION", "Não é possível realizar esta alteração de status.");
      }
      store.teamOrderEvents.push({
        id: eventId, companyId, orderId, actorId: employeeId,
        actorType: "employee", actorName: employee.name,
        kind: isStatus ? "status" : "note",
        previousStatus: isStatus ? order.status : null,
        newStatus: isStatus ? action.status : null,
        note: isStatus ? null : action.note,
        createdAt: now,
      });
      if (isStatus) order.status = action.status;
    });
  }

  async listAppointments(companyId: string) {
    return (await this.readStore()).appointments
      .filter((appointment) => appointment.companyId === companyId)
      .sort((left, right) =>
        `${left.date}T${left.time}`.localeCompare(`${right.date}T${right.time}`),
      );
  }

  async createAppointment(appointment: Appointment) {
    await this.mutate((store) => {
      assertCompanyExists(store, appointment.companyId);
      if (
        !store.customers.some(
          (customer) =>
            customer.id === appointment.customerId &&
            customer.companyId === appointment.companyId,
        )
      ) {
        throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
      }
      store.appointments.push(appointment);
    });
  }

  async listInventoryItems(companyId: string) {
    return (await this.readStore()).inventoryItems
      .filter((item) => item.companyId === companyId)
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  async createInventoryItem(
    item: InventoryItem,
    initialMovement: InventoryMovement | undefined,
  ) {
    await this.mutate((store) => {
      assertCompanyExists(store, item.companyId);
      if (
        store.inventoryItems.some(
          (existing) =>
            existing.companyId === item.companyId &&
            normalize(existing.name) === normalize(item.name),
        )
      ) {
        throw new ConflictError(
          "Já existe um item com este nome no estoque desta empresa.",
        );
      }
      store.inventoryItems.push(item);
      if (initialMovement) {
        store.inventoryMovements.push(initialMovement);
      }
    });
  }

  async listInventoryMovements(companyId: string) {
    return (await this.readStore()).inventoryMovements
      .filter((movement) => movement.companyId === companyId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async listServiceOrderMaterials(companyId: string) {
    return (await this.readStore()).serviceOrderMaterials.filter(
      (material) => material.companyId === companyId,
    );
  }

  async createInventoryMovement(
    companyId: string,
    itemId: string,
    movement: InventoryMovement,
  ) {
    await this.mutate((store) => {
      const item = store.inventoryItems.find(
        (existing) =>
          existing.id === itemId && existing.companyId === companyId,
      );
      if (!item) {
        throw new AppError(404, "INVENTORY_ITEM_NOT_FOUND", "Item não encontrado.");
      }
      if (movement.kind === "out" && movement.quantity > item.quantity) {
        throw new AppError(
          409,
          "INSUFFICIENT_STOCK",
          "A quantidade de saída excede o estoque disponível.",
        );
      }
      item.quantity += movement.kind === "in" ? movement.quantity : -movement.quantity;
      store.inventoryMovements.push(movement);
    });
  }

  private async readStore() {
    await this.ensureInitialized();
    let raw: string;
    try {
      raw = await readFile(this.filePath, "utf8");
    } catch {
      throw new AppError(
        500,
        "STORE_READ_FAILED",
        "Não foi possível ler o armazenamento local.",
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new AppError(
        500,
        "STORE_INVALID",
        "O armazenamento local está inválido.",
      );
    }

    const result = dataStoreSchema.safeParse(parsed);
    if (!result.success) {
      throw new AppError(
        500,
        "STORE_INVALID",
        "O armazenamento local não corresponde ao formato esperado.",
      );
    }
    return result.data;
  }

  private async mutate<T>(operation: (store: DataStore) => T): Promise<T> {
    const pending = this.writeQueue.then(async () => {
      const store = await this.readStore();
      const result = operation(store);
      await this.writeStore(store);
      return result;
    });
    this.writeQueue = pending.then(
      () => undefined,
      () => undefined,
    );
    return pending;
  }

  private async ensureInitialized() {
    if (!this.initialized) {
      this.initialized = (async () => {
        await mkdir(path.dirname(this.filePath), { recursive: true });
        try {
          await readFile(this.filePath);
        } catch (error) {
          if (!isMissingFileError(error)) {
            throw new AppError(
              500,
              "STORE_INIT_FAILED",
              "Não foi possível inicializar o armazenamento local.",
            );
          }
          await this.writeStore(newDataStore());
        }
      })();
    }
    await this.initialized;
  }

  private async writeStore(store: DataStore) {
    const directory = path.dirname(this.filePath);
    await mkdir(directory, { recursive: true });
    const temporaryPath = path.join(
      directory,
      `${path.basename(this.filePath)}.${process.pid}.${randomUUID()}.tmp`,
    );
    try {
      await writeFile(temporaryPath, `${JSON.stringify(store, null, 2)}\n`, {
        encoding: "utf8",
        mode: 0o600,
      });
      await rename(temporaryPath, this.filePath);
    } catch {
      throw new AppError(
        500,
        "STORE_WRITE_FAILED",
        "Não foi possível salvar o armazenamento local.",
      );
    }
  }
}

function completionTimes(store: DataStore, companyId: string) {
  const completedAtByOrder = new Map<string, string>();
  for (const event of store.teamOrderEvents) {
    if (event.companyId === companyId && event.kind === "status" && event.newStatus === "completed") {
      const previous = completedAtByOrder.get(event.orderId);
      if (!previous || event.createdAt > previous) completedAtByOrder.set(event.orderId, event.createdAt);
    }
  }
  return completedAtByOrder;
}

function activeTeamEmployee(store: DataStore, companyId: string, employeeId: string) {
  const employee = store.teamEmployees.find((item) =>
    item.companyId === companyId && item.id === employeeId && item.status === "active",
  );
  if (!employee) throw new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
  return employee;
}

function assertTeamOrderExists(store: DataStore, companyId: string, orderId: string) {
  const order = store.serviceOrders.find(
    (item) => item.companyId === companyId && item.id === orderId,
  );
  if (!order) throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
  return order;
}

function replaceTeamAssignments(
  store: DataStore, companyId: string, orderId: string, employeeIds: string[], event: TeamOrderEvent,
) {
  assertTeamOrderExists(store, companyId, orderId);
  if (employeeIds.some((id) => !store.teamEmployees.some((employee) =>
    employee.companyId === companyId && employee.id === id && employee.status === "active",
  ))) {
    throw new AppError(400, "EMPLOYEE_INVALID", "Selecione funcionários ativos da empresa.");
  }
  store.teamAssignments = store.teamAssignments.filter(
    (item) => item.companyId !== companyId || item.orderId !== orderId,
  );
  store.teamAssignments.push(...employeeIds.map((employeeId) => ({ companyId, orderId, employeeId })));
  store.teamOrderEvents.push(event);
}

function assertTeamOrderAccess(store: DataStore, companyId: string, orderId: string, employeeId: string) {
  const employee = activeTeamEmployee(store, companyId, employeeId);
  if (!store.teamAssignments.some((item) =>
    item.companyId === companyId && item.orderId === orderId && item.employeeId === employeeId,
  )) {
    throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
  }
  return employee;
}

function assertCompanyExists(store: DataStore, companyId: string) {
  if (!store.companies.some((company) => company.id === companyId)) {
    throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
  }
}

function assertUniqueClientIdentity(store: DataStore, user: CompanyUser) {
  if (
    store.users.some(
      (existing) =>
        normalize(existing.login) === normalize(user.login) ||
        normalize(existing.email) === normalize(user.email) ||
        normalize(existing.login) === normalize(user.email) ||
        normalize(existing.email) === normalize(user.login),
    )
  ) {
    throw new ConflictError(
      "Já existe um usuário empresarial com este login ou e-mail.",
    );
  }
}

function revokeCompanySessions(
  store: DataStore,
  companyId: string,
  revokedAt: string,
) {
  const companyUserIds = new Set(
    store.users
      .filter((user) => user.companyId === companyId)
      .map((user) => user.id),
  );
  for (const session of store.sessions) {
    if (
      session.principalType === "client" &&
      companyUserIds.has(session.principalId) &&
      !session.revokedAt
    ) {
      session.revokedAt = revokedAt;
    }
  }
}

function revokePrincipalSessions(
  store: DataStore,
  principalId: string,
  principalType: AuthSession["principalType"],
  revokedAt: string,
) {
  for (const session of store.sessions) {
    if (
      session.principalId === principalId &&
      session.principalType === principalType &&
      !session.revokedAt
    ) {
      session.revokedAt = revokedAt;
    }
  }
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("en-US");
}

function isMissingFileError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
