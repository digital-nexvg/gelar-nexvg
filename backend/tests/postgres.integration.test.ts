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

    for (const companyId of companyIds) {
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
      notes: "",
      createdAt: now,
    };
    await repository.createCustomer(firstCustomer);

    expect(await repository.listCustomers(companies[0]!.id)).toEqual([
      firstCustomer,
    ]);
    expect(await repository.listCustomers(companies[1]!.id)).toEqual([]);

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
});
