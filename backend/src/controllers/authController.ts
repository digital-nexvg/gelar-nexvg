import type { Request, RequestHandler } from "express";
import {
  clearSessionCookies,
  getRefreshCookieName,
  setSessionCookies,
} from "../auth/cookies.js";
import type { SessionPrincipal } from "../domain/models.js";
import {
  safeAdmin,
  safeCompanyUser,
} from "../services/AdminCompanyService.js";
import type { AuthService } from "../services/AuthService.js";
import {
  changePasswordSchema,
  credentialsSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
} from "../validators/schemas.js";

export function createAuthController(authService: AuthService) {
  return {
    adminLogin: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      const { login, password } = credentialsSchema.parse(request.body);
      const tokens = await authService.loginAdmin(login, password);
      setSessionCookies(response, "admin", tokens);
      response.json({ user: publicPrincipal(tokens.principal) });
    },
    clientLogin: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      const { login, password } = credentialsSchema.parse(request.body);
      const tokens = await authService.loginClient(login, password);
      setSessionCookies(response, "client", tokens);
      response.json({ user: publicPrincipal(tokens.principal) });
    },
    adminRefresh: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      const refreshToken =
        request.cookies?.[getRefreshCookieName("admin")];
      if (typeof refreshToken !== "string") {
        clearSessionCookies(response, "admin");
        response.status(401).json({
          error: {
            code: "SESSION_INVALID",
            message: "Sessão inválida ou expirada.",
          },
        });
        return;
      }
      const tokens = await authService.refreshSession(refreshToken, "admin");
      setSessionCookies(response, "admin", tokens);
      response.json({ user: publicPrincipal(tokens.principal) });
    },
    clientRefresh: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      const refreshToken =
        request.cookies?.[getRefreshCookieName("client")];
      if (typeof refreshToken !== "string") {
        clearSessionCookies(response, "client");
        response.status(401).json({
          error: {
            code: "SESSION_INVALID",
            message: "Sessão inválida ou expirada.",
          },
        });
        return;
      }
      const tokens = await authService.refreshSession(refreshToken, "client");
      setSessionCookies(response, "client", tokens);
      response.json({ user: publicPrincipal(tokens.principal) });
    },
    adminLogout: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      await authService.logoutWithRefreshToken(
        request.cookies?.[getRefreshCookieName("admin")],
        "admin",
      );
      clearSessionCookies(response, "admin");
      response.status(204).end();
    },
    clientLogout: async (request: Request, response: Parameters<RequestHandler>[1]) => {
      await authService.logoutWithRefreshToken(
        request.cookies?.[getRefreshCookieName("client")],
        "client",
      );
      clearSessionCookies(response, "client");
      response.status(204).end();
    },
    changeClientPassword: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const principal = request.authContext?.principal;
      if (principal?.type !== "client") {
        response.status(401).json({
          error: { code: "AUTH_REQUIRED", message: "Autenticação necessária." },
        });
        return;
      }
      const input = changePasswordSchema.parse(request.body);
      const tokens = await authService.changeClientPassword(
        principal.user.id,
        input.currentPassword,
        input.newPassword,
      );
      setSessionCookies(response, "client", tokens);
      response.json({ user: publicPrincipal(tokens.principal) });
    },
    requestClientPasswordReset: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const { email } = requestPasswordResetSchema.parse(request.body);
      await authService.requestClientPasswordReset(email);
      response.status(202).json({
        message:
          "Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.",
      });
    },
    resetClientPassword: async (
      request: Request,
      response: Parameters<RequestHandler>[1],
    ) => {
      const { token, newPassword } = resetPasswordSchema.parse(request.body);
      await authService.resetClientPassword(token, newPassword);
      response.status(204).end();
    },
    me: (request: Request, response: Parameters<RequestHandler>[1]) => {
      const principal = request.authContext?.principal;
      if (!principal) {
        response.status(401).json({
          error: { code: "AUTH_REQUIRED", message: "Autenticação necessária." },
        });
        return;
      }
      response.json({ user: publicPrincipal(principal) });
    },
  };
}

function publicPrincipal(principal: SessionPrincipal) {
  if (principal.type === "admin") {
    return safeAdmin(principal.admin);
  }
  return {
    ...safeCompanyUser(principal.user),
    company: {
      id: principal.company.id,
      name: principal.company.name,
      email: principal.company.email,
      segment: principal.company.segment,
      logoDataUrl: principal.company.logoDataUrl,
      status: principal.company.status,
    },
  };
}
