import { Outlet } from "react-router-dom";
import { Brand } from "../components/Brand";

export function AdminLayout() {
  return (
    <div className="workspace-layout workspace-layout--admin">
      <header className="workspace-header">
        <div className="page-container workspace-header__inner">
          <Brand subtitle="NEXVG Digital Solutions" />
          <span className="area-label">Administração da plataforma</span>
        </div>
      </header>
      <main className="workspace-main page-container">
        <Outlet />
      </main>
    </div>
  );
}
