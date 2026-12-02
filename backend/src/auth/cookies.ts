import type { Response } from "express";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  SESSION_COOKIE_OPTIONS,
} from "./tokens.js";
import type { AuthTokens } from "../services/AuthService.js";
import type { AuthSession } from "../domain/models.js";

type PrincipalType = AuthSession["principalType"];

const cookieNames = {
  admin: {
    access: "nexvg_admin_access",
    refresh: "nexvg_admin_refresh",
  },
  client: {
    access: "nexvg_client_access",
    refresh: "nexvg_client_refresh",
  },
} satisfies Record<PrincipalType, { access: string; refresh: string }>;

export function setSessionCookies(
  response: Response,
  principalType: PrincipalType,
  tokens: AuthTokens,
) {
  const names = cookieNames[principalType];
  response.cookie(names.access, tokens.accessToken, {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
  response.cookie(names.refresh, tokens.refreshToken, {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
  });
}

export function clearSessionCookies(
  response: Response,
  principalType: PrincipalType,
) {
  const names = cookieNames[principalType];
  response.clearCookie(names.access, SESSION_COOKIE_OPTIONS);
  response.clearCookie(names.refresh, SESSION_COOKIE_OPTIONS);
}

export function getAccessCookieName(principalType: PrincipalType) {
  return cookieNames[principalType].access;
}

export function getRefreshCookieName(principalType: PrincipalType) {
  return cookieNames[principalType].refresh;
}
