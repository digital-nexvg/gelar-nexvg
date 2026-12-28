import { apiRequest, jsonBody } from "./api";
import type { TeamAttendance, TeamOrderEvent } from "./teamApi";

export type Customer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  document: string;
  address: string;
  number: string;
  neighborhood: string;
  city: string;
  vehiclePlate: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: string;
  vehicleColor: string;
  notes: string;
  createdAt: string;
};

export type CustomerInput = Omit<Customer, "id" | "createdAt">;

export type FinanceEntry = {
  id: string;
  customerId: string | null;
  counterparty: string;
  description: string;
  kind: "income" | "expense";
  category: "service" | "parts" | "transport" | "utilities" | "other";
  status: "pending" | "paid" | "overdue";
  paidAt: string | null;
  amount: number;
  dueDate: string;
  serviceDate: string | null;
  paymentMethod: "pix" | "cash" | "card" | "transfer" | "boleto" | null;
  serviceOrderId: string | null;
  serviceOrder: string | null;
  createdAt: string;
};

export type CustomerServiceHistory = {
  companyId: string;
  financialEntryId: string;
  serviceOrderId: string | null;
  customerId: string;
  serviceOrderNumber: string | null;
  serviceDate: string;
  serviceType: ServiceOrder["serviceType"] | null;
  description: string;
  amount: number;
  paidAt: string;
};

export type FinanceEntryInput = Omit<
  FinanceEntry,
  | "id"
  | "status"
  | "paidAt"
  | "createdAt"
  | "counterparty"
  | "serviceOrder"
  | "serviceOrderId"
  | "serviceDate"
> & {
  counterparty?: string;
  serviceOrder?: string | null;
  serviceOrderId?: string | null;
  serviceDate?: string | null;
  materials?: Array<{ itemId: string; quantity: number }>;
};

export type FinanceEntryUpdate = Pick<
  FinanceEntry,
  | "customerId"
  | "counterparty"
  | "description"
  | "category"
  | "amount"
  | "dueDate"
  | "serviceDate"
  | "paymentMethod"
>;

export type ServiceOrder = {
  id: string;
  number: string;
  customerId: string;
  customerName: string;
  phone: string;
  serviceType: string;
  equipment: string;
  address: string;
  date: string;
  scheduledTime: string | null;
  priority: "normal" | "high" | "urgent";
  warrantyDays: number | null;
  problem: string;
  status:
    | "open"
    | "scheduled"
    | "in_progress"
    | "waiting_parts"
    | "completed"
    | "cancelled";
  createdAt: string;
};

export type ServiceOrderListItem = ServiceOrder & { completedAt: string | null };

export type ServiceOrderReport = {
  order: ServiceOrderListItem;
  customer: Customer;
  entries: FinanceEntry[];
  materials: Array<{
    id: string;
    quantity: number;
    unitCost: number;
    date: string;
    itemName: string | null;
    unit: InventoryItem["unit"] | null;
  }>;
  responsible: Array<{ name: string; jobTitle: string }>;
  events: TeamOrderEvent[];
  attendance: TeamAttendance | null;
};

export type ServiceOrderInput = Omit<
  ServiceOrder,
  | "id"
  | "number"
  | "customerName"
  | "status"
  | "createdAt"
  | "phone"
  | "equipment"
  | "address"
  | "date"
  | "scheduledTime"
  | "problem"
  | "warrantyDays"
> &
  Partial<
    Pick<ServiceOrder, "phone" | "equipment" | "address" | "date" | "scheduledTime" | "problem">
  > & { employeeIds?: string[] };

export type Appointment = {
  id: string;
  customerId: string;
  customerName: string;
  service: string;
  date: string;
  time: string;
  recurrence:
    | "none"
    | "every_15_days"
    | "every_30_days"
    | "every_3_months"
    | "every_6_months";
  technician: string;
  address: string;
  notes: string;
  status: "scheduled" | "confirmed" | "in_route" | "completed" | "cancelled";
  createdAt: string;
};

export type AppointmentInput = Omit<
  Appointment,
  "id" | "customerName" | "status" | "createdAt"
>;

export type InventoryItem = {
  id: string;
  name: string;
  category:
    | "refrigerant"
    | "electrical"
    | "piping"
    | "insulation"
    | "automotive"
    | "other";
  unit: "unit" | "meter" | "kilogram" | "liter";
  quantity: number;
  minimum: number;
  unitCost: number;
  supplier: string;
  createdAt: string;
};

export type InventoryItemInput = Omit<InventoryItem, "id" | "createdAt">;

export type InventoryMovement = {
  id: string;
  itemId: string;
  item: string;
  kind: "in" | "out";
  quantity: number;
  reference: string;
  createdAt: string;
};

export type InventoryMovementInput = Omit<
  InventoryMovement,
  "id" | "itemId" | "item" | "createdAt"
>;

export type DashboardSummary = {
  customerCount: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyMaterialCosts: number;
  netProfit: number;
  projectedBalance: number;
  pendingReceivables: number;
  openServiceOrders: number;
  appointmentsToday: number;
  lowStockCount: number;
};

export const operationsApi = {
  async getDashboard(month?: string) {
    const query = month ? `?month=${encodeURIComponent(month)}` : "";
    const response = await apiRequest<{ summary: DashboardSummary }>(
      `/client/dashboard${query}`,
    );
    return response.summary;
  },
  async getCustomers() {
    const response = await apiRequest<{ customers: Customer[] }>(
      "/client/customers",
    );
    return response.customers;
  },
  async getCustomerServiceHistory(customerId: string) {
    const response = await apiRequest<{ history: CustomerServiceHistory[] }>(
      `/client/customers/${customerId}/service-history`,
    );
    return response.history;
  },
  async createCustomer(input: CustomerInput) {
    const response = await apiRequest<{ customer: Customer }>(
      "/client/customers",
      { method: "POST", ...jsonBody(input) },
    );
    return response.customer;
  },
  async updateCustomer(customerId: string, input: CustomerInput) {
    const response = await apiRequest<{ customer: Customer }>(
      `/client/customers/${encodeURIComponent(customerId)}`,
      { method: "PATCH", ...jsonBody(input) },
    );
    return response.customer;
  },
  async getFinancialEntries() {
    const response = await apiRequest<{ entries: FinanceEntry[] }>(
      "/client/financial-entries",
      { cache: "no-store" },
    );
    return response.entries;
  },
  async createFinancialEntry(input: FinanceEntryInput) {
    const response = await apiRequest<{ entry: FinanceEntry }>(
      "/client/financial-entries",
      { method: "POST", ...jsonBody(input) },
    );
    return response.entry;
  },
  async updateFinancialEntry(id: string, input: FinanceEntryUpdate) {
    const response = await apiRequest<{ entry: FinanceEntry }>(
      `/client/financial-entries/${id}`,
      { method: "PATCH", ...jsonBody(input) },
    );
    return response.entry;
  },
  deleteFinancialEntry(id: string) {
    return apiRequest<void>(`/client/financial-entries/${id}`, {
      method: "DELETE",
    });
  },
  async updateFinancialEntryStatus(id: string, status: "pending" | "paid") {
    const response = await apiRequest<{ paidAt: string | null }>(
      `/client/financial-entries/${id}/status`,
      {
        method: "PATCH",
        ...jsonBody({ status }),
      },
    );
    return response;
  },
  updateFinancialEntryServiceDate(id: string, serviceDate: string) {
    return apiRequest<void>(`/client/financial-entries/${id}/service-date`, {
      method: "PATCH",
      ...jsonBody({ serviceDate }),
    });
  },
  async getServiceOrders() {
    const response = await apiRequest<{ orders: ServiceOrderListItem[] }>(
      "/client/service-orders",
    );
    return response.orders;
  },
  async getServiceOrderReport(id: string) {
    const response = await apiRequest<{ report: ServiceOrderReport }>(
      `/client/service-orders/${encodeURIComponent(id)}/report`,
    );
    return response.report;
  },
  async createServiceOrder(input: ServiceOrderInput) {
    const response = await apiRequest<{ order: ServiceOrder }>(
      "/client/service-orders",
      { method: "POST", ...jsonBody(input) },
    );
    return response.order;
  },
  updateServiceOrderStatus(id: string, status: ServiceOrder["status"]) {
    return apiRequest<void>(`/client/service-orders/${id}/status`, {
      method: "PATCH",
      ...jsonBody({ status }),
    });
  },
  async getAppointments() {
    const response = await apiRequest<{ appointments: Appointment[] }>(
      "/client/appointments",
    );
    return response.appointments;
  },
  async createAppointment(input: AppointmentInput) {
    const response = await apiRequest<{ appointment: Appointment }>(
      "/client/appointments",
      { method: "POST", ...jsonBody(input) },
    );
    return response.appointment;
  },
  async getInventoryItems() {
    const response = await apiRequest<{ items: InventoryItem[] }>(
      "/client/inventory/items",
    );
    return response.items;
  },
  async createInventoryItem(input: InventoryItemInput) {
    const response = await apiRequest<{ item: InventoryItem }>(
      "/client/inventory/items",
      { method: "POST", ...jsonBody(input) },
    );
    return response.item;
  },
  async getInventoryMovements() {
    const response = await apiRequest<{ movements: InventoryMovement[] }>(
      "/client/inventory/movements",
    );
    return response.movements;
  },
  createInventoryMovement(
    itemId: string,
    input: InventoryMovementInput,
  ) {
    return apiRequest<void>(`/client/inventory/items/${itemId}/movements`, {
      method: "POST",
      ...jsonBody(input),
    });
  },
};
