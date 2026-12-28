import { createHash, randomUUID } from "node:crypto";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import {
  AppError,
  ConflictError,
} from "../domain/errors.js";
import type {
  AccountStatus,
  AdminAccount,
  AuthSession,
  Company,
  CompanyUser,
  CompanyWithUsers,
  DataStore,
} from "../domain/models.js";
import type { PasswordResetToken } from "../domain/models.js";
import type {
  Appointment,
  Customer,
  CustomerServiceHistory,
  FinancialEntry,
  InventoryItem,
  InventoryMovement,
  ServiceOrder,
  ServiceOrderMaterial,
} from "../domain/operations.js";
import type { CreateServiceOrderMaterial } from "../domain/operations.js";
import { applyControlPlaneMigrations, applyTenantMigrations } from "../database/schema.js";
import type { ApplicationRepository } from "./ApplicationRepository.js";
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

type AccountRow = QueryResultRow & {
  id: string;
  login: string;
  email: string;
  password_hash: string;
  status: string;
  created_at: Date | string;
};

type CompanyRow = QueryResultRow & {
  id: string;
  name: string;
  email: string;
  segment: Company["segment"];
  logo_data_url: string | null;
  status: string;
  database_name: string;
  team_session_version: number;
  created_at: Date | string;
};

type ClientUserRow = AccountRow & {
  company_id: string;
  must_change_password: boolean;
  last_seen_at: Date | string | null;
};

type TeamEmployeeRow = QueryResultRow & {
  id: string;
  name: string;
  login: string;
  job_title: string;
  password_hash: string;
  status: "active" | "blocked";
  view_all_orders: boolean;
  update_status: boolean;
  add_notes: boolean;
  created_at: Date | string;
};

type TeamEventRow = QueryResultRow & {
  id: string;
  order_id: string;
  actor_id: string;
  actor_type: TeamOrderEvent["actorType"];
  actor_name: string;
  kind: TeamOrderEvent["kind"];
  previous_status: TeamOrderEvent["previousStatus"];
  new_status: TeamOrderEvent["newStatus"];
  note: string | null;
  created_at: Date | string;
};

type SessionRow = QueryResultRow & {
  id: string;
  principal_type: string;
  principal_id: string;
  company_id: string | null;
  refresh_token_hash: string;
  expires_at: Date | string;
  revoked_at: Date | string | null;
  created_at: Date | string;
};

type TenantRow = QueryResultRow & {
  id: string;
  created_at: Date | string;
};

export type PostgresRepositoryOptions = {
  databaseUrl: string;
  provisioningUrl: string;
};

export class PostgresRepository implements ApplicationRepository {
  private readonly controlPool: Pool;
  private readonly provisioningPool: Pool;
  private readonly tenantPools = new Map<string, Pool>();
  private readonly databaseUrl: URL;
  private readonly applicationRole: string;
  private initialized?: Promise<void>;

  constructor(options: PostgresRepositoryOptions) {
    this.databaseUrl = new URL(options.databaseUrl);
    this.applicationRole = decodeURIComponent(this.databaseUrl.username);
    if (!this.applicationRole) {
      throw new Error("DATABASE_URL deve incluir o usuário PostgreSQL.");
    }

    this.controlPool = new Pool({
      connectionString: options.databaseUrl,
      application_name: "gelar-nexvg-control-plane",
      max: 10,
    });
    this.provisioningPool = new Pool({
      connectionString: options.provisioningUrl,
      application_name: "gelar-nexvg-provisioner",
      max: 2,
    });
  }

  async initialize() {
    if (!this.initialized) {
      this.initialized = applyControlPlaneMigrations(this.controlPool);
    }
    await this.initialized;
  }

  async close() {
    await Promise.all([
      this.controlPool.end(),
      this.provisioningPool.end(),
      ...Array.from(this.tenantPools.values(), (pool) => pool.end()),
    ]);
  }

  async countAdmins() {
    await this.initialize();
    const result = await this.controlPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM admins",
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async findAdminByLogin(login: string) {
    await this.initialize();
    const result = await this.controlPool.query<AccountRow>(
      `SELECT id, login, email, password_hash, status, created_at
       FROM admins
       WHERE lower(btrim(login)) = $1 OR lower(btrim(email)) = $1
       LIMIT 1`,
      [normalize(login)],
    );
    return result.rows[0] ? mapAdmin(result.rows[0]) : undefined;
  }

  async findAdminById(id: string) {
    await this.initialize();
    const result = await this.controlPool.query<AccountRow>(
      `SELECT id, login, email, password_hash, status, created_at
       FROM admins WHERE id = $1`,
      [id],
    );
    return result.rows[0] ? mapAdmin(result.rows[0]) : undefined;
  }

  async createAdmin(admin: AdminAccount) {
    await this.initialize();
    try {
      await this.controlPool.query(
        `INSERT INTO admins (id, login, email, password_hash, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          admin.id,
          admin.login,
          admin.email,
          admin.passwordHash,
          admin.status,
          admin.createdAt,
        ],
      );
    } catch (error) {
      throwIfUniqueViolation(error, "Já existe um administrador com este login ou e-mail.");
      throw error;
    }
  }


  async findClientUserByLogin(login: string) {
    await this.initialize();
    const result = await this.controlPool.query<ClientUserRow>(
      `SELECT u.id, u.company_id, u.login, u.email, u.password_hash,
              u.status, u.must_change_password, u.last_seen_at, u.created_at
       FROM client_user_identifiers i
       JOIN client_users u ON u.id = i.user_id
       WHERE i.identifier = $1`,
      [normalize(login)],
    );
    return result.rows[0] ? mapClientUser(result.rows[0]) : undefined;
  }

  async findClientUserByEmail(email: string) {
    await this.initialize();
    const result = await this.controlPool.query<ClientUserRow>(
      `SELECT id, company_id, login, email, password_hash, status,
              must_change_password, last_seen_at, created_at
       FROM client_users WHERE lower(btrim(email)) = $1 LIMIT 1`,
      [normalize(email)],
    );
    return result.rows[0] ? mapClientUser(result.rows[0]) : undefined;
  }

  async findClientUserById(id: string) {
    await this.initialize();
    const result = await this.controlPool.query<ClientUserRow>(
      `SELECT id, company_id, login, email, password_hash, status,
              must_change_password, last_seen_at, created_at
       FROM client_users WHERE id = $1`,
      [id],
    );
    return result.rows[0] ? mapClientUser(result.rows[0]) : undefined;
  }

  async updateClientLastSeen(id: string, lastSeenAt: string) {
    await this.initialize();
    const result = await this.controlPool.query(
      "UPDATE client_users SET last_seen_at = $2 WHERE id = $1",
      [id, lastSeenAt],
    );
    if (result.rowCount === 0) {
      throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
    }
  }

  async createCompanyWithOwner(company: Company, user: CompanyUser) {
    await this.initialize();
    const databaseName = tenantDatabaseName(company.id);
    const { pool, created } = await this.provisionTenantDatabase(databaseName);

    try {
      await withTransaction(this.controlPool, async (client) => {
        await client.query(
          `INSERT INTO companies (
            id, name, email, segment, logo_data_url, status, database_name, created_at, team_code
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            company.id,
            company.name,
            company.email,
            company.segment,
            company.logoDataUrl,
            company.status,
            databaseName,
            company.createdAt,
            companyTeamCode(company.id),
          ],
        );
        await insertClientUser(client, user);
      });
    } catch (error) {
      if (created) {
        await this.dropTenantDatabase(databaseName, pool);
      }
      throwIfUniqueViolation(error, "Já existe um usuário empresarial com este login ou e-mail.");
      throw error;
    }
  }

  async createCompanyUser(user: CompanyUser) {
    await this.initialize();
    try {
      await withTransaction(this.controlPool, (client) =>
        insertClientUser(client, user),
      );
    } catch (error) {
      throwIfUniqueViolation(error, "Já existe um usuário empresarial com este login ou e-mail.");
      throw error;
    }
  }

  async listCompaniesWithUsers(): Promise<CompanyWithUsers[]> {
    await this.initialize();
    const [companyResult, userResult] = await Promise.all([
      this.controlPool.query<CompanyRow>(
        `SELECT id, name, email, segment, logo_data_url, status, database_name, created_at, team_session_version
         FROM companies ORDER BY created_at DESC`,
      ),
      this.controlPool.query<ClientUserRow>(
        `SELECT id, company_id, login, email, password_hash, status,
                must_change_password, last_seen_at, created_at
         FROM client_users ORDER BY created_at`,
      ),
    ]);
    const usersByCompany = new Map<string, CompanyUser[]>();
    for (const row of userResult.rows) {
      const user = mapClientUser(row);
      const users = usersByCompany.get(user.companyId) ?? [];
      users.push(user);
      usersByCompany.set(user.companyId, users);
    }
    return companyResult.rows.map((row) => ({
      company: mapCompany(row),
      users: usersByCompany.get(row.id) ?? [],
    }));
  }

  async findCompanyById(id: string) {
    await this.initialize();
    const result = await this.controlPool.query<CompanyRow>(
      `SELECT id, name, email, segment, logo_data_url, status, database_name, created_at, team_session_version
       FROM companies WHERE id = $1`,
      [id],
    );
    return result.rows[0] ? mapCompany(result.rows[0]) : undefined;
  }

  async updateCompanyProfile(
    id: string,
    profile: Pick<Company, "name" | "email" | "segment" | "logoDataUrl">,
  ) {
    await this.initialize();
    const result = await this.controlPool.query(
      `UPDATE companies
       SET name = $2, email = $3, segment = $4, logo_data_url = $5
       WHERE id = $1`,
      [id, profile.name, profile.email, profile.segment, profile.logoDataUrl],
    );
    if (result.rowCount === 0) {
      throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
    }
  }

  async updateCompanyStatus(id: string, status: AccountStatus) {
    await this.initialize();
    await withTransaction(this.controlPool, async (client) => {
      const result = await client.query(
        `UPDATE companies SET status = $2,
         team_session_version = team_session_version + CASE WHEN $2 = 'blocked' THEN 1 ELSE 0 END
         WHERE id = $1`,
        [id, status],
      );
      if (result.rowCount === 0) {
        throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
      }
      if (status === "blocked") {
        await client.query(
          `UPDATE auth_sessions SET revoked_at = $2
           WHERE principal_type = 'client' AND company_id = $1 AND revoked_at IS NULL`,
          [id, new Date().toISOString()],
        );
      }
    });
  }

  async deleteCompany(id: string) {
    await this.initialize();
    await withTransaction(this.controlPool, async (client) => {
      const result = await client.query<{ database_name: string }>(
        "SELECT database_name FROM companies WHERE id = $1 FOR UPDATE",
        [id],
      );
      const databaseName = result.rows[0]?.database_name;
      if (!databaseName) {
        throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
      }
      assertTenantDatabaseName(databaseName);

      await this.dropTenantDatabase(databaseName);
      await client.query("DELETE FROM auth_sessions WHERE company_id = $1", [
        id,
      ]);
      await client.query("DELETE FROM client_users WHERE company_id = $1", [
        id,
      ]);
      await client.query("DELETE FROM companies WHERE id = $1", [id]);
    });
  }

  async updateUserStatus(id: string, status: AccountStatus) {
    await this.initialize();
    await withTransaction(this.controlPool, async (client) => {
      const result = await client.query(
        "UPDATE client_users SET status = $2 WHERE id = $1",
        [id, status],
      );
      if (result.rowCount === 0) {
        throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
      }
      if (status === "blocked") {
        await client.query(
          `UPDATE auth_sessions SET revoked_at = $2
           WHERE principal_type = 'client' AND principal_id = $1 AND revoked_at IS NULL`,
          [id, new Date().toISOString()],
        );
      }
    });
  }

  async updateUserPassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
  ) {
    await this.initialize();
    await withTransaction(this.controlPool, async (client) => {
      const result = await client.query(
        `UPDATE client_users
         SET password_hash = $2, must_change_password = $3
         WHERE id = $1`,
        [id, passwordHash, mustChangePassword],
      );
      if (result.rowCount === 0) {
        throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
      }
      await client.query(
        `UPDATE auth_sessions SET revoked_at = $2
         WHERE principal_type = 'client' AND principal_id = $1 AND revoked_at IS NULL`,
        [id, new Date().toISOString()],
      );
    });
  }

  async createPasswordResetToken(token: PasswordResetToken) {
    await this.initialize();
    await this.controlPool.query(
      `INSERT INTO password_reset_tokens (
         id, user_id, token_hash, expires_at, created_at
       ) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE SET
         id = EXCLUDED.id,
         token_hash = EXCLUDED.token_hash,
         expires_at = EXCLUDED.expires_at,
         created_at = EXCLUDED.created_at`,
      [
        token.id,
        token.userId,
        token.tokenHash,
        token.expiresAt,
        token.createdAt,
      ],
    );
  }

  async resetClientPassword(
    tokenHash: string,
    passwordHash: string,
    now: string,
  ) {
    await this.initialize();
    return withTransaction(this.controlPool, async (client) => {
      const tokenResult = await client.query<{ user_id: string }>(
        `SELECT token.user_id
         FROM password_reset_tokens token
         JOIN client_users user_account ON user_account.id = token.user_id
         JOIN companies company ON company.id = user_account.company_id
         WHERE token.token_hash = $1
           AND token.expires_at > $2
           AND user_account.status = 'active'
           AND company.status = 'active'
         FOR UPDATE OF token, user_account, company`,
        [tokenHash, now],
      );
      const userId = tokenResult.rows[0]?.user_id;
      if (!userId) {
        return false;
      }

      await client.query(
        `UPDATE client_users
         SET password_hash = $2, must_change_password = false
         WHERE id = $1`,
        [userId, passwordHash],
      );
      await client.query(
        `UPDATE auth_sessions SET revoked_at = $2
         WHERE principal_type = 'client' AND principal_id = $1
           AND revoked_at IS NULL`,
        [userId, now],
      );
      await client.query(
        "DELETE FROM password_reset_tokens WHERE user_id = $1",
        [userId],
      );
      return true;
    });
  }

  async findSessionById(id: string) {
    await this.initialize();
    const result = await this.controlPool.query<SessionRow>(
      `SELECT id, principal_type, principal_id, company_id,
              refresh_token_hash, expires_at, revoked_at, created_at
       FROM auth_sessions WHERE id = $1`,
      [id],
    );
    return result.rows[0] ? mapSession(result.rows[0]) : undefined;
  }

  async findSessionByRefreshHash(hash: string) {
    await this.initialize();
    const result = await this.controlPool.query<SessionRow>(
      `SELECT id, principal_type, principal_id, company_id,
              refresh_token_hash, expires_at, revoked_at, created_at
       FROM auth_sessions WHERE refresh_token_hash = $1`,
      [hash],
    );
    return result.rows[0] ? mapSession(result.rows[0]) : undefined;
  }

  async createSession(session: AuthSession) {
    await this.initialize();
    await this.controlPool.query(
      `INSERT INTO auth_sessions (
         id, principal_type, principal_id, company_id, refresh_token_hash,
         expires_at, revoked_at, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        session.id,
        session.principalType,
        session.principalId,
        session.companyId,
        session.refreshTokenHash,
        session.expiresAt,
        session.revokedAt,
        session.createdAt,
      ],
    );
  }

  async rotateSession(
    id: string,
    currentRefreshTokenHash: string,
    refreshTokenHash: string,
    expiresAt: string,
  ) {
    await this.initialize();
    const result = await this.controlPool.query(
      `UPDATE auth_sessions
       SET refresh_token_hash = $3, expires_at = $4
       WHERE id = $1 AND refresh_token_hash = $2 AND revoked_at IS NULL`,
      [id, currentRefreshTokenHash, refreshTokenHash, expiresAt],
    );
    if (result.rowCount === 0) {
      throw new AppError(401, "SESSION_INVALID", "Sessão inválida.");
    }
  }

  async revokeSession(id: string, revokedAt: string) {
    await this.initialize();
    await this.controlPool.query(
      `UPDATE auth_sessions SET revoked_at = $2
       WHERE id = $1 AND revoked_at IS NULL`,
      [id, revokedAt],
    );
  }

  async revokeSessionsForPrincipal(
    principalId: string,
    principalType: AuthSession["principalType"],
    revokedAt: string,
  ) {
    await this.initialize();
    await this.controlPool.query(
      `UPDATE auth_sessions SET revoked_at = $3
       WHERE principal_id = $1 AND principal_type = $2 AND revoked_at IS NULL`,
      [principalId, principalType, revokedAt],
    );
  }

  async listCustomers(companyId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<CustomerRow>(
      "SELECT * FROM customers ORDER BY name",
    );
    return result.rows.map((row) => mapCustomer(row, companyId));
  }

  async findCustomer(companyId: string, customerId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<CustomerRow>(
      "SELECT * FROM customers WHERE id = $1",
      [customerId],
    );
    return result.rows[0]
      ? mapCustomer(result.rows[0], companyId)
      : undefined;
  }

  async createCustomer(customer: Customer) {
    const pool = await this.tenantPool(customer.companyId);
    try {
      await pool.query(
        `INSERT INTO customers (
          id, name, email, phone, document, address, number, neighborhood,
          city, vehicle_plate, vehicle_make, vehicle_model, vehicle_year,
          vehicle_color, notes, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          customer.id,
          customer.name,
          customer.email,
          customer.phone,
          customer.document,
          customer.address,
          customer.number,
          customer.neighborhood,
          customer.city,
          customer.vehiclePlate,
          customer.vehicleMake,
          customer.vehicleModel,
          customer.vehicleYear,
          customer.vehicleColor,
          customer.notes,
          customer.createdAt,
        ],
      );
    } catch (error) {
      throwIfUniqueViolation(error, "Já existe um cliente com este e-mail ou documento nesta empresa.");
      throw error;
    }
  }

  async updateCustomer(customer: Customer) {
    const pool = await this.tenantPool(customer.companyId);
    try {
      const result = await pool.query(
        `UPDATE customers SET
          name = $2, email = $3, phone = $4, document = $5, address = $6,
          number = $7, neighborhood = $8, city = $9, vehicle_plate = $10,
          vehicle_make = $11, vehicle_model = $12, vehicle_year = $13,
          vehicle_color = $14, notes = $15
        WHERE id = $1`,
        [
          customer.id,
          customer.name,
          customer.email,
          customer.phone,
          customer.document,
          customer.address,
          customer.number,
          customer.neighborhood,
          customer.city,
          customer.vehiclePlate,
          customer.vehicleMake,
          customer.vehicleModel,
          customer.vehicleYear,
          customer.vehicleColor,
          customer.notes,
        ],
      );
      if (!result.rowCount) {
        throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
      }
    } catch (error) {
      throwIfUniqueViolation(error, "Já existe um cliente com este e-mail ou documento nesta empresa.");
      throw error;
    }
  }

  async listFinancialEntries(companyId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<FinancialEntryRow>(
      "SELECT * FROM financial_entries ORDER BY created_at DESC",
    );
    return result.rows.map((row) => mapFinancialEntry(row, companyId));
  }

  async findFinancialEntry(companyId: string, entryId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<FinancialEntryRow>(
      "SELECT * FROM financial_entries WHERE id = $1",
      [entryId],
    );
    return result.rows[0]
      ? mapFinancialEntry(result.rows[0], companyId)
      : undefined;
  }

  async createFinancialEntry(
    entry: FinancialEntry,
    materials: CreateServiceOrderMaterial[],
  ) {
    const pool = await this.tenantPool(entry.companyId);
    await withTransaction(pool, async (client) => {
      if (entry.customerId) {
        await ensureCustomerExists(client, entry.customerId);
      }

      const orderId = materials[0]?.serviceOrderId;
      const orderResult = orderId
        ? await client.query<{ number: string }>(
            "SELECT number FROM service_orders WHERE id = $1",
            [orderId],
          )
        : undefined;
      const orderNumber = orderResult?.rows[0]?.number;
      if (materials.length > 0 && !orderNumber) {
        throw new AppError(
          404,
          "SERVICE_ORDER_NOT_FOUND",
          "Ordem de serviço não encontrada.",
        );
      }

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
      const inventory = new Map<
        string,
        { quantity: number; unitCost: number }
      >();
      for (const itemId of [...requiredQuantities.keys()].sort()) {
        const result = await client.query<{
          quantity: string;
          unit_cost: string;
        }>(
          `SELECT quantity::text AS quantity, unit_cost::text AS unit_cost
           FROM inventory_items WHERE id = $1 FOR UPDATE`,
          [itemId],
        );
        const item = result.rows[0];
        if (!item) {
          throw new AppError(
            404,
            "INVENTORY_ITEM_NOT_FOUND",
            "Item não encontrado no estoque.",
          );
        }
        const quantity = Number(item.quantity);
        const required = requiredQuantities.get(itemId)!;
        if (required > quantity) {
          throw new AppError(
            409,
            "INSUFFICIENT_STOCK",
            "A quantidade de material utilizada excede o estoque disponível.",
          );
        }
        inventory.set(itemId, {
          quantity,
          unitCost: Number(item.unit_cost),
        });
      }

      await insertFinancialEntry(client, entry);
      const remainingQuantities = new Map(
        [...inventory].map(([itemId, item]) => [itemId, item.quantity]),
      );
      for (const material of materials) {
        const item = inventory.get(material.itemId)!;
        const remainingQuantity = Number(
          (
            remainingQuantities.get(material.itemId)! -
            material.quantity
          ).toFixed(3),
        );
        remainingQuantities.set(material.itemId, remainingQuantity);
        await client.query(
          "UPDATE inventory_items SET quantity = $2 WHERE id = $1",
          [material.itemId, remainingQuantity],
        );
        await insertInventoryMovement(client, {
          id: randomUUID(),
          companyId: entry.companyId,
          itemId: material.itemId,
          kind: "out",
          quantity: material.quantity,
          reference: `Consumo de material - ${orderNumber}`,
          createdAt: entry.createdAt,
        });
        await insertServiceOrderMaterial(client, {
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
    const pool = await this.tenantPool(entry.companyId);
    await withTransaction(pool, async (client) => {
      if (entry.customerId) {
        await ensureCustomerExists(client, entry.customerId);
      }
      const result = await client.query(
        `UPDATE financial_entries
         SET customer_id = $2, counterparty = $3, description = $4,
             category = $5, amount = $6, due_date = $7, service_date = $8,
             payment_method = $9
         WHERE id = $1`,
        [
          entry.id,
          entry.customerId,
          entry.counterparty,
          entry.description,
          entry.category,
          entry.amount,
          entry.dueDate,
          entry.serviceDate,
          entry.paymentMethod,
        ],
      );
      if (result.rowCount === 0) {
        throw new AppError(
          404,
          "FINANCIAL_ENTRY_NOT_FOUND",
          "Lançamento financeiro não encontrado.",
        );
      }
      await client.query(
        "UPDATE service_order_materials SET date = $2 WHERE financial_entry_id = $1",
        [entry.id, entry.dueDate],
      );
      await client.query(
        "DELETE FROM customer_service_history WHERE financial_entry_id = $1",
        [entry.id],
      );
      if (serviceHistory) {
        await insertCustomerServiceHistory(client, serviceHistory);
      }
    });
  }

  async deleteFinancialEntry(companyId: string, entryId: string) {
    const pool = await this.tenantPool(companyId);
    await withTransaction(pool, async (client) => {
      const existing = await client.query(
        "SELECT id FROM financial_entries WHERE id = $1 FOR UPDATE",
        [entryId],
      );
      if (existing.rowCount === 0) {
        throw new AppError(
          404,
          "FINANCIAL_ENTRY_NOT_FOUND",
          "Lançamento financeiro não encontrado.",
        );
      }
      const materials = await client.query<{
        item_id: string;
        quantity: string;
        number: string;
      }>(
        `SELECT material.item_id, material.quantity::text AS quantity,
                service_order.number
         FROM service_order_materials AS material
         JOIN service_orders AS service_order
           ON service_order.id = material.service_order_id
         WHERE material.financial_entry_id = $1
         ORDER BY material.item_id`,
        [entryId],
      );
      for (const material of materials.rows) {
        const quantity = Number(material.quantity);
        await client.query(
          "UPDATE inventory_items SET quantity = quantity + $2 WHERE id = $1",
          [material.item_id, quantity],
        );
        await insertInventoryMovement(client, {
          id: randomUUID(),
          companyId,
          itemId: material.item_id,
          kind: "in",
          quantity,
          reference: `Estorno de material - ${material.number}`,
          createdAt: new Date().toISOString(),
        });
      }
      await client.query(
        "DELETE FROM service_order_materials WHERE financial_entry_id = $1",
        [entryId],
      );
      await client.query(
        "DELETE FROM customer_service_history WHERE financial_entry_id = $1",
        [entryId],
      );
      await client.query("DELETE FROM financial_entries WHERE id = $1", [
        entryId,
      ]);
    });
  }

  async updateFinancialEntryStatus(
    companyId: string,
    entryId: string,
    status: "pending" | "paid",
    paidAt: string | null,
    serviceHistory?: CustomerServiceHistory,
  ) {
    const pool = await this.tenantPool(companyId);
    await withTransaction(pool, async (client) => {
      const result = await client.query(
        "UPDATE financial_entries SET status = $2, paid_at = $3 WHERE id = $1",
        [entryId, status, paidAt],
      );
      if (result.rowCount === 0) {
        throw new AppError(
          404,
          "FINANCIAL_ENTRY_NOT_FOUND",
          "Lançamento financeiro não encontrado.",
        );
      }
      if (serviceHistory) {
        await insertCustomerServiceHistory(client, serviceHistory);
      }
    });
  }

  async updateFinancialEntryServiceDate(
    companyId: string,
    entryId: string,
    serviceDate: string,
    serviceHistory?: CustomerServiceHistory,
  ) {
    const pool = await this.tenantPool(companyId);
    await withTransaction(pool, async (client) => {
      const result = await client.query(
        "UPDATE financial_entries SET service_date = $2 WHERE id = $1",
        [entryId, serviceDate],
      );
      if (result.rowCount === 0) {
        throw new AppError(
          404,
          "FINANCIAL_ENTRY_NOT_FOUND",
          "Lançamento financeiro não encontrado.",
        );
      }
      if (serviceHistory) {
        await insertCustomerServiceHistory(client, serviceHistory);
      }
    });
  }

  async listCustomerServiceHistory(companyId: string, customerId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<CustomerServiceHistoryRow>(
      `SELECT * FROM customer_service_history
       WHERE customer_id = $1
       ORDER BY service_date DESC, paid_at DESC`,
      [customerId],
    );
    return result.rows.map((row) => mapCustomerServiceHistory(row, companyId));
  }

  async listServiceOrders(companyId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<ServiceOrderRow & { completed_at: Date | string | null }>(
      `SELECT o.*, CASE WHEN o.status = 'completed' THEN (
         SELECT MAX(e.created_at) FROM team_order_events e
         WHERE e.order_id = o.id AND e.kind = 'status' AND e.new_status = 'completed'
       ) END AS completed_at
       FROM service_orders o ORDER BY o.created_at DESC`,
    );
    return result.rows.map((row) => ({
      ...mapServiceOrder(row, companyId),
      completedAt: row.completed_at ? toTimestamp(row.completed_at) : null,
    }));
  }

  async findServiceOrder(companyId: string, orderId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<ServiceOrderRow>(
      "SELECT * FROM service_orders WHERE id = $1",
      [orderId],
    );
    return result.rows[0] ? mapServiceOrder(result.rows[0], companyId) : undefined;
  }

  async createServiceOrder(order: Omit<ServiceOrder, "number">, assignment?: TeamAssignmentUpdate) {
    const pool = await this.tenantPool(order.companyId);
    return withTransaction(pool, async (client) => {
      await ensureCustomerExists(client, order.customerId);
      await client.query("SELECT pg_advisory_xact_lock(771214)");
      const sequenceResult = await client.query<{ sequence: number | null }>(
        `SELECT max(substring(number from '([0-9]+)$')::integer) + 1 AS sequence
         FROM service_orders`,
      );
      const sequence = sequenceResult.rows[0]?.sequence ?? 1;
      const created: ServiceOrder = {
        ...order,
        number: `OS-${String(sequence).padStart(4, "0")}`,
      };
      await insertServiceOrder(client, created);
      if (assignment) {
        await replaceTeamAssignments(client, order.id, assignment.employeeIds, assignment.event);
      }
      return created;
    });
  }

  async updateServiceOrderStatus(
    companyId: string,
    orderId: string,
    status: ServiceOrder["status"],
    event: TeamOrderEvent,
  ) {
    const pool = await this.tenantPool(companyId);
    await withTransaction(pool, async (client) => {
      const current = await client.query<{ status: ServiceOrder["status"] }>(
        "SELECT status FROM service_orders WHERE id=$1 FOR UPDATE",
        [orderId],
      );
      if (!current.rows[0]) {
        throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
      }
      if (current.rows[0].status !== status) {
        await client.query("UPDATE service_orders SET status=$2 WHERE id=$1", [orderId, status]);
        await insertTeamEvent(client, { ...event, previousStatus: current.rows[0].status });
      }
    });
  }

  async findCompanyByTeamCode(code: string) {
    await this.initialize();
    const result = await this.controlPool.query<CompanyRow>(
      `SELECT id, name, email, segment, logo_data_url, status, database_name, created_at, team_session_version
       FROM companies WHERE team_code = $1`,
      [code],
    );
    return result.rows[0] ? mapCompany(result.rows[0]) : undefined;
  }

  async listTeamEmployees(companyId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<TeamEmployeeRow>(
      "SELECT * FROM team_employees ORDER BY name, id",
    );
    return result.rows.map((row) => mapTeamEmployee(row, companyId));
  }

  async findTeamEmployee(companyId: string, employeeId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<TeamEmployeeRow>(
      "SELECT * FROM team_employees WHERE id = $1",
      [employeeId],
    );
    return result.rows[0] ? mapTeamEmployee(result.rows[0], companyId) : undefined;
  }

  async findTeamEmployeeByLogin(companyId: string, login: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<TeamEmployeeRow>(
      "SELECT * FROM team_employees WHERE lower(btrim(login)) = $1",
      [normalize(login)],
    );
    return result.rows[0] ? mapTeamEmployee(result.rows[0], companyId) : undefined;
  }

  async createTeamEmployee(employee: TeamEmployee) {
    const pool = await this.tenantPool(employee.companyId);
    try {
      await pool.query(
        `INSERT INTO team_employees
         (id, name, login, job_title, password_hash, status, view_all_orders,
          update_status, add_notes, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [employee.id, employee.name, employee.login, employee.jobTitle,
          employee.passwordHash, employee.status, employee.permissions.viewAllOrders,
          employee.permissions.updateStatus, employee.permissions.addNotes, employee.createdAt],
      );
    } catch (error) {
      throwIfUniqueViolation(error, "Já existe um funcionário com este identificador.");
      throw error;
    }
  }

  async updateTeamEmployee(employee: TeamEmployee) {
    const pool = await this.tenantPool(employee.companyId);
    try {
      await withTransaction(pool, async (client) => {
        const result = await client.query(
          `UPDATE team_employees SET name=$2, login=$3, job_title=$4, status=$5,
           view_all_orders=$6, update_status=$7, add_notes=$8 WHERE id=$1`,
          [employee.id, employee.name, employee.login, employee.jobTitle, employee.status,
            employee.permissions.viewAllOrders, employee.permissions.updateStatus,
            employee.permissions.addNotes],
        );
        if (!result.rowCount) throw new AppError(404, "EMPLOYEE_NOT_FOUND", "Funcionário não encontrado.");
        if (employee.status === "blocked") {
          await client.query("DELETE FROM team_sessions WHERE employee_id=$1", [employee.id]);
        }
      });
    } catch (error) {
      throwIfUniqueViolation(error, "Já existe um funcionário com este identificador.");
      throw error;
    }
  }

  async resetTeamPassword(companyId: string, employeeId: string, passwordHash: string) {
    const pool = await this.tenantPool(companyId);
    await withTransaction(pool, async (client) => {
      const result = await client.query(
        "UPDATE team_employees SET password_hash=$2 WHERE id=$1",
        [employeeId, passwordHash],
      );
      if (!result.rowCount) throw new AppError(404, "EMPLOYEE_NOT_FOUND", "Funcionário não encontrado.");
      await client.query("DELETE FROM team_sessions WHERE employee_id=$1", [employeeId]);
    });
  }

  async createTeamSession(session: TeamSession, expectedPasswordHash: string) {
    const pool = await this.tenantPool(session.companyId);
    await withTransaction(pool, async (client) => {
      const employee = await client.query(
        `SELECT id FROM team_employees
         WHERE id=$1 AND status='active' AND password_hash=$2 FOR UPDATE`,
        [session.employeeId, expectedPasswordHash],
      );
      if (!employee.rowCount) throw new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
      await client.query("DELETE FROM team_sessions WHERE expires_at <= now()");
      await client.query(
        "INSERT INTO team_sessions (id, employee_id, expires_at) VALUES ($1,$2,$3)",
        [session.id, session.employeeId, session.expiresAt],
      );
    });
  }

  async findTeamSession(companyId: string, sessionId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<{ id: string; employee_id: string; expires_at: Date | string }>(
      "SELECT id, employee_id, expires_at FROM team_sessions WHERE id=$1",
      [sessionId],
    );
    const row = result.rows[0];
    return row ? { id: row.id, companyId, employeeId: row.employee_id, expiresAt: toTimestamp(row.expires_at) } : undefined;
  }

  async deleteTeamSession(companyId: string, sessionId: string) {
    const pool = await this.tenantPool(companyId);
    await pool.query("DELETE FROM team_sessions WHERE id=$1", [sessionId]);
  }

  async saveTeamPushSubscription(subscription: TeamPushSubscription) {
    const pool = await this.tenantPool(subscription.companyId);
    const result = await pool.query(
      `INSERT INTO team_push_subscriptions (endpoint, employee_id, p256dh, auth, created_at)
       SELECT $1, id, $3, $4, $5 FROM team_employees
       WHERE id=$2 AND status='active'
       ON CONFLICT (endpoint) DO UPDATE SET employee_id=EXCLUDED.employee_id,
       p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth, created_at=EXCLUDED.created_at
       RETURNING endpoint`,
      [
        subscription.endpoint,
        subscription.employeeId,
        subscription.p256dh,
        subscription.auth,
        subscription.createdAt,
      ],
    );
    if (!result.rowCount) throw new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
  }

  async deleteTeamPushSubscription(companyId: string, employeeId: string, endpoint: string) {
    const pool = await this.tenantPool(companyId);
    await pool.query(
      "DELETE FROM team_push_subscriptions WHERE employee_id=$1 AND endpoint=$2",
      [employeeId, endpoint],
    );
  }

  async listTeamPushSubscriptions(companyId: string, employeeIds: string[]) {
    if (employeeIds.length === 0) return [];
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<{
      employee_id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
      created_at: Date | string;
    }>(
      `SELECT subscription.employee_id, subscription.endpoint, subscription.p256dh,
       subscription.auth, subscription.created_at
       FROM team_push_subscriptions subscription
       JOIN team_employees employee ON employee.id=subscription.employee_id
       WHERE employee.status='active' AND subscription.employee_id=ANY($1::uuid[])`,
      [employeeIds],
    );
    return result.rows.map((row) => ({
      companyId,
      employeeId: row.employee_id,
      endpoint: row.endpoint,
      p256dh: row.p256dh,
      auth: row.auth,
      createdAt: toTimestamp(row.created_at),
    }));
  }

  async listTeamOrderAssignments(companyId: string, orderId: string) {
    const pool = await this.tenantPool(companyId);
    const order = await pool.query("SELECT id FROM service_orders WHERE id=$1", [orderId]);
    if (!order.rowCount) throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
    const result = await pool.query<{ employee_id: string }>(
      "SELECT employee_id FROM team_order_assignments WHERE order_id=$1 ORDER BY employee_id",
      [orderId],
    );
    return result.rows.map((row) => row.employee_id);
  }

  async setTeamOrderAssignments(
    companyId: string, orderId: string, employeeIds: string[], event: TeamOrderEvent,
  ) {
    const pool = await this.tenantPool(companyId);
    await withTransaction(pool, async (client) => {
      await replaceTeamAssignments(client, orderId, employeeIds, event);
    });
  }

  async listTeamOrders(companyId: string, employeeId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<ServiceOrderRow & { responsible_names: string[]; completed_at: Date | string | null }>(
      `SELECT o.*, ARRAY(
         SELECT assigned.name FROM team_order_assignments a
         JOIN team_employees assigned ON assigned.id=a.employee_id
         WHERE a.order_id=o.id ORDER BY assigned.name, assigned.id
       ) AS responsible_names, CASE WHEN o.status = 'completed' THEN (
         SELECT MAX(e.created_at) FROM team_order_events e
         WHERE e.order_id = o.id AND e.kind = 'status' AND e.new_status = 'completed'
       ) END AS completed_at
       FROM service_orders o JOIN team_employees e ON e.id=$1 AND e.status='active'
       WHERE EXISTS (
         SELECT 1 FROM team_order_assignments a WHERE a.order_id=o.id AND a.employee_id=e.id
       ) ORDER BY o.created_at DESC`,
      [employeeId],
    );
    return result.rows.map((row) => ({
      ...mapServiceOrder(row, companyId), responsibleNames: row.responsible_names,
      completedAt: row.completed_at ? toTimestamp(row.completed_at) : null,
    }));
  }

  async listTeamOrderEvents(companyId: string, orderId: string, employeeId?: string) {
    const pool = await this.tenantPool(companyId);
    const order = await pool.query(
      `SELECT o.id FROM service_orders o WHERE o.id=$1 AND
       ($2::uuid IS NULL OR EXISTS (
         SELECT 1 FROM team_employees e WHERE e.id=$2 AND e.status='active'
         AND EXISTS (
           SELECT 1 FROM team_order_assignments a WHERE a.order_id=o.id AND a.employee_id=e.id
         )
       ))`,
      [orderId, employeeId ?? null],
    );
    if (!order.rowCount) throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
    const result = await pool.query<TeamEventRow>(
      "SELECT * FROM team_order_events WHERE order_id=$1 ORDER BY created_at, id",
      [orderId],
    );
    return result.rows.map((row) => mapTeamEvent(row, companyId));
  }

  async getTeamAttendance(companyId: string, orderId: string, employeeId?: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<{ description: string | null; photos: TeamAttendance["photos"] | null; revision: string | null; closures: TeamAttendance["closures"] | null }>(
      `SELECT t.description, t.photos, t.revision, t.closures FROM service_orders o
       LEFT JOIN team_order_attendances t ON t.order_id=o.id
       WHERE o.id=$1 AND ($2::uuid IS NULL OR EXISTS (
         SELECT 1 FROM team_employees e WHERE e.id=$2 AND e.status='active'
         AND EXISTS (
           SELECT 1 FROM team_order_assignments a WHERE a.order_id=o.id AND a.employee_id=e.id
         )
       ))`,
      [orderId, employeeId ?? null],
    );
    const row = result.rows[0];
    if (!row) throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
    if (row.description === null || row.photos === null || row.revision === null || row.closures === null) return null;
    return { companyId, orderId, description: row.description, photos: row.photos, revision: row.revision, closures: row.closures };
  }

  async saveTeamAttendance(
    attendance: Omit<TeamAttendance, "closures">, previousRevision: string | null, employeeId: string,
    sessionId: string, closure: AttendanceClosureInput | null, eventId: string, statusEventId: string, now: string,
  ) {
    const { companyId, orderId } = attendance;
    const pool = await this.tenantPool(companyId);
    return withTransaction(pool, async (client) => {
      const { order, employee } = await lockTeamOrder(client, companyId, employeeId, sessionId, orderId, now);
      if (!employee.permissions.addNotes || (closure && !employee.permissions.updateStatus)) {
        throw new AppError(403, "PERMISSION_DENIED", "Você não possui permissão para esta ação.");
      }
      if (order.status !== "in_progress") {
        throw new AppError(409, "INVALID_STATUS_TRANSITION", "O atendimento só pode ser salvo enquanto a OS estiver em andamento.");
      }
      const current = await client.query<{ revision: string; closures: TeamAttendance["closures"] }>(
        "SELECT revision, closures FROM team_order_attendances WHERE order_id=$1", [orderId],
      );
      if ((current.rows[0]?.revision ?? null) !== previousRevision) {
        throw new ConflictError("O atendimento foi alterado por outra pessoa. Atualize a página antes de salvar.");
      }
      const closures = current.rows[0]?.closures ?? [];
      const updated: TeamAttendance = {
        ...attendance,
        closures: closure ? [...closures, {
          ...closure, id: statusEventId, description: attendance.description,
          employeeId, employeeName: employee.name, closedAt: now,
        }] : closures,
      };
      await client.query(
        `INSERT INTO team_order_attendances (order_id, description, photos, revision, closures) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (order_id) DO UPDATE SET description=EXCLUDED.description, photos=EXCLUDED.photos,
         revision=EXCLUDED.revision, closures=EXCLUDED.closures`,
        [orderId, attendance.description, JSON.stringify(attendance.photos), attendance.revision, JSON.stringify(updated.closures)],
      );
      await insertTeamEvent(client, {
        id: eventId, companyId, orderId, actorId: employeeId, actorType: "employee",
        actorName: employee.name, kind: "note", previousStatus: null, newStatus: null,
        note: "Atendimento salvo.", createdAt: now,
      });
      if (closure) {
        await client.query(
          "UPDATE service_orders SET status='completed', warranty_days=$2 WHERE id=$1",
          [orderId, closure.warrantyDays],
        );
        await insertTeamEvent(client, {
          id: statusEventId, companyId, orderId, actorId: employeeId, actorType: "employee",
          actorName: employee.name, kind: "status", previousStatus: order.status,
          newStatus: "completed", note: null, createdAt: now,
        });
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
    const { companyId, orderId } = attendance;
    const pool = await this.tenantPool(companyId);
    return withTransaction(pool, async (client) => {
      const orderResult = await client.query<{ status: ServiceOrder["status"] }>(
        "SELECT status FROM service_orders WHERE id=$1 FOR UPDATE",
        [orderId],
      );
      const order = orderResult.rows[0];
      if (!order) throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
      if (order.status === "completed" || order.status === "cancelled") {
        throw new AppError(409, "INVALID_STATUS_TRANSITION", "Não é possível registrar atendimento em uma OS encerrada.");
      }
      const current = await client.query<{ revision: string; closures: TeamAttendance["closures"] }>(
        "SELECT revision, closures FROM team_order_attendances WHERE order_id=$1",
        [orderId],
      );
      if ((current.rows[0]?.revision ?? null) !== previousRevision) {
        throw new ConflictError("O atendimento foi alterado por outra pessoa. Atualize a página antes de salvar.");
      }
      const closures = current.rows[0]?.closures ?? [];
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
      await client.query(
        `INSERT INTO team_order_attendances (order_id, description, photos, revision, closures)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (order_id) DO UPDATE SET description=EXCLUDED.description,
         photos=EXCLUDED.photos, revision=EXCLUDED.revision, closures=EXCLUDED.closures`,
        [orderId, attendance.description, JSON.stringify(attendance.photos), attendance.revision, JSON.stringify(updated.closures)],
      );
      await insertTeamEvent(client, {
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
        await client.query(
          "UPDATE service_orders SET status='completed', warranty_days=$2 WHERE id=$1",
          [orderId, closure.warrantyDays],
        );
        await insertTeamEvent(client, {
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
    const pool = await this.tenantPool(companyId);
    await withTransaction(pool, async (client) => {
      const { order, employee } = await lockTeamOrder(client, companyId, employeeId, sessionId, orderId, now);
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
      if (isStatus) await client.query("UPDATE service_orders SET status=$2 WHERE id=$1", [orderId, action.status]);
      await insertTeamEvent(client, {
        id: eventId, companyId, orderId, actorId: employeeId, actorType: "employee",
        actorName: employee.name, kind: isStatus ? "status" : "note",
        previousStatus: isStatus ? order.status : null,
        newStatus: isStatus ? action.status : null,
        note: isStatus ? null : action.note, createdAt: now,
      });
    });
  }

  async listAppointments(companyId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<AppointmentRow>(
      "SELECT * FROM appointments ORDER BY date, time",
    );
    return result.rows.map((row) => mapAppointment(row, companyId));
  }

  async createAppointment(appointment: Appointment) {
    const pool = await this.tenantPool(appointment.companyId);
    await ensureCustomerExists(pool, appointment.customerId);
    await insertAppointment(pool, appointment);
  }

  async listInventoryItems(companyId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<InventoryItemRow>(
      "SELECT * FROM inventory_items ORDER BY name",
    );
    return result.rows.map((row) => mapInventoryItem(row, companyId));
  }

  async createInventoryItem(
    item: InventoryItem,
    initialMovement: InventoryMovement | undefined,
  ) {
    const pool = await this.tenantPool(item.companyId);
    try {
      await withTransaction(pool, async (client) => {
        await insertInventoryItem(client, item);
        if (initialMovement) {
          await insertInventoryMovement(client, initialMovement);
        }
      });
    } catch (error) {
      throwIfUniqueViolation(error, "Já existe um item com este nome no estoque desta empresa.");
      throw error;
    }
  }

  async listInventoryMovements(companyId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<InventoryMovementRow>(
      "SELECT * FROM inventory_movements ORDER BY created_at DESC",
    );
    return result.rows.map((row) => mapInventoryMovement(row, companyId));
  }

  async listServiceOrderMaterials(companyId: string) {
    const pool = await this.tenantPool(companyId);
    const result = await pool.query<ServiceOrderMaterialRow>(
      "SELECT * FROM service_order_materials ORDER BY created_at DESC",
    );
    return result.rows.map((row) =>
      mapServiceOrderMaterial(row, companyId),
    );
  }

  async createInventoryMovement(
    companyId: string,
    itemId: string,
    movement: InventoryMovement,
  ) {
    const pool = await this.tenantPool(companyId);
    await withTransaction(pool, async (client) => {
      const itemResult = await client.query<{ quantity: string }>(
        "SELECT quantity::text AS quantity FROM inventory_items WHERE id = $1 FOR UPDATE",
        [itemId],
      );
      const item = itemResult.rows[0];
      if (!item) {
        throw new AppError(404, "INVENTORY_ITEM_NOT_FOUND", "Item não encontrado.");
      }
      const currentQuantity = Number(item.quantity);
      if (movement.kind === "out" && movement.quantity > currentQuantity) {
        throw new AppError(
          409,
          "INSUFFICIENT_STOCK",
          "A quantidade de saída excede o estoque disponível.",
        );
      }
      const nextQuantity =
        currentQuantity +
        (movement.kind === "in" ? movement.quantity : -movement.quantity);
      await client.query(
        "UPDATE inventory_items SET quantity = $2 WHERE id = $1",
        [itemId, nextQuantity],
      );
      await insertInventoryMovement(client, movement);
    });
  }

  async importDataStore(store: DataStore) {
    await this.initialize();
    const tenantDatabases = new Map<string, Pool>();
    for (const company of store.companies) {
      const databaseName = tenantDatabaseName(company.id);
      const { pool } = await this.provisionTenantDatabase(databaseName);
      tenantDatabases.set(company.id, pool);
    }

    await withTransaction(this.controlPool, async (client) => {
      for (const admin of store.admins) {
        await client.query(
          `INSERT INTO admins (id, login, email, password_hash, status, created_at)
           VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING`,
          [
            admin.id,
            admin.login,
            admin.email,
            admin.passwordHash,
            admin.status,
            admin.createdAt,
          ],
        );
      }
      for (const company of store.companies) {
        const result = await client.query(
          `INSERT INTO companies (
            id, name, email, segment, status, database_name, created_at, team_code
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO UPDATE
           SET database_name = EXCLUDED.database_name,
               segment = EXCLUDED.segment
           WHERE companies.database_name = EXCLUDED.database_name
           RETURNING id`,
          [
            company.id,
            company.name,
            company.email,
            company.segment,
            company.status,
            tenantDatabaseName(company.id),
            company.createdAt,
            companyTeamCode(company.id),
          ],
        );
        if (result.rowCount === 0) {
          throw new ConflictError(
            "A empresa já está associada a outro banco PostgreSQL.",
          );
        }
      }
      for (const user of store.users) {
        await client.query(
          `INSERT INTO client_users (
            id, company_id, login, email, password_hash, status,
            must_change_password, last_seen_at, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (id) DO NOTHING`,
          [
            user.id,
            user.companyId,
            user.login,
            user.email,
            user.passwordHash,
            user.status,
            user.mustChangePassword,
            user.lastSeenAt,
            user.createdAt,
          ],
        );
        for (const identifier of new Set([
          normalize(user.login),
          normalize(user.email),
        ])) {
          const identityResult = await client.query(
            `INSERT INTO client_user_identifiers (identifier, user_id)
             VALUES ($1, $2)
             ON CONFLICT (identifier) DO UPDATE
             SET user_id = EXCLUDED.user_id
             WHERE client_user_identifiers.user_id = EXCLUDED.user_id`,
            [identifier, user.id],
          );
          if (identityResult.rowCount === 0) {
            throw new ConflictError(
              "Um login ou e-mail do JSON já pertence a outro usuário no PostgreSQL.",
            );
          }
        }
      }
      for (const session of store.sessions) {
        await client.query(
          `INSERT INTO auth_sessions (
            id, principal_type, principal_id, company_id, refresh_token_hash,
            expires_at, revoked_at, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (id) DO NOTHING`,
          [
            session.id,
            session.principalType,
            session.principalId,
            session.companyId,
            session.refreshTokenHash,
            session.expiresAt,
            session.revokedAt,
            session.createdAt,
          ],
        );
      }
    });

    for (const company of store.companies) {
      const pool = tenantDatabases.get(company.id);
      if (!pool) {
        throw new AppError(
          500,
          "TENANT_DATABASE_MISSING",
          "Não foi possível localizar o banco da empresa durante a migração.",
        );
      }
      await withTransaction(pool, async (client) => {
        for (const customer of store.customers.filter(
          (item) => item.companyId === company.id,
        )) {
          await insertCustomer(client, customer, true);
        }
        for (const order of store.serviceOrders.filter(
          (item) => item.companyId === company.id,
        )) {
          await insertServiceOrder(client, order, true);
        }
        for (const entry of store.financialEntries.filter(
          (item) => item.companyId === company.id,
        )) {
          await insertFinancialEntry(client, entry, true);
        }
        await client.query(
          `UPDATE financial_entries AS entry
           SET service_order_id = service_order.id
           FROM service_orders AS service_order
           WHERE entry.service_order_id IS NULL
             AND entry.service_order = service_order.number
             AND entry.customer_id = service_order.customer_id`,
        );
        for (const appointment of store.appointments.filter(
          (item) => item.companyId === company.id,
        )) {
          await insertAppointment(client, appointment, true);
        }
        for (const item of store.inventoryItems.filter(
          (record) => record.companyId === company.id,
        )) {
          await insertInventoryItem(client, item, true);
        }
        for (const movement of store.inventoryMovements.filter(
          (record) => record.companyId === company.id,
        )) {
          await insertInventoryMovement(client, movement, true);
        }
        for (const material of store.serviceOrderMaterials.filter(
          (record) => record.companyId === company.id,
        )) {
          await insertServiceOrderMaterial(client, material, true);
        }
        for (const history of store.customerServiceHistory.filter(
          (record) => record.companyId === company.id,
        )) {
          await insertCustomerServiceHistory(client, history);
        }
        const teamData = {
          employees: store.teamEmployees.filter((item) => item.companyId === company.id),
          assignments: store.teamAssignments.filter((item) => item.companyId === company.id),
          events: store.teamOrderEvents.filter((item) => item.companyId === company.id),
        };
        if (teamData.employees.length || teamData.assignments.length || teamData.events.length) {
          const fingerprint = createHash("sha256").update(JSON.stringify(teamData)).digest("hex");
          const marker = `team_json_import_${fingerprint}`;
          const previous = await client.query<{ version: string }>(
            "SELECT version FROM schema_migrations WHERE version LIKE 'team\\_json\\_import\\_%' ESCAPE '\\'",
          );
          if (previous.rows[0] && previous.rows[0].version !== marker) {
            throw new ConflictError("Os dados da equipe no JSON mudaram após a migração. Não é seguro importá-los novamente.");
          }
          if (!previous.rows[0]) {
            for (const employee of teamData.employees) {
              await client.query(
                `INSERT INTO team_employees
                 (id, name, login, job_title, password_hash, status, view_all_orders,
                  update_status, add_notes, created_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
                [employee.id, employee.name, employee.login, employee.jobTitle, employee.passwordHash,
                  employee.status, employee.permissions.viewAllOrders, employee.permissions.updateStatus,
                  employee.permissions.addNotes, employee.createdAt],
              );
            }
            for (const assignment of teamData.assignments) {
              await client.query(
                `INSERT INTO team_order_assignments (order_id, employee_id) VALUES ($1,$2)
                 ON CONFLICT DO NOTHING`,
                [assignment.orderId, assignment.employeeId],
              );
            }
            for (const event of teamData.events) {
              await insertTeamEvent(client, event, true);
            }
            await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [marker]);
          }
        }
        const attendances = store.teamAttendances.filter((item) => item.companyId === company.id);
        if (attendances.length) {
          const fingerprintData = attendances.map(({ closures, ...attendance }) =>
            closures?.length ? { ...attendance, closures } : attendance,
          );
          const fingerprint = createHash("sha256").update(JSON.stringify(fingerprintData)).digest("hex");
          const marker = `attendance_json_import_${fingerprint}`;
          const previous = await client.query<{ version: string }>(
            "SELECT version FROM schema_migrations WHERE version LIKE 'attendance\\_json\\_import\\_%' ESCAPE '\\'",
          );
          if (previous.rows[0] && previous.rows[0].version !== marker) {
            throw new ConflictError("Os atendimentos no JSON mudaram após a migração. Não é seguro importá-los novamente.");
          }
          if (!previous.rows[0]) {
            for (const attendance of attendances) {
              const inserted = await client.query(
                `INSERT INTO team_order_attendances (order_id, description, photos, revision, closures)
                 VALUES ($1,$2,$3,$4,$5) ON CONFLICT (order_id) DO NOTHING`,
                [attendance.orderId, attendance.description, JSON.stringify(attendance.photos), attendance.revision,
                  JSON.stringify(attendance.closures ?? [])],
              );
              if (!inserted.rowCount) throw new ConflictError("Já existe atendimento no PostgreSQL para uma OS do JSON.");
            }
            await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [marker]);
          }
        }
      });
    }
  }

  private async tenantPool(companyId: string) {
    await this.initialize();
    const result = await this.controlPool.query<{ database_name: string }>(
      "SELECT database_name FROM companies WHERE id = $1",
      [companyId],
    );
    const databaseName = result.rows[0]?.database_name;
    if (!databaseName) {
      throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
    }
    return this.tenantPoolByName(databaseName);
  }

  private async provisionTenantDatabase(databaseName: string) {
    assertTenantDatabaseName(databaseName);
    const found = await this.provisioningPool.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [databaseName],
    );
    let created = false;
    if (found.rowCount === 0) {
      try {
        await this.provisioningPool.query(
          `CREATE DATABASE ${quoteIdentifier(databaseName)}
           OWNER ${quoteIdentifier(this.applicationRole)}`,
        );
        created = true;
      } catch (error) {
        if (postgresCode(error) !== "42P04") {
          throw error;
        }
      }
    }

    try {
      const pool = await this.tenantPoolByName(databaseName);
      return { pool, created };
    } catch (error) {
      if (created) {
        await this.dropTenantDatabase(databaseName);
      }
      throw error;
    }
  }

  private async tenantPoolByName(databaseName: string) {
    assertTenantDatabaseName(databaseName);
    let pool = this.tenantPools.get(databaseName);
    let initialization = this.tenantInitializations.get(databaseName);
    if (!pool) {
      pool = new Pool({
        connectionString: tenantConnectionString(this.databaseUrl, databaseName),
        application_name: "gelar-nexvg-tenant",
        max: 3,
        idleTimeoutMillis: 30_000,
      });
      this.tenantPools.set(databaseName, pool);
    }
    if (!initialization) {
      initialization = applyTenantMigrations(pool);
      this.tenantInitializations.set(databaseName, initialization);
    }
    try {
      await initialization;
    } catch (error) {
      if (this.tenantInitializations.get(databaseName) === initialization) {
        this.tenantInitializations.delete(databaseName);
        this.tenantPools.delete(databaseName);
        await pool.end();
      }
      throw error;
    }
    return pool;
  }

  private readonly tenantInitializations = new Map<string, Promise<void>>();

  private async dropTenantDatabase(databaseName: string, pool?: Pool) {
    const tenantPool = pool ?? this.tenantPools.get(databaseName);
    if (tenantPool) {
      await tenantPool.end();
    }
    this.tenantPools.delete(databaseName);
    this.tenantInitializations.delete(databaseName);
    await this.provisioningPool.query(
      `DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)}`,
    );
  }
}

type CustomerRow = TenantRow & {
  name: string;
  email: string;
  phone: string;
  document: string;
  address: string;
  number: string;
  neighborhood: string;
  city: string;
  vehicle_plate: string;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_year: string;
  vehicle_color: string;
  notes: string;
};

type FinancialEntryRow = TenantRow & {
  customer_id: string | null;
  service_order_id: string | null;
  counterparty: string;
  description: string;
  kind: string;
  category: string;
  status: string;
  paid_at: Date | string | null;
  amount: string | number;
  due_date: Date | string;
  service_date: Date | string | null;
  payment_method: string | null;
  service_order: string | null;
};

type ServiceOrderRow = TenantRow & {
  number: string;
  customer_id: string;
  phone: string;
  service_type: string;
  equipment: string;
  address: string;
  date: Date | string;
  scheduled_time: string | null;
  priority: string;
  warranty_days: ServiceOrder["warrantyDays"];
  problem: string;
  status: string;
};

type AppointmentRow = TenantRow & {
  customer_id: string;
  service: string;
  date: Date | string;
  time: string;
  recurrence: string;
  technician: string;
  address: string;
  notes: string;
  status: string;
};

type InventoryItemRow = TenantRow & {
  name: string;
  category: string;
  unit: string;
  quantity: string | number;
  minimum: string | number;
  unit_cost: string | number;
  supplier: string;
};

type InventoryMovementRow = TenantRow & {
  item_id: string;
  kind: string;
  quantity: string | number;
  reference: string;
};

type ServiceOrderMaterialRow = TenantRow & {
  service_order_id: string;
  financial_entry_id: string;
  item_id: string;
  quantity: string | number;
  unit_cost: string | number;
  date: Date | string;
};

type CustomerServiceHistoryRow = QueryResultRow & {
  financial_entry_id: string;
  service_order_id: string | null;
  customer_id: string;
  service_order_number: string | null;
  service_date: Date | string;
  service_type: string | null;
  description: string;
  amount: string | number;
  paid_at: Date | string;
};

function mapAdmin(row: AccountRow): AdminAccount {
  return {
    id: row.id,
    login: row.login,
    email: row.email,
    passwordHash: row.password_hash,
    status: row.status as AccountStatus,
    createdAt: toTimestamp(row.created_at),
  };
}

function mapCompany(row: CompanyRow): Company {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    segment: row.segment,
    logoDataUrl: row.logo_data_url ?? null,
    status: row.status as AccountStatus,
    teamSessionVersion: row.team_session_version,
    createdAt: toTimestamp(row.created_at),
  };
}

function mapTeamEmployee(row: TeamEmployeeRow, companyId: string): TeamEmployee {
  return {
    id: row.id,
    companyId,
    name: row.name,
    login: row.login,
    jobTitle: row.job_title,
    passwordHash: row.password_hash,
    status: row.status,
    permissions: {
      viewAllOrders: row.view_all_orders,
      updateStatus: row.update_status,
      addNotes: row.add_notes,
    },
    createdAt: toTimestamp(row.created_at),
  };
}

function mapTeamEvent(row: TeamEventRow, companyId: string): TeamOrderEvent {
  return {
    id: row.id,
    companyId,
    orderId: row.order_id,
    actorId: row.actor_id,
    actorType: row.actor_type,
    actorName: row.actor_name,
    kind: row.kind,
    previousStatus: row.previous_status,
    newStatus: row.new_status,
    note: row.note,
    createdAt: toTimestamp(row.created_at),
  };
}

async function replaceTeamAssignments(
  client: PoolClient, orderId: string, employeeIds: string[], event: TeamOrderEvent,
) {
  const order = await client.query("SELECT id FROM service_orders WHERE id=$1 FOR UPDATE", [orderId]);
  if (!order.rowCount) throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
  const employees = await client.query(
    "SELECT id FROM team_employees WHERE id = ANY($1::uuid[]) AND status='active' FOR SHARE",
    [employeeIds],
  );
  if (employees.rowCount !== employeeIds.length) {
    throw new AppError(400, "EMPLOYEE_INVALID", "Selecione funcionários ativos da empresa.");
  }
  await client.query("DELETE FROM team_order_assignments WHERE order_id=$1", [orderId]);
  for (const employeeId of employeeIds) {
    await client.query(
      "INSERT INTO team_order_assignments (order_id, employee_id) VALUES ($1,$2)",
      [orderId, employeeId],
    );
  }
  await insertTeamEvent(client, event);
}

async function lockTeamOrder(
  client: PoolClient, companyId: string, employeeId: string, sessionId: string, orderId: string, now: string,
) {
  const result = await client.query<ServiceOrderRow>("SELECT * FROM service_orders WHERE id=$1 FOR UPDATE", [orderId]);
  if (!result.rows[0]) throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
  const employeeResult = await client.query<TeamEmployeeRow>(
    "SELECT * FROM team_employees WHERE id=$1 AND status='active' FOR UPDATE", [employeeId],
  );
  if (!employeeResult.rows[0]) throw new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
  const employee = mapTeamEmployee(employeeResult.rows[0], companyId);
  const session = await client.query(
    "SELECT 1 FROM team_sessions WHERE id=$1 AND employee_id=$2 AND expires_at > $3",
    [sessionId, employeeId, now],
  );
  if (!session.rowCount) throw new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
  const assignment = await client.query(
    "SELECT 1 FROM team_order_assignments WHERE order_id=$1 AND employee_id=$2", [orderId, employeeId],
  );
  if (!assignment.rowCount) throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
  return { order: mapServiceOrder(result.rows[0], companyId), employee };
}

async function insertTeamEvent(client: PoolClient, event: TeamOrderEvent, ignoreConflict = false) {
  await client.query(
    `INSERT INTO team_order_events
     (id, order_id, actor_id, actor_type, actor_name, kind,
      previous_status, new_status, note, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ${ignoreConflict ? "ON CONFLICT (id) DO NOTHING" : ""}`,
    [event.id, event.orderId, event.actorId, event.actorType, event.actorName,
      event.kind, event.previousStatus, event.newStatus, event.note, event.createdAt],
  );
}

function mapClientUser(row: ClientUserRow): CompanyUser {
  return {
    id: row.id,
    companyId: row.company_id,
    login: row.login,
    email: row.email,
    passwordHash: row.password_hash,
    status: row.status as AccountStatus,
    mustChangePassword: row.must_change_password,
    lastSeenAt: row.last_seen_at ? toTimestamp(row.last_seen_at) : null,
    createdAt: toTimestamp(row.created_at),
  };
}

function mapSession(row: SessionRow): AuthSession {
  return {
    id: row.id,
    principalType: row.principal_type as AuthSession["principalType"],
    principalId: row.principal_id,
    companyId: row.company_id,
    refreshTokenHash: row.refresh_token_hash,
    expiresAt: toTimestamp(row.expires_at),
    revokedAt: row.revoked_at === null ? null : toTimestamp(row.revoked_at),
    createdAt: toTimestamp(row.created_at),
  };
}

function mapCustomer(row: CustomerRow, companyId: string): Customer {
  return {
    id: row.id,
    companyId,
    name: row.name,
    email: row.email,
    phone: row.phone,
    document: row.document,
    address: row.address,
    number: row.number,
    neighborhood: row.neighborhood,
    city: row.city,
    vehiclePlate: row.vehicle_plate,
    vehicleMake: row.vehicle_make,
    vehicleModel: row.vehicle_model,
    vehicleYear: row.vehicle_year,
    vehicleColor: row.vehicle_color,
    notes: row.notes,
    createdAt: toTimestamp(row.created_at),
  };
}

function mapFinancialEntry(
  row: FinancialEntryRow,
  companyId: string,
): FinancialEntry {
  return {
    id: row.id,
    companyId,
    customerId: row.customer_id,
    serviceOrderId: row.service_order_id,
    counterparty: row.counterparty,
    description: row.description,
    kind: row.kind as FinancialEntry["kind"],
    category: row.category as FinancialEntry["category"],
    status: row.status as FinancialEntry["status"],
    paidAt: row.paid_at === null ? null : toTimestamp(row.paid_at),
    amount: Number(row.amount),
    dueDate: toDateKey(row.due_date),
    serviceDate: row.service_date === null ? null : toDateKey(row.service_date),
    paymentMethod: row.payment_method as FinancialEntry["paymentMethod"],
    serviceOrder: row.service_order,
    createdAt: toTimestamp(row.created_at),
  };
}

function mapCustomerServiceHistory(
  row: CustomerServiceHistoryRow,
  companyId: string,
): CustomerServiceHistory {
  return {
    companyId,
    financialEntryId: row.financial_entry_id,
    serviceOrderId: row.service_order_id,
    customerId: row.customer_id,
    serviceOrderNumber: row.service_order_number,
    serviceDate: toDateKey(row.service_date),
    serviceType:
      row.service_type as CustomerServiceHistory["serviceType"],
    description: row.description,
    amount: Number(row.amount),
    paidAt: toTimestamp(row.paid_at),
  };
}

function mapServiceOrder(row: ServiceOrderRow, companyId: string): ServiceOrder {
  return {
    id: row.id,
    companyId,
    number: row.number,
    customerId: row.customer_id,
    phone: row.phone,
    serviceType: row.service_type as ServiceOrder["serviceType"],
    equipment: row.equipment,
    address: row.address,
    date: toDateKey(row.date),
    scheduledTime: row.scheduled_time === null ? null : row.scheduled_time.slice(0, 5),
    priority: row.priority as ServiceOrder["priority"],
    warrantyDays: row.warranty_days,
    problem: row.problem,
    status: row.status as ServiceOrder["status"],
    createdAt: toTimestamp(row.created_at),
  };
}

function mapAppointment(row: AppointmentRow, companyId: string): Appointment {
  return {
    id: row.id,
    companyId,
    customerId: row.customer_id,
    service: row.service,
    date: toDateKey(row.date),
    time: row.time,
    recurrence: row.recurrence as Appointment["recurrence"],
    technician: row.technician,
    address: row.address,
    notes: row.notes,
    status: row.status as Appointment["status"],
    createdAt: toTimestamp(row.created_at),
  };
}

function mapInventoryItem(row: InventoryItemRow, companyId: string): InventoryItem {
  return {
    id: row.id,
    companyId,
    name: row.name,
    category: row.category as InventoryItem["category"],
    unit: row.unit as InventoryItem["unit"],
    quantity: Number(row.quantity),
    minimum: Number(row.minimum),
    unitCost: Number(row.unit_cost),
    supplier: row.supplier,
    createdAt: toTimestamp(row.created_at),
  };
}

function mapServiceOrderMaterial(
  row: ServiceOrderMaterialRow,
  companyId: string,
): ServiceOrderMaterial {
  return {
    id: row.id,
    companyId,
    serviceOrderId: row.service_order_id,
    financialEntryId: row.financial_entry_id,
    itemId: row.item_id,
    quantity: Number(row.quantity),
    unitCost: Number(row.unit_cost),
    date: toDateKey(row.date),
    createdAt: toTimestamp(row.created_at),
  };
}

function mapInventoryMovement(
  row: InventoryMovementRow,
  companyId: string,
): InventoryMovement {
  return {
    id: row.id,
    companyId,
    itemId: row.item_id,
    kind: row.kind as InventoryMovement["kind"],
    quantity: Number(row.quantity),
    reference: row.reference,
    createdAt: toTimestamp(row.created_at),
  };
}

async function insertClientUser(client: PoolClient, user: CompanyUser) {
  await client.query(
    `INSERT INTO client_users (
      id, company_id, login, email, password_hash, status,
      must_change_password, last_seen_at, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      user.id,
      user.companyId,
      user.login,
      user.email,
      user.passwordHash,
      user.status,
      user.mustChangePassword,
      user.lastSeenAt,
      user.createdAt,
    ],
  );
  for (const identifier of new Set([
    normalize(user.login),
    normalize(user.email),
  ])) {
    await client.query(
      "INSERT INTO client_user_identifiers (identifier, user_id) VALUES ($1, $2)",
      [identifier, user.id],
    );
  }
}

async function ensureCustomerExists(
  executor: Pool | PoolClient,
  customerId: string,
) {
  const result = await executor.query(
    "SELECT 1 FROM customers WHERE id = $1",
    [customerId],
  );
  if (result.rowCount === 0) {
    throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
  }
}

async function insertCustomer(
  executor: Pool | PoolClient,
  customer: Customer,
  ignoreConflict = false,
) {
  await executor.query(
    `INSERT INTO customers (
      id, name, email, phone, document, address, number, neighborhood,
      city, vehicle_plate, vehicle_make, vehicle_model, vehicle_year,
      vehicle_color, notes, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
    ${ignoreConflict ? "ON CONFLICT (id) DO NOTHING" : ""}`,
    [
      customer.id,
      customer.name,
      customer.email,
      customer.phone,
      customer.document,
      customer.address,
      customer.number,
      customer.neighborhood,
      customer.city,
      customer.vehiclePlate,
      customer.vehicleMake,
      customer.vehicleModel,
      customer.vehicleYear,
      customer.vehicleColor,
      customer.notes,
      customer.createdAt,
    ],
  );
}

async function insertFinancialEntry(
  executor: Pool | PoolClient,
  entry: FinancialEntry,
  ignoreConflict = false,
) {
  await executor.query(
    `INSERT INTO financial_entries (
      id, customer_id, counterparty, description, kind, category, status,
      amount, due_date, service_date, payment_method, service_order,
      service_order_id, created_at, paid_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
    ${ignoreConflict ? "ON CONFLICT (id) DO NOTHING" : ""}`,
    [
      entry.id,
      entry.customerId,
      entry.counterparty,
      entry.description,
      entry.kind,
      entry.category,
      entry.status,
      entry.amount,
      entry.dueDate,
      entry.serviceDate,
      entry.paymentMethod,
      entry.serviceOrder,
      entry.serviceOrderId,
      entry.createdAt,
      entry.paidAt,
    ],
  );
}

async function insertCustomerServiceHistory(
  executor: Pool | PoolClient,
  history: CustomerServiceHistory,
) {
  await executor.query(
    `INSERT INTO customer_service_history (
      financial_entry_id, service_order_id, customer_id, service_order_number,
      service_date, service_type, description, amount, paid_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (financial_entry_id) DO NOTHING`,
    [
      history.financialEntryId,
      history.serviceOrderId,
      history.customerId,
      history.serviceOrderNumber,
      history.serviceDate,
      history.serviceType,
      history.description,
      history.amount,
      history.paidAt,
    ],
  );
}

async function insertServiceOrder(
  executor: Pool | PoolClient,
  order: ServiceOrder,
  ignoreConflict = false,
) {
  await executor.query(
    `INSERT INTO service_orders (
      id, number, customer_id, phone, service_type, equipment, address, date,
      priority, problem, status, created_at, scheduled_time, warranty_days
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    ${ignoreConflict ? "ON CONFLICT (id) DO NOTHING" : ""}`,
    [
      order.id,
      order.number,
      order.customerId,
      order.phone,
      order.serviceType,
      order.equipment,
      order.address,
      order.date,
      order.priority,
      order.problem,
      order.status,
      order.createdAt,
      order.scheduledTime,
      order.warrantyDays,
    ],
  );
}

async function insertAppointment(
  executor: Pool | PoolClient,
  appointment: Appointment,
  ignoreConflict = false,
) {
  await executor.query(
    `INSERT INTO appointments (
      id, customer_id, service, date, time, recurrence, technician, address,
      notes, status, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    ${ignoreConflict ? "ON CONFLICT (id) DO NOTHING" : ""}`,
    [
      appointment.id,
      appointment.customerId,
      appointment.service,
      appointment.date,
      appointment.time,
      appointment.recurrence,
      appointment.technician,
      appointment.address,
      appointment.notes,
      appointment.status,
      appointment.createdAt,
    ],
  );
}

async function insertInventoryItem(
  executor: Pool | PoolClient,
  item: InventoryItem,
  ignoreConflict = false,
) {
  await executor.query(
    `INSERT INTO inventory_items (
      id, name, category, unit, quantity, minimum, unit_cost, supplier, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ${ignoreConflict ? "ON CONFLICT (id) DO NOTHING" : ""}`,
    [
      item.id,
      item.name,
      item.category,
      item.unit,
      item.quantity,
      item.minimum,
      item.unitCost,
      item.supplier,
      item.createdAt,
    ],
  );
}

async function insertServiceOrderMaterial(
  executor: Pool | PoolClient,
  material: ServiceOrderMaterial,
  ignoreConflict = false,
) {
  await executor.query(
    `INSERT INTO service_order_materials (
      id, service_order_id, financial_entry_id, item_id, quantity,
      unit_cost, date, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ${ignoreConflict ? "ON CONFLICT (id) DO NOTHING" : ""}`,
    [
      material.id,
      material.serviceOrderId,
      material.financialEntryId,
      material.itemId,
      material.quantity,
      material.unitCost,
      material.date,
      material.createdAt,
    ],
  );
}

async function insertInventoryMovement(
  executor: Pool | PoolClient,
  movement: InventoryMovement,
  ignoreConflict = false,
) {
  await executor.query(
    `INSERT INTO inventory_movements (
      id, item_id, kind, quantity, reference, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6)
    ${ignoreConflict ? "ON CONFLICT (id) DO NOTHING" : ""}`,
    [
      movement.id,
      movement.itemId,
      movement.kind,
      movement.quantity,
      movement.reference,
      movement.createdAt,
    ],
  );
}

async function withTransaction<T>(
  pool: Pool | PoolClient,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = "release" in pool ? pool : await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        "A transação e sua reversão falharam.",
      );
    }
    throw error;
  } finally {
    if ("release" in client) {
      client.release();
    }
  }
}

function tenantDatabaseName(companyId: string) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(companyId)) {
    throw new Error("O identificador da empresa não é um UUID válido.");
  }
  return `tenant_${companyId.replace(/-/g, "").toLowerCase()}`;
}

function assertTenantDatabaseName(databaseName: string) {
  if (!/^tenant_[\da-f]{32}$/.test(databaseName)) {
    throw new Error("Nome de banco empresarial inválido.");
  }
}

function tenantConnectionString(controlUrl: URL, databaseName: string) {
  const url = new URL(controlUrl);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

function quoteIdentifier(identifier: string) {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("en-US");
}

function toTimestamp(value: Date | string) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toDateKey(value: Date | string) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function postgresCode(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : undefined;
}

function throwIfUniqueViolation(error: unknown, message: string): never | void {
  if (postgresCode(error) === "23505") {
    throw new ConflictError(message);
  }
}

