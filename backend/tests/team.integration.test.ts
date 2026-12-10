import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { generateVAPIDKeys } from "web-push";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/auth/passwords.js";
import { JsonIdentityRepository } from "../src/repositories/JsonIdentityRepository.js";
import { TeamPushNotificationService } from "../src/services/TeamPushNotificationService.js";
import { isTeamHistoryOrder } from "../../frontend/src/services/teamOrderTimes.js";

describe("team history visibility", () => {
  it("shows completed orders only on their local completion day and keeps cancelled orders", () => {
    const beforeMidnight = new Date(2026, 11, 9, 23, 59);
    const afterMidnight = new Date(2026, 11, 10, 0, 0);
    const completed = { status: "completed" as const, completedAt: beforeMidnight.toISOString() };
    expect(isTeamHistoryOrder(completed, beforeMidnight)).toBe(true);
    expect(isTeamHistoryOrder(completed, afterMidnight)).toBe(false);
    expect(isTeamHistoryOrder({ status: "completed", completedAt: null }, beforeMidnight)).toBe(false);
    expect(isTeamHistoryOrder({ status: "cancelled", completedAt: null }, afterMidnight)).toBe(true);
    expect(isTeamHistoryOrder({ status: "in_progress", completedAt: null }, beforeMidnight)).toBe(false);
  });
});

describe("team portal", () => {
  let directory: string;
  let repository: JsonIdentityRepository;
  let app: ReturnType<typeof createApp>;
  const password = "Password-123";
  const managerAgents: Array<ReturnType<typeof request.agent>> = [];
  const companyIds: string[] = [];

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "nexvg-team-"));
    repository = new JsonIdentityRepository(path.join(directory, "store.json"));
    app = createApp(repository);
    managerAgents.length = 0;
    companyIds.length = 0;
    const passwordHash = await hashPassword(password);
    for (const [index, segment] of ["climatization", "climatization", "automotive"].entries()) {
      const companyId = randomUUID();
      companyIds.push(companyId);
      await repository.createCompanyWithOwner({
        id: companyId, name: `Empresa ${index}`, email: `empresa${index}@example.test`,
        segment: segment as "climatization" | "automotive", status: "active",
        createdAt: new Date().toISOString(),
      }, {
        id: randomUUID(), companyId, login: `manager${index}`, email: `manager${index}@example.test`,
        passwordHash, status: "active", mustChangePassword: false, lastSeenAt: null,
        createdAt: new Date().toISOString(),
      });
      const manager = request.agent(app);
      await manager.post("/api/v1/client/auth/login")
        .send({ login: `manager${index}`, password }).expect(200);
      managerAgents.push(manager);
    }
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("reports the latest recorded completion and handles legacy orders without an event", async () => {
    const manager = managerAgents[0]!;
    const customerId = (await manager.post("/api/v1/client/customers")
      .send({ name: "Cliente teste" }).expect(201)).body.customer.id;
    const companyId = companyIds[0]!;
    const orderId = randomUUID();
    await repository.createServiceOrder({
      id: orderId, companyId, customerId, phone: "11999999999", serviceType: "repair",
      equipment: "", address: "Rua teste", date: "2026-01-01", scheduledTime: null,
      priority: "normal", problem: "", status: "completed", createdAt: "2026-01-01T10:00:00.000Z",
    });
    const completion = async () => (await manager.get("/api/v1/client/service-orders").expect(200))
      .body.orders.find((order: { id: string }) => order.id === orderId).completedAt;
    expect(await completion()).toBeNull();

    const update = async (status: "open" | "completed", createdAt: string) =>
      repository.updateServiceOrderStatus(companyId, orderId, status, {
        id: randomUUID(), companyId, orderId, actorId: randomUUID(), actorType: "client",
        actorName: "Gestor", kind: "status", previousStatus: null,
        newStatus: status, note: null, createdAt,
      });
    await update("open", "2026-01-02T10:00:00.000Z");
    await update("completed", "2026-01-03T10:00:00.000Z");
    expect(await completion()).toBe("2026-01-03T10:00:00.000Z");
    await update("open", "2026-01-04T10:00:00.000Z");
    expect(await completion()).toBeNull();
    await update("completed", "2026-01-05T10:00:00.000Z");
    expect(await completion()).toBe("2026-01-05T10:00:00.000Z");
  }, 30_000);

  it("allows company operations to record attendance and close an unassigned order", async () => {
    const manager = managerAgents[0]!;
    const customerId = (await manager.post("/api/v1/client/customers")
      .send({ name: "Cliente operação" }).expect(201)).body.customer.id;
    const orderId = (await manager.post("/api/v1/client/service-orders").send({
      customerId,
      phone: "11999999999",
      serviceType: "repair",
      address: "Rua teste",
      date: "2026-01-01",
      priority: "normal",
    }).expect(201)).body.order.id;
    const signature = [[{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.7 }]];

    await manager.patch(`/api/v1/client/service-orders/${orderId}/status`)
      .send({ status: "completed" }).expect(400);
    await request(app).put(`/api/v1/client/team/orders/${orderId}/attendance`)
      .send({
        description: "Serviço concluído pela operação",
        photos: [],
        previousRevision: null,
        close: true,
        closure: { signature },
      }).expect(401);
    const response = await manager.put(`/api/v1/client/team/orders/${orderId}/attendance`)
      .send({
        description: "Serviço concluído pela operação",
        photos: [],
        previousRevision: null,
        close: true,
        closure: { signature },
      }).expect(200);

    expect(response.body.attendance).toMatchObject({
      description: "Serviço concluído pela operação",
      closures: [{
        cause: "",
        solution: "",
        warrantyDays: null,
        signature,
        employeeName: "manager0",
        description: "Serviço concluído pela operação",
      }],
    });
    expect((await manager.get("/api/v1/client/service-orders").expect(200))
      .body.orders.find((order: { id: string }) => order.id === orderId).status).toBe("completed");
    const events = (await manager.get(`/api/v1/client/team/orders/${orderId}/events`).expect(200)).body.events;
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ actorType: "client", actorName: "manager0", newStatus: "completed" }),
    ]));
  }, 30_000);

  it("allows operations to close without a signature and preserves the unsigned closure", async () => {
    const manager = managerAgents[0]!;
    const customerId = (await manager.post("/api/v1/client/customers")
      .send({ name: "Cliente sem assinatura" }).expect(201)).body.customer.id;
    const orderId = (await manager.post("/api/v1/client/service-orders").send({
      customerId, phone: "11999999999", serviceType: "repair", address: "Rua teste",
      date: "2026-01-01", priority: "normal",
    }).expect(201)).body.order.id;
    const url = `/api/v1/client/team/orders/${orderId}/attendance`;
    const input = {
      description: "Serviço concluído sem assinatura", photos: [], previousRevision: null, close: true,
    };

    await manager.put(url).send({
      ...input, closure: { signature: [[{ x: 0.2, y: 0.2 }, { x: 0.2, y: 0.2 }]] },
    }).expect(400);
    const saved = (await manager.put(url).send({ ...input, closure: {} }).expect(200)).body.attendance;
    expect(saved.closures).toMatchObject([{
      signature: [], employeeName: "manager0", description: input.description,
    }]);
    expect((await manager.get(url).expect(200)).body.attendance.closures).toEqual(saved.closures);
    expect((await manager.get("/api/v1/client/service-orders").expect(200))
      .body.orders.find((order: { id: string }) => order.id === orderId).status).toBe("completed");
  }, 30_000);

  it("notifies only subscribed employees assigned to a new or reassigned order", async () => {
    const sent: Array<{ endpoint: string; payload: string }> = [];
    const keys = generateVAPIDKeys();
    const notifications = new TeamPushNotificationService(repository, {
      ...keys,
      subject: "mailto:notifications@example.test",
    }, async (subscription, payload) => {
      sent.push({ endpoint: subscription.endpoint, payload: String(payload) });
      return { statusCode: 201, body: "", headers: {} };
    });
    const pushApp = createApp(repository, undefined, notifications);
    const manager = request.agent(pushApp);
    await manager.post("/api/v1/client/auth/login")
      .send({ login: "manager0", password }).expect(200);
    const { companyCode } = (await manager.get("/api/v1/client/team").expect(200)).body;
    const employeeIds: string[] = [];
    for (const [index, endpointId] of ["first", "second"].entries()) {
      const { body } = await manager.post("/api/v1/client/team").send({
        name: `Técnico ${index + 1}`,
        login: `tecnico${index + 1}`,
        jobTitle: "Técnico",
        password,
        permissions: { viewAllOrders: false, updateStatus: true, addNotes: true },
      }).expect(201);
      employeeIds.push(body.employee.id);
      const employee = request.agent(pushApp);
      await employee.post("/api/v1/team/auth/login")
        .send({ companyCode, login: `tecnico${index + 1}`, password }).expect(200);
      await employee.post("/api/v1/team/push/subscriptions").send({
        endpoint: `https://fcm.googleapis.com/fcm/send/${endpointId}`,
        keys: { p256dh: `p256dh-${endpointId}`, auth: `auth-${endpointId}` },
      }).expect(204);
    }
    const customerId = (await manager.post("/api/v1/client/customers")
      .send({ name: "Cliente notificações" }).expect(201)).body.customer.id;
    const orderInput = {
      customerId,
      phone: "11999999999",
      serviceType: "repair",
      address: "Rua teste",
      date: "2026-01-01",
      priority: "normal",
    };
    const created = (await manager.post("/api/v1/client/service-orders")
      .send({ ...orderInput, employeeIds: [employeeIds[0]] }).expect(201)).body.order;
    expect(sent).toHaveLength(1);
    expect(sent[0]!.endpoint).toContain("/first");
    expect(JSON.parse(sent[0]!.payload)).toMatchObject({
      body: `A OS ${created.number} foi atribuída a você.`,
      url: `/equipe?orderId=${created.id}`,
    });

    const unassigned = (await manager.post("/api/v1/client/service-orders")
      .send(orderInput).expect(201)).body.order;
    expect(sent).toHaveLength(1);
    await manager.put(`/api/v1/client/team/orders/${unassigned.id}/assignments`)
      .send({ employeeIds: [employeeIds[1]] }).expect(204);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.endpoint).toContain("/second");
    expect(JSON.parse(sent[1]!.payload).body).toBe(`A OS ${unassigned.number} foi atribuída a você.`);
  }, 30_000);

  it("isolates staff and assignments, enforces permissions, and audits changes", async () => {
    const manager = managerAgents[0]!;
    const otherManager = managerAgents[1]!;
    await managerAgents[2]!.get("/api/v1/client/team").expect(403);
    const { body: firstTeam } = await manager.get("/api/v1/client/team").expect(200);
    const { body: otherTeam } = await otherManager.get("/api/v1/client/team").expect(200);
    expect(firstTeam.companyCode).not.toBe(otherTeam.companyCode);
    const permissions = { viewAllOrders: false, updateStatus: true, addNotes: true };
    const { body: created } = await manager.post("/api/v1/client/team").send({
      name: "Técnico Um", login: "tecnico", jobTitle: "Técnico", password, permissions,
    }).expect(201);
    expect(created.employee).not.toHaveProperty("passwordHash");
    const employeeId = created.employee.id;
    const secondInput = {
      name: "Técnico Dois", login: "tecnico2", jobTitle: "Técnico", permissions,
    };
    const { body: secondCreated } = await manager.post("/api/v1/client/team")
      .send({ ...secondInput, password }).expect(201);
    const secondEmployeeId = secondCreated.employee.id;
    const { body: otherCreated } = await otherManager.post("/api/v1/client/team").send({
      name: "Outro Técnico", login: "tecnico", jobTitle: "Técnico", password, permissions,
    }).expect(201);
    const { body: customer } = await manager.post("/api/v1/client/customers")
      .send({ name: "Cliente teste" }).expect(201);
    const orderInput = {
        customerId: customer.customer.id, phone: "11999999999", serviceType: "repair",
        equipment: "Ar condicionado", address: "Rua teste", date: "2026-01-01",
        scheduledTime: "08:45", priority: "normal",
    };
    await manager.post("/api/v1/client/service-orders")
      .send({ ...orderInput, employeeIds: [employeeId, employeeId] }).expect(400);
    await manager.post("/api/v1/client/service-orders")
      .send({ ...orderInput, employeeIds: [employeeId, otherCreated.employee.id] }).expect(400);
    await manager.put(`/api/v1/client/team/${secondEmployeeId}`)
      .send({ ...secondInput, status: "blocked" }).expect(200);
    await manager.post("/api/v1/client/service-orders")
      .send({ ...orderInput, employeeIds: [secondEmployeeId] }).expect(400);
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders).toEqual([]);
    await manager.put(`/api/v1/client/team/${secondEmployeeId}`)
      .send({ ...secondInput, status: "active" }).expect(200);

    const makeOrder = async (description: string, employeeIds: string[] = []) => {
      const { body } = await manager.post("/api/v1/client/service-orders")
        .send({ ...orderInput, problem: description, employeeIds }).expect(201);
      return body.order.id as string;
    };
    const assignedOrder = await makeOrder("Equipamento não liga", [employeeId, secondEmployeeId]);
    const unassignedOrder = await makeOrder("Equipamento não resfria");
    const assignments = await manager.get(`/api/v1/client/team/orders/${assignedOrder}/assignments`).expect(200);
    expect(assignments.body.employeeIds).toEqual(expect.arrayContaining([employeeId, secondEmployeeId]));
    expect(assignments.body.employeeIds).toHaveLength(2);
    await otherManager.put(`/api/v1/client/team/orders/${assignedOrder}/assignments`)
      .send({ employeeIds: [employeeId] }).expect(404);

    const employee = request.agent(app);
    await employee.post("/api/v1/team/auth/login")
      .send({ companyCode: firstTeam.companyCode, login: "tecnico", password }).expect(200);
    await employee.get("/api/v1/client/financial-entries").expect(401);
    await employee.get("/api/v1/admin/companies").expect(401);
    const { body: visible } = await employee.get("/api/v1/team/orders").expect(200);
    expect(visible.orders.map((order: { id: string }) => order.id)).toEqual([assignedOrder]);
    expect(visible.orders[0].scheduledTime).toBe("08:45");
    expect(visible.orders[0].responsibleNames).toEqual(["Técnico Dois", "Técnico Um"]);
    const secondEmployee = request.agent(app);
    await secondEmployee.post("/api/v1/team/auth/login")
      .send({ companyCode: firstTeam.companyCode, login: "tecnico2", password }).expect(200);
    expect((await secondEmployee.get("/api/v1/team/orders").expect(200)).body.orders)
      .toMatchObject([{ id: assignedOrder }]);
    await manager.put(`/api/v1/client/team/${secondEmployeeId}`)
      .send({ ...secondInput, status: "blocked" }).expect(200);
    expect((await employee.get("/api/v1/team/orders").expect(200)).body.orders[0].responsibleNames)
      .toEqual(["Técnico Dois", "Técnico Um"]);
    await manager.put(`/api/v1/client/team/${secondEmployeeId}`)
      .send({ ...secondInput, status: "active" }).expect(200);
    await employee.get(`/api/v1/team/orders/${unassignedOrder}/events`).expect(404);
    await employee.patch(`/api/v1/team/orders/${unassignedOrder}/status`)
      .send({ status: "in_progress" }).expect(404);
    await employee.patch(`/api/v1/team/orders/${unassignedOrder}/status`)
      .send({ status: "cancelled" }).expect(404);
    await employee.patch(`/api/v1/team/orders/${assignedOrder}/status`)
      .send({ status: "cancelled" }).expect(409);
    await employee.patch(`/api/v1/team/orders/${assignedOrder}/status`)
      .send({ status: "completed" }).expect(409);
    await employee.patch(`/api/v1/team/orders/${assignedOrder}/status`)
      .send({ status: "in_progress" }).expect(204);
    await employee.post(`/api/v1/team/orders/${assignedOrder}/notes`)
      .send({ note: "Inspeção realizada." }).expect(204);
    const { body: events } = await manager.get(`/api/v1/client/team/orders/${assignedOrder}/events`).expect(200);
    expect(events.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "assignment", actorName: "manager0" }),
      expect.objectContaining({ kind: "status", actorId: employeeId, previousStatus: "open", newStatus: "in_progress" }),
      expect.objectContaining({ kind: "note", actorId: employeeId, note: "Inspeção realizada." }),
    ]));
    const { body: orders } = await manager.get("/api/v1/client/service-orders").expect(200);
    expect(orders.orders.find((order: { id: string }) => order.id === assignedOrder).status).toBe("in_progress");

    await manager.put(`/api/v1/client/team/${employeeId}`).send({
      name: "Técnico Um", login: "tecnico", jobTitle: "Técnico", status: "active",
      permissions: { viewAllOrders: true, updateStatus: false, addNotes: false },
    }).expect(200);
    expect((await employee.get("/api/v1/team/orders").expect(200)).body.orders)
      .toMatchObject([{ id: assignedOrder }]);
    expect((await manager.get("/api/v1/client/team").expect(200)).body.employees
      .find((item: { id: string }) => item.id === employeeId).permissions.viewAllOrders)
      .toBe(false);
    await employee.get(`/api/v1/team/orders/${unassignedOrder}/events`).expect(404);
    await employee.get(`/api/v1/team/orders/${unassignedOrder}/attendance`).expect(404);
    await employee.patch(`/api/v1/team/orders/${unassignedOrder}/status`)
      .send({ status: "cancelled" }).expect(404);
    await employee.patch(`/api/v1/team/orders/${assignedOrder}/status`)
      .send({ status: "completed" }).expect(403);
    await employee.patch(`/api/v1/team/orders/${assignedOrder}/status`)
      .send({ status: "cancelled" }).expect(403);
    await employee.post(`/api/v1/team/orders/${assignedOrder}/notes`)
      .send({ note: "Não permitido" }).expect(403);
    await manager.post(`/api/v1/client/team/${employeeId}/password`)
      .send({ password: "NovaSenha8" }).expect(204);
    await employee.get("/api/v1/team/orders").expect(401);
    await employee.post("/api/v1/team/auth/login")
      .send({ companyCode: firstTeam.companyCode, login: "tecnico", password }).expect(401);
    await employee.post("/api/v1/team/auth/login")
      .send({ companyCode: firstTeam.companyCode, login: "tecnico", password: "NovaSenha8" }).expect(200);
    await manager.put(`/api/v1/client/team/${employeeId}`).send({
      name: "Técnico Um", login: "tecnico", jobTitle: "Técnico", status: "blocked", permissions,
    }).expect(200);
    await employee.get("/api/v1/team/orders").expect(401);
    await employee.post("/api/v1/team/auth/login")
      .send({ companyCode: firstTeam.companyCode, login: "tecnico", password: "NovaSenha8" }).expect(401);

    const otherEmployee = request.agent(app);
    await otherEmployee.post("/api/v1/team/auth/login")
      .send({ companyCode: otherTeam.companyCode, login: "tecnico", password }).expect(200);
    expect((await otherEmployee.get("/api/v1/team/orders").expect(200)).body.orders).toEqual([]);
    await otherEmployee.get(`/api/v1/team/orders/${assignedOrder}/events`).expect(404);
    await otherEmployee.patch(`/api/v1/team/orders/${assignedOrder}/status`)
      .send({ status: "cancelled" }).expect(404);
    await repository.updateCompanyStatus(companyIds[1]!, "blocked");
    await otherEmployee.get("/api/v1/team/orders").expect(401);
    await repository.updateCompanyStatus(companyIds[1]!, "active");
    await otherEmployee.get("/api/v1/team/orders").expect(401);
  }, 30_000);

  it("saves editable attendance and photos securely, and closes atomically", async () => {
    const manager = managerAgents[0]!;
    const otherManager = managerAgents[1]!;
    const team = (await manager.get("/api/v1/client/team").expect(200)).body;
    const permissions = { viewAllOrders: false, updateStatus: true, addNotes: true };
    const employeeInput = { name: "Técnico Um", login: "tecnico", jobTitle: "Técnico", permissions };
    const employeeId = (await manager.post("/api/v1/client/team")
      .send({ ...employeeInput, password }).expect(201)).body.employee.id;
    const customerId = (await manager.post("/api/v1/client/customers")
      .send({ name: "Cliente teste" }).expect(201)).body.customer.id;
    const createOrder = async (employeeIds: string[]) => (await manager.post("/api/v1/client/service-orders").send({
      customerId, phone: "11999999999", serviceType: "repair", equipment: "Ar condicionado",
      address: "Rua teste", date: "2026-01-01", priority: "normal", employeeIds,
    }).expect(201)).body.order.id as string;
    const orderId = await createOrder([employeeId]);
    const unassigned = await createOrder([]);
    const employee = request.agent(app);
    await employee.post("/api/v1/team/auth/login")
      .send({ companyCode: team.companyCode, login: "tecnico", password }).expect(200);
    const teamOrder = async () => (await employee.get("/api/v1/team/orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId);
    expect((await teamOrder()).completedAt).toBeNull();
    const url = `/api/v1/team/orders/${orderId}/attendance`;
    const photo = {
      id: randomUUID(), name: "servico.png", type: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=",
    };
    const input = { description: "Peça trocada", photos: [photo], previousRevision: null, close: false };
    const closure = {
      signature: [[{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.7 }]],
      warrantyDays: 45,
    };
    await employee.put(url).send(input).expect(409);
    await employee.patch(`/api/v1/team/orders/${orderId}/status`).send({ status: "in_progress" }).expect(204);
    await employee.patch(`/api/v1/team/orders/${orderId}/status`).send({ status: "completed" }).expect(409);
    await employee.get(`/api/v1/team/orders/${unassigned}/attendance`).expect(404);
    await otherManager.get(`/api/v1/client/team/orders/${orderId}/attendance`).expect(404);
    await employee.put(url).send({ ...input, description: "  " }).expect(400);
    await employee.put(url).send({ ...input, photos: [{ ...photo, data: "aGVsbG8=" }] }).expect(400);
    await employee.put(url).send({ ...input, photos: [photo, photo] }).expect(400);
    await employee.put(url).send({
      ...input, photos: Array.from({ length: 6 }, () => ({ ...photo, id: randomUUID() })),
    }).expect(400);
    const largePhoto = {
      ...photo, data: Buffer.concat([Buffer.from(photo.data, "base64"), Buffer.alloc(40_000)]).toString("base64"),
    };
    const saved = (await employee.put(url).send({ ...input, photos: [largePhoto] }).expect(200)).body.attendance;
    expect(saved).toMatchObject({ description: input.description, photos: [largePhoto] });
    expect((await manager.get(`/api/v1/client/team/orders/${orderId}/attendance`).expect(200)).body.attendance)
      .toMatchObject(saved);
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId).status).toBe("in_progress");
    const edited = (await employee.put(url).send({
      ...input, description: "Peça e filtro trocados", photos: [], previousRevision: saved.revision,
    }).expect(200)).body.attendance;
    await employee.put(url).send({ ...input, previousRevision: edited.revision, close: true }).expect(400);
    await employee.put(url).send({ ...input, previousRevision: edited.revision, close: true, closure: { ...closure, signature: [] } }).expect(400);
    await employee.put(url).send({ ...input, previousRevision: edited.revision, close: true, closure: {} }).expect(400);
    await employee.put(url).send({ ...input, previousRevision: edited.revision, close: true, closure: { ...closure, signature: [[{ x: 0.2, y: 0.2 }, { x: 0.2, y: 0.2 }]] } }).expect(400);
    await employee.put(url).send({ ...input, previousRevision: saved.revision, close: true, closure }).expect(409);
    expect((await employee.get(url).expect(200)).body.attendance).toMatchObject(edited);
    await manager.put(`/api/v1/client/team/${employeeId}`).send({
      ...employeeInput, status: "active", permissions: { ...permissions, updateStatus: false },
    }).expect(200);
    await employee.put(url).send({ ...input, previousRevision: edited.revision, close: true, closure }).expect(403);
    await manager.put(`/api/v1/client/team/${employeeId}`).send({
      ...employeeInput, status: "active", permissions: { ...permissions, addNotes: false },
    }).expect(200);
    await employee.put(url).send({ ...input, previousRevision: edited.revision, close: false }).expect(403);
    await manager.put(`/api/v1/client/team/${employeeId}`).send({
      ...employeeInput, status: "active",
    }).expect(200);
    const closed = (await employee.put(url).send({ ...input, previousRevision: edited.revision, close: true, closure }).expect(200)).body.attendance;
    expect(closed.closures).toMatchObject([{
      ...closure, cause: "", solution: "", employeeId, employeeName: "Técnico Um", description: input.description,
    }]);
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId).warrantyDays).toBe(45);
    const report = await manager.get(`/api/v1/client/service-orders/${orderId}/report`).expect(200);
    expect(report.headers["cache-control"]).toBe("no-store");
    expect(report.body.report).toMatchObject({
      order: { id: orderId, status: "completed", completedAt: closed.closures[0].closedAt },
      customer: { id: customerId },
      responsible: [{ name: "Técnico Um", jobTitle: "Técnico" }],
      attendance: { description: input.description, photos: [photo], closures: closed.closures },
    });
    expect(report.body.report.responsible[0]).not.toHaveProperty("passwordHash");
    await otherManager.get(`/api/v1/client/service-orders/${orderId}/report`).expect(404);
    await employee.get(`/api/v1/client/service-orders/${orderId}/report`).expect(401);
    expect((await manager.get(`/api/v1/client/team/orders/${orderId}/attendance`).expect(200)).body.attendance.closures)
      .toEqual(closed.closures);
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId).status).toBe("completed");
    const events = (await manager.get(`/api/v1/client/team/orders/${orderId}/events`).expect(200)).body.events;
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "note", note: "Atendimento salvo.", actorId: employeeId }),
      expect.objectContaining({ kind: "status", newStatus: "completed", actorId: employeeId }),
    ]));
    const firstCompletion = events.find((event: { newStatus: string }) => event.newStatus === "completed");
    expect((await teamOrder()).completedAt).toBe(firstCompletion.createdAt);
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId).completedAt).toBe(firstCompletion.createdAt);
    await employee.put(url).send({ ...input, previousRevision: null }).expect(409);
    await manager.patch(`/api/v1/client/service-orders/${orderId}/status`).send({ status: "in_progress" }).expect(204);
    expect((await teamOrder()).completedAt).toBeNull();
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId).completedAt).toBeNull();
    const reopened = (await employee.put(url).send({
      ...input, description: "Atendimento reaberto", previousRevision: closed.revision,
    }).expect(200)).body.attendance;
    expect(reopened.closures).toEqual(closed.closures);
    const closedAgain = (await employee.put(url).send({
      ...input, description: "Atendimento reaberto", previousRevision: reopened.revision, close: true, closure,
    }).expect(200)).body.attendance;
    expect(closedAgain.closures).toHaveLength(2);
    expect(closedAgain.closures[0]).toEqual(closed.closures[0]);
    expect(closedAgain.closures[1].description).toBe("Atendimento reaberto");
    expect((await teamOrder()).completedAt).toBe(closedAgain.closures[1].closedAt);
    expect((await manager.get("/api/v1/client/service-orders").expect(200)).body.orders
      .find((order: { id: string }) => order.id === orderId).completedAt)
      .toBe(closedAgain.closures[1].closedAt);

    const cancelledOrder = await createOrder([employeeId]);
    const cancelledUrl = `/api/v1/team/orders/${cancelledOrder}/attendance`;
    await employee.patch(`/api/v1/team/orders/${cancelledOrder}/status`).send({ status: "in_progress" }).expect(204);
    const savedBeforeCancellation = (await employee.put(cancelledUrl).send(input).expect(200)).body.attendance;
    await employee.patch(`/api/v1/team/orders/${cancelledOrder}/status`).send({ status: "cancelled" }).expect(204);
    expect((await employee.get(cancelledUrl).expect(200)).body.attendance).toEqual(savedBeforeCancellation);
    await employee.put(cancelledUrl).send({ ...input, previousRevision: savedBeforeCancellation.revision }).expect(409);
    await employee.patch(`/api/v1/team/orders/${cancelledOrder}/status`).send({ status: "cancelled" }).expect(409);
    expect((await employee.get(`/api/v1/team/orders/${cancelledOrder}/events`).expect(200)).body.events)
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "status", previousStatus: "in_progress", newStatus: "cancelled", actorId: employeeId }),
      ]));
  }, 30_000);
});
