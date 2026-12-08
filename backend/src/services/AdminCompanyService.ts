import { randomUUID } from "node:crypto";
import { AppError } from "../domain/errors.js";
import type {
  AccountStatus,
  AdminAccount,
  Company,
  CompanyUser,
  CompanyWithUsers,
} from "../domain/models.js";
import type { IdentityRepository } from "../repositories/IdentityRepository.js";
import { hashPassword } from "../auth/passwords.js";

export type SafeAdmin = Omit<AdminAccount, "passwordHash"> & {
  role: "platform_admin";
};

export type SafeCompanyUser = Omit<CompanyUser, "passwordHash"> & {
  role: "company_user";
};

export type AdminCompanyView = Omit<CompanyWithUsers["company"], "status"> & {
  status: "active" | "inactive";
  users: SafeCompanyUser[];
};

export class AdminCompanyService {
  constructor(private readonly repository: IdentityRepository) {}

  async listCompanies(): Promise<AdminCompanyView[]> {
    const records = await this.repository.listCompaniesWithUsers();
    return records.map(toCompanyView);
  }

  async getCompany(companyId: string): Promise<AdminCompanyView> {
    const [record] = (await this.repository.listCompaniesWithUsers()).filter(
      (item) => item.company.id === companyId,
    );
    if (!record) {
      throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
    }
    return toCompanyView(record);
  }

  async createCompany(input: {
    companyName: string;
    email: string;
    login: string;
    temporaryPassword: string;
    segment: Company["segment"];
    logoDataUrl?: Company["logoDataUrl"];
  }) {
    const now = new Date().toISOString();
    const company: Company = {
      id: randomUUID(),
      name: input.companyName.trim(),
      email: input.email.trim().toLowerCase(),
      segment: input.segment,
      logoDataUrl: input.logoDataUrl ?? null,
      status: "active",
      createdAt: now,
    };
    const user: CompanyUser = {
      id: randomUUID(),
      companyId: company.id,
      login: input.login.trim(),
      email: input.email.trim().toLowerCase(),
      passwordHash: await hashPassword(input.temporaryPassword),
      status: "active",
      mustChangePassword: true,
      lastSeenAt: null,
      createdAt: now,
    };

    await this.repository.createCompanyWithOwner(company, user);
    return {
      company: toCompanyView({ company, users: [user] }),
      initialUser: safeCompanyUser(user),
    };
  }

  async createUser(
    companyId: string,
    input: { email: string; login: string; temporaryPassword: string },
  ) {
    const company = await this.repository.findCompanyById(companyId);
    if (!company) {
      throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
    }
    if (company.status !== "active") {
      throw new AppError(
        409,
        "COMPANY_INACTIVE",
        "Não é possível adicionar um usuário a uma empresa inativa.",
      );
    }

    const user: CompanyUser = {
      id: randomUUID(),
      companyId,
      login: input.login.trim(),
      email: input.email.trim().toLowerCase(),
      passwordHash: await hashPassword(input.temporaryPassword),
      status: "active",
      mustChangePassword: true,
      lastSeenAt: null,
      createdAt: new Date().toISOString(),
    };
    await this.repository.createCompanyUser(user);
    return safeCompanyUser(user);
  }

  async setCompanyStatus(companyId: string, status: AccountStatus) {
    await this.repository.updateCompanyStatus(companyId, status);
    return this.getCompany(companyId);
  }

  async updateCompanyProfile(
    companyId: string,
    input: {
      companyName: string;
      email: string;
      segment: Company["segment"];
      logoDataUrl: Company["logoDataUrl"];
    },
  ) {
    const company = await this.repository.findCompanyById(companyId);
    if (!company) {
      throw new AppError(404, "COMPANY_NOT_FOUND", "Empresa não encontrada.");
    }
    await this.repository.updateCompanyProfile(companyId, {
      name: input.companyName.trim(),
      email: input.email.trim().toLowerCase(),
      segment: input.segment,
      logoDataUrl: input.logoDataUrl,
    });
    return this.getCompany(companyId);
  }

  async deleteCompany(companyId: string) {
    await this.repository.deleteCompany(companyId);
  }

  async setUserStatus(companyId: string, userId: string, status: AccountStatus) {
    const user = await this.repository.findClientUserById(userId);
    if (!user || user.companyId !== companyId) {
      throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
    }
    await this.repository.updateUserStatus(userId, status);
    return this.getCompany(companyId);
  }

  async resetUserPassword(
    companyId: string,
    userId: string,
    temporaryPassword: string,
  ) {
    const user = await this.repository.findClientUserById(userId);
    if (!user || user.companyId !== companyId) {
      throw new AppError(404, "USER_NOT_FOUND", "Usuário não encontrado.");
    }
    if (user.status !== "active") {
      throw new AppError(
        409,
        "USER_INACTIVE",
        "Não é possível redefinir a senha de um usuário bloqueado.",
      );
    }
    await this.repository.updateUserPassword(
      userId,
      await hashPassword(temporaryPassword),
      true,
    );
    return this.getCompany(companyId);
  }
}

export function safeAdmin(admin: AdminAccount): SafeAdmin {
  const { passwordHash: _passwordHash, ...safe } = admin;
  return { ...safe, role: "platform_admin" };
}

export function safeCompanyUser(user: CompanyUser): SafeCompanyUser {
  const { passwordHash: _passwordHash, ...safe } = user;
  return { ...safe, role: "company_user" };
}

function toCompanyView(record: CompanyWithUsers): AdminCompanyView {
  const { status, ...company } = record.company;
  return {
    ...company,
    status: status === "active" ? "active" : "inactive",
    users: record.users.map(safeCompanyUser),
  };
}
