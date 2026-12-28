import type {
  Appointment,
  Customer,
  CustomerServiceHistory,
  FinancialEntry,
  InventoryItem,
  InventoryMovement,
  ServiceOrderMaterial,
  ServiceOrder,
} from "../domain/operations.js";
import type { CreateServiceOrderMaterial } from "../domain/operations.js";
import type { TeamAssignmentUpdate, TeamOrderEvent } from "../domain/team.js";

export interface OperationalRepository {
  listCustomers(companyId: string): Promise<Customer[]>;
  findCustomer(companyId: string, customerId: string): Promise<Customer | undefined>;
  createCustomer(customer: Customer): Promise<void>;
  updateCustomer(customer: Customer): Promise<void>;

  listFinancialEntries(companyId: string): Promise<FinancialEntry[]>;
  findFinancialEntry(
    companyId: string,
    entryId: string,
  ): Promise<FinancialEntry | undefined>;
  createFinancialEntry(
    entry: FinancialEntry,
    materials: CreateServiceOrderMaterial[],
  ): Promise<void>;
  updateFinancialEntry(
    entry: FinancialEntry,
    serviceHistory?: CustomerServiceHistory,
  ): Promise<void>;
  deleteFinancialEntry(companyId: string, entryId: string): Promise<void>;
  updateFinancialEntryStatus(
    companyId: string,
    entryId: string,
    status: "pending" | "paid",
    paidAt: string | null,
    serviceHistory?: CustomerServiceHistory,
  ): Promise<void>;
  updateFinancialEntryServiceDate(
    companyId: string,
    entryId: string,
    serviceDate: string,
    serviceHistory?: CustomerServiceHistory,
  ): Promise<void>;
  listCustomerServiceHistory(
    companyId: string,
    customerId: string,
  ): Promise<CustomerServiceHistory[]>;

  listServiceOrders(companyId: string): Promise<Array<ServiceOrder & { completedAt: string | null }>>;
  findServiceOrder(companyId: string, orderId: string): Promise<ServiceOrder | undefined>;
  createServiceOrder(
    order: Omit<ServiceOrder, "number">,
    assignment?: TeamAssignmentUpdate,
  ): Promise<ServiceOrder>;
  updateServiceOrderStatus(
    companyId: string,
    orderId: string,
    status: ServiceOrder["status"],
    event: TeamOrderEvent,
  ): Promise<void>;

  listAppointments(companyId: string): Promise<Appointment[]>;
  createAppointment(appointment: Appointment): Promise<void>;

  listInventoryItems(companyId: string): Promise<InventoryItem[]>;
  createInventoryItem(
    item: InventoryItem,
    initialMovement: InventoryMovement | undefined,
  ): Promise<void>;
  listInventoryMovements(companyId: string): Promise<InventoryMovement[]>;
  createInventoryMovement(
    companyId: string,
    itemId: string,
    movement: InventoryMovement,
  ): Promise<void>;
  listServiceOrderMaterials(companyId: string): Promise<ServiceOrderMaterial[]>;
}
