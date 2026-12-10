import type { Company } from "../domain/models.js";
import type { ServiceOrder } from "../domain/operations.js";
import type {
  TeamEmployee,
  TeamAttendance,
  AttendanceClosureInput,
  TeamOrderEvent,
  TeamPushSubscription,
  TeamSession,
} from "../domain/team.js";

export interface TeamRepository {
  findCompanyByTeamCode(code: string): Promise<Company | undefined>;
  listTeamEmployees(companyId: string): Promise<TeamEmployee[]>;
  findTeamEmployee(companyId: string, employeeId: string): Promise<TeamEmployee | undefined>;
  findTeamEmployeeByLogin(companyId: string, login: string): Promise<TeamEmployee | undefined>;
  createTeamEmployee(employee: TeamEmployee): Promise<void>;
  updateTeamEmployee(employee: TeamEmployee): Promise<void>;
  resetTeamPassword(companyId: string, employeeId: string, passwordHash: string): Promise<void>;
  createTeamSession(session: TeamSession, expectedPasswordHash: string): Promise<void>;
  findTeamSession(companyId: string, sessionId: string): Promise<TeamSession | undefined>;
  deleteTeamSession(companyId: string, sessionId: string): Promise<void>;
  saveTeamPushSubscription(subscription: TeamPushSubscription): Promise<void>;
  deleteTeamPushSubscription(companyId: string, employeeId: string, endpoint: string): Promise<void>;
  listTeamPushSubscriptions(companyId: string, employeeIds: string[]): Promise<TeamPushSubscription[]>;
  listTeamOrderAssignments(companyId: string, orderId: string): Promise<string[]>;
  setTeamOrderAssignments(
    companyId: string,
    orderId: string,
    employeeIds: string[],
    event: TeamOrderEvent,
  ): Promise<void>;
  listTeamOrders(companyId: string, employeeId: string): Promise<Array<ServiceOrder & { responsibleNames: string[]; completedAt: string | null }>>;
  listTeamOrderEvents(companyId: string, orderId: string, employeeId?: string): Promise<TeamOrderEvent[]>;
  getTeamAttendance(companyId: string, orderId: string, employeeId?: string): Promise<TeamAttendance | null>;
  saveTeamAttendance(
    attendance: Omit<TeamAttendance, "closures">,
    previousRevision: string | null,
    employeeId: string,
    sessionId: string,
    closure: AttendanceClosureInput | null,
    eventId: string,
    statusEventId: string,
    now: string,
  ): Promise<TeamAttendance>;
  saveManagedTeamAttendance(
    attendance: Omit<TeamAttendance, "closures">,
    previousRevision: string | null,
    actor: { id: string; login: string },
    closure: AttendanceClosureInput | null,
    eventId: string,
    statusEventId: string,
    now: string,
  ): Promise<TeamAttendance>;
  updateTeamOrder(
    companyId: string,
    employeeId: string,
    sessionId: string,
    orderId: string,
    action: { status: ServiceOrder["status"] } | { note: string },
    eventId: string,
    now: string,
  ): Promise<void>;
}
