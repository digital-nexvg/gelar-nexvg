import { z } from "zod";

const uuidSchema = z.string().uuid();
export const teamEmployeeIdsSchema = z.array(uuidSchema).max(50)
  .refine((ids) => new Set(ids).size === ids.length);
const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().startsWith(value);
  });
const serviceTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const serviceOrderTypeSchema = z.enum([
  "installation",
  "preventive",
  "corrective",
  "cleaning",
  "repair",
  "window_film",
  "windshield_replacement",
  "multimedia_installation",
  "alarm_lock_installation",
  "hitch_cover_installation",
  "power_window_installation",
  "other_automotive",
  "skin_cleansing",
  "facial_treatment",
  "body_treatment",
  "massage",
  "hair_removal",
  "other_aesthetic",
]);
const serviceOrderPrioritySchema = z.enum(["normal", "high", "urgent"]);

export const customerSchema = z.object({
  id: uuidSchema,
  companyId: uuidSchema,
  name: z.string().min(1).max(120),
  email: z.string().email().max(254).or(z.literal("")),
  phone: z.string().max(30),
  document: z.string().max(30),
  address: z.string().max(160),
  number: z.string().max(30),
  neighborhood: z.string().max(100),
  city: z.string().max(100),
  vehiclePlate: z.string().max(10).default(""),
  vehicleMake: z.string().max(80).default(""),
  vehicleModel: z.string().max(100).default(""),
  vehicleYear: z.string().max(10).default(""),
  vehicleColor: z.string().max(50).default(""),
  notes: z.string().max(1000),
  createdAt: z.string().datetime(),
}).strict();

export const createCustomerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string()
    .trim()
    .max(254)
    .refine(
      (value) => value === "" || z.string().email().safeParse(value).success,
      "E-mail inválido.",
    )
    .optional()
    .default("")
    .transform((value) => value.toLowerCase()),
  phone: z.string().trim().max(30).optional().default(""),
  document: z.string().trim().max(30).optional().default(""),
  address: z.string().trim().max(160).optional().default(""),
  number: z.string().trim().max(30).optional().default(""),
  neighborhood: z.string().trim().max(100).optional().default(""),
  city: z.string().trim().max(100).optional().default(""),
  vehiclePlate: z.string().trim().max(10).optional().default(""),
  vehicleMake: z.string().trim().max(80).optional().default(""),
  vehicleModel: z.string().trim().max(100).optional().default(""),
  vehicleYear: z.string().trim().max(10).optional().default(""),
  vehicleColor: z.string().trim().max(50).optional().default(""),
  notes: z.string().trim().max(1000).optional().default(""),
}).strict();

export const financialEntrySchema = z.object({
  id: uuidSchema,
  companyId: uuidSchema,
  customerId: uuidSchema.nullable(),
  serviceOrderId: uuidSchema.nullable().default(null),
  counterparty: z.string().min(1).max(120),
  description: z.string().min(2).max(160),
  kind: z.enum(["income", "expense"]),
  category: z.enum(["service", "parts", "transport", "utilities", "other"]),
  status: z.enum(["pending", "paid"]),
  paidAt: z.string().datetime().nullable().default(null),
  amount: z.number().positive().max(1_000_000_000),
  dueDate: dateSchema,
  serviceDate: dateSchema.nullable().default(null),
  paymentMethod: z.enum(["pix", "cash", "card", "transfer", "boleto"]).nullable(),
  serviceOrder: z.string().max(40).nullable(),
  createdAt: z.string().datetime(),
}).strict();

export const createFinancialEntrySchema = z.object({
  customerId: uuidSchema.nullable().optional(),
  counterparty: z.string().trim().max(120).optional().default(""),
  description: z.string().trim().min(2).max(160),
  kind: z.enum(["income", "expense"]),
  category: z.enum(["service", "parts", "transport", "utilities", "other"]),
  amount: z.number().positive().max(1_000_000_000),
  dueDate: dateSchema,
  serviceDate: dateSchema.nullable().optional().default(null),
  paymentMethod: z.enum(["pix", "cash", "card", "transfer", "boleto"]).nullable().optional(),
  serviceOrder: z.string().trim().max(40).optional().default(""),
  serviceOrderId: uuidSchema.nullable().optional().default(null),
  materials: z.array(z.object({
    itemId: uuidSchema,
    quantity: z.number().positive().max(1_000_000_000).multipleOf(0.001),
  }).strict()).max(50).optional().default([]),
}).strict().refine(
  (value) => value.kind === "income"
    ? typeof value.customerId === "string"
    : value.counterparty.length > 0,
  {
    path: ["customerId"],
    message: "Selecione um cliente para uma receita ou informe o fornecedor para uma despesa.",
  },
).refine(
  (value) => value.materials.length === 0 ||
    (value.kind === "income" && typeof value.serviceOrderId === "string"),
  {
    path: ["materials"],
    message: "Vincule uma ordem de serviço para registrar materiais utilizados.",
  },
);

export const createAutomotiveFinancialEntrySchema =
  createFinancialEntrySchema.refine(
    (value) =>
      value.kind !== "income" ||
      value.category !== "service" ||
      typeof value.serviceDate === "string",
    {
      path: ["serviceDate"],
      message: "Informe a data do serviço para registrar o histórico.",
    },
  );

export const updateFinancialEntrySchema = z.object({
  customerId: uuidSchema.nullable().optional(),
  counterparty: z.string().trim().max(120).optional().default(""),
  description: z.string().trim().min(2).max(160),
  category: z.enum(["service", "parts", "transport", "utilities", "other"]),
  amount: z.number().positive().max(1_000_000_000),
  dueDate: dateSchema,
  serviceDate: dateSchema.nullable(),
  paymentMethod: z.enum(["pix", "cash", "card", "transfer", "boleto"]).nullable(),
}).strict();

export const updateFinancialEntryServiceDateSchema = z.object({
  serviceDate: dateSchema,
}).strict();

export const updateFinancialStatusSchema = z.object({
  status: z.enum(["pending", "paid"]),
}).strict();

export const serviceOrderSchema = z.object({
  id: uuidSchema,
  companyId: uuidSchema,
  number: z.string().min(1).max(40),
  customerId: uuidSchema,
  phone: z.string().max(30),
  serviceType: z.string().min(2).max(120),
  equipment: z.string().max(120),
  address: z.string().max(200),
  date: dateSchema,
  scheduledTime: serviceTimeSchema.nullable().default(null),
  priority: serviceOrderPrioritySchema,
  warrantyDays: z.union([
    z.number().int().min(1).max(3650),
    z.null(),
  ]).default(null),
  problem: z.string().max(2000),
  status: z.enum(["open", "scheduled", "in_progress", "waiting_parts", "completed", "cancelled"]),
  createdAt: z.string().datetime(),
}).strict();

export const updateServiceOrderStatusSchema = z.object({
  status: z.enum([
    "open",
    "scheduled",
    "in_progress",
    "waiting_parts",
    "cancelled",
  ]),
}).strict();

export const createServiceOrderSchema = z.object({
  customerId: uuidSchema,
  employeeIds: teamEmployeeIdsSchema.optional(),
  phone: z.string().trim().min(7).max(30),
  serviceType: z.string().trim().min(2).max(120),
  equipment: z.string().trim().max(120).optional().default(""),
  address: z.string().trim().min(1).max(200),
  date: dateSchema,
  scheduledTime: serviceTimeSchema.nullable().optional().default(null),
  priority: serviceOrderPrioritySchema,
  problem: z.string().trim().max(2000).optional().default(""),
}).strict();

export const createAutomotiveServiceOrderSchema = z.object({
  customerId: uuidSchema,
  phone: z.string().trim().max(30).optional().default(""),
  serviceType: serviceOrderTypeSchema,
  equipment: z.string().trim().max(120).optional().default(""),
  address: z.string().trim().max(200).optional().default(""),
  date: dateSchema.optional(),
  scheduledTime: serviceTimeSchema.nullable().optional().default(null),
  priority: serviceOrderPrioritySchema,
  problem: z.string().trim().max(2000).optional().default(""),
}).strict().refine((value) => !value.scheduledTime || Boolean(value.date), {
  path: ["date"],
  message: "Informe a data prevista para usar um horário.",
}).transform((value) => ({
  ...value,
  date: value.date ?? new Date().toISOString().slice(0, 10),
}));

export const createAestheticServiceOrderSchema = z.object({
  customerId: uuidSchema,
  phone: z.string().trim().max(30).optional().default(""),
  serviceType: serviceOrderTypeSchema,
  equipment: z.string().trim().max(120).optional().default(""),
  address: z.string().trim().max(200).optional().default(""),
  date: dateSchema.optional(),
  scheduledTime: serviceTimeSchema.nullable().optional().default(null),
  priority: serviceOrderPrioritySchema.optional().default("normal"),
  problem: z.string().trim().max(2000).optional().default(""),
}).strict().refine((value) => !value.scheduledTime || Boolean(value.date), {
  path: ["date"],
  message: "Informe a data prevista para usar um horário.",
}).transform((value) => ({
  ...value,
  date: value.date ?? new Date().toISOString().slice(0, 10),
}));

export const appointmentSchema = z.object({
  id: uuidSchema,
  companyId: uuidSchema,
  customerId: uuidSchema,
  service: z.string().min(2).max(120),
  date: dateSchema,
  time: z.string().regex(/^\d{2}:\d{2}$/),
  recurrence: z.enum([
    "none",
    "every_15_days",
    "every_30_days",
    "every_3_months",
    "every_6_months",
  ]).default("none"),
  technician: z.string().min(2).max(120),
  address: z.string().min(1).max(200),
  notes: z.string().max(1000),
  status: z.enum(["scheduled", "confirmed", "in_route", "completed", "cancelled"]),
  createdAt: z.string().datetime(),
}).strict();

export const createAppointmentSchema = z.object({
  customerId: uuidSchema,
  service: z.string().trim().min(2).max(120),
  date: dateSchema,
  time: z.string().regex(/^\d{2}:\d{2}$/),
  recurrence: z.enum([
    "none",
    "every_15_days",
    "every_30_days",
    "every_3_months",
    "every_6_months",
  ]).optional().default("none"),
  technician: z.string().trim().min(2).max(120),
  address: z.string().trim().min(1).max(200),
  notes: z.string().trim().max(1000).optional().default(""),
}).strict();

export const inventoryItemSchema = z.object({
  id: uuidSchema,
  companyId: uuidSchema,
  name: z.string().min(2).max(120),
  category: z.enum([
    "refrigerant",
    "electrical",
    "piping",
    "insulation",
    "automotive",
    "other",
  ]),
  unit: z.enum(["unit", "meter", "kilogram", "liter"]),
  quantity: z.number().min(0).max(1_000_000_000),
  minimum: z.number().min(0).max(1_000_000_000),
  unitCost: z.number().min(0).max(1_000_000_000).multipleOf(0.01).default(0),
  supplier: z.string().max(120),
  createdAt: z.string().datetime(),
}).strict();

export const createInventoryItemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum([
    "refrigerant",
    "electrical",
    "piping",
    "insulation",
    "automotive",
    "other",
  ]),
  unit: z.enum(["unit", "meter", "kilogram", "liter"]),
  quantity: z.number().min(0).max(1_000_000_000),
  minimum: z.number().min(0).max(1_000_000_000),
  unitCost: z.number().min(0).max(1_000_000_000).multipleOf(0.01).optional().default(0),
  supplier: z.string().trim().max(120).optional().default(""),
}).strict();

export const inventoryMovementSchema = z.object({
  id: uuidSchema,
  companyId: uuidSchema,
  itemId: uuidSchema,
  kind: z.enum(["in", "out"]),
  quantity: z.number().positive().max(1_000_000_000),
  reference: z.string().min(1).max(160),
  createdAt: z.string().datetime(),
}).strict();

export const serviceOrderMaterialSchema = z.object({
  id: uuidSchema,
  companyId: uuidSchema,
  serviceOrderId: uuidSchema,
  financialEntryId: uuidSchema,
  itemId: uuidSchema,
  quantity: z.number().positive().max(1_000_000_000).multipleOf(0.001),
  unitCost: z.number().min(0).max(1_000_000_000).multipleOf(0.01),
  date: dateSchema,
  createdAt: z.string().datetime(),
}).strict();

export const customerServiceHistorySchema = z.object({
  companyId: uuidSchema,
  financialEntryId: uuidSchema,
  serviceOrderId: uuidSchema.nullable(),
  customerId: uuidSchema,
  serviceOrderNumber: z.string().min(1).max(40).nullable(),
  serviceDate: dateSchema,
  serviceType: z.string().max(120).nullable(),
  description: z.string().min(2).max(160),
  amount: z.number().positive().max(1_000_000_000),
  paidAt: z.string().datetime(),
}).strict();

export const createInventoryMovementSchema = z.object({
  kind: z.enum(["in", "out"]),
  quantity: z.number().positive().max(1_000_000_000),
  reference: z.string().trim().min(1).max(160),
}).strict();

export type Customer = z.infer<typeof customerSchema>;
export type CreateCustomer = z.infer<typeof createCustomerSchema>;
export type FinancialEntry = z.infer<typeof financialEntrySchema>;
export type CustomerServiceHistory = z.infer<typeof customerServiceHistorySchema>;
export type CreateFinancialEntry = z.infer<typeof createFinancialEntrySchema>;
export type UpdateFinancialEntry = z.infer<typeof updateFinancialEntrySchema>;
export type ServiceOrder = z.infer<typeof serviceOrderSchema>;
export type CreateServiceOrder = z.infer<typeof createServiceOrderSchema>;
export type Appointment = z.infer<typeof appointmentSchema>;
export type CreateAppointment = z.infer<typeof createAppointmentSchema>;
export type InventoryItem = z.infer<typeof inventoryItemSchema>;
export type CreateInventoryItem = z.infer<typeof createInventoryItemSchema>;
export type InventoryMovement = z.infer<typeof inventoryMovementSchema>;
export type CreateInventoryMovement = z.infer<typeof createInventoryMovementSchema>;
export type ServiceOrderMaterial = z.infer<typeof serviceOrderMaterialSchema>;
export type CreateServiceOrderMaterial = Omit<ServiceOrderMaterial, "unitCost">;
