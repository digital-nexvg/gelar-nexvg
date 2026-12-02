import type { AuthSession, SessionPrincipal } from "../domain/models.js";

declare global {
  namespace Express {
    interface Request {
      authContext?: {
        session: AuthSession;
        principal: SessionPrincipal;
      };
    }
  }
}

export {};
