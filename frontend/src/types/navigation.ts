export const APP_ROUTES = {
  access: "/login",
  platformAdmin: "/admin",
  company: "/app",
} as const;

export const COMPANY_ROUTES = {
  dashboard: APP_ROUTES.company,
  finance: `${APP_ROUTES.company}/finance`,
  serviceOrders: `${APP_ROUTES.company}/service-orders`,
  schedule: `${APP_ROUTES.company}/schedule`,
  inventory: `${APP_ROUTES.company}/inventory`,
} as const;

export type AppArea = keyof typeof APP_ROUTES;
