import { createHash, randomBytes, randomUUID } from "node:crypto";
import { AppError } from "../domain/errors.js";
import type {
  AuthSession,
  CompanyUser,
  PasswordResetToken,
  SessionPrincipal,
} from "../domain/models.js";
import type { IdentityRepository } from "../repositories/IdentityRepository.js";
import { hashPassword, verifyPassword } from "../auth/passwords.js";
import type { PasswordResetEmailSender } from "./PasswordResetEmailSender.js";
import {
  createRefreshToken,
  hashRefreshToken,
  REFRESH_TOKEN_TTL_SECONDS,
  signAccessToken,
  verifyAccessToken,
} from "../auth/tokens.js";

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  principal: SessionPrincipal;
};

const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export class AuthService {
  constructor(
    private readonly repository: IdentityRepository,
    private readonly passwordResetEmailSender: PasswordResetEmailSender,
  ) {}

  async loginAdmin(login: string, password: string): Promise<AuthTokens> {
    const admin = await this.repository.findAdminByLogin(login);
    if (
      !admin ||
      admin.status !== "active" ||
      !(await verifyPassword(password, admin.passwordHash))
    ) {
      throw invalidCredentials();
    }

    return this.createSession({ type: "admin", admin });
  }

  async loginClient(login: string, password: string): Promise<AuthTokens> {
    const user = await this.repository.findClientUserByLogin(login);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw invalidCredentials();
    }

    const company = await this.repository.findCompanyById(user.companyId);
    if (
      user.status !== "active" ||
      !company ||
      company.status !== "active"
    ) {
      throw invalidCredentials();
    }

    await this.recordClientActivity(user, true);
    return this.createSession({ type: "client", user, company });
  }

  async refreshSession(
    refreshToken: string,
    principalType: AuthSession["principalType"],
  ): Promise<AuthTokens> {
    const session = await this.repository.findSessionByRefreshHash(
      hashRefreshToken(refreshToken),
    );
    if (
      !session ||
      session.principalType !== principalType ||
      session.revokedAt ||
      Date.parse(session.expiresAt) <= Date.now()
    ) {
      throw invalidSession();
    }

    const principal = await this.getActivePrincipal(
      session.principalType,
      session.principalId,
    );
    if (principal.type === "client") {
      await this.recordClientActivity(principal.user);
    }
    const nextRefreshToken = createRefreshToken();
    const expiresAt = new Date(
      Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000,
    ).toISOString();
    await this.repository.rotateSession(
      session.id,
      hashRefreshToken(refreshToken),
      hashRefreshToken(nextRefreshToken),
      expiresAt,
    );
    const updatedSession = { ...session, expiresAt };

    return {
      accessToken: await signAccessToken(updatedSession, principalType),
      refreshToken: nextRefreshToken,
      principal,
    };
  }

  async authenticateAccessToken(
    token: string,
    principalType: AuthSession["principalType"],
  ): Promise<{ session: AuthSession; principal: SessionPrincipal }> {
    let subject: string;
    let sessionId: string;
    let companyId: string | undefined;
    try {
      const { payload } = await verifyAccessToken(token);
      if (
        typeof payload.sub !== "string" ||
        typeof payload.sid !== "string" ||
        payload.role !== principalType ||
        payload.aud !== principalType
      ) {
        throw invalidSession();
      }
      subject = payload.sub;
      sessionId = payload.sid;
      companyId =
        typeof payload.companyId === "string" ? payload.companyId : undefined;
    } catch {
      throw invalidSession();
    }

    const session = await this.repository.findSessionById(sessionId);
    if (
      !session ||
      session.principalId !== subject ||
      session.principalType !== principalType ||
      session.revokedAt ||
      Date.parse(session.expiresAt) <= Date.now() ||
      session.companyId !== (companyId ?? null)
    ) {
      throw invalidSession();
    }

    const principal = await this.getActivePrincipal(principalType, subject);
    if (
      principal.type === "client" &&
      principal.company.id !== session.companyId
    ) {
      throw invalidSession();
    }

    if (principal.type === "client") {
      await this.recordClientActivity(principal.user);
    }

    return { session, principal };
  }

  async changeClientPassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthTokens> {
    const principal = await this.getActivePrincipal("client", userId);
    if (
      principal.type !== "client" ||
      !(await verifyPassword(currentPassword, principal.user.passwordHash))
    ) {
      throw new AppError(
        400,
        "PASSWORD_INVALID",
        "A senha atual informada está incorreta.",
      );
    }

    await this.repository.updateUserPassword(
      userId,
      await hashPassword(newPassword),
      false,
    );
    const refreshedPrincipal = await this.getActivePrincipal("client", userId);
    return this.createSession(refreshedPrincipal);
  }

  async requestClientPasswordReset(email: string) {
    this.passwordResetEmailSender.assertConfigured();
    const user = await this.repository.findClientUserByEmail(email);
    if (!user || user.status !== "active") {
      return;
    }
    const company = await this.repository.findCompanyById(user.companyId);
    if (!company || company.status !== "active") {
      return;
    }

    const rawToken = randomBytes(32).toString("base64url");
    const now = new Date();
    const token: PasswordResetToken = {
      id: randomUUID(),
      userId: user.id,
      tokenHash: hashPasswordResetToken(rawToken),
      expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS).toISOString(),
      createdAt: now.toISOString(),
    };
    await this.repository.createPasswordResetToken(token);

    try {
      await this.passwordResetEmailSender.sendPasswordResetEmail(
        user.email,
        this.passwordResetEmailSender.buildResetUrl(rawToken),
      );
    } catch (error) {
      console.error("Falha ao enviar e-mail de redefinição de senha:", error);
    }
  }

  async resetClientPassword(token: string, newPassword: string) {
    const updated = await this.repository.resetClientPassword(
      hashPasswordResetToken(token),
      await hashPassword(newPassword),
      new Date().toISOString(),
    );
    if (!updated) {
      throw new AppError(
        400,
        "PASSWORD_RESET_INVALID",
        "Este link é inválido ou expirou. Solicite uma nova redefinição.",
      );
    }
  }

  async logout(sessionId: string) {
    await this.repository.revokeSession(sessionId, new Date().toISOString());
  }

  async logoutWithRefreshToken(
    refreshToken: string | undefined,
    principalType: AuthSession["principalType"],
  ) {
    if (!refreshToken) {
      return;
    }
    const session = await this.repository.findSessionByRefreshHash(
      hashRefreshToken(refreshToken),
    );
    if (session?.principalType === principalType) {
      await this.logout(session.id);
    }
  }

  private async createSession(principal: SessionPrincipal): Promise<AuthTokens> {
    const principalType = principal.type;
    const principalId =
      principal.type === "admin" ? principal.admin.id : principal.user.id;
    const companyId =
      principal.type === "client" ? principal.company.id : null;
    const refreshToken = createRefreshToken();
    const now = new Date();
    const session: AuthSession = {
      id: randomUUID(),
      principalType,
      principalId,
      companyId,
      refreshTokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(
        now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000,
      ).toISOString(),
      revokedAt: null,
      createdAt: now.toISOString(),
    };

    await this.repository.createSession(session);
    return {
      accessToken: await signAccessToken(session, principalType),
      refreshToken,
      principal,
    };
  }

  private async getActivePrincipal(
    principalType: AuthSession["principalType"],
    principalId: string,
  ): Promise<SessionPrincipal> {
    if (principalType === "admin") {
      const admin = await this.repository.findAdminById(principalId);
      if (!admin || admin.status !== "active") {
        throw new AppError(403, "ACCOUNT_BLOCKED", "A conta está inativa.");
      }
      return { type: "admin", admin };
    }

    const user = await this.repository.findClientUserById(principalId);
    if (!user || user.status !== "active") {
      throw new AppError(403, "ACCOUNT_BLOCKED", "A conta está inativa.");
    }
    const company = await this.repository.findCompanyById(user.companyId);
    if (!company || company.status !== "active") {
      throw new AppError(403, "COMPANY_BLOCKED", "A empresa está inativa.");
    }
    return { type: "client", user, company };
  }

  private async recordClientActivity(user: CompanyUser, force = false) {
    const now = Date.now();
    const lastSeenAt = user.lastSeenAt ? Date.parse(user.lastSeenAt) : 0;
    if (!force && now - lastSeenAt < 60_000) {
      return;
    }

    const updatedAt = new Date(now).toISOString();
    await this.repository.updateClientLastSeen(user.id, updatedAt);
    user.lastSeenAt = updatedAt;
  }
}

function hashPasswordResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function invalidCredentials() {
  return new AppError(
    401,
    "INVALID_CREDENTIALS",
    "Login ou senha inválidos, ou acesso desativado.",
  );
}

function invalidSession() {
  return new AppError(401, "SESSION_INVALID", "Sessão inválida ou expirada.");
}
