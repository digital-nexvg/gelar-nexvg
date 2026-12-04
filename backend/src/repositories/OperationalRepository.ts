import type {
  Appointment,
  Customer,
  FinancialEntry,
  InventoryItem,
  InventoryMovement,
  ServiceOrderMaterial,
  ServiceOrder,
} from "../domain/operations.js";
import type { CreateServiceOrderMaterial } from "../domain/operations.js";

export interface OperationalRepository {
  listCustomers(companyId: string): Promise<Customer[]>;
  findCustomer(companyId: string, customerId: string): Promise<Customer | undefined>;
  createCustomer(customer: Customer): Promise<void>;

  listFinancialEntries(companyId: string): Promise<FinancialEntry[]>;
  createFinancialEntry(
    entry: FinancialEntry,
    materials: CreateServiceOrderMaterial[],
  ): Promise<void>;
  updateFinancialEntryStatus(
    companyId: string,
    entryId: string,
    status: "pending" | "paid",
  ): Promise<void>;

  listServiceOrders(companyId: string): Promise<ServiceOrder[]>;
  findServiceOrder(companyId: string, orderId: string): Promise<ServiceOrder | undefined>;
  createServiceOrder(
    order: Omit<ServiceOrder, "number">,
  ): Promise<ServiceOrder>;
  updateServiceOrderStatus(
    companyId: string,
    orderId: string,
    status: ServiceOrder["status"],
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
