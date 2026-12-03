import { randomUUID } from "node:crypto";
import type { ApplicationRepository } from "../repositories/ApplicationRepository.js";
import { hashPassword } from "./passwords.js";

export type InitialAdminCredentials = {
  login: string;
  email: string;
  password: string;
};

export async function createInitialAdminIfMissing(
  repository: Pick<ApplicationRepository, "countAdmins" | "createAdmin">,
  credentials: InitialAdminCredentials,
) {
  if ((await repository.countAdmins()) > 0) {
    return false;
  }

  await repository.createAdmin({
    id: randomUUID(),
    login: credentials.login,
    email: credentials.email,
    passwordHash: await hashPassword(credentials.password),
    status: "active",
    createdAt: new Date().toISOString(),
  });
  return true;
}
