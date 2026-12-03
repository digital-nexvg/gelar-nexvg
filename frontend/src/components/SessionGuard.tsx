import { useEffect, useState } from "react";
import {
  Navigate,
  Outlet,
  useLocation,
} from "react-router-dom";
import { apiRequest, type SessionUser } from "../services/api";

type Audience = "admin" | "client";

export function SessionGuard({
  audience,
  allowPasswordChange = false,
}: {
  audience: Audience;
  allowPasswordChange?: boolean;
}) {
  const location = useLocation();
  const checkKey = `${audience}:${location.pathname}`;
  const [sessionCheck, setSessionCheck] = useState<{
    key: string;
    user: SessionUser | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const endpoint =
      audience === "admin" ? "/admin/auth/me" : "/client/auth/me";

    apiRequest<{ user: SessionUser }>(endpoint)
      .then(({ user: sessionUser }) => {
        if (active) {
          setSessionCheck({ key: checkKey, user: sessionUser });
        }
      })
      .catch(() => {
        if (active) {
          setSessionCheck({ key: checkKey, user: null });
        }
      });

    return () => {
      active = false;
    };
  }, [audience, checkKey]);

  const loading =
    !sessionCheck || !sessionCheck.key.startsWith(`${audience}:`);
  const user = loading ? null : sessionCheck?.user ?? null;

  if (loading) {
    return (
      <div
        aria-label="Carregando acesso"
        className="session-loading"
        role="status"
      >
        <span aria-hidden="true" className="session-loading__spinner" />
      </div>
    );
  }

  if (
    !user ||
    (audience === "admin" && user.role !== "platform_admin") ||
    (audience === "client" && user.role !== "company_user")
  ) {
    return (
      <Navigate
        replace
        state={{ from: location.pathname }}
        to={audience === "admin" ? "/admin/login" : "/login"}
      />
    );
  }

  if (user.role === "company_user") {
    if (user.mustChangePassword && !allowPasswordChange) {
      return <Navigate replace to="/change-password" />;
    }
    if (!user.mustChangePassword && allowPasswordChange) {
      return <Navigate replace to="/app" />;
    }
  }

  return <Outlet context={user} />;
}
