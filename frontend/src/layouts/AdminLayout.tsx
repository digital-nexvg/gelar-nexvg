import { Outlet, useNavigate, useOutletContext } from "react-router-dom";
import { useState } from "react";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
import { apiRequest, type AdminSessionUser } from "../services/api";
import "../styles/admin.css";

export function AdminLayout() {
  const navigate = useNavigate();
  const sessionUser = useOutletContext<AdminSessionUser>();
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    setLogoutError("");
    try {
      await apiRequest("/admin/auth/logout", { method: "POST" });
      navigate("/admin/login", { replace: true });
    } catch {
      setLogoutError("Não foi possível encerrar a sessão. Tente novamente.");
    }
  }

  return (
    <div className="workspace-layout workspace-layout--admin">
      <header className="workspace-header">
        <div className="page-container workspace-header__inner">
          <Brand subtitle="NEXVG Digital Solutions" />
          <div className="admin-header__actions">
            <span className="area-label">
              {sessionUser.email} · Administração
            </span>
            <Button onClick={handleLogout} type="button" variant="secondary">
              Sair
            </Button>
          </div>
        </div>
      </header>
      {logoutError ? (
        <p className="session-action-error" role="alert">
          {logoutError}
        </p>
      ) : null}
      <main className="workspace-main page-container">
        <Outlet />
      </main>
    </div>
  );
}
