import type { CompanySegment } from "../types/companySegment";

export type AdminSessionUser = {
  id: string;
  login: string;
  email: string;
  role: "platform_admin";
};

export type CompanySessionUser = {
  id: string;
  companyId: string;
  login: string;
  email: string;
  role: "company_user";
  status: "active" | "blocked";
  mustChangePassword: boolean;
  company: {
    id: string;
    name: string;
    email: string;
    segment: CompanySegment;
    logoDataUrl: string | null;
    status: "active" | "blocked";
  };
};

export type SessionUser = AdminSessionUser | CompanySessionUser;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function jsonBody(value: unknown): Pick<RequestInit, "headers" | "body"> {
  return {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  };
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let response = await send(path, init);

  if (response.status === 401 && !isAuthEndpoint(path)) {
    const audience = path.startsWith("/admin/") ? "admin" : "client";
    const refresh = await fetch(
      `/api/v1/${audience}/auth/refresh`,
      { method: "POST", credentials: "include" },
    );
    if (refresh.ok) {
      response = await send(path, init);
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      "A resposta do servidor está inválida.",
    );
  }

  if (!response.ok) {
    const error =
      typeof payload === "object" && payload !== null && "error" in payload
        ? payload.error
        : null;
    if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
    ) {
      throw new ApiError(
        response.status,
        "code" in error && typeof error.code === "string"
          ? error.code
          : "REQUEST_FAILED",
        error.message,
      );
    }
    throw new ApiError(
      response.status,
      "REQUEST_FAILED",
      "Não foi possível concluir a solicitação.",
    );
  }

  return payload as T;
}

async function send(path: string, init: RequestInit) {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`/api/v1${path}`, {
    ...init,
    headers,
    credentials: "include",
  });
}

function isAuthEndpoint(path: string) {
  return path.startsWith("/team/") || /\/auth\/(login|refresh|logout)$/.test(path);
}
