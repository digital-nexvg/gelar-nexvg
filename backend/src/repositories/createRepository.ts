import { dataFilePath, env } from "../config/env.js";
import { JsonIdentityRepository } from "./JsonIdentityRepository.js";
import { PostgresRepository } from "./PostgresRepository.js";
import type { ApplicationRepository } from "./ApplicationRepository.js";

export function createRepository(): ApplicationRepository {
  if (env.DATABASE_URL && env.DATABASE_PROVISIONER_URL) {
    return new PostgresRepository({
      databaseUrl: env.DATABASE_URL,
      provisioningUrl: env.DATABASE_PROVISIONER_URL,
    });
  }
  return new JsonIdentityRepository(dataFilePath);
}
