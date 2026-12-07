import { z } from "zod";
import { serviceOrderSchema } from "./operations.js";

export const teamPermissionsSchema = z.object({
  viewAllOrders: z.boolean(),
  updateStatus: z.boolean(),
  addNotes: z.boolean(),
}).strict();

export const teamEmployeeSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  login: z.string().trim().min(3).max(80),
  jobTitle: z.string().trim().min(2).max(80),
  passwordHash: z.string().min(1),
  status: z.enum(["active", "blocked"]),
  permissions: teamPermissionsSchema,
  createdAt: z.string().datetime(),
}).strict();

export const teamSessionSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
  employeeId: z.string().uuid(),
  expiresAt: z.string().datetime(),
}).strict();

export const teamAssignmentSchema = z.object({
  companyId: z.string().uuid(),
  orderId: z.string().uuid(),
  employeeId: z.string().uuid(),
}).strict();

export const teamOrderEventSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
  orderId: z.string().uuid(),
  actorId: z.string().uuid(),
  actorType: z.enum(["client", "employee"]),
  actorName: z.string().min(1).max(120),
  kind: z.enum(["status", "note", "assignment"]),
  previousStatus: serviceOrderSchema.shape.status.nullable(),
  newStatus: serviceOrderSchema.shape.status.nullable(),
  note: z.string().max(2000).nullable(),
  createdAt: z.string().datetime(),
}).strict();

export type TeamPermissions = z.infer<typeof teamPermissionsSchema>;
export type TeamEmployee = z.infer<typeof teamEmployeeSchema>;
export type TeamSession = z.infer<typeof teamSessionSchema>;
export type TeamAssignment = z.infer<typeof teamAssignmentSchema>;
export type TeamOrderEvent = z.infer<typeof teamOrderEventSchema>;

export function companyTeamCode(companyId: string) {
  return companyId.replaceAll("-", "").slice(0, 16).toLowerCase();
}

export function isTeamStatusTransition(
  current: z.infer<typeof serviceOrderSchema.shape.status>,
  next: z.infer<typeof serviceOrderSchema.shape.status>,
) {
  return (
    (next === "in_progress" && ["open", "scheduled", "waiting_parts"].includes(current)) ||
    (next === "waiting_parts" && current === "in_progress") ||
    (next === "completed" && current === "in_progress")
  );
}
