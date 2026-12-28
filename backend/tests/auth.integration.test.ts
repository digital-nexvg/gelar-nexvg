import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { hashPassword } from "../src/auth/passwords.js";
import { createApp } from "../src/app.js";
import { serviceOrderSchema } from "../src/domain/operations.js";
import { JsonIdentityRepository } from "../src/repositories/JsonIdentityRepository.js";
import type { PasswordResetEmailSender } from "../src/services/PasswordResetEmailSender.js";

const initialAdminPassword = "Admin-Password-For-Test-42";
const temporaryClientPassword = "Temporary-Client-Pass-42";
const permanentClientPassword = "Permanent-Client-Pass-42";

describe("authentication and company access", () => {
  let directory: string;
  let repository: JsonIdentityRepository;
  let app: ReturnType<typeof createApp>;
  let adminAgent: ReturnType<typeof request.agent>;
  let sentResetEmail: { recipient: string; resetUrl: string } | undefined;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "nexvg-auth-"));
    repository = new JsonIdentityRepository(
      path.join(directory, "dev-store.json"),
    );
    await repository.createAdmin({
      id: randomUUID(),
      login: "nexvg-admin",
      email: "admin@nexvg.test",
      passwordHash: await hashPassword(initialAdminPassword),
      status: "active",
      createdAt: new Date().toISOString(),
    });
    sentResetEmail = undefined;
    const passwordResetEmailSender: PasswordResetEmailSender = {
      assertConfigured() {},
      buildResetUrl(token) {
        return `https://nexvg.test/reset-password?token=${token}`;
      },
      async sendPasswordResetEmail(recipient, resetUrl) {
        sentResetEmail = { recipient, resetUrl };
      },
    };
    app = createApp(repository, passwordResetEmailSender);
    adminAgent = request.agent(app);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("creates a company, enforces the provisional password change, and blocks inactive companies", async () => {
    const unauthenticated = await request(app).get("/api/v1/admin/companies");
    expect(unauthenticated.status).toBe(401);

    const adminLogin = await adminAgent
      .post("/api/v1/admin/auth/login")
      .send({ login: "admin@nexvg.test", password: initialAdminPassword })
      .expect(200);
    expect(adminLogin.body.user.role).toBe("platform_admin");
    expect(JSON.stringify(adminLogin.body)).not.toContain("passwordHash");

    await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Senha Inválida",
        email: "contato@senhainvalida.test",
        login: "senha-invalida",
        temporaryPassword: "é".repeat(37),
      })
      .expect(400);

    const created = await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Clima Teste",
        email: "contato@climateste.test",
        login: "clima-teste",
        temporaryPassword: temporaryClientPassword,
      })
      .expect(201);
    expect(created.body.company.segment).toBe("climatization");
    expect(created.body.initialUser.mustChangePassword).toBe(true);
    expect(JSON.stringify(created.body)).not.toContain(
      temporaryClientPassword,
    );
    expect(JSON.stringify(created.body)).not.toContain("passwordHash");
    const companyBeforePasswordChange = await adminAgent
      .get("/api/v1/admin/companies")
      .expect(200);
    expect(
      companyBeforePasswordChange.body.companies[0].users[0]
        .mustChangePassword,
    ).toBe(true);
    expect(
      companyBeforePasswordChange.body.companies[0].users[0].lastSeenAt,
    ).toBeNull();

    const clientAgent = request.agent(app);
    const clientLogin = await clientAgent
      .post("/api/v1/client/auth/login")
      .send({ login: "clima-teste", password: temporaryClientPassword })
      .expect(200);
    expect(clientLogin.body.user.company.name).toBe("Clima Teste");
    expect(clientLogin.body.user.mustChangePassword).toBe(true);
    expect(JSON.stringify(clientLogin.body)).not.toContain("passwordHash");

    await repository.updateClientLastSeen(
      created.body.initialUser.id,
      new Date(Date.now() - 2 * 60_000).toISOString(),
    );
    const blockedUntilPasswordChange = await clientAgent.get(
      "/api/v1/client/profile",
    );
    expect(blockedUntilPasswordChange.status).toBe(403);
    expect(blockedUntilPasswordChange.body.error.code).toBe(
      "PASSWORD_CHANGE_REQUIRED",
    );
    const companyAfterActivity = await adminAgent
      .get("/api/v1/admin/companies")
      .expect(200);
    expect(
      Date.parse(
        companyAfterActivity.body.companies[0].users[0].lastSeenAt,
      ),
    ).toBeGreaterThan(Date.now() - 60_000);
    const companyDetails = await adminAgent
      .get(`/api/v1/admin/companies/${created.body.company.id}`)
      .expect(200);
    expect(companyDetails.body.company.users[0].lastSeenAt).toBe(
      companyAfterActivity.body.companies[0].users[0].lastSeenAt,
    );

    await clientAgent
      .post("/api/v1/client/auth/change-password")
      .send({
        currentPassword: temporaryClientPassword,
        newPassword: permanentClientPassword,
      })
      .expect(200);
    const companyAfterPasswordChange = await adminAgent
      .get("/api/v1/admin/companies")
      .expect(200);
    expect(
      companyAfterPasswordChange.body.companies[0].users[0]
        .mustChangePassword,
    ).toBe(false);

    const profile = await clientAgent
      .get("/api/v1/client/profile")
      .expect(200);
    expect(profile.body.company.name).toBe("Clima Teste");
    expect(JSON.stringify(profile.body)).not.toContain("passwordHash");

    await adminAgent
      .patch(`/api/v1/admin/companies/${created.body.company.id}/status`)
      .send({ status: "blocked" })
      .expect(200);

    await clientAgent.get("/api/v1/client/profile").expect(401);
    await request(app)
      .post("/api/v1/client/auth/login")
      .send({ login: "clima-teste", password: permanentClientPassword })
      .expect(401);

    const stored = await readFile(
      path.join(directory, "dev-store.json"),
      "utf8",
    );
    expect(stored).toContain("$2");
    expect(stored).not.toContain(temporaryClientPassword);
    expect(stored).not.toContain(permanentClientPassword);
  });

  it("creates and updates a company logo for the client portal", async () => {
    const logoDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/r3cAAAAASUVORK5CYII=";
    await adminAgent
      .post("/api/v1/admin/auth/login")
      .send({ login: "nexvg-admin", password: initialAdminPassword })
      .expect(200);
    const created = await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Logo Clima",
        email: "contato@logoclima.test",
        login: "logo-clima",
        temporaryPassword: temporaryClientPassword,
        logoDataUrl,
      })
      .expect(201);
    expect(created.body.company.logoDataUrl).toBe(logoDataUrl);

    const clientAgent = request.agent(app);
    const clientLogin = await clientAgent
      .post("/api/v1/client/auth/login")
      .send({ login: "logo-clima", password: temporaryClientPassword })
      .expect(200);
    expect(clientLogin.body.user.company.logoDataUrl).toBe(logoDataUrl);

    const updated = await adminAgent
      .patch(`/api/v1/admin/companies/${created.body.company.id}`)
      .send({
        companyName: "Logo Clima Atualizada",
        email: "novo@logoclima.test",
        segment: "climatization",
        logoDataUrl: null,
      })
      .expect(200);
    expect(updated.body.company.logoDataUrl).toBeNull();
    expect(updated.body.company.name).toBe("Logo Clima Atualizada");

    await adminAgent
      .patch(`/api/v1/admin/companies/${created.body.company.id}`)
      .send({
        companyName: "Logo Clima Atualizada",
        email: "novo@logoclima.test",
        segment: "climatization",
        logoDataUrl: "data:image/svg+xml;base64,PHN2Zz4=",
      })
      .expect(400);
  });

  it("resets a client password once using the email link and revokes existing sessions", async () => {
    await adminAgent
      .post("/api/v1/admin/auth/login")
      .send({ login: "nexvg-admin", password: initialAdminPassword })
      .expect(200);
    const created = await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Recuperação Teste",
        email: "contato@recuperacaoteste.test",
        login: "recuperacao-teste",
        temporaryPassword: temporaryClientPassword,
      })
      .expect(201);
    const clientAgent = request.agent(app);
    await clientAgent
      .post("/api/v1/client/auth/login")
      .send({ login: "recuperacao-teste", password: temporaryClientPassword })
      .expect(200);

    const unknownEmailResponse = await request(app)
      .post("/api/v1/client/auth/forgot-password")
      .send({ email: "nao-cadastrado@example.test" })
      .expect(202);
    expect(unknownEmailResponse.body.message).toBe(
      "Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.",
    );
    expect(sentResetEmail).toBeUndefined();

    await request(app)
      .post("/api/v1/client/auth/forgot-password")
      .send({ email: "CONTATO@RECUPERACAOTESTE.TEST" })
      .expect(202);
    expect(sentResetEmail?.recipient).toBe("contato@recuperacaoteste.test");
    const rawToken = new URL(sentResetEmail!.resetUrl).searchParams.get("token");
    expect(rawToken).toBeTruthy();

    const storedBeforeReset = await readFile(
      path.join(directory, "dev-store.json"),
      "utf8",
    );
    expect(storedBeforeReset).not.toContain(rawToken);

    await request(app)
      .post("/api/v1/client/auth/reset-password")
      .send({ token: rawToken, newPassword: permanentClientPassword })
      .expect(204);
    await clientAgent.get("/api/v1/client/profile").expect(401);
    await request(app)
      .post("/api/v1/client/auth/login")
      .send({ login: "recuperacao-teste", password: temporaryClientPassword })
      .expect(401);
    const loginWithNewPassword = await request(app)
      .post("/api/v1/client/auth/login")
      .send({ login: "recuperacao-teste", password: permanentClientPassword })
      .expect(200);
    expect(loginWithNewPassword.body.user.mustChangePassword).toBe(false);

    await request(app)
      .post("/api/v1/client/auth/reset-password")
      .send({ token: rawToken, newPassword: temporaryClientPassword })
      .expect(400);

    const storedAfterReset = await readFile(
      path.join(directory, "dev-store.json"),
      "utf8",
    );
    expect(storedAfterReset).not.toContain(rawToken);
    expect(storedAfterReset).not.toContain(temporaryClientPassword);
    expect(storedAfterReset).not.toContain(permanentClientPassword);
    expect(created.body.initialUser.mustChangePassword).toBe(true);
  });

  it("accepts passwords with eight characters and rejects shorter ones", async () => {
    await adminAgent
      .post("/api/v1/admin/auth/login")
      .send({ login: "nexvg-admin", password: initialAdminPassword })
      .expect(200);
    await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Senha Curta",
        email: "contato@senhacurta.test",
        login: "senha-curta",
        temporaryPassword: "Abc1234",
      })
      .expect(400);

    await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Senha Mínima",
        email: "contato@senhaminima.test",
        login: "senha-minima",
        temporaryPassword: "Abc12345",
      })
      .expect(201);

    const clientAgent = request.agent(app);
    await clientAgent
      .post("/api/v1/client/auth/login")
      .send({ login: "senha-minima", password: "Abc12345" })
      .expect(200);
    await clientAgent
      .post("/api/v1/client/auth/change-password")
      .send({
        currentPassword: "Abc12345",
        newPassword: "Abc1234",
      })
      .expect(400);
    await clientAgent
      .post("/api/v1/client/auth/change-password")
      .send({
        currentPassword: "Abc12345",
        newPassword: "Def45678",
      })
      .expect(200);
  });

  it("uses the automotive segment and persists vehicle details on customers", async () => {
    await adminAgent
      .post("/api/v1/admin/auth/login")
      .send({ login: "nexvg-admin", password: initialAdminPassword })
      .expect(200);

    await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Auto Centro",
        email: "contato@autocentro.test",
        login: "auto-centro",
        temporaryPassword: temporaryClientPassword,
        segment: "automotive",
      })
      .expect(201)
      .then(({ body }) => {
        expect(body.company.segment).toBe("automotive");
      });

    const clientAgent = request.agent(app);
    const login = await clientAgent
      .post("/api/v1/client/auth/login")
      .send({ login: "auto-centro", password: temporaryClientPassword })
      .expect(200);
    expect(login.body.user.company.segment).toBe("automotive");

    await clientAgent
      .post("/api/v1/client/auth/change-password")
      .send({
        currentPassword: temporaryClientPassword,
        newPassword: permanentClientPassword,
      })
      .expect(200);

    const createdCustomer = await clientAgent
      .post("/api/v1/client/customers")
      .send({
        name: "Marina Costa",
        phone: "11999990000",
        vehiclePlate: "ABC1D23",
        vehicleMake: "Honda",
        vehicleModel: "Civic",
        vehicleYear: "2022",
        vehicleColor: "Prata",
      })
      .expect(201);
    expect(createdCustomer.body.customer).toMatchObject({
      vehiclePlate: "ABC1D23",
      vehicleMake: "Honda",
      vehicleModel: "Civic",
      vehicleYear: "2022",
      vehicleColor: "Prata",
    });

    await clientAgent
      .patch(`/api/v1/client/customers/${createdCustomer.body.customer.id}`)
      .send({
        name: "Marina Costa Santos",
        phone: "11988880000",
        vehiclePlate: "DEF2E34",
        vehicleMake: "Toyota",
        vehicleModel: "Corolla",
        vehicleYear: "2023",
        vehicleColor: "Branco",
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.customer).toMatchObject({
          name: "Marina Costa Santos",
          phone: "11988880000",
          vehiclePlate: "DEF2E34",
          vehicleMake: "Toyota",
          vehicleModel: "Corolla",
          vehicleYear: "2023",
          vehicleColor: "Branco",
        });
      });

    const listedCustomers = await clientAgent
      .get("/api/v1/client/customers")
      .expect(200);
    expect(listedCustomers.body.customers[0]).toMatchObject({
      vehiclePlate: "DEF2E34",
      vehicleModel: "Corolla",
    });

    const today = new Date().toISOString().slice(0, 10);
    await clientAgent
      .post("/api/v1/client/service-orders")
      .send({
        customerId: createdCustomer.body.customer.id,
        serviceType: "window_film",
        priority: "normal",
        employeeIds: [randomUUID()],
      })
      .expect(400);
    const serviceOrder = await clientAgent
      .post("/api/v1/client/service-orders")
      .send({
        customerId: createdCustomer.body.customer.id,
        serviceType: "window_film",
        priority: "normal",
      })
      .expect(201);
    expect(serviceOrder.body.order).toMatchObject({
      serviceType: "window_film",
      phone: "11988880000",
      equipment: "DEF2E34 · Toyota Corolla · 2023",
      date: today,
      scheduledTime: null,
      address: "",
      problem: "",
    });
    await clientAgent
      .post("/api/v1/client/service-orders")
      .send({
        customerId: createdCustomer.body.customer.id,
        serviceType: "window_film",
        priority: "normal",
        scheduledTime: "09:30",
      })
      .expect(400);

    const inventoryItem = await clientAgent
      .post("/api/v1/client/inventory/items")
      .send({
        name: "Película automotiva",
        category: "automotive",
        unit: "meter",
        quantity: 20,
        minimum: 5,
        unitCost: 10.5,
      })
      .expect(201);
    expect(inventoryItem.body.item.category).toBe("automotive");
    expect(inventoryItem.body.item.unitCost).toBe(10.5);

    const financialEntry = await clientAgent
      .post("/api/v1/client/financial-entries")
      .send({
        customerId: createdCustomer.body.customer.id,
        description: "Aplicação de película",
        kind: "income",
        category: "service",
        amount: 400,
        dueDate: today,
        serviceDate: today,
        serviceOrderId: serviceOrder.body.order.id,
        materials: [
          { itemId: inventoryItem.body.item.id, quantity: 2 },
        ],
      })
      .expect(201);
    expect(financialEntry.body.entry.serviceOrder).toBe(
      serviceOrder.body.order.number,
    );
    expect(financialEntry.body.entry.serviceOrderId).toBe(
      serviceOrder.body.order.id,
    );
    const report = await clientAgent
      .get(`/api/v1/client/service-orders/${serviceOrder.body.order.id}/report`)
      .expect(200);
    expect(report.headers["cache-control"]).toBe("no-store");
    expect(report.body.report).toMatchObject({
      order: { id: serviceOrder.body.order.id, serviceType: "window_film" },
      customer: { id: createdCustomer.body.customer.id, vehiclePlate: "DEF2E34" },
      entries: [{ id: financialEntry.body.entry.id, amount: 400 }],
      materials: [{ itemName: "Película automotiva", unit: "meter", quantity: 2, unitCost: 10.5 }],
      responsible: [],
      attendance: null,
    });
    const emptyCustomerServiceHistory = await clientAgent
      .get(`/api/v1/client/customers/${createdCustomer.body.customer.id}/service-history`)
      .expect(200);
    expect(emptyCustomerServiceHistory.body.history).toHaveLength(0);

    const paymentConfirmation = await clientAgent
      .patch(`/api/v1/client/financial-entries/${financialEntry.body.entry.id}/status`)
      .send({ status: "paid" })
      .expect(200);
    expect(Date.parse(paymentConfirmation.body.paidAt)).not.toBeNaN();
    const paidAt = paymentConfirmation.body.paidAt;
    const paidEntryList = await clientAgent
      .get("/api/v1/client/financial-entries")
      .expect(200);
    expect(paidEntryList.headers["cache-control"]).toBe("no-store");
    const paidEntry = paidEntryList.body.entries.find(
      (entry: { id: string }) => entry.id === financialEntry.body.entry.id,
    );
    expect(Date.parse(paidEntry.paidAt)).not.toBeNaN();
    expect(paidEntry.paidAt).toBe(paidAt);
    const customerServiceHistory = await clientAgent
      .get(`/api/v1/client/customers/${createdCustomer.body.customer.id}/service-history`)
      .expect(200);
    expect(customerServiceHistory.body.history).toMatchObject([
      {
        financialEntryId: financialEntry.body.entry.id,
        serviceOrderId: serviceOrder.body.order.id,
        customerId: createdCustomer.body.customer.id,
        serviceOrderNumber: serviceOrder.body.order.number,
        serviceDate: today,
        serviceType: "window_film",
        description: "Aplicação de película",
        amount: 400,
      },
    ]);

    const repeatedConfirmation = await clientAgent
      .patch(`/api/v1/client/financial-entries/${financialEntry.body.entry.id}/status`)
      .send({ status: "paid" })
      .expect(200);
    expect(repeatedConfirmation.body.paidAt).toBe(paidAt);
    const repeatedPayment = await clientAgent
      .get("/api/v1/client/financial-entries")
      .expect(200);
    expect(
      repeatedPayment.body.entries.find(
        (entry: { id: string }) => entry.id === financialEntry.body.entry.id,
      ).paidAt,
    ).toBe(paidAt);
    const unchangedServiceHistory = await clientAgent
      .get(`/api/v1/client/customers/${createdCustomer.body.customer.id}/service-history`)
      .expect(200);
    expect(unchangedServiceHistory.body.history).toHaveLength(1);

    const editPayload = {
      description: "Aplicação de película editada",
      category: "service",
      amount: 450,
      dueDate: today,
      serviceDate: today,
      paymentMethod: "pix",
    };
    const edited = await clientAgent
      .patch(`/api/v1/client/financial-entries/${financialEntry.body.entry.id}`)
      .send(editPayload)
      .expect(200);
    expect(edited.body.entry).toMatchObject({ amount: 450, status: "paid", paidAt });
    const editedHistory = await clientAgent
      .get(`/api/v1/client/customers/${createdCustomer.body.customer.id}/service-history`)
      .expect(200);
    expect(editedHistory.body.history).toMatchObject([
      { description: "Aplicação de película editada", amount: 450, paidAt },
    ]);

    const disposable = await clientAgent
      .post("/api/v1/client/financial-entries")
      .send({
        counterparty: "Fornecedor temporário",
        description: "Despesa para excluir",
        kind: "expense",
        category: "other",
        amount: 10,
        dueDate: today,
      })
      .expect(201);
    await clientAgent
      .delete(`/api/v1/client/financial-entries/${disposable.body.entry.id}`)
      .expect(204);
    await clientAgent
      .delete(`/api/v1/client/financial-entries/${disposable.body.entry.id}`)
      .expect(404);
    await clientAgent
      .patch(`/api/v1/client/financial-entries/${financialEntry.body.entry.id}`)
      .send({ ...editPayload, description: "Aplicação de película", amount: 400 })
      .expect(200);

    const serviceWithoutOrder = await clientAgent
      .post("/api/v1/client/financial-entries")
      .send({
        customerId: createdCustomer.body.customer.id,
        description: "Instalação de alarme",
        kind: "income",
        category: "service",
        amount: 250,
        dueDate: today,
        serviceDate: today,
      })
      .expect(201);
    expect(serviceWithoutOrder.body.entry.serviceOrderId).toBeNull();
    expect((await clientAgent.get(`/api/v1/client/service-orders/${serviceOrder.body.order.id}/report`).expect(200))
      .body.report.entries.map((entry: { id: string }) => entry.id)).toEqual([financialEntry.body.entry.id]);
    await clientAgent
      .patch(`/api/v1/client/financial-entries/${serviceWithoutOrder.body.entry.id}/status`)
      .send({ status: "paid" })
      .expect(200);
    const historyWithoutOrder = await clientAgent
      .get(`/api/v1/client/customers/${createdCustomer.body.customer.id}/service-history`)
      .expect(200);
    expect(historyWithoutOrder.body.history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          financialEntryId: serviceWithoutOrder.body.entry.id,
          serviceOrderId: null,
          serviceOrderNumber: null,
          serviceDate: today,
          serviceType: null,
          description: "Instalação de alarme",
          amount: 250,
        }),
      ]),
    );

    const legacyPaidEntryId = randomUUID();
    await repository.createFinancialEntry(
      {
        id: legacyPaidEntryId,
        companyId: login.body.user.company.id,
        customerId: createdCustomer.body.customer.id,
        serviceOrderId: null,
        serviceDate: null,
        counterparty: "Marina Costa",
        description: "Troca de para-brisa",
        kind: "income",
        category: "service",
        status: "paid",
        paidAt: null,
        amount: 800,
        dueDate: today,
        paymentMethod: null,
        serviceOrder: null,
        createdAt: new Date().toISOString(),
      },
      [],
    );
    await clientAgent
      .patch(`/api/v1/client/financial-entries/${legacyPaidEntryId}/service-date`)
      .send({ serviceDate: today })
      .expect(204);
    const recoveredHistory = await clientAgent
      .get(`/api/v1/client/customers/${createdCustomer.body.customer.id}/service-history`)
      .expect(200);
    expect(recoveredHistory.body.history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          financialEntryId: legacyPaidEntryId,
          serviceOrderId: null,
          serviceDate: today,
          serviceType: null,
          description: "Troca de para-brisa",
          amount: 800,
        }),
      ]),
    );

    const updatedInventory = await clientAgent
      .get("/api/v1/client/inventory/items")
      .expect(200);
    expect(updatedInventory.body.items[0].quantity).toBe(18);

    await clientAgent
      .post("/api/v1/client/financial-entries")
      .send({
        counterparty: "Fornecedor de teste",
        description: "Despesa operacional",
        kind: "expense",
        category: "other",
        amount: 50,
        dueDate: today,
      })
      .expect(201);

    const dashboard = await clientAgent
      .get("/api/v1/client/dashboard")
      .expect(200);
    expect(dashboard.body.summary).toMatchObject({
      monthlyIncome: 1450,
      monthlyExpenses: 50,
      monthlyMaterialCosts: 21,
      netProfit: 1379,
    });

    await clientAgent
      .post("/api/v1/client/financial-entries")
      .send({
        customerId: createdCustomer.body.customer.id,
        description: "Consumo acima do estoque",
        kind: "income",
        category: "service",
        amount: 100,
        dueDate: today,
        serviceDate: today,
        serviceOrderId: serviceOrder.body.order.id,
        materials: [
          { itemId: inventoryItem.body.item.id, quantity: 100 },
        ],
      })
      .expect(409);

    const unchangedEntries = await clientAgent
      .get("/api/v1/client/financial-entries")
      .expect(200);
    expect(unchangedEntries.body.entries).toHaveLength(4);
    const unchangedInventory = await clientAgent
      .get("/api/v1/client/inventory/items")
      .expect(200);
    expect(unchangedInventory.body.items[0].quantity).toBe(18);

    const entryWithMaterial = await clientAgent
      .post("/api/v1/client/financial-entries")
      .send({
        customerId: createdCustomer.body.customer.id,
        description: "Lançamento com material a excluir",
        kind: "income",
        category: "service",
        amount: 100,
        dueDate: today,
        serviceDate: today,
        serviceOrderId: serviceOrder.body.order.id,
        materials: [{ itemId: inventoryItem.body.item.id, quantity: 3 }],
      })
      .expect(201);
    await clientAgent
      .delete(`/api/v1/client/financial-entries/${entryWithMaterial.body.entry.id}`)
      .expect(204);
    const restockedInventory = await clientAgent
      .get("/api/v1/client/inventory/items")
      .expect(200);
    expect(restockedInventory.body.items[0].quantity).toBe(18);

    const previousMonth = new Date();
    previousMonth.setUTCDate(1);
    previousMonth.setUTCMonth(previousMonth.getUTCMonth() - 1);
    const previousDate = previousMonth.toISOString().slice(0, 10);
    const previousMonthKey = previousDate.slice(0, 7);
    await clientAgent
      .post("/api/v1/client/financial-entries")
      .send({
        customerId: createdCustomer.body.customer.id,
        description: "Serviço em mês anterior",
        kind: "income",
        category: "service",
        amount: 300,
        dueDate: previousDate,
        serviceDate: previousDate,
        serviceOrderId: serviceOrder.body.order.id,
        materials: [{ itemId: inventoryItem.body.item.id, quantity: 1 }],
      })
      .expect(201);
    await clientAgent
      .post("/api/v1/client/financial-entries")
      .send({
        counterparty: "Fornecedor de teste",
        description: "Despesa em mês anterior",
        kind: "expense",
        category: "other",
        amount: 40,
        dueDate: previousDate,
      })
      .expect(201);
    const historicalDashboard = await clientAgent
      .get(`/api/v1/client/dashboard?month=${previousMonthKey}`)
      .expect(200);
    expect(historicalDashboard.body.summary).toMatchObject({
      monthlyIncome: 300,
      monthlyExpenses: 40,
      monthlyMaterialCosts: 10.5,
      projectedBalance: 260,
      netProfit: 249.5,
    });
    const currentDashboard = await clientAgent
      .get("/api/v1/client/dashboard")
      .expect(200);
    expect(currentDashboard.body.summary).toMatchObject({
      monthlyIncome: 1450,
      monthlyExpenses: 50,
      monthlyMaterialCosts: 21,
      netProfit: 1379,
    });
    await clientAgent
      .get("/api/v1/client/dashboard?month=2026-13")
      .expect(400);
  });

  it("creates an aesthetics clinic and records procedures with the shared backend", async () => {
    await adminAgent
      .post("/api/v1/admin/auth/login")
      .send({ login: "nexvg-admin", password: initialAdminPassword })
      .expect(200);

    const created = await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Clínica Bela",
        email: "contato@clinicabela.test",
        login: "clinica-bela",
        temporaryPassword: temporaryClientPassword,
        segment: "aesthetics",
      })
      .expect(201);
    expect(created.body.company.segment).toBe("aesthetics");

    const clientAgent = request.agent(app);
    const login = await clientAgent
      .post("/api/v1/client/auth/login")
      .send({ login: "clinica-bela", password: temporaryClientPassword })
      .expect(200);
    expect(login.body.user.company.segment).toBe("aesthetics");
    await clientAgent
      .post("/api/v1/client/auth/change-password")
      .send({
        currentPassword: temporaryClientPassword,
        newPassword: permanentClientPassword,
      })
      .expect(200);

    const customer = await clientAgent
      .post("/api/v1/client/customers")
      .send({ name: "Cliente da clínica" })
      .expect(201);
    const procedure = await clientAgent
      .post("/api/v1/client/service-orders")
      .send({
        customerId: customer.body.customer.id,
        serviceType: "skin_cleansing",
      })
      .expect(201);

    expect(procedure.body.order).toMatchObject({
      customerId: customer.body.customer.id,
      serviceType: "skin_cleansing",
      priority: "normal",
      phone: "",
      equipment: "",
      address: "",
      problem: "",
      status: "open",
    });
  });

  it("does not allow a client session to use administrative endpoints", async () => {
    await adminAgent
      .post("/api/v1/admin/auth/login")
      .send({ login: "nexvg-admin", password: initialAdminPassword })
      .expect(200);
    await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Outra Empresa",
        email: "contato@outra.test",
        login: "outra",
        temporaryPassword: temporaryClientPassword,
      })
      .expect(201);

    const clientAgent = request.agent(app);
    await clientAgent
      .post("/api/v1/client/auth/login")
      .send({ login: "outra", password: temporaryClientPassword })
      .expect(200);
    await clientAgent.get("/api/v1/admin/companies").expect(401);
  });

  it("permanently deletes a company, its users, sessions, and operational data", async () => {
    await adminAgent
      .post("/api/v1/admin/auth/login")
      .send({ login: "nexvg-admin", password: initialAdminPassword })
      .expect(200);
    const created = await adminAgent
      .post("/api/v1/admin/companies")
      .send({
        companyName: "Empresa para exclusão",
        email: "exclusao@example.test",
        login: "empresa-exclusao",
        temporaryPassword: temporaryClientPassword,
      })
      .expect(201);
    const companyId = created.body.company.id as string;
    const clientAgent = request.agent(app);

    await clientAgent
      .post("/api/v1/client/auth/login")
      .send({ login: "empresa-exclusao", password: temporaryClientPassword })
      .expect(200);
    await clientAgent
      .post("/api/v1/client/auth/change-password")
      .send({
        currentPassword: temporaryClientPassword,
        newPassword: permanentClientPassword,
      })
      .expect(200);
    await clientAgent
      .post("/api/v1/client/customers")
      .send({ name: "Cliente a excluir" })
      .expect(201);

    await adminAgent
      .delete(`/api/v1/admin/companies/${companyId}`)
      .expect(204);
    await adminAgent
      .delete(`/api/v1/admin/companies/${companyId}`)
      .expect(404);

    await adminAgent
      .get("/api/v1/admin/companies")
      .expect(200, { companies: [] });
    await clientAgent.get("/api/v1/client/profile").expect(401);
    await request(app)
      .post("/api/v1/client/auth/login")
      .send({ login: "empresa-exclusao", password: permanentClientPassword })
      .expect(401);

    const stored = JSON.parse(
      await readFile(path.join(directory, "dev-store.json"), "utf8"),
    );
    expect(stored.companies).toEqual([]);
    expect(stored.users).toEqual([]);
    expect(
      stored.sessions.filter(
        (session: { principalType: string }) =>
          session.principalType === "client",
      ),
    ).toEqual([]);
    expect(stored.customers).toEqual([]);
  });

  it("persists operational records per company and updates the dashboard", async () => {
    await adminAgent
      .post("/api/v1/admin/auth/login")
      .send({ login: "nexvg-admin", password: initialAdminPassword })
      .expect(200);

    const createCompany = async (name: string, login: string) => {
      const response = await adminAgent
        .post("/api/v1/admin/companies")
        .send({
          companyName: name,
          email: `${login}@example.test`,
          login,
          temporaryPassword: temporaryClientPassword,
        })
        .expect(201);
      return response.body.company.id as string;
    };

    const northCompanyId = await createCompany("Clima Norte", "clima-norte");
    await createCompany("Clima Sul", "clima-sul");

    const signInClient = async (login: string) => {
      const agent = request.agent(app);
      await agent
        .post("/api/v1/client/auth/login")
        .send({ login, password: temporaryClientPassword })
        .expect(200);
      await agent
        .post("/api/v1/client/auth/change-password")
        .send({
          currentPassword: temporaryClientPassword,
          newPassword: permanentClientPassword,
        })
        .expect(200);
      return agent;
    };

    const northClient = await signInClient("clima-norte");
    const southClient = await signInClient("clima-sul");
    const customer = await northClient
      .post("/api/v1/client/customers")
      .send({
        name: "Mercado Central",
        email: "financeiro@mercadocentral.test",
        phone: "11999990000",
        document: "",
        address: "Rua das Flores",
        number: "100",
        neighborhood: "Centro",
        city: "Campinas",
        notes: "",
      })
      .expect(201);

    expect(customer.body.customer.companyId).toBe(northCompanyId);
    await southClient
      .get("/api/v1/client/customers")
      .expect(200, { customers: [] });

    const financeEntry = await northClient
      .post("/api/v1/client/financial-entries")
      .send({
        customerId: customer.body.customer.id,
        description: "Manutenção preventiva",
        kind: "income",
        category: "service",
        amount: 1250,
        dueDate: new Date().toISOString().slice(0, 10),
        paymentMethod: "pix",
      })
      .expect(201);
    expect(financeEntry.body.entry.counterparty).toBe("Mercado Central");
    await southClient
      .get("/api/v1/client/financial-entries")
      .expect(200, { entries: [] });

    await northClient
      .post("/api/v1/client/service-orders")
      .send({
        customerId: customer.body.customer.id,
        serviceType: "preventive",
        priority: "normal",
      })
      .expect(400);

    const newOrder = {
      customerId: customer.body.customer.id,
      phone: "11999990000",
      serviceType: "preventive",
      equipment: "Split 18.000 BTU",
      address: "Rua das Flores, 100",
      date: "2026-12-10",
      priority: "normal",
      scheduledTime: "14:30",
    };
    await northClient.post("/api/v1/client/service-orders")
      .send({ ...newOrder, scheduledTime: "25:00" }).expect(400);
    const order = await northClient
      .post("/api/v1/client/service-orders")
      .send(newOrder)
      .expect(201);
    expect(order.body.order.number).toBe("OS-0001");
    expect(order.body.order).toMatchObject({
      date: "2026-12-10", scheduledTime: "14:30", problem: "",
    });
    const legacyOrder = { ...order.body.order };
    delete legacyOrder.customerName;
    delete legacyOrder.scheduledTime;
    expect(serviceOrderSchema.parse(legacyOrder).scheduledTime).toBeNull();
    expect((await northClient.get("/api/v1/client/service-orders").expect(200)).body.orders)
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ id: order.body.order.id, scheduledTime: "14:30", problem: "", completedAt: null }),
      ]));
    await northClient.patch(`/api/v1/client/service-orders/${order.body.order.id}/status`)
      .send({ status: "completed" }).expect(204);
    const completionEvents = (await northClient.get(`/api/v1/client/team/orders/${order.body.order.id}/events`)
      .expect(200)).body.events;
    expect((await northClient.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((item: { id: string }) => item.id === order.body.order.id).completedAt)
      .toBe(completionEvents.find((event: { newStatus: string }) => event.newStatus === "completed").createdAt);
    await northClient.patch(`/api/v1/client/service-orders/${order.body.order.id}/status`)
      .send({ status: "open" }).expect(204);
    await southClient
      .post("/api/v1/client/service-orders")
      .send({
        customerId: customer.body.customer.id,
        phone: "11999990000",
        serviceType: "preventive",
        equipment: "Split 18.000 BTU",
        address: "Rua das Flores, 100",
        date: new Date().toISOString().slice(0, 10),
        priority: "normal",
        problem: "Revisão semestral",
      })
      .expect(404);

    await northClient
      .post("/api/v1/client/appointments")
      .send({
        customerId: customer.body.customer.id,
        service: "Manutenção preventiva",
        date: new Date().toISOString().slice(0, 10),
        time: "15:30",
        technician: "Ana Souza",
        address: "Rua das Flores, 100",
        notes: "",
      })
      .expect(201);
    await southClient
      .get("/api/v1/client/appointments")
      .expect(200, { appointments: [] });

    const appointmentDetails = {
      customerId: customer.body.customer.id,
      service: "Manutenção preventiva",
      time: "15:30",
      technician: "Ana Souza",
      address: "Rua das Flores, 100",
      notes: "",
    };
    const every15Start = new Date();
    every15Start.setUTCDate(every15Start.getUTCDate() + 20);
    const every15StartDate = every15Start.toISOString().slice(0, 10);
    const every15NextDate = new Date(
      every15Start.getTime() + 15 * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);
    await northClient
      .post("/api/v1/client/appointments")
      .send({
        ...appointmentDetails,
        date: every15StartDate,
        recurrence: "every_15_days",
      })
      .expect(201);

    const every3Start = new Date();
    every3Start.setUTCDate(15);
    every3Start.setUTCMonth(every3Start.getUTCMonth() - 2);
    const every3StartDate = every3Start.toISOString().slice(0, 10);
    const every3NextDate = new Date(
      Date.UTC(
        every3Start.getUTCFullYear(),
        every3Start.getUTCMonth() + 3,
        15,
      ),
    )
      .toISOString()
      .slice(0, 10);
    await northClient
      .post("/api/v1/client/appointments")
      .send({
        ...appointmentDetails,
        date: every3StartDate,
        recurrence: "every_3_months",
      })
      .expect(201);

    const outsideWindowDate = new Date();
    outsideWindowDate.setUTCMonth(outsideWindowDate.getUTCMonth() + 3);
    await northClient
      .post("/api/v1/client/appointments")
      .send({
        ...appointmentDetails,
        date: outsideWindowDate.toISOString().slice(0, 10),
        recurrence: "none",
      })
      .expect(201);

    const appointmentList = await northClient
      .get("/api/v1/client/appointments")
      .expect(200);
    const recurringDates = appointmentList.body.appointments.map(
      (appointment: { date: string }) => appointment.date,
    );
    expect(recurringDates).toContain(every15StartDate);
    expect(recurringDates).toContain(every15NextDate);
    expect(recurringDates).toContain(every3NextDate);
    expect(recurringDates).not.toContain(every3StartDate);
    expect(recurringDates).not.toContain(
      outsideWindowDate.toISOString().slice(0, 10),
    );

    const inventoryItem = await northClient
      .post("/api/v1/client/inventory/items")
      .send({
        name: "Filtro de ar",
        category: "other",
        unit: "unit",
        quantity: 10,
        minimum: 2,
        supplier: "",
      })
      .expect(201);
    await northClient
      .post(`/api/v1/client/inventory/items/${inventoryItem.body.item.id}/movements`)
      .send({ kind: "out", quantity: 3, reference: "OS-0001" })
      .expect(201);
    const inventory = await northClient
      .get("/api/v1/client/inventory/items")
      .expect(200);
    expect(inventory.body.items[0].quantity).toBe(7);
    await southClient
      .get("/api/v1/client/inventory/items")
      .expect(200, { items: [] });

    const dashboard = await northClient
      .get("/api/v1/client/dashboard")
      .expect(200);
    expect(dashboard.body.summary).toMatchObject({
      customerCount: 1,
      monthlyIncome: 1250,
      pendingReceivables: 1250,
      openServiceOrders: 1,
      appointmentsToday: 1,
      lowStockCount: 0,
    });

    await southClient
      .patch(`/api/v1/client/financial-entries/${financeEntry.body.entry.id}/status`)
      .send({ status: "paid" })
      .expect(404);

    const companyWithoutOptionalDetails = await northClient
      .post("/api/v1/client/customers")
      .send({ name: "Empresa sem dados adicionais" })
      .expect(201);
    expect(companyWithoutOptionalDetails.body.customer).toMatchObject({
      name: "Empresa sem dados adicionais",
      email: "",
      phone: "",
      document: "",
      address: "",
      number: "",
      neighborhood: "",
      city: "",
      notes: "",
    });
    await northClient
      .post("/api/v1/client/customers")
      .send({ name: "Empresa com e-mail inválido", email: "inválido" })
      .expect(400);
  });
});
