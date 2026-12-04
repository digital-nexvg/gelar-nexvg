import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgresRepository } from "../src/repositories/PostgresRepository.js";

const databaseUrl = process.env.NEXVG_POSTGRES_TEST_URL;
const provisioningUrl = process.env.NEXVG_POSTGRES_TEST_PROVISIONER_URL;
const postgresDescribe =
  databaseUrl && provisioningUrl ? describe : describe.skip;

postgresDescribe("PostgreSQL tenant isolation", () => {
  const companyIds = [randomUUID(), randomUUID()];
  const deletionCompanyId = randomUUID();
  const suffix = randomUUID();
  let repository: PostgresRepository;
  let controlPool: Pool;
  let provisioningPool: Pool;

  beforeAll(async () => {
    repository = new PostgresRepository({
      databaseUrl: databaseUrl!,
      provisioningUrl: provisioningUrl!,
    });
    await repository.initialize();
    controlPool = new Pool({ connectionString: databaseUrl });
    provisioningPool = new Pool({ connectionString: provisioningUrl });
  });

  afterAll(async () => {
    await repository?.close();
    if (!controlPool || !provisioningPool) {
      return;
    }

    for (const companyId of [...companyIds, deletionCompanyId]) {
      await controlPool.query(
        "DELETE FROM auth_sessions WHERE company_id = $1",
        [companyId],
      );
      await controlPool.query(
        `DELETE FROM client_user_identifiers
         WHERE user_id IN (SELECT id FROM client_users WHERE company_id = $1)`,
        [companyId],
      );
      await controlPool.query(
        "DELETE FROM client_users WHERE company_id = $1",
        [companyId],
      );
      const company = await controlPool.query<{ database_name: string }>(
        "DELETE FROM companies WHERE id = $1 RETURNING database_name",
        [companyId],
      );
      const databaseName = company.rows[0]?.database_name;
      if (databaseName && /^tenant_[\da-f]{32}$/.test(databaseName)) {
        await provisioningPool.query(
          `DROP DATABASE IF EXISTS "${databaseName}"`,
        );
      }
    }
    await Promise.all([controlPool.end(), provisioningPool.end()]);
  });

  it("creates a separate database and keeps customers isolated per company", async () => {
    const now = new Date().toISOString();
    const companies = companyIds.map((id, index) => ({
      id,
      name: `Tenant ${index} ${suffix}`,
      email: `tenant-${index}-${suffix}@example.test`,
      segment: index === 0 ? "automotive" as const : "climatization" as const,
      status: "active" as const,
      createdAt: now,
    }));

    for (const [index, company] of companies.entries()) {
      await repository.createCompanyWithOwner(company, {
        id: randomUUID(),
        companyId: company.id,
        login: `tenant-${index}-${suffix}`,
        email: company.email,
        passwordHash: "test-hash",
        status: "active",
        mustChangePassword: true,
        lastSeenAt: null,
        createdAt: now,
      });
    }

    const firstCustomer = {
      id: randomUUID(),
      companyId: companies[0]!.id,
      name: "Cliente isolado",
      email: "",
      phone: "",
      document: "",
      address: "",
      number: "",
      neighborhood: "",
      city: "",
      vehiclePlate: "",
      vehicleMake: "",
      vehicleModel: "",
      vehicleYear: "",
      vehicleColor: "",
      notes: "",
      createdAt: now,
    };
    await repository.createCustomer(firstCustomer);

    expect(await repository.listCustomers(companies[0]!.id)).toEqual([
      firstCustomer,
    ]);
    expect(await repository.listCustomers(companies[1]!.id)).toEqual([]);

    const automotiveOrder = await repository.createServiceOrder({
      id: randomUUID(),
      companyId: companies[0]!.id,
      customerId: firstCustomer.id,
      phone: "11999990000",
      serviceType: "window_film",
      equipment: "Veículo de teste",
      address: "Rua Central, 100",
      date: now.slice(0, 10),
      priority: "normal",
      problem: "Aplicação de película.",
      status: "open",
      createdAt: now,
    });
    expect(automotiveOrder.serviceType).toBe("window_film");

    const automotiveStock = {
      id: randomUUID(),
      companyId: companies[0]!.id,
      name: "Película automotiva",
      category: "automotive" as const,
      unit: "meter" as const,
      quantity: 20,
      minimum: 5,
      unitCost: 10.5,
      supplier: "",
      createdAt: now,
    };
    await repository.createInventoryItem(automotiveStock, undefined);
    const financialEntryId = randomUUID();
    await repository.createFinancialEntry(
      {
        id: financialEntryId,
        companyId: companies[0]!.id,
        customerId: firstCustomer.id,
        counterparty: firstCustomer.name,
        description: "Serviço automotivo",
        kind: "income",
        category: "service",
        status: "pending",
        amount: 400,
        dueDate: now.slice(0, 10),
        paymentMethod: null,
        serviceOrder: automotiveOrder.number,
        createdAt: now,
      },
      [
        {
          id: randomUUID(),
          companyId: companies[0]!.id,
          serviceOrderId: automotiveOrder.id,
          financialEntryId,
          itemId: automotiveStock.id,
          quantity: 2,
          date: now.slice(0, 10),
          createdAt: now,
        },
      ],
    );
    expect(await repository.listInventoryItems(companies[0]!.id)).toEqual([
      { ...automotiveStock, quantity: 18 },
    ]);
    expect(await repository.listServiceOrderMaterials(companies[0]!.id)).toMatchObject([
      { itemId: automotiveStock.id, quantity: 2, unitCost: 10.5 },
    ]);

    const databases = await controlPool.query<{ database_name: string }>(
      `SELECT database_name FROM companies
       WHERE id = ANY($1::uuid[]) ORDER BY id`,
      [companyIds],
    );
    expect(databases.rows).toHaveLength(2);
    expect(databases.rows[0]?.database_name).not.toBe(
      databases.rows[1]?.database_name,
    );
  });

  it("deletes the tenant database and associated control-plane records", async () => {
    const companyId = deletionCompanyId;
    const now = new Date().toISOString();
    const company = {
      id: companyId,
      name: `Tenant para exclusão ${suffix}`,
      email: `tenant-delete-${suffix}@example.test`,
      segment: "climatization" as const,
      status: "active" as const,
      createdAt: now,
    };
    const owner = {
      id: randomUUID(),
      companyId,
      login: `tenant-delete-${suffix}`,
      email: company.email,
      passwordHash: "test-hash",
      status: "active" as const,
      mustChangePassword: true,
      lastSeenAt: null,
      createdAt: now,
    };
    const sessionId = randomUUID();

    await repository.createCompanyWithOwner(company, owner);
    await repository.updateClientLastSeen(owner.id, now);
    expect((await repository.findClientUserById(owner.id))?.lastSeenAt).toBe(
      now,
    );
    await repository.createSession({
      id: sessionId,
      principalType: "client",
      principalId: owner.id,
      companyId,
      refreshTokenHash: `tenant-delete-${suffix}`,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      revokedAt: null,
      createdAt: now,
    });

    await repository.deleteCompany(companyId);

    const [companyResult, userResult, sessionResult, databaseResult] =
      await Promise.all([
        controlPool.query("SELECT 1 FROM companies WHERE id = $1", [companyId]),
        controlPool.query("SELECT 1 FROM client_users WHERE id = $1", [
          owner.id,
        ]),
        controlPool.query("SELECT 1 FROM auth_sessions WHERE id = $1", [
          sessionId,
        ]),
        provisioningPool.query("SELECT 1 FROM pg_database WHERE datname = $1", [
          `tenant_${companyId.replace(/-/g, "")}`,
        ]),
      ]);
    expect(companyResult.rowCount).toBe(0);
    expect(userResult.rowCount).toBe(0);
    expect(sessionResult.rowCount).toBe(0);
    expect(databaseResult.rowCount).toBe(0);
  });
});
