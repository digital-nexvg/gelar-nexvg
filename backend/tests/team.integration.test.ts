import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/auth/passwords.js";
import { JsonIdentityRepository } from "../src/repositories/JsonIdentityRepository.js";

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
    await otherManager.post("/api/v1/client/team").send({
      name: "Outro Técnico", login: "tecnico", jobTitle: "Técnico", password, permissions,
    }).expect(201);
    const { body: customer } = await manager.post("/api/v1/client/customers")
      .send({ name: "Cliente teste" }).expect(201);
    const makeOrder = async (description: string) => {
      const { body } = await manager.post("/api/v1/client/service-orders").send({
        customerId: customer.customer.id, phone: "11999999999", serviceType: "repair",
        equipment: "Ar condicionado", address: "Rua teste", date: "2026-01-01",
        scheduledTime: "08:45", priority: "normal", problem: description,
      }).expect(201);
      return body.order.id as string;
    };
    const assignedOrder = await makeOrder("Equipamento não liga");
    const unassignedOrder = await makeOrder("Equipamento não resfria");
    await manager.put(`/api/v1/client/team/orders/${assignedOrder}/assignments`)
      .send({ employeeIds: [employeeId] }).expect(204);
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
    await employee.get(`/api/v1/team/orders/${unassignedOrder}/events`).expect(404);
    await employee.patch(`/api/v1/team/orders/${unassignedOrder}/status`)
      .send({ status: "in_progress" }).expect(404);
    await employee.patch(`/api/v1/team/orders/${assignedOrder}/status`)
      .send({ status: "completed" }).expect(409);
    await employee.patch(`/api/v1/team/orders/${assignedOrder}/status`)
      .send({ status: "in_progress" }).expect(204);
    await employee.post(`/api/v1/team/orders/${assignedOrder}/notes`)
      .send({ note: "Inspeção realizada." }).expect(204);
    const { body: events } = await manager.get(`/api/v1/client/team/orders/${assignedOrder}/events`).expect(200);
    expect(events.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "status", actorId: employeeId, previousStatus: "open", newStatus: "in_progress" }),
      expect.objectContaining({ kind: "note", actorId: employeeId, note: "Inspeção realizada." }),
    ]));
    const { body: orders } = await manager.get("/api/v1/client/service-orders").expect(200);
    expect(orders.orders.find((order: { id: string }) => order.id === assignedOrder).status).toBe("in_progress");

    await manager.put(`/api/v1/client/team/${employeeId}`).send({
      name: "Técnico Um", login: "tecnico", jobTitle: "Técnico", status: "active",
      permissions: { viewAllOrders: true, updateStatus: false, addNotes: false },
    }).expect(200);
    expect((await employee.get("/api/v1/team/orders").expect(200)).body.orders).toHaveLength(2);
    await employee.patch(`/api/v1/team/orders/${assignedOrder}/status`)
      .send({ status: "completed" }).expect(403);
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
    await repository.updateCompanyStatus(companyIds[1]!, "blocked");
    await otherEmployee.get("/api/v1/team/orders").expect(401);
    await repository.updateCompanyStatus(companyIds[1]!, "active");
    await otherEmployee.get("/api/v1/team/orders").expect(401);
  });
});
