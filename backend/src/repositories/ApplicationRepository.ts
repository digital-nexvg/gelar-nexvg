import type { IdentityRepository } from "./IdentityRepository.js";
import type { OperationalRepository } from "./OperationalRepository.js";

export interface ApplicationRepository
  extends IdentityRepository, OperationalRepository {
  initialize?(): Promise<void>;
  close?(): Promise<void>;
}
