import type {
  AccountStatus,
  AdminAccount,
  AuthSession,
  Company,
  CompanyUser,
  CompanyWithUsers,
  PasswordResetToken,
} from "../domain/models.js";

export interface IdentityRepository {
  countAdmins(): Promise<number>;
  findAdminByLogin(login: string): Promise<AdminAccount | undefined>;
  findAdminById(id: string): Promise<AdminAccount | undefined>;
  createAdmin(admin: AdminAccount): Promise<void>;

  findClientUserByLogin(login: string): Promise<CompanyUser | undefined>;
  findClientUserByEmail(email: string): Promise<CompanyUser | undefined>;
  findClientUserById(id: string): Promise<CompanyUser | undefined>;
  updateClientLastSeen(id: string, lastSeenAt: string): Promise<void>;
  createCompanyWithOwner(
    company: Company,
    user: CompanyUser,
  ): Promise<void>;
  createCompanyUser(user: CompanyUser): Promise<void>;
  listCompaniesWithUsers(): Promise<CompanyWithUsers[]>;
  findCompanyById(id: string): Promise<Company | undefined>;
  updateCompanyProfile(
    id: string,
    profile: Pick<Company, "name" | "email" | "segment" | "logoDataUrl">,
  ): Promise<void>;
  updateCompanyStatus(id: string, status: AccountStatus): Promise<void>;
  deleteCompany(id: string): Promise<void>;
  updateUserStatus(id: string, status: AccountStatus): Promise<void>;
  updateUserPassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
  ): Promise<void>;
  createPasswordResetToken(token: PasswordResetToken): Promise<void>;
  resetClientPassword(
    tokenHash: string,
    passwordHash: string,
    now: string,
  ): Promise<boolean>;

  findSessionById(id: string): Promise<AuthSession | undefined>;
  findSessionByRefreshHash(hash: string): Promise<AuthSession | undefined>;
  createSession(session: AuthSession): Promise<void>;
  rotateSession(
    id: string,
    currentRefreshTokenHash: string,
    refreshTokenHash: string,
    expiresAt: string,
  ): Promise<void>;
  revokeSession(id: string, revokedAt: string): Promise<void>;
  revokeSessionsForPrincipal(
    principalId: string,
    principalType: AuthSession["principalType"],
    revokedAt: string,
  ): Promise<void>;
}
