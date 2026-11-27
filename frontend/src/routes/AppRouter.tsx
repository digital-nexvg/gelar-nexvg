import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AdminLayout } from "../layouts/AdminLayout";
import { CompanyLayout } from "../layouts/CompanyLayout";
import { AccessLayout } from "../layouts/AccessLayout";
import { AdminHomePage } from "../pages/AdminHomePage";
import { CompanyHomePage } from "../pages/CompanyHomePage";
import { LoginPage } from "../pages/LoginPage";
import { APP_ROUTES } from "../types/navigation";

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={APP_ROUTES.access} element={<AccessLayout />}>
          <Route index element={<LoginPage />} />
        </Route>
        <Route path={`${APP_ROUTES.platformAdmin}/*`} element={<AdminLayout />}>
          <Route index element={<AdminHomePage />} />
          <Route path="*" element={<Navigate to={APP_ROUTES.platformAdmin} replace />} />
        </Route>
        <Route path={`${APP_ROUTES.company}/*`} element={<CompanyLayout />}>
          <Route index element={<CompanyHomePage />} />
          <Route path="*" element={<Navigate to={APP_ROUTES.company} replace />} />
        </Route>
        <Route path="*" element={<Navigate to={APP_ROUTES.access} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
