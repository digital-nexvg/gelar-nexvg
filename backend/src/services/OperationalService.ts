import { randomUUID } from "node:crypto";
import { AppError } from "../domain/errors.js";
import { createTeamAssignmentEvent } from "../domain/team.js";
import type {
  CreateAppointment,
  CreateCustomer,
  CreateFinancialEntry,
  UpdateFinancialEntry,
  CreateInventoryItem,
  CreateInventoryMovement,
  CreateServiceOrder,
  Appointment,
  Customer,
  FinancialEntry,
  ServiceOrder,
  CreateServiceOrderMaterial,
  CustomerServiceHistory,
} from "../domain/operations.js";
import type { ApplicationRepository } from "../repositories/ApplicationRepository.js";

type AssignedOrderNotifier = (
  companyId: string,
  order: Pick<ServiceOrder, "id" | "number">,
  employeeIds: string[],
) => Promise<void>;

export class OperationalService {
  constructor(
    private readonly repository: ApplicationRepository,
    private readonly notifyAssignedOrder?: AssignedOrderNotifier,
  ) {}

  listCustomers(companyId: string) {
    return this.repository.listCustomers(companyId);
  }

  async createCustomer(companyId: string, input: CreateCustomer) {
    const customer = {
      id: randomUUID(),
      companyId,
      ...input,
      createdAt: new Date().toISOString(),
    };
    await this.repository.createCustomer(customer);
    return customer;
  }

  async updateCustomer(companyId: string, customerId: string, input: CreateCustomer) {
    const existing = await this.repository.findCustomer(companyId, customerId);
    if (!existing) {
      throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
    }
    const customer: Customer = {
      ...existing,
      ...input,
    };
    await this.repository.updateCustomer(customer);
    return customer;
  }

  async listFinancialEntries(companyId: string) {
    const entries = await this.repository.listFinancialEntries(companyId);
    const today = new Date().toISOString().slice(0, 10);
    return entries.map((entry) => ({
      ...entry,
      status:
        entry.status === "pending" && entry.dueDate < today
          ? "overdue" as const
          : entry.status,
    }));
  }

  async createFinancialEntry(
    companyId: string,
    input: CreateFinancialEntry,
  ) {
    let counterparty = input.counterparty;
    if (input.kind === "income") {
      if (!input.customerId) {
        throw new AppError(
          400,
          "CUSTOMER_REQUIRED",
          "Selecione o cliente para registrar uma receita.",
        );
      }
      const customer = await this.repository.findCustomer(
        companyId,
        input.customerId,
      );
      if (!customer) {
        throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
      }
      counterparty = customer.name;
    }

    const serviceOrder = input.serviceOrderId
      ? await this.repository.findServiceOrder(companyId, input.serviceOrderId)
      : undefined;
    if (input.serviceOrderId && !serviceOrder) {
      throw new AppError(
        404,
        "SERVICE_ORDER_NOT_FOUND",
        "Ordem de serviço não encontrada.",
      );
    }
    if (input.materials.length > 0 && !serviceOrder) {
      throw new AppError(
        400,
        "SERVICE_ORDER_REQUIRED",
        "Selecione uma ordem de serviço para registrar materiais utilizados.",
      );
    }

    const entry: FinancialEntry = {
      id: randomUUID(),
      companyId,
      customerId: input.customerId ?? null,
      serviceOrderId: serviceOrder?.id ?? null,
      counterparty,
      description: input.description,
      kind: input.kind,
      category: input.category,
      status: "pending",
      paidAt: null,
      amount: input.amount,
      dueDate: input.dueDate,
      serviceDate: input.serviceDate,
      paymentMethod: input.paymentMethod ?? null,
      serviceOrder: (serviceOrder?.number ?? input.serviceOrder) || null,
      createdAt: new Date().toISOString(),
    };
    if (serviceOrder && serviceOrder.customerId !== entry.customerId) {
      throw new AppError(
        400,
        "SERVICE_ORDER_CUSTOMER_MISMATCH",
        "A ordem de serviço deve pertencer ao cliente selecionado.",
      );
    }
    const materials: CreateServiceOrderMaterial[] = input.materials.map(
      (material) => ({
        id: randomUUID(),
        companyId,
        serviceOrderId: serviceOrder!.id,
        financialEntryId: entry.id,
        itemId: material.itemId,
        quantity: material.quantity,
        date: entry.dueDate,
        createdAt: entry.createdAt,
      }),
    );
    await this.repository.createFinancialEntry(entry, materials);
    return entry;
  }

  async updateFinancialEntry(
    companyId: string,
    entryId: string,
    input: UpdateFinancialEntry,
  ) {
    const entry = await this.repository.findFinancialEntry(companyId, entryId);
    if (!entry) {
      throw new AppError(
        404,
        "FINANCIAL_ENTRY_NOT_FOUND",
        "Lançamento financeiro não encontrado.",
      );
    }

    let { customerId, counterparty } = entry;
    if (entry.kind === "income") {
      if (input.customerId && input.customerId !== entry.customerId) {
        if (entry.serviceOrderId || entry.serviceOrder) {
          throw new AppError(
            409,
            "SERVICE_ORDER_CUSTOMER_MISMATCH",
            "Não é possível trocar o cliente de um lançamento vinculado a uma ordem de serviço.",
          );
        }
        const customer = await this.repository.findCustomer(
          companyId,
          input.customerId,
        );
        if (!customer) {
          throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
        }
        customerId = customer.id;
        counterparty = customer.name;
      }
    } else {
      if (!input.counterparty) {
        throw new AppError(400, "COUNTERPARTY_REQUIRED", "Informe o fornecedor.");
      }
      counterparty = input.counterparty;
    }

    const updatedEntry: FinancialEntry = {
      ...entry,
      customerId,
      counterparty,
      description: input.description,
      category: input.category,
      amount: input.amount,
      dueDate: input.dueDate,
      serviceDate: input.serviceDate,
      paymentMethod: input.paymentMethod,
    };

    let serviceHistory: CustomerServiceHistory | undefined;
    if (
      updatedEntry.status === "paid" &&
      updatedEntry.kind === "income" &&
      updatedEntry.customerId
    ) {
      const order = updatedEntry.serviceOrderId
        ? await this.repository.findServiceOrder(
            companyId,
            updatedEntry.serviceOrderId,
          )
        : updatedEntry.serviceOrder
          ? (await this.repository.listServiceOrders(companyId)).find(
              (candidate) =>
                candidate.number === updatedEntry.serviceOrder &&
                candidate.customerId === updatedEntry.customerId,
            )
          : undefined;
      if (
        order ||
        (updatedEntry.category === "service" && updatedEntry.serviceDate)
      ) {
        const previous = (
          await this.repository.listCustomerServiceHistory(
            companyId,
            entry.customerId ?? updatedEntry.customerId,
          )
        ).find((history) => history.financialEntryId === entry.id);
        serviceHistory = createCustomerServiceHistory(
          {
            ...updatedEntry,
            paidAt: updatedEntry.paidAt ?? previous?.paidAt ?? null,
          },
          order,
        );
      }
    }

    await this.repository.updateFinancialEntry(updatedEntry, serviceHistory);
    return updatedEntry;
  }

  async deleteFinancialEntry(companyId: string, entryId: string) {
    await this.repository.deleteFinancialEntry(companyId, entryId);
  }

  async updateFinancialEntryStatus(
    companyId: string,
    entryId: string,
    status: "pending" | "paid",
  ) {
    const entry = await this.repository.findFinancialEntry(companyId, entryId);
    if (!entry) {
      throw new AppError(
        404,
        "FINANCIAL_ENTRY_NOT_FOUND",
        "Lançamento financeiro não encontrado.",
      );
    }

    const paidAt =
      status === "paid"
        ? entry.paidAt ?? new Date().toISOString()
        : null;
    let serviceHistory: CustomerServiceHistory | undefined;
    if (
      status === "paid" &&
      entry.kind === "income" &&
      entry.customerId
    ) {
      let order: ServiceOrder | undefined;
      if (entry.serviceOrderId) {
        order = await this.repository.findServiceOrder(
          companyId,
          entry.serviceOrderId,
        );
        if (!order || order.customerId !== entry.customerId) {
          throw new AppError(
            409,
            "SERVICE_ORDER_CUSTOMER_MISMATCH",
            "A ordem de serviço não corresponde ao cliente do lançamento.",
          );
        }
      } else if (entry.serviceOrder) {
        order = (await this.repository.listServiceOrders(companyId)).find(
          (candidate) =>
            candidate.number === entry.serviceOrder &&
            candidate.customerId === entry.customerId,
        );
      }
      if (order || (entry.category === "service" && entry.serviceDate)) {
        serviceHistory = createCustomerServiceHistory(
          { ...entry, paidAt },
          order,
        );
      }
    }

    await this.repository.updateFinancialEntryStatus(
      companyId,
      entryId,
      status,
      paidAt,
      serviceHistory,
    );
    return { paidAt };
  }

  async updateFinancialEntryServiceDate(
    companyId: string,
    entryId: string,
    serviceDate: string,
  ) {
    const entry = await this.repository.findFinancialEntry(companyId, entryId);
    if (!entry) {
      throw new AppError(
        404,
        "FINANCIAL_ENTRY_NOT_FOUND",
        "Lançamento financeiro não encontrado.",
      );
    }
    if (
      entry.kind !== "income" ||
      entry.category !== "service" ||
      !entry.customerId
    ) {
      throw new AppError(
        400,
        "FINANCIAL_ENTRY_NOT_SERVICE",
        "A data do serviço só pode ser informada em receitas de clientes.",
      );
    }

    let order: ServiceOrder | undefined;
    if (entry.serviceOrderId) {
      order = await this.repository.findServiceOrder(
        companyId,
        entry.serviceOrderId,
      );
    } else if (entry.serviceOrder) {
      order = (await this.repository.listServiceOrders(companyId)).find(
        (candidate) =>
          candidate.number === entry.serviceOrder &&
          candidate.customerId === entry.customerId,
      );
    }

    const updatedEntry = { ...entry, serviceDate };
    const serviceHistory =
      entry.status === "paid"
        ? createCustomerServiceHistory(updatedEntry, order)
        : undefined;
    return this.repository.updateFinancialEntryServiceDate(
      companyId,
      entry.id,
      serviceDate,
      serviceHistory,
    );
  }

  async listCustomerServiceHistory(companyId: string, customerId: string) {
    const customer = await this.repository.findCustomer(companyId, customerId);
    if (!customer) {
      throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
    }
    return this.repository.listCustomerServiceHistory(companyId, customerId);
  }

  async listServiceOrders(companyId: string) {
    const [orders, customers] = await Promise.all([
      this.repository.listServiceOrders(companyId),
      this.repository.listCustomers(companyId),
    ]);
    const names = new Map(customers.map((customer) => [customer.id, customer.name]));
    return orders.map((order) => ({
      ...order,
      customerName: names.get(order.customerId) ?? "Cliente não encontrado",
    }));
  }

  async getServiceOrderReport(companyId: string, orderId: string) {
    const order = await this.repository.findServiceOrder(companyId, orderId);
    if (!order) {
      throw new AppError(404, "SERVICE_ORDER_NOT_FOUND", "Ordem de serviço não encontrada.");
    }

    const [customer, entries, materials, inventory, employees, assignments, events, attendance] =
      await Promise.all([
        this.repository.findCustomer(companyId, order.customerId),
        this.listFinancialEntries(companyId),
        this.repository.listServiceOrderMaterials(companyId),
        this.repository.listInventoryItems(companyId),
        this.repository.listTeamEmployees(companyId),
        this.repository.listTeamOrderAssignments(companyId, orderId),
        this.repository.listTeamOrderEvents(companyId, orderId),
        this.repository.getTeamAttendance(companyId, orderId),
      ]);
    if (!customer) {
      throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente da ordem não encontrado.");
    }
    const inventoryById = new Map(inventory.map((item) => [item.id, item]));
    const assignedIds = new Set(assignments);
    const completion = events
      .filter((event) => event.kind === "status" && event.newStatus === "completed")
      .reduce<string | null>((latest, event) =>
        !latest || event.createdAt > latest ? event.createdAt : latest, null);
    return {
      order: {
        ...order,
        customerName: customer.name,
        completedAt: order.status === "completed" ? completion : null,
      },
      customer,
      entries: entries.filter((entry) => entry.serviceOrderId === orderId ||
        (!entry.serviceOrderId && entry.serviceOrder === order.number && entry.customerId === order.customerId)),
      materials: materials.filter((material) => material.serviceOrderId === orderId).map((material) => ({
        ...material,
        itemName: inventoryById.get(material.itemId)?.name ?? null,
        unit: inventoryById.get(material.itemId)?.unit ?? null,
      })),
      responsible: employees
        .filter((employee) => assignedIds.has(employee.id))
        .map(({ name, jobTitle }) => ({ name, jobTitle })),
      events,
      attendance,
    };
  }

  async createServiceOrder(
    companyId: string,
    input: CreateServiceOrder,
    isAutomotive: boolean,
    actor: { id: string; login: string },
  ) {
    const customer = await this.repository.findCustomer(
      companyId,
      input.customerId,
    );
    if (!customer) {
      throw new AppError(404, "CUSTOMER_NOT_FOUND", "Cliente não encontrado.");
    }

    const order: Omit<ServiceOrder, "number"> = {
      id: randomUUID(),
      companyId,
      customerId: input.customerId,
      phone: isAutomotive ? input.phone || customer.phone : input.phone,
      serviceType: input.serviceType,
      equipment: isAutomotive
        ? input.equipment || customerVehicleDetails(customer)
        : input.equipment,
      address: input.address,
      date: input.date,
      scheduledTime: input.scheduledTime,
      priority: input.priority,
      warrantyDays: null,
      problem: input.problem,
      status: "open",
      createdAt: new Date().toISOString(),
    };
    const employeeIds = input.employeeIds ?? [];
    const assignment = employeeIds.length ? {
      employeeIds,
      event: createTeamAssignmentEvent(companyId, order.id, employeeIds, actor),
    } : undefined;
    const created = await this.repository.createServiceOrder(order, assignment);
    if (employeeIds.length && this.notifyAssignedOrder) {
      await this.notifyAssignedOrder(companyId, created, employeeIds);
    }
    return {
      ...created,
      customerName: customer.name,
    };
  }

  updateServiceOrderStatus(
    companyId: string,
    orderId: string,
    status: ServiceOrder["status"],
    actor: { id: string; login: string },
  ) {
    return this.repository.updateServiceOrderStatus(companyId, orderId, status, {
      id: randomUUID(),
      companyId,
      orderId,
      actorId: actor.id,
      actorType: "client",
      actorName: actor.login,
      kind: "status",
      previousStatus: null,
      newStatus: status,
      note: null,
      createdAt: new Date().toISOString(),
    });
  }

  async listAppointments(companyId: string) {
    const [appointments, customers] = await Promise.all([
      this.repository.listAppointments(companyId),
      this.repository.listCustomers(companyId),
    ]);
    const names = new Map(customers.map((customer) => [customer.id, customer.name]));
    return appointments.flatMap((appointment) =>
      expandAppointment(appointment).map((occurrence) => ({
        ...occurrence,
        customerName: names.get(appointment.customerId) ?? "Cliente não encontrado",
      })),
    );
  }

  async createAppointment(companyId: string, input: CreateAppointment) {
    const appointment = {
      id: randomUUID(),
      companyId,
      ...input,
      status: "scheduled" as const,
      createdAt: new Date().toISOString(),
    };
    await this.repository.createAppointment(appointment);
    const customer = await this.repository.findCustomer(
      companyId,
      appointment.customerId,
    );
    return {
      ...appointment,
      customerName: customer?.name ?? "Cliente não encontrado",
    };
  }

  async listInventoryItems(companyId: string) {
    return this.repository.listInventoryItems(companyId);
  }

  async listInventoryMovements(companyId: string) {
    const [movements, items] = await Promise.all([
      this.repository.listInventoryMovements(companyId),
      this.repository.listInventoryItems(companyId),
    ]);
    const names = new Map(items.map((item) => [item.id, item.name]));
    return movements.map((movement) => ({
      ...movement,
      item: names.get(movement.itemId) ?? "Item removido",
    }));
  }

  async createInventoryItem(companyId: string, input: CreateInventoryItem) {
    const item = {
      id: randomUUID(),
      companyId,
      ...input,
      createdAt: new Date().toISOString(),
    };
    const initialMovement =
      input.quantity > 0
        ? {
            id: randomUUID(),
            companyId,
            itemId: item.id,
            kind: "in" as const,
            quantity: input.quantity,
            reference: "Estoque inicial",
            createdAt: item.createdAt,
          }
        : undefined;
    await this.repository.createInventoryItem(item, initialMovement);
    return item;
  }

  createInventoryMovement(
    companyId: string,
    itemId: string,
    input: CreateInventoryMovement,
  ) {
    return this.repository.createInventoryMovement(companyId, itemId, {
      id: randomUUID(),
      companyId,
      itemId,
      ...input,
      createdAt: new Date().toISOString(),
    });
  }

  async getDashboard(
    companyId: string,
    month = new Date().toISOString().slice(0, 7),
  ) {
    const [
      customers,
      entries,
      orders,
      appointments,
      inventoryItems,
      materials,
    ] = await Promise.all([
      this.repository.listCustomers(companyId),
      this.listFinancialEntries(companyId),
      this.repository.listServiceOrders(companyId),
      this.listAppointments(companyId),
      this.repository.listInventoryItems(companyId),
      this.repository.listServiceOrderMaterials(companyId),
    ]);
    const monthlyIncome = sumAmounts(
      entries.filter(
        (entry) => entry.kind === "income" && entry.dueDate.startsWith(month),
      ),
    );
    const monthlyExpenses = sumAmounts(
      entries.filter(
        (entry) => entry.kind === "expense" && entry.dueDate.startsWith(month),
      ),
    );
    const monthlyMaterialCosts = roundCurrency(
      materials
        .filter((material) => material.date.startsWith(month))
        .reduce(
          (total, material) =>
            total + material.quantity * material.unitCost,
          0,
        ),
    );
    const today = new Date().toISOString().slice(0, 10);

    return {
      customerCount: customers.length,
      monthlyIncome,
      monthlyExpenses,
      monthlyMaterialCosts,
      netProfit: roundCurrency(
        monthlyIncome - monthlyExpenses - monthlyMaterialCosts,
      ),
      projectedBalance: monthlyIncome - monthlyExpenses,
      pendingReceivables: sumAmounts(
        entries.filter(
          (entry) => entry.kind === "income" && entry.status !== "paid",
        ),
      ),
      openServiceOrders: orders.filter(
        (order) => !["completed", "cancelled"].includes(order.status),
      ).length,
      appointmentsToday: appointments.filter(
        (appointment) =>
          appointment.date === today &&
          !["completed", "cancelled"].includes(appointment.status),
      ).length,
      lowStockCount: inventoryItems.filter(
        (item) => item.quantity <= item.minimum,
      ).length,
    };
  }
}

function createCustomerServiceHistory(
  entry: FinancialEntry,
  order?: ServiceOrder,
): CustomerServiceHistory {
  const serviceDate = entry.serviceDate ?? order?.date;
  if (!entry.customerId || !serviceDate) {
    throw new AppError(
      400,
      "SERVICE_DATE_REQUIRED",
      "Informe a data do serviço para registrar o histórico.",
    );
  }
  return {
    companyId: entry.companyId,
    financialEntryId: entry.id,
    serviceOrderId: order?.id ?? null,
    customerId: entry.customerId,
    serviceOrderNumber: order?.number ?? null,
    serviceDate,
    serviceType: order?.serviceType ?? null,
    description: entry.description,
    amount: entry.amount,
    paidAt: entry.paidAt ?? new Date().toISOString(),
  };
}

function sumAmounts(entries: Array<{ amount: number }>) {
  return entries.reduce((total, entry) => total + entry.amount, 0);
}

function customerVehicleDetails(customer: Customer) {
  return [
    customer.vehiclePlate,
    [customer.vehicleMake, customer.vehicleModel].filter(Boolean).join(" "),
    customer.vehicleYear,
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 120);
}

function roundCurrency(amount: number) {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

const recurrenceIntervalDays = {
  every_15_days: 15,
  every_30_days: 30,
} as const;

const recurrenceIntervalMonths = {
  every_3_months: 3,
  every_6_months: 6,
} as const;

const APPOINTMENT_VISIBILITY_MONTHS = 2;

function expandAppointment(appointment: Appointment): Appointment[] {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const todayKey = toDateKey(today);
  const horizon = addMonthsFromStart(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
    APPOINTMENT_VISIBILITY_MONTHS,
  );
  const horizonKey = toDateKey(horizon);

  if (appointment.recurrence === "none") {
    return appointment.date >= todayKey && appointment.date <= horizonKey
      ? [appointment]
      : [];
  }

  const start = new Date(`${appointment.date}T00:00:00.000Z`);
  const occurrences: Appointment[] = [];

  if (
    appointment.recurrence === "every_15_days" ||
    appointment.recurrence === "every_30_days"
  ) {
    const interval = recurrenceIntervalDays[appointment.recurrence];
    let occurrenceIndex = Math.max(
      0,
      Math.ceil((today.getTime() - start.getTime()) / (interval * 86_400_000)),
    );
    let occurrenceDate = addDays(start, occurrenceIndex * interval);

    while (occurrenceDate <= horizon) {
      occurrences.push({
        ...appointment,
        id: `${appointment.id}:${toDateKey(occurrenceDate)}`,
        date: toDateKey(occurrenceDate),
      });
      occurrenceIndex += 1;
      occurrenceDate = addDays(start, occurrenceIndex * interval);
    }
    return occurrences;
  }

  const interval = recurrenceIntervalMonths[appointment.recurrence];

  const startYear = start.getUTCFullYear();
  const startMonth = start.getUTCMonth();
  const startDay = start.getUTCDate();
  const monthDifference =
    (today.getUTCFullYear() - startYear) * 12 +
    today.getUTCMonth() -
    startMonth;
  let occurrenceIndex = Math.max(0, Math.floor(monthDifference / interval));
  let occurrenceDate = addMonthsFromStart(
    startYear,
    startMonth,
    startDay,
    interval * occurrenceIndex,
  );
  while (occurrenceDate < today) {
    occurrenceIndex += 1;
    occurrenceDate = addMonthsFromStart(
      startYear,
      startMonth,
      startDay,
      interval * occurrenceIndex,
    );
  }

  while (occurrenceDate <= horizon) {
    occurrences.push({
      ...appointment,
      id: `${appointment.id}:${toDateKey(occurrenceDate)}`,
      date: toDateKey(occurrenceDate),
    });
    occurrenceIndex += 1;
    occurrenceDate = addMonthsFromStart(
      startYear,
      startMonth,
      startDay,
      interval * occurrenceIndex,
    );
  }
  return occurrences;
}

function addDays(start: Date, days: number) {
  const result = new Date(start);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function addMonthsFromStart(year: number, month: number, day: number, offset: number) {
  const targetMonth = month + offset;
  const targetYear = year + Math.floor(targetMonth / 12);
  const normalizedMonth = targetMonth % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, normalizedMonth, Math.min(day, lastDay)));
}

function toDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}
