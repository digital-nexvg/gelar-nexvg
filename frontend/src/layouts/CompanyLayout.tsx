import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
import { ModuleIcon, type ModuleIconName } from "../components/ModuleIcon";
import {
  COMPANY_ROUTES,
  getRegistrationOptions,
} from "../types/navigation";
import { apiRequest, type CompanySessionUser } from "../services/api";
import "../styles/company.css";
import "../styles/registrations.css";

const navigationItems: Array<{
  to: string;
  label: string;
  icon: ModuleIconName;
}> = [
  { to: COMPANY_ROUTES.dashboard, label: "Visão geral", icon: "dashboard" },
  { to: COMPANY_ROUTES.customers, label: "Clientes", icon: "clients" },
  { to: COMPANY_ROUTES.finance, label: "Financeiro", icon: "finance" },
  { to: COMPANY_ROUTES.serviceOrders, label: "Ordens de serviço", icon: "orders" },
  { to: COMPANY_ROUTES.schedule, label: "Agendamentos", icon: "schedule" },
  { to: COMPANY_ROUTES.inventory, label: "Estoque", icon: "inventory" },
];

export function CompanyLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const sessionUser = useOutletContext<CompanySessionUser>();
  const registrationsOpen = location.pathname.startsWith(
    COMPANY_ROUTES.registrations,
  );
  const isAutomotive = sessionUser.company.segment === "automotive";
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const registrationOptions = getRegistrationOptions(
    sessionUser.company.segment,
  );
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    setLogoutError("");
    try {
      await apiRequest("/client/auth/logout", { method: "POST" });
      navigate("/login", { replace: true });
    } catch {
      setLogoutError("Não foi possível encerrar a sessão. Tente novamente.");
    }
  }

  const companyInitials = sessionUser.company.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();

  return (
    <div className="workspace-layout workspace-layout--company company-layout">
      <header className="workspace-header company-header">
        <div className="page-container company-header__inner">
          <Brand
            subtitle={
              isAutomotive
                ? "Gestão para lojas automotivas"
                : isAesthetics
                  ? "Gestão para clínicas de estética"
                : "Gestão para climatização e refrigeração"
            }
          />
          <div className="company-header__identity">
            <div className="company-header__company">
              <span className="company-header__caption">Unidade ativa</span>
              {sessionUser.company.segment === "climatization" &&
              sessionUser.company.logoDataUrl ? (
                <img
                  alt={sessionUser.company.name}
                  className="company-header__logo"
                  src={sessionUser.company.logoDataUrl}
                />
              ) : (
                <strong>{sessionUser.company.name}</strong>
              )}
            </div>
            {sessionUser.company.segment === "climatization" &&
            sessionUser.company.logoDataUrl ? null : (
              <span
                className="company-header__avatar"
                aria-label={sessionUser.company.name}
              >
                {companyInitials}
              </span>
            )}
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
      <div className="company-shell page-container">
        <aside className="company-sidebar">
          <span className="company-sidebar__label">GESTÃO</span>
          <nav className="company-nav" aria-label="Navegação da empresa">
            <div className="company-nav__registration">
              <div className="company-nav__registration-top">
                <NavLink
                  className={({ isActive }) =>
                    `company-nav__link${isActive ? " is-active" : ""}`
                  }
                  end
                  to={COMPANY_ROUTES.registrations}
                >
                  <ModuleIcon name="registration" />
                  <span>Cadastros</span>
                </NavLink>
              </div>
              {registrationsOpen ? (
                <div className="company-nav__submenu">
                  {registrationOptions.map((option) => (
                    <NavLink
                      className={({ isActive }) =>
                        `company-nav__sublink${isActive ? " is-active" : ""}`
                      }
                      key={option.to}
                      to={option.to}
                    >
                      {option.label}
                    </NavLink>
                  ))}
                </div>
              ) : null}
            </div>
            {navigationItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === COMPANY_ROUTES.dashboard}
                className={({ isActive }) =>
                  `company-nav__link${isActive ? " is-active" : ""}`
                }
              >
                <ModuleIcon name={item.icon} />
                <span>
                  {isAutomotive && item.to === COMPANY_ROUTES.customers
                    ? "Clientes e veículos"
                    : isAesthetics && item.to === COMPANY_ROUTES.serviceOrders
                      ? "Procedimentos"
                    : isAesthetics && item.to === COMPANY_ROUTES.schedule
                      ? "Agenda"
                    : isAesthetics && item.to === COMPANY_ROUTES.inventory
                      ? "Produtos e insumos"
                    : isAutomotive && item.to === COMPANY_ROUTES.schedule
                    ? "Agenda"
                    : isAutomotive && item.to === COMPANY_ROUTES.inventory
                      ? "Peças e estoque"
                      : item.label}
                </span>
              </NavLink>
            ))}
            {sessionUser.company.segment === "climatization" ? (
              <NavLink
                className={({ isActive }) =>
                  `company-nav__link${isActive ? " is-active" : ""}`
                }
                to={COMPANY_ROUTES.team}
              >
                <ModuleIcon name="clients" />
                <span>Equipe</span>
              </NavLink>
            ) : null}
          </nav>
          <div className="company-sidebar__note">
            <span className="company-sidebar__status-dot" />
            <span>Sessão autenticada</span>
          </div>
        </aside>
        <main className="company-main">
          <Outlet context={sessionUser} />
        </main>
      </div>
    </div>
  );
}
