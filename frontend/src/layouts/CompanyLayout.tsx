import { Outlet } from "react-router-dom";
import { Brand } from "../components/Brand";

export function CompanyLayout() {
  return (
    <div className="workspace-layout workspace-layout--company">
      <header className="workspace-header">
        <div className="page-container workspace-header__inner">
          <Brand subtitle="Gestão para climatização e refrigeração" />
          <span className="area-label">Área da empresa</span>
        </div>
      </header>
      <main className="workspace-main page-container">
        <Outlet />
      </main>
    </div>
  );
}
