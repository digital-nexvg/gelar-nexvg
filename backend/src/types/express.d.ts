import type { AuthSession, SessionPrincipal } from "../domain/models.js";
import type { Company } from "../domain/models.js";
import type { TeamEmployee, TeamSession } from "../domain/team.js";

declare global {
  namespace Express {
    interface Request {
      authContext?: {
        session: AuthSession;
        principal: SessionPrincipal;
      };
      teamContext?: { company: Company; employee: TeamEmployee; session: TeamSession };
    }
  }
}

export {};
