import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { createInitialAdminIfMissing } from "../src/auth/initialAdmin.js";
import { verifyPassword } from "../src/auth/passwords.js";
import { JsonIdentityRepository } from "../src/repositories/JsonIdentityRepository.js";

describe("initial admin bootstrap", () => {
  let directory: string | undefined;

  afterEach(async () => {
    if (directory) {
      await rm(directory, { recursive: true, force: true });
      directory = undefined;
    }
  });

  it("creates the configured admin only while the admin store is empty", async () => {
    directory = await mkdtemp(path.join(tmpdir(), "nexvg-initial-admin-"));
    const repository = new JsonIdentityRepository(
      path.join(directory, "dev-store.json"),
    );
    const credentials = {
      login: "nexvg",
      email: "admin@nexvg.test",
      password: "Nexvg@2026",
    };

    await expect(
      createInitialAdminIfMissing(repository, credentials),
    ).resolves.toBe(true);

    const admin = await repository.findAdminByLogin("nexvg");
    expect(admin).toBeDefined();
    await expect(
      verifyPassword(credentials.password, admin!.passwordHash),
    ).resolves.toBe(true);
    expect(admin?.passwordHash).not.toBe(credentials.password);

    await expect(
      createInitialAdminIfMissing(repository, {
        ...credentials,
        password: "A-different-password",
      }),
    ).resolves.toBe(false);
    await expect(
      verifyPassword(credentials.password, admin!.passwordHash),
    ).resolves.toBe(true);
  });
});
