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
import {
  teamAssignmentSchema,
  teamAttendanceSchema,
  teamEmployeeSchema,
  teamOrderEventSchema,
  teamPushSubscriptionSchema,
  teamSessionSchema,
} from "./team.js";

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
  logoDataUrl: z.string().nullable().default(null),
  status: accountStatusSchema,
  teamSessionVersion: z.number().int().nonnegative().optional(),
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

export const passwordResetTokenSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  tokenHash: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.string().datetime(),
  createdAt: z.string().datetime(),
}).strict();

export const dataStoreSchema = z
  .object({
    admins: z.array(adminAccountSchema),
    companies: z.array(companySchema),
    users: z.array(companyUserSchema),
    sessions: z.array(authSessionSchema),
    passwordResetTokens: z.array(passwordResetTokenSchema).default([]),
    teamEmployees: z.array(teamEmployeeSchema).default([]),
    teamSessions: z.array(teamSessionSchema).default([]),
    teamAssignments: z.array(teamAssignmentSchema).default([]),
    teamOrderEvents: z.array(teamOrderEventSchema).default([]),
    teamAttendances: z.array(teamAttendanceSchema).default([]),
    teamPushSubscriptions: z.array(teamPushSubscriptionSchema).default([]),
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
export type PasswordResetToken = z.infer<typeof passwordResetTokenSchema>;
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
    passwordResetTokens: [],
    teamEmployees: [],
    teamSessions: [],
    teamAssignments: [],
    teamOrderEvents: [],
    teamAttendances: [],
    teamPushSubscriptions: [],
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
