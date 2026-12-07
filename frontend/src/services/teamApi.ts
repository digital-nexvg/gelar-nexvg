import { apiRequest, jsonBody } from "./api";
import type { ServiceOrder } from "./operationsApi";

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

type EmployeeInput = Pick<TeamEmployee, "name" | "login" | "jobTitle" | "permissions">;

export const teamApi = {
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
  login: (companyCode: string, login: string, password: string) =>
    apiRequest<TeamSession>("/team/auth/login", { method: "POST", ...jsonBody({ companyCode, login, password }) }),
  me: () => apiRequest<TeamSession>("/team/auth/me"),
  logout: () => apiRequest<void>("/team/auth/logout", { method: "POST" }),
  orders: () => apiRequest<{ orders: ServiceOrder[] }>("/team/orders"),
  events: (orderId: string) => apiRequest<{ events: TeamOrderEvent[] }>(`/team/orders/${orderId}/events`),
  updateStatus: (orderId: string, status: "in_progress" | "waiting_parts" | "completed") =>
    apiRequest<void>(`/team/orders/${orderId}/status`, { method: "PATCH", ...jsonBody({ status }) }),
  addNote: (orderId: string, note: string) =>
    apiRequest<void>(`/team/orders/${orderId}/notes`, { method: "POST", ...jsonBody({ note }) }),
};
