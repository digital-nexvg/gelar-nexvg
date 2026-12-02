export const APP_ROUTES = {
  access: "/login",
  platformAdmin: "/admin",
  adminLogin: "/admin/login",
  company: "/app",
} as const;

export const COMPANY_ROUTES = {
  dashboard: APP_ROUTES.company,
  registrations: `${APP_ROUTES.company}/cadastros`,
  finance: `${APP_ROUTES.company}/finance`,
  serviceOrders: `${APP_ROUTES.company}/service-orders`,
  schedule: `${APP_ROUTES.company}/schedule`,
  inventory: `${APP_ROUTES.company}/inventory`,
  customerRegistration: `${APP_ROUTES.company}/cadastros/clientes`,
  financeRegistration: `${APP_ROUTES.company}/cadastros/financeiro`,
  serviceOrderRegistration: `${APP_ROUTES.company}/cadastros/ordem-de-servico`,
  scheduleRegistration: `${APP_ROUTES.company}/cadastros/agendamento`,
  inventoryRegistration: `${APP_ROUTES.company}/cadastros/estoque`,
} as const;

export const REGISTRATION_OPTIONS = [
  {
    route: "clientes",
    to: COMPANY_ROUTES.customerRegistration,
    formType: "customer",
    label: "Clientes",
    icon: "clients",
    description: "Cadastre clientes e seus dados de contato.",
  },
  {
    route: "financeiro",
    to: COMPANY_ROUTES.financeRegistration,
    formType: "finance",
    label: "Financeiro",
    icon: "finance",
    description: "Registre receitas e despesas da empresa.",
  },
  {
    route: "ordem-de-servico",
    to: COMPANY_ROUTES.serviceOrderRegistration,
    formType: "serviceOrder",
    label: "Ordem de serviço",
    icon: "orders",
    description: "Abra uma nova ordem para atendimento técnico.",
  },
  {
    route: "agendamento",
    to: COMPANY_ROUTES.scheduleRegistration,
    formType: "appointment",
    label: "Agendamento",
    icon: "schedule",
    description: "Programe uma visita da equipe técnica.",
  },
  {
    route: "estoque",
    to: COMPANY_ROUTES.inventoryRegistration,
    formType: "inventory",
    label: "Estoque",
    icon: "inventory",
    description: "Adicione materiais e defina níveis de reposição.",
  },
] as const;

export type RegistrationFormType =
  (typeof REGISTRATION_OPTIONS)[number]["formType"];

export type AppArea = keyof typeof APP_ROUTES;
