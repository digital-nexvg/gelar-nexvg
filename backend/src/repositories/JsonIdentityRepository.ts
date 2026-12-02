import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  dataStoreSchema,
  newDataStore,
  type AccountStatus,
  type AdminAccount,
  type AuthSession,
  type Company,
  type CompanyUser,
  type CompanyWithUsers,
  type DataStore,
} from "../domain/models.js";
import { AppError, ConflictError } from "../domain/errors.js";
import type { IdentityRepository } from "./IdentityRepository.js";

export class JsonIdentityRepository implements IdentityRepository {
  private writeQueue: Promise<void> = Promise.resolve();
  private initialized?: Promise<void>;

  constructor(private readonly filePath: string) {}

  async countAdmins() {
    return (await this.readStore()).admins.length;
  }

  async findAdminByLogin(login: string) {
    const normalizedLogin = normalize(login);
    return (await this.readStore()).admins.find(
      (admin) =>
        normalize(admin.login) === normalizedLogin ||
        normalize(admin.email) === normalizedLogin,
    );
  }

  async findAdminById(id: string) {
    return (await this.readStore()).admins.find((admin) => admin.id === id);
  }

  async createAdmin(admin: AdminAccount) {
    await this.mutate((store) => {
      if (
        store.admins.some(
          (existing) => normalize(existing.login) === normalize(admin.login),
        )
      ) {
        throw new ConflictError("Já existe um administrador com este login.");
      }
      store.admins.push(admin);
    });
  }

  async findClientUserByLogin(login: string) {
    const normalizedLogin = normalize(login);
    return (await this.readStore()).users.find(
      (user) =>
        normalize(user.login) === normalizedLogin ||
        normalize(user.email) === normalizedLogin,
    );
  }

  async findClientUserById(id: string) {
    return (await this.readStore()).users.find((user) => user.id === id);
  }

  async createCompanyWithOwner(company: Company, user: CompanyUser) {
    await this.mutate((store) => {
      assertUniqueClientIdentity(store, user);
      store.companies.push(company);
      store.users.push(user);
    });
  }

  async createCompanyUser(user: CompanyUser) {
    await this.mutate((store) => {
      if (!store.companies.some((company) => company.id === user.companyId)) {
        throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
      }
      assertUniqueClientIdentity(store, user);
      store.users.push(user);
    });
  }

  async listCompaniesWithUsers(): Promise<CompanyWithUsers[]> {
    const store = await this.readStore();
    return store.companies.map((company) => ({
      company,
      users: store.users.filter((user) => user.companyId === company.id),
    }));
  }

  async findCompanyById(id: string) {
    return (await this.readStore()).companies.find(
      (company) => company.id === id,
    );
  }

  async updateCompanyStatus(id: string, status: AccountStatus) {
    await this.mutate((store) => {
      const company = store.companies.find((item) => item.id === id);
      if (!company) {
        throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
      }
      company.status = status;
      if (status === "blocked") {
        revokeCompanySessions(store, id, new Date().toISOString());
      }
    });
  }

  async updateUserStatus(id: string, status: AccountStatus) {
    await this.mutate((store) => {
      const user = store.users.find((item) => item.id === id);
      if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
      }
      user.status = status;
      if (status === "blocked") {
        revokePrincipalSessions(store, user.id, "client", new Date().toISOString());
      }
    });
  }

  async updateUserPassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
  ) {
    await this.mutate((store) => {
      const user = store.users.find((item) => item.id === id);
      if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
      }
      user.passwordHash = passwordHash;
      user.mustChangePassword = mustChangePassword;
      revokePrincipalSessions(store, user.id, "client", new Date().toISOString());
    });
  }

  async findSessionById(id: string) {
    return (await this.readStore()).sessions.find((session) => session.id === id);
  }

  async findSessionByRefreshHash(hash: string) {
    return (await this.readStore()).sessions.find(
      (session) => session.refreshTokenHash === hash,
    );
  }

  async createSession(session: AuthSession) {
    await this.mutate((store) => {
      store.sessions.push(session);
    });
  }

  async rotateSession(
    id: string,
    currentRefreshTokenHash: string,
    refreshTokenHash: string,
    expiresAt: string,
  ) {
    await this.mutate((store) => {
      const session = store.sessions.find((item) => item.id === id);
      if (
        !session ||
        session.revokedAt ||
        session.refreshTokenHash !== currentRefreshTokenHash
      ) {
        throw new AppError(401, "SESSION_INVALID", "Sessão inválida.");
      }
      session.refreshTokenHash = refreshTokenHash;
      session.expiresAt = expiresAt;
    });
  }

  async revokeSession(id: string, revokedAt: string) {
    await this.mutate((store) => {
      const session = store.sessions.find((item) => item.id === id);
      if (session && !session.revokedAt) {
        session.revokedAt = revokedAt;
      }
    });
  }

  async revokeSessionsForPrincipal(
    principalId: string,
    principalType: AuthSession["principalType"],
    revokedAt: string,
  ) {
    await this.mutate((store) => {
      revokePrincipalSessions(store, principalId, principalType, revokedAt);
    });
  }

  private async readStore() {
    await this.ensureInitialized();
    let raw: string;
    try {
      raw = await readFile(this.filePath, "utf8");
    } catch {
      throw new AppError(
        500,
        "STORE_READ_FAILED",
        "Não foi possível ler o armazenamento local.",
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new AppError(
        500,
        "STORE_INVALID",
        "O armazenamento local está inválido.",
      );
    }

    const result = dataStoreSchema.safeParse(parsed);
    if (!result.success) {
      throw new AppError(
        500,
        "STORE_INVALID",
        "O armazenamento local não corresponde ao formato esperado.",
      );
    }
    return result.data;
  }

  private async mutate<T>(operation: (store: DataStore) => T): Promise<T> {
    const pending = this.writeQueue.then(async () => {
      const store = await this.readStore();
      const result = operation(store);
      await this.writeStore(store);
      return result;
    });
    this.writeQueue = pending.then(
      () => undefined,
      () => undefined,
    );
    return pending;
  }

  private async ensureInitialized() {
    if (!this.initialized) {
      this.initialized = (async () => {
        await mkdir(path.dirname(this.filePath), { recursive: true });
        try {
          await readFile(this.filePath);
        } catch (error) {
          if (!isMissingFileError(error)) {
            throw new AppError(
              500,
              "STORE_INIT_FAILED",
              "Não foi possível inicializar o armazenamento local.",
            );
          }
          await this.writeStore(newDataStore());
        }
      })();
    }
    await this.initialized;
  }

  private async writeStore(store: DataStore) {
    const directory = path.dirname(this.filePath);
    await mkdir(directory, { recursive: true });
    const temporaryPath = path.join(
      directory,
      `${path.basename(this.filePath)}.${process.pid}.${randomUUID()}.tmp`,
    );
    try {
      await writeFile(temporaryPath, `${JSON.stringify(store, null, 2)}\n`, {
        encoding: "utf8",
        mode: 0o600,
      });
      await rename(temporaryPath, this.filePath);
    } catch {
      throw new AppError(
        500,
        "STORE_WRITE_FAILED",
        "Não foi possível salvar o armazenamento local.",
      );
    }
  }
}

function assertUniqueClientIdentity(store: DataStore, user: CompanyUser) {
  if (
    store.users.some(
      (existing) =>
        normalize(existing.login) === normalize(user.login) ||
        normalize(existing.email) === normalize(user.email) ||
        normalize(existing.login) === normalize(user.email) ||
        normalize(existing.email) === normalize(user.login),
    )
  ) {
    throw new ConflictError(
      "Já existe um usuário empresarial com este login ou e-mail.",
    );
  }
}

function revokeCompanySessions(
  store: DataStore,
  companyId: string,
  revokedAt: string,
) {
  const companyUserIds = new Set(
    store.users
      .filter((user) => user.companyId === companyId)
      .map((user) => user.id),
  );
  for (const session of store.sessions) {
    if (
      session.principalType === "client" &&
      companyUserIds.has(session.principalId) &&
      !session.revokedAt
    ) {
      session.revokedAt = revokedAt;
    }
  }
}

function revokePrincipalSessions(
  store: DataStore,
  principalId: string,
  principalType: AuthSession["principalType"],
  revokedAt: string,
) {
  for (const session of store.sessions) {
    if (
      session.principalId === principalId &&
      session.principalType === principalType &&
      !session.revokedAt
    ) {
      session.revokedAt = revokedAt;
    }
  }
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("en-US");
}

function isMissingFileError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
