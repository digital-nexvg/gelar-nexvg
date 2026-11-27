import { Outlet } from "react-router-dom";
import { Brand } from "../components/Brand";

export function AccessLayout() {
  return (
    <div className="access-layout">
      <header className="site-header page-container">
        <Brand />
      </header>
      <main className="access-layout__main page-container">
        <Outlet />
      </main>
      <footer className="site-footer page-container">
        <span>Gelar NexVG</span>
        <span>Uma solução NEXVG Digital Solutions</span>
      </footer>
    </div>
  );
}
