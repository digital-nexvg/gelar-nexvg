import { NavLink, Outlet } from "react-router-dom";
import { Brand } from "../components/Brand";
import { ModuleIcon, type ModuleIconName } from "../components/ModuleIcon";
import { COMPANY_ROUTES } from "../types/navigation";
import "../styles/company.css";

const navigationItems: Array<{
  to: string;
  label: string;
  icon: ModuleIconName;
}> = [
  { to: COMPANY_ROUTES.dashboard, label: "Visão geral", icon: "dashboard" },
  { to: COMPANY_ROUTES.finance, label: "Financeiro", icon: "finance" },
  { to: COMPANY_ROUTES.serviceOrders, label: "Ordens de serviço", icon: "orders" },
  { to: COMPANY_ROUTES.schedule, label: "Agendamentos", icon: "schedule" },
  { to: COMPANY_ROUTES.inventory, label: "Estoque", icon: "inventory" },
];

export function CompanyLayout() {
  return (
    <div className="workspace-layout workspace-layout--company company-layout">
      <header className="workspace-header company-header">
        <div className="page-container company-header__inner">
          <Brand subtitle="Gestão para climatização e refrigeração" />
          <div className="company-header__identity">
            <div className="company-header__company">
              <span className="company-header__caption">Unidade ativa</span>
              <strong>ClimaSul Refrigeração</strong>
            </div>
            <span className="company-header__avatar" aria-label="ClimaSul">
              CS
            </span>
          </div>
        </div>
      </header>
      <div className="company-shell page-container">
        <aside className="company-sidebar">
          <span className="company-sidebar__label">GESTÃO</span>
          <nav className="company-nav" aria-label="Navegação da empresa">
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
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="company-sidebar__note">
            <span className="company-sidebar__status-dot" />
            <span>Ambiente de demonstração</span>
          </div>
        </aside>
        <main className="company-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
