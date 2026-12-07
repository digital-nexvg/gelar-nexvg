import type { CompanySegment } from "./companySegment";

export const APP_ROUTES = {
  access: "/login",
  platformAdmin: "/admin",
  adminLogin: "/admin/login",
  company: "/app",
} as const;

export const COMPANY_ROUTES = {
  dashboard: APP_ROUTES.company,
  customers: `${APP_ROUTES.company}/customers`,
  registrations: `${APP_ROUTES.company}/cadastros`,
  finance: `${APP_ROUTES.company}/finance`,
  serviceOrders: `${APP_ROUTES.company}/service-orders`,
  schedule: `${APP_ROUTES.company}/schedule`,
  inventory: `${APP_ROUTES.company}/inventory`,
  team: `${APP_ROUTES.company}/team`,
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

export function getRegistrationOptions(segment: CompanySegment) {
  if (segment === "aesthetics") {
    return REGISTRATION_OPTIONS.map((option) => {
      if (option.formType === "customer") {
        return {
          ...option,
          label: "Clientes",
          description: "Cadastre clientes e mantenha seus contatos organizados.",
        };
      }
      if (option.formType === "serviceOrder") {
        return {
          ...option,
          label: "Procedimentos",
          description: "Registre procedimentos e acompanhe cada atendimento.",
        };
      }
      if (option.formType === "appointment") {
        return {
          ...option,
          label: "Agendamento",
          description: "Organize os horários da clínica e da equipe.",
        };
      }
      if (option.formType === "inventory") {
        return {
          ...option,
          label: "Produtos e insumos",
          description: "Controle produtos, materiais e níveis de reposição.",
        };
      }
      return option;
    });
  }

  if (segment !== "automotive") {
    return REGISTRATION_OPTIONS;
  }

  return REGISTRATION_OPTIONS.map((option) => {
    if (option.formType === "customer") {
      return {
        ...option,
        label: "Clientes e veículos",
        description: "Cadastre proprietários e os dados dos veículos atendidos.",
      };
    }
    if (option.formType === "serviceOrder") {
      return {
        ...option,
        description:
          "Registre instalações, insulfilm, vidros e acessórios automotivos.",
      };
    }
    if (option.formType === "appointment") {
      return {
        ...option,
        description:
          "Agende instalações, trocas e outros serviços para os veículos.",
      };
    }
    if (option.formType === "inventory") {
      return {
        ...option,
        label: "Peças e estoque",
        description: "Controle peças, acessórios e materiais de instalação.",
      };
    }
    return option;
  });
}

export type RegistrationFormType =
  (typeof REGISTRATION_OPTIONS)[number]["formType"];

export type AppArea = keyof typeof APP_ROUTES;
