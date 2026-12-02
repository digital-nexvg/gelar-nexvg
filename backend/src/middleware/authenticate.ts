import type { RequestHandler } from "express";
import { AppError } from "../domain/errors.js";
import type { AuthSession } from "../domain/models.js";
import { getAccessCookieName } from "../auth/cookies.js";
import type { AuthService } from "../services/AuthService.js";

export function authenticate(
  authService: AuthService,
  principalType: AuthSession["principalType"],
): RequestHandler {
  return async (request, _response, next) => {
    try {
      const token = request.cookies?.[getAccessCookieName(principalType)];
      if (typeof token !== "string") {
        throw new AppError(401, "AUTH_REQUIRED", "Autenticação necessária.");
      }
      request.authContext = await authService.authenticateAccessToken(
        token,
        principalType,
      );
      next();
    } catch (error) {
      next(error);
    }
  };
}

export const requirePasswordChanged: RequestHandler = (
  request,
  _response,
  next,
) => {
  const principal = request.authContext?.principal;
  if (principal?.type === "client" && principal.user.mustChangePassword) {
    next(
      new AppError(
        403,
        "PASSWORD_CHANGE_REQUIRED",
        "Troque a senha provisória para continuar.",
      ),
    );
    return;
  }
  next();
};
