export const APP_ROUTES = {
  access: "/login",
  platformAdmin: "/admin",
  company: "/app",
} as const;

export type AppArea = keyof typeof APP_ROUTES;
