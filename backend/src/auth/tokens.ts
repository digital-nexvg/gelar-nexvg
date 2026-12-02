import { createHash, randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import type { AuthSession } from "../domain/models.js";
import { env } from "../config/env.js";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.COOKIE_SECURE,
  path: "/api/v1",
};

const issuer = "nexvg-backend";
const secretKey = new TextEncoder().encode(env.JWT_SECRET);

export function hashRefreshToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createRefreshToken() {
  return randomBytes(32).toString("base64url");
}

export function signAccessToken(
  session: AuthSession,
  role: AuthSession["principalType"],
) {
  const claims: Record<string, string> = {
    sid: session.id,
    role,
  };
  if (session.companyId) {
    claims.companyId = session.companyId;
  }

  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(issuer)
    .setAudience(role)
    .setSubject(session.principalId)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secretKey);
}

export async function verifyAccessToken(token: string) {
  return jwtVerify(token, secretKey, {
    algorithms: ["HS256"],
    issuer,
  });
}
