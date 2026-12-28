import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/auth/passwords.js";
import { applyTenantMigrations } from "../src/database/schema.js";
import { newDataStore } from "../src/domain/models.js";
import { PostgresRepository } from "../src/repositories/PostgresRepository.js";
import { companyTeamCode } from "../src/domain/team.js";

const databaseUrl = process.env.NEXVG_POSTGRES_TEST_URL;
const provisioningUrl = process.env.NEXVG_POSTGRES_TEST_PROVISIONER_URL;
const postgresDescribe =
  databaseUrl && provisioningUrl ? describe : describe.skip;

postgresDescribe("PostgreSQL tenant isolation", () => {
  const companyIds = [randomUUID(), randomUUID()];
  const deletionCompanyId = randomUUID();
  const migrationCompanyId = randomUUID();
  const upgradeCompanyId = randomUUID();
  const teamCompanyIds = [randomUUID(), randomUUID()];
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

    for (const companyId of [...companyIds, deletionCompanyId, migrationCompanyId, upgradeCompanyId, ...teamCompanyIds]) {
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
      scheduledTime: null,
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
        paidAt: null,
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
    const paidAt = new Date().toISOString();
    await repository.updateFinancialEntryStatus(
      companies[0]!.id,
      financialEntryId,
      "paid",
      paidAt,
    );
    expect(
      (await repository.listFinancialEntries(companies[0]!.id)).find(
        (entry) => entry.id === financialEntryId,
      ),
    ).toMatchObject({ status: "paid", paidAt });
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

    const climateCompany = companies[1]!;
    const employeeId = randomUUID();
    const employee = {
      id: employeeId,
      companyId: climateCompany.id,
      name: "Técnico de teste",
      login: "tecnico",
      jobTitle: "Técnico",
      passwordHash: "team-hash",
      status: "active" as const,
      permissions: { viewAllOrders: false, updateStatus: true, addNotes: true },
      createdAt: now,
    };
    expect((await repository.findCompanyByTeamCode(companyTeamCode(climateCompany.id)))?.id)
      .toBe(climateCompany.id);
    await repository.createTeamEmployee(employee);
    expect(await repository.findTeamEmployeeByLogin(climateCompany.id, "TECNICO"))
      .toMatchObject({ id: employeeId });
    expect(await repository.findTeamEmployee(companies[0]!.id, employeeId)).toBeUndefined();
    const climateCustomer = { ...firstCustomer, id: randomUUID(), companyId: climateCompany.id };
    await repository.createCustomer(climateCustomer);
    const climateOrder = await repository.createServiceOrder({
      id: randomUUID(), companyId: climateCompany.id, customerId: climateCustomer.id,
      phone: "11999990000", serviceType: "repair", equipment: "Ar condicionado",
      address: "Rua Central, 100", date: now.slice(0, 10), priority: "normal",
      scheduledTime: "14:30",
      problem: "Teste da ordem", status: "open", createdAt: now,
    });
    expect(await repository.findServiceOrder(climateCompany.id, climateOrder.id))
      .toMatchObject({ scheduledTime: "14:30" });
    const assignmentEvent = {
      id: randomUUID(), companyId: climateCompany.id, orderId: climateOrder.id,
      actorId: randomUUID(), actorType: "client" as const, actorName: "gestor",
      kind: "assignment" as const, previousStatus: null, newStatus: null,
      note: "Atribuição de teste", createdAt: now,
    };
    await repository.setTeamOrderAssignments(
      climateCompany.id, climateOrder.id, [employeeId], assignmentEvent,
    );
    expect(await repository.listTeamOrderAssignments(climateCompany.id, climateOrder.id))
      .toEqual([employeeId]);
    expect(await repository.listTeamOrders(climateCompany.id, employeeId))
      .toMatchObject([{ id: climateOrder.id }]);
    const sessionId = randomUUID();
    await repository.createTeamSession({
      id: sessionId, companyId: climateCompany.id, employeeId,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }, employee.passwordHash);
    await repository.updateTeamOrder(
      climateCompany.id, employeeId, sessionId, climateOrder.id,
      { status: "in_progress" }, randomUUID(), new Date().toISOString(),
    );
    expect((await repository.findServiceOrder(climateCompany.id, climateOrder.id))?.status)
      .toBe("in_progress");
    expect(await repository.listTeamOrderEvents(climateCompany.id, climateOrder.id, employeeId))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "status", actorId: employeeId, newStatus: "in_progress" }),
      ]));
    const attendance = {
      companyId: climateCompany.id, orderId: climateOrder.id, description: "Serviço executado",
      photos: [{ id: randomUUID(), name: "foto.png", type: "image/png" as const,
        data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=" }],
      revision: randomUUID(),
    };
    const closure = { cause: "Falha", solution: "Reparo", signature: [[{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.7 }]] };
    const save = (data: typeof attendance, previous: string | null, close: boolean) =>
      repository.saveTeamAttendance(data, previous, employeeId, sessionId, close ? closure : null, randomUUID(), randomUUID(), new Date().toISOString());
    await save(attendance, null, false);
    expect(await repository.getTeamAttendance(climateCompany.id, climateOrder.id, employeeId)).toEqual({ ...attendance, closures: [] });
    await expect(repository.getTeamAttendance(companies[0]!.id, climateOrder.id)).rejects.toMatchObject({ statusCode: 404 });
    const edited = { ...attendance, description: "Serviço concluído", revision: randomUUID() };
    await save(edited, attendance.revision, false);
    await expect(save(attendance, attendance.revision, true)).rejects.toMatchObject({ statusCode: 409 });
    expect((await repository.findServiceOrder(climateCompany.id, climateOrder.id))?.status).toBe("in_progress");
    const closed = await save({ ...edited, revision: randomUUID() }, edited.revision, true);
    expect(closed.closures).toMatchObject([{ ...closure, employeeId, description: edited.description }]);
    expect(await repository.getTeamAttendance(climateCompany.id, climateOrder.id)).toEqual(closed);
    expect((await repository.findServiceOrder(climateCompany.id, climateOrder.id))?.status).toBe("completed");
    await repository.resetTeamPassword(climateCompany.id, employeeId, "new-team-hash");
    expect(await repository.findTeamSession(climateCompany.id, sessionId)).toBeUndefined();
    await expect(repository.updateTeamOrder(
      climateCompany.id, employeeId, sessionId, climateOrder.id,
      { status: "completed" }, randomUUID(), new Date().toISOString(),
    )).rejects.toMatchObject({ statusCode: 401 });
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

  it("preserves team data when migrating JSON without restoring removed assignments", async () => {
    const now = new Date().toISOString();
    const store = newDataStore();
    const employeeId = randomUUID();
    const orderId = randomUUID();
    const customerId = randomUUID();
    const sessionId = randomUUID();
    store.companies.push({
      id: migrationCompanyId, name: "Empresa importada", email: `import-${suffix}@example.test`,
      segment: "climatization", status: "active", createdAt: now,
    });
    store.customers.push({
      id: customerId, companyId: migrationCompanyId, name: "Cliente importado",
      email: "", phone: "", document: "", address: "", number: "", neighborhood: "",
      city: "", vehiclePlate: "", vehicleMake: "", vehicleModel: "", vehicleYear: "",
      vehicleColor: "", notes: "", createdAt: now,
    });
    store.serviceOrders.push({
      id: orderId, companyId: migrationCompanyId, customerId, number: "OS-0001",
      phone: "11999999999", serviceType: "repair", equipment: "Ar condicionado",
      address: "Rua teste", date: now.slice(0, 10), priority: "normal",
      scheduledTime: "09:15",
      problem: "Teste da ordem", status: "open", createdAt: now,
    });
    store.teamEmployees.push({
      id: employeeId, companyId: migrationCompanyId, name: "Funcionário importado",
      login: "tecnico", jobTitle: "Técnico", passwordHash: "hash-test",
      status: "active", permissions: { viewAllOrders: false, updateStatus: true, addNotes: true },
      createdAt: now,
    });
    store.teamSessions.push({
      id: sessionId, companyId: migrationCompanyId, employeeId,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    store.teamAssignments.push({ companyId: migrationCompanyId, orderId, employeeId });
    store.teamOrderEvents.push({
      id: randomUUID(), companyId: migrationCompanyId, orderId, actorId: employeeId,
      actorType: "employee", actorName: "Funcionário importado", kind: "note",
      previousStatus: null, newStatus: null, note: "Observação importada", createdAt: now,
    });
    const attendance = {
      companyId: migrationCompanyId, orderId, description: "Atendimento importado",
      photos: [{ id: randomUUID(), name: "foto.png", type: "image/png" as const,
        data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=" }],
      revision: randomUUID(),
      closures: [{
        id: randomUUID(), description: "Atendimento importado", cause: "Falha", solution: "Reparo",
        employeeId, employeeName: "Funcionário importado", closedAt: now,
        signature: [[{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.7 }]],
      }],
    };
    store.teamAttendances.push(attendance);

    await repository.importDataStore(store);
    expect(await repository.findServiceOrder(migrationCompanyId, orderId))
      .toMatchObject({ scheduledTime: "09:15" });
    expect(await repository.listTeamEmployees(migrationCompanyId)).toMatchObject([{ id: employeeId }]);
    expect(await repository.listTeamOrderAssignments(migrationCompanyId, orderId)).toEqual([employeeId]);
    expect(await repository.listTeamOrderEvents(migrationCompanyId, orderId)).toMatchObject([
      { note: "Observação importada" },
    ]);
    expect(await repository.getTeamAttendance(migrationCompanyId, orderId)).toEqual(attendance);
    expect(await repository.findTeamSession(migrationCompanyId, sessionId)).toBeUndefined();
    await repository.setTeamOrderAssignments(migrationCompanyId, orderId, [], {
      id: randomUUID(), companyId: migrationCompanyId, orderId, actorId: randomUUID(),
      actorType: "client", actorName: "Gestor", kind: "assignment", previousStatus: null,
      newStatus: null, note: "Atribuições removidas.", createdAt: new Date().toISOString(),
    });
    await repository.importDataStore(store);
    expect(await repository.listTeamOrderAssignments(migrationCompanyId, orderId)).toEqual([]);
    store.teamEmployees[0]!.name = "Nome alterado no JSON";
    await expect(repository.importDataStore(store)).rejects.toMatchObject({ statusCode: 409 });
  }, 30_000);

  it("adds the scheduled time to existing tenant databases without changing old orders", async () => {
    const now = new Date().toISOString();
    const customerId = randomUUID();
    await repository.createCompanyWithOwner({
      id: upgradeCompanyId, name: "Empresa para migração", email: `upgrade-${suffix}@example.test`,
      segment: "climatization", status: "active", createdAt: now,
    }, {
      id: randomUUID(), companyId: upgradeCompanyId, login: `upgrade-${suffix}`,
      email: `owner-upgrade-${suffix}@example.test`, passwordHash: "test-hash",
      status: "active", mustChangePassword: false, lastSeenAt: null, createdAt: now,
    });
    await repository.createCustomer({
      id: customerId, companyId: upgradeCompanyId, name: "Cliente",
      email: "", phone: "", document: "", address: "", number: "", neighborhood: "",
      city: "", vehiclePlate: "", vehicleMake: "", vehicleModel: "", vehicleYear: "",
      vehicleColor: "", notes: "", createdAt: now,
    });
    const order = await repository.createServiceOrder({
      id: randomUUID(), companyId: upgradeCompanyId, customerId, phone: "11999999999",
      serviceType: "repair", equipment: "Ar condicionado", address: "Rua teste",
      date: now.slice(0, 10), scheduledTime: null, priority: "normal",
      problem: "Registro anterior", status: "open", createdAt: now,
    });
    const tenantUrl = new URL(databaseUrl!);
    tenantUrl.pathname = `/tenant_${upgradeCompanyId.replace(/-/g, "")}`;
    const tenantPool = new Pool({ connectionString: tenantUrl.toString() });
    try {
      await tenantPool.query("ALTER TABLE service_orders DROP COLUMN scheduled_time");
      await tenantPool.query("ALTER TABLE team_order_attendances DROP COLUMN closures");
      const attendanceRevision = randomUUID();
      await tenantPool.query(
        "INSERT INTO team_order_attendances (order_id, description, photos, revision) VALUES ($1,$2,$3,$4)",
        [order.id, "Atendimento anterior", "[]", attendanceRevision],
      );
      await tenantPool.query("DELETE FROM schema_migrations WHERE version = $1", ["009_service_order_scheduled_time"]);
      await tenantPool.query("DELETE FROM schema_migrations WHERE version = $1", ["011_team_attendance_closures"]);
      await applyTenantMigrations(tenantPool);
      await applyTenantMigrations(tenantPool);
      expect(await repository.findServiceOrder(upgradeCompanyId, order.id))
        .toMatchObject({ problem: "Registro anterior", scheduledTime: null });
      expect(await repository.getTeamAttendance(upgradeCompanyId, order.id)).toMatchObject({
        description: "Atendimento anterior", revision: attendanceRevision, closures: [],
      });
    } finally {
      await tenantPool.end();
    }
  }, 30_000);

  it("enforces team authorization through HTTP against tenant databases", async () => {
    const app = createApp(repository);
    const now = new Date().toISOString();
    const password = "Equipe-Teste-123";
    const passwordHash = await hashPassword(password);
    const managers = teamCompanyIds.map(() => request.agent(app));
    for (const [index, companyId] of teamCompanyIds.entries()) {
      await repository.createCompanyWithOwner({
        id: companyId, name: `Empresa equipe ${index}`, email: `team-${index}-${suffix}@example.test`,
        segment: "climatization", status: "active", createdAt: now,
      }, {
        id: randomUUID(), companyId, login: `team-manager-${index}-${suffix}`,
        email: `manager-${index}-${suffix}@example.test`, passwordHash,
        status: "active", mustChangePassword: false, lastSeenAt: null, createdAt: now,
      });
      await managers[index]!.post("/api/v1/client/auth/login")
        .send({ login: `team-manager-${index}-${suffix}`, password }).expect(200);
    }

    const manager = managers[0]!;
    const otherManager = managers[1]!;
    const { body: team } = await manager.get("/api/v1/client/team").expect(200);
    const { body: otherTeam } = await otherManager.get("/api/v1/client/team").expect(200);
    const permissions = { viewAllOrders: false, updateStatus: true, addNotes: true };
    const { body: created } = await manager.post("/api/v1/client/team").send({
      name: "Técnico de campo", login: "tecnico", jobTitle: "Técnico", password, permissions,
    }).expect(201);
    const employeeId = created.employee.id;
    const secondInput = {
      name: "Segundo técnico", login: "tecnico2", jobTitle: "Técnico", permissions,
    };
    const { body: secondCreated } = await manager.post("/api/v1/client/team")
      .send({ ...secondInput, password }).expect(201);
    const { body: otherCreated } = await otherManager.post("/api/v1/client/team")
      .send({ name: "Técnico de outra empresa", login: "outro", jobTitle: "Técnico", password, permissions })
      .expect(201);
    const secondEmployeeId = secondCreated.employee.id;
    const { body: customer } = await manager.post("/api/v1/client/customers")
      .send({ name: "Cliente de teste" }).expect(201);
    const orderInput = {
      customerId: customer.customer.id, phone: "11999999999", serviceType: "repair",
      equipment: "Ar condicionado", address: "Rua teste", date: now.slice(0, 10),
      scheduledTime: "10:45", priority: "normal",
    };
    await manager.post("/api/v1/client/service-orders")
      .send({ ...orderInput, employeeIds: [employeeId, otherCreated.employee.id] }).expect(400);
    await manager.put(`/api/v1/client/team/${secondEmployeeId}`)
      .send({ ...secondInput, status: "blocked" }).expect(200);
    await manager.post("/api/v1/client/service-orders")
      .send({ ...orderInput, employeeIds: [secondEmployeeId] }).expect(400);
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders).toEqual([]);
    await manager.put(`/api/v1/client/team/${secondEmployeeId}`)
      .send({ ...secondInput, status: "active" }).expect(200);
    const { body: createdOrder } = await manager.post("/api/v1/client/service-orders")
      .send({ ...orderInput, employeeIds: [employeeId, secondEmployeeId] }).expect(201);
    expect(createdOrder.order).toMatchObject({ scheduledTime: "10:45", problem: "" });
    const orderId = createdOrder.order.id;
    const report = await manager.get(`/api/v1/client/service-orders/${orderId}/report`).expect(200);
    expect(report.body.report).toMatchObject({
      order: { id: orderId },
      customer: { id: customer.customer.id },
      responsible: expect.arrayContaining([
        { name: "Técnico de campo", jobTitle: "Técnico" },
        { name: "Segundo técnico", jobTitle: "Técnico" },
      ]),
      materials: [],
      entries: [],
      attendance: null,
    });
    await otherManager.get(`/api/v1/client/service-orders/${orderId}/report`).expect(404);
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId).completedAt).toBeNull();
    await manager.patch(`/api/v1/client/service-orders/${orderId}/status`)
      .send({ status: "completed" }).expect(204);
    const completionEvents = (await manager.get(`/api/v1/client/team/orders/${orderId}/events`).expect(200)).body.events;
    expect((await repository.listTeamOrders(teamCompanyIds[0]!, employeeId))
      .find((order) => order.id === orderId)?.completedAt)
      .toBe(completionEvents.find((event: { newStatus: string }) => event.newStatus === "completed").createdAt);
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId).completedAt)
      .toBe(completionEvents.find((event: { newStatus: string }) => event.newStatus === "completed").createdAt);
    await manager.patch(`/api/v1/client/service-orders/${orderId}/status`)
      .send({ status: "open" }).expect(204);
    expect((await repository.listTeamOrders(teamCompanyIds[0]!, employeeId))
      .find((order) => order.id === orderId)?.completedAt).toBeNull();
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId).completedAt).toBeNull();
    const assignments = await manager.get(`/api/v1/client/team/orders/${orderId}/assignments`).expect(200);
    expect(assignments.body.employeeIds).toHaveLength(2);
    expect(assignments.body.employeeIds).toEqual(expect.arrayContaining([employeeId, secondEmployeeId]));
    await otherManager.put(`/api/v1/client/team/orders/${orderId}/assignments`)
      .send({ employeeIds: [employeeId] }).expect(404);
    const employee = request.agent(app);
    await employee.post("/api/v1/team/auth/login")
      .send({ companyCode: team.companyCode, login: "tecnico", password }).expect(200);
    expect((await employee.get("/api/v1/team/orders").expect(200)).body.orders)
      .toMatchObject([{ id: orderId, scheduledTime: "10:45", problem: "",
        responsibleNames: expect.arrayContaining(["Técnico de campo", "Segundo técnico"]) }]);
    const secondEmployee = request.agent(app);
    await secondEmployee.post("/api/v1/team/auth/login")
      .send({ companyCode: team.companyCode, login: "tecnico2", password }).expect(200);
    expect((await secondEmployee.get("/api/v1/team/orders").expect(200)).body.orders)
      .toMatchObject([{ id: orderId }]);
    await manager.put(`/api/v1/client/team/${secondEmployeeId}`)
      .send({ ...secondInput, status: "blocked" }).expect(200);
    expect((await employee.get("/api/v1/team/orders").expect(200)).body.orders[0].responsibleNames)
      .toEqual(expect.arrayContaining(["Técnico de campo", "Segundo técnico"]));
    const otherEmployee = request.agent(app);
    await otherEmployee.post("/api/v1/team/auth/login")
      .send({ companyCode: otherTeam.companyCode, login: "outro", password }).expect(200);
    expect((await otherEmployee.get("/api/v1/team/orders").expect(200)).body.orders).toEqual([]);
    await otherEmployee.patch(`/api/v1/team/orders/${orderId}/status`).send({ status: "cancelled" }).expect(404);
    await employee.patch(`/api/v1/team/orders/${orderId}/status`).send({ status: "cancelled" }).expect(409);
    await employee.get("/api/v1/client/financial-entries").expect(401);
    await employee.patch(`/api/v1/team/orders/${orderId}/status`)
      .send({ status: "in_progress" }).expect(204);
    await employee.post(`/api/v1/team/orders/${orderId}/notes`)
      .send({ note: "Teste em PostgreSQL" }).expect(204);
    expect((await manager.get(`/api/v1/client/team/orders/${orderId}/events`).expect(200)).body.events)
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "assignment", actorName: `team-manager-0-${suffix}` }),
        expect.objectContaining({ kind: "status", actorId: employeeId, newStatus: "in_progress" }),
        expect.objectContaining({ kind: "note", actorId: employeeId, note: "Teste em PostgreSQL" }),
      ]));
    const attendanceUrl = `/api/v1/team/orders/${orderId}/attendance`;
    const saved = (await employee.put(attendanceUrl).send({
      description: "Atendimento salvo", photos: [], previousRevision: null, close: false,
    }).expect(200)).body.attendance;
    await manager.put(`/api/v1/client/team/${employeeId}`).send({
      name: "Técnico de campo", login: "tecnico", jobTitle: "Técnico", status: "active",
      permissions: { ...permissions, updateStatus: false },
    }).expect(200);
    await employee.patch(`/api/v1/team/orders/${orderId}/status`).send({ status: "cancelled" }).expect(403);
    await manager.put(`/api/v1/client/team/${employeeId}`).send({
      name: "Técnico de campo", login: "tecnico", jobTitle: "Técnico", status: "active", permissions,
    }).expect(200);
    await employee.patch(`/api/v1/team/orders/${orderId}/status`).send({ status: "cancelled" }).expect(204);
    expect((await employee.get(attendanceUrl).expect(200)).body.attendance).toEqual(saved);
    expect((await employee.get(`/api/v1/team/orders/${orderId}/events`).expect(200)).body.events)
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "status", previousStatus: "in_progress", newStatus: "cancelled", actorId: employeeId }),
      ]));
    await repository.updateCompanyStatus(teamCompanyIds[0]!, "blocked");
    await employee.get("/api/v1/team/orders").expect(401);
    await repository.updateCompanyStatus(teamCompanyIds[0]!, "active");
    await employee.get("/api/v1/team/orders").expect(401);
  }, 30_000);
});
