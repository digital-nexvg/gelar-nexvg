import { apiRequest, jsonBody } from "./api";
import type { ServiceOrder, ServiceOrderListItem } from "./operationsApi";

export type TeamPermissions = {
  viewAllOrders: boolean;
  updateStatus: boolean;
  addNotes: boolean;
};

export type TeamEmployee = {
  id: string;
  companyId: string;
  name: string;
  login: string;
  jobTitle: string;
  status: "active" | "blocked";
  permissions: TeamPermissions;
  createdAt: string;
};

export type TeamOrderEvent = {
  id: string;
  actorName: string;
  actorType: "client" | "employee";
  kind: "status" | "note" | "assignment";
  previousStatus: ServiceOrder["status"] | null;
  newStatus: ServiceOrder["status"] | null;
  note: string | null;
  createdAt: string;
};

export type TeamSession = {
  employee: TeamEmployee;
  company: { id: string; name: string };
};

export type TeamServiceOrder = ServiceOrderListItem & { responsibleNames: string[] };

export type AttendancePhoto = {
  id: string;
  name: string;
  type: "image/jpeg" | "image/png" | "image/webp";
  data: string;
};

export type Signature = Array<Array<{ x: number; y: number }>>;

export type TeamPushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export type TeamAttendanceInput = {
  description: string;
  photos: AttendancePhoto[];
  previousRevision: string | null;
} & ({ close: false } | {
  close: true;
  closure: { signature: Signature; warrantyDays: number | null };
});

export type AttendanceClosure = {
  id: string;
  cause: string;
  solution: string;
  warrantyDays: number | null;
  signature: Signature;
  description: string;
  employeeName: string;
  closedAt: string;
};

export type TeamAttendance = {
  description: string;
  photos: AttendancePhoto[];
  revision: string;
  closures: AttendanceClosure[];
};

type EmployeeInput = Pick<TeamEmployee, "name" | "login" | "jobTitle" | "permissions">;

export const teamApi = {
  pushPublicKey: () => apiRequest<{ publicKey: string }>("/team/push/public-key"),
  savePushSubscription: (subscription: TeamPushSubscriptionInput) =>
    apiRequest<void>("/team/push/subscriptions", { method: "POST", ...jsonBody(subscription) }),
  removePushSubscription: (endpoint: string) =>
    apiRequest<void>("/team/push/subscriptions", { method: "DELETE", ...jsonBody({ endpoint }) }),
  management: () => apiRequest<{ companyCode: string; employees: TeamEmployee[] }>("/client/team"),
  createEmployee: (input: EmployeeInput & { password: string }) =>
    apiRequest<{ employee: TeamEmployee }>("/client/team", { method: "POST", ...jsonBody(input) }),
  updateEmployee: (id: string, input: EmployeeInput & { status: TeamEmployee["status"] }) =>
    apiRequest<{ employee: TeamEmployee }>(`/client/team/${id}`, { method: "PUT", ...jsonBody(input) }),
  resetPassword: (id: string, password: string) =>
    apiRequest<void>(`/client/team/${id}/password`, { method: "POST", ...jsonBody({ password }) }),
  assignments: (orderId: string) =>
    apiRequest<{ employeeIds: string[] }>(`/client/team/orders/${orderId}/assignments`),
  setAssignments: (orderId: string, employeeIds: string[]) =>
    apiRequest<void>(`/client/team/orders/${orderId}/assignments`, {
      method: "PUT", ...jsonBody({ employeeIds }),
    }),
  managementEvents: (orderId: string) =>
    apiRequest<{ events: TeamOrderEvent[] }>(`/client/team/orders/${orderId}/events`),
  managementAttendance: (orderId: string) =>
    apiRequest<{ attendance: TeamAttendance | null }>(`/client/team/orders/${orderId}/attendance`),
  saveManagementAttendance: (orderId: string, input: TeamAttendanceInput) =>
    apiRequest<{ attendance: TeamAttendance }>(`/client/team/orders/${orderId}/attendance`, {
      method: "PUT", ...jsonBody(input),
    }),
  login: (companyCode: string, login: string, password: string) =>
    apiRequest<TeamSession>("/team/auth/login", { method: "POST", ...jsonBody({ companyCode, login, password }) }),
  me: () => apiRequest<TeamSession>("/team/auth/me"),
  logout: () => apiRequest<void>("/team/auth/logout", { method: "POST" }),
  orders: () => apiRequest<{ orders: TeamServiceOrder[] }>("/team/orders"),
  events: (orderId: string) => apiRequest<{ events: TeamOrderEvent[] }>(`/team/orders/${orderId}/events`),
  attendance: (orderId: string) => apiRequest<{ attendance: TeamAttendance | null }>(`/team/orders/${orderId}/attendance`),
  saveAttendance: (orderId: string, input: TeamAttendanceInput) =>
    apiRequest<{ attendance: TeamAttendance }>(`/team/orders/${orderId}/attendance`, {
    method: "PUT", ...jsonBody(input),
  }),
  updateStatus: (orderId: string, status: "in_progress" | "waiting_parts" | "completed" | "cancelled") =>
    apiRequest<void>(`/team/orders/${orderId}/status`, { method: "PATCH", ...jsonBody({ status }) }),
  addNote: (orderId: string, note: string) =>
    apiRequest<void>(`/team/orders/${orderId}/notes`, { method: "POST", ...jsonBody({ note }) }),
};
