import { z } from "zod";
import {
  appointmentSchema,
  customerSchema,
  customerServiceHistorySchema,
  financialEntrySchema,
  inventoryItemSchema,
  inventoryMovementSchema,
  serviceOrderSchema,
  serviceOrderMaterialSchema,
} from "./operations.js";

export const accountStatusSchema = z.enum(["active", "blocked"]);
export const companySegmentSchema = z.enum([
  "climatization",
  "automotive",
  "aesthetics",
]);

export const adminAccountSchema = z.object({
  id: z.string().uuid(),
  login: z.string().min(1),
  email: z.string().email(),
  passwordHash: z.string().min(1),
  status: accountStatusSchema,
  createdAt: z.string().datetime(),
});

export const companySchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  email: z.string().email(),
  segment: companySegmentSchema.default("climatization"),
  status: accountStatusSchema,
  createdAt: z.string().datetime(),
});

export const companyUserSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
  login: z.string().min(1),
  email: z.string().email(),
  passwordHash: z.string().min(1),
  status: accountStatusSchema,
  mustChangePassword: z.boolean(),
  lastSeenAt: z.string().datetime().nullable().optional().default(null),
  createdAt: z.string().datetime(),
});

export const authSessionSchema = z.object({
  id: z.string().uuid(),
  principalType: z.enum(["admin", "client"]),
  principalId: z.string().uuid(),
  companyId: z.string().uuid().nullable(),
  refreshTokenHash: z.string().min(1),
  expiresAt: z.string().datetime(),
  revokedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});

export const dataStoreSchema = z
  .object({
    admins: z.array(adminAccountSchema),
    companies: z.array(companySchema),
    users: z.array(companyUserSchema),
    sessions: z.array(authSessionSchema),
    customers: z.array(customerSchema).default([]),
    financialEntries: z.array(financialEntrySchema).default([]),
    serviceOrders: z.array(serviceOrderSchema).default([]),
    appointments: z.array(appointmentSchema).default([]),
    inventoryItems: z.array(inventoryItemSchema).default([]),
    inventoryMovements: z.array(inventoryMovementSchema).default([]),
    serviceOrderMaterials: z.array(serviceOrderMaterialSchema).default([]),
    customerServiceHistory: z.array(customerServiceHistorySchema).default([]),
  })
  .strict();

export type AccountStatus = z.infer<typeof accountStatusSchema>;
export type CompanySegment = z.infer<typeof companySegmentSchema>;
export type AdminAccount = z.infer<typeof adminAccountSchema>;
export type Company = z.infer<typeof companySchema>;
export type CompanyUser = z.infer<typeof companyUserSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
export type DataStore = z.infer<typeof dataStoreSchema>;

export type CompanyWithUsers = {
  company: Company;
  users: CompanyUser[];
};

export type SessionPrincipal =
  | { type: "admin"; admin: AdminAccount }
  | { type: "client"; user: CompanyUser; company: Company };

export function newDataStore(): DataStore {
  return {
    admins: [],
    companies: [],
    users: [],
    sessions: [],
    customers: [],
    financialEntries: [],
    serviceOrders: [],
    appointments: [],
    inventoryItems: [],
    inventoryMovements: [],
    serviceOrderMaterials: [],
    customerServiceHistory: [],
  };
}
