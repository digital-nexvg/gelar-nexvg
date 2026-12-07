import type { IdentityRepository } from "./IdentityRepository.js";
import type { OperationalRepository } from "./OperationalRepository.js";
import type { TeamRepository } from "./TeamRepository.js";

export interface ApplicationRepository
  extends IdentityRepository, OperationalRepository, TeamRepository {
  initialize?(): Promise<void>;
  close?(): Promise<void>;
}
