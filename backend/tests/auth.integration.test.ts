import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { hashPassword } from "../src/auth/passwords.js";
import { createApp } from "../src/app.js";
import { JsonIdentityRepository } from "../src/repositories/JsonIdentityRepository.js";

const initialAdminPassword = "Admin-Password-For-Test-42";
const temporaryClientPassword = "Temporary-Client-Pass-42";
const permanentClientPassword = "Permanent-Client-Pass-42";

describe("authentication and company access", () => {
  let directory: string;
  let repository: JsonIdentityRepository;
  let app: ReturnType<typeof createApp>;
  let adminAgent: ReturnType<typeof request.agent>;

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
    app = createApp(repository);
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
    expect(created.body.initialUser.mustChangePassword).toBe(true);
    expect(JSON.stringify(created.body)).not.toContain(
      temporaryClientPassword,
    );
    expect(JSON.stringify(created.body)).not.toContain("passwordHash");

    const clientAgent = request.agent(app);
    const clientLogin = await clientAgent
      .post("/api/v1/client/auth/login")
      .send({ login: "clima-teste", password: temporaryClientPassword })
      .expect(200);
    expect(clientLogin.body.user.company.name).toBe("Clima Teste");
    expect(clientLogin.body.user.mustChangePassword).toBe(true);
    expect(JSON.stringify(clientLogin.body)).not.toContain("passwordHash");

    const blockedUntilPasswordChange = await clientAgent.get(
      "/api/v1/client/profile",
    );
    expect(blockedUntilPasswordChange.status).toBe(403);
    expect(blockedUntilPasswordChange.body.error.code).toBe(
      "PASSWORD_CHANGE_REQUIRED",
    );

    await clientAgent
      .post("/api/v1/client/auth/change-password")
      .send({
        currentPassword: temporaryClientPassword,
        newPassword: permanentClientPassword,
      })
      .expect(200);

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
});
