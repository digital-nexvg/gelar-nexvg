import { randomUUID } from "node:crypto";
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

export const attendancePhotoSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(180),
  type: z.enum(["image/jpeg", "image/png", "image/webp"]),
  data: z.string().min(1).max(6_990_508),
}).strict().superRefine((photo, context) => {
  const data = Buffer.from(photo.data, "base64");
  const validEncoding = data.length <= 5 * 1024 * 1024 && data.toString("base64") === photo.data;
  const validType =
    (photo.type === "image/jpeg" && data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ||
    (photo.type === "image/png" && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
    (photo.type === "image/webp" && data.subarray(0, 4).toString("ascii") === "RIFF" &&
      data.subarray(8, 12).toString("ascii") === "WEBP");
  if (!validEncoding || !validType) {
    context.addIssue({ code: "custom", message: "Foto inválida ou maior que 5 MB." });
  }
});

const signaturePointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
}).strict();

export const attendanceClosureInputSchema = z.object({
  cause: z.string().trim().max(2000).optional().default(""),
  solution: z.string().trim().max(2000).optional().default(""),
  warrantyDays: z.number().int().min(1).max(3650).nullable().optional().default(null),
  signature: z.array(z.array(signaturePointSchema).min(2).max(500)).max(128).default([]),
}).strict().superRefine(({ signature }, context) => {
  const pointCount = signature.reduce((total, stroke) => total + stroke.length, 0);
  const hasStroke = signature.some((stroke) => stroke.some((point, index) =>
    index > 0 && Math.hypot(point.x - stroke[index - 1]!.x, point.y - stroke[index - 1]!.y) >= 0.001,
  ));
  if (pointCount > 5000 || (signature.length > 0 && !hasStroke)) {
    context.addIssue({ code: "custom", message: "Assinatura inválida." });
  }
});

export const teamAttendanceClosureInputSchema = attendanceClosureInputSchema.superRefine(({ signature }, context) => {
  if (signature.length === 0) {
    context.addIssue({ code: "custom", path: ["signature"], message: "Colete a assinatura do cliente." });
  }
});

export const attendanceClosureSchema = attendanceClosureInputSchema.safeExtend({
  id: z.string().uuid(),
  description: z.string().min(1).max(2000),
  employeeId: z.string().uuid(),
  employeeName: z.string().min(1).max(120),
  closedAt: z.string().datetime(),
});

const pushEndpointSchema = z.string().url().max(2048).refine((value) => {
  const hostname = new URL(value).hostname.toLowerCase();
  return new URL(value).protocol === "https:" &&
    ["fcm.googleapis.com", "mozilla.com", "notify.windows.com", "push.apple.com"]
      .some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}, "Endpoint de notificações inválido.");
const pushKeySchema = z.string().regex(/^[A-Za-z0-9_-]+$/);

export const teamPushSubscriptionInputSchema = z.object({
  endpoint: pushEndpointSchema,
  keys: z.object({
    p256dh: pushKeySchema,
    auth: pushKeySchema,
  }).strict(),
}).strict();

export const teamPushSubscriptionSchema = z.object({
  companyId: z.string().uuid(),
  employeeId: z.string().uuid(),
  endpoint: pushEndpointSchema,
  p256dh: pushKeySchema,
  auth: pushKeySchema,
  createdAt: z.string().datetime(),
}).strict();

export const teamAttendanceSchema = z.object({
  companyId: z.string().uuid(),
  orderId: z.string().uuid(),
  description: z.string().trim().min(1).max(2000),
  photos: z.array(attendancePhotoSchema).max(5),
  revision: z.string().uuid(),
  closures: z.array(attendanceClosureSchema).default([]),
}).strict();

export type TeamPermissions = z.infer<typeof teamPermissionsSchema>;
export type TeamEmployee = z.infer<typeof teamEmployeeSchema>;
export type TeamSession = z.infer<typeof teamSessionSchema>;
export type TeamAssignment = z.infer<typeof teamAssignmentSchema>;
export type TeamOrderEvent = z.infer<typeof teamOrderEventSchema>;
export type TeamAssignmentUpdate = { employeeIds: string[]; event: TeamOrderEvent };
export type TeamAttendance = z.infer<typeof teamAttendanceSchema>;
export type AttendanceClosureInput = z.infer<typeof attendanceClosureInputSchema>;
export type TeamPushSubscriptionInput = z.infer<typeof teamPushSubscriptionInputSchema>;
export type TeamPushSubscription = z.infer<typeof teamPushSubscriptionSchema>;

export function createTeamAssignmentEvent(
  companyId: string,
  orderId: string,
  employeeIds: string[],
  actor: { id: string; login: string },
): TeamOrderEvent {
  return {
    id: randomUUID(), companyId, orderId, actorId: actor.id, actorType: "client",
    actorName: actor.login, kind: "assignment", previousStatus: null, newStatus: null,
    note: employeeIds.length ? `IDs atribuídos: ${employeeIds.join(", ")}` : "Atribuições removidas.",
    createdAt: new Date().toISOString(),
  };
}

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
    (["completed", "cancelled"].includes(next) && current === "in_progress")
  );
}
