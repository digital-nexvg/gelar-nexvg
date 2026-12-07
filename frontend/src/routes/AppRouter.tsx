import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AdminLayout } from "../layouts/AdminLayout";
import { CompanyLayout } from "../layouts/CompanyLayout";
import { AccessLayout } from "../layouts/AccessLayout";
import { AdminHomePage } from "../pages/AdminHomePage";
import { CompanyHomePage } from "../pages/CompanyHomePage";
import { FinancialPage } from "../pages/company/FinancialPage";
import { InventoryPage } from "../pages/company/InventoryPage";
import { SchedulePage } from "../pages/company/SchedulePage";
import { ServiceOrdersPage } from "../pages/company/ServiceOrdersPage";
import { CustomersPage } from "../pages/company/CustomersPage";
import { AdminLoginPage } from "../pages/AdminLoginPage";
import { LoginPage } from "../pages/LoginPage";
import { RegistrationCatalogPage } from "../pages/company/RegistrationCatalogPage";
import { RegistrationFormPage } from "../pages/company/RegistrationFormPage";
import { ChangePasswordPage } from "../pages/ChangePasswordPage";
import {
  ForgotPasswordPage,
  ResetPasswordPage,
} from "../pages/PasswordResetPages";
import { SessionGuard } from "../components/SessionGuard";
import { TeamManagementPage } from "../pages/company/TeamManagementPage";
import { TeamLoginPage, TeamPortalPage } from "../pages/TeamPortalPages";
import { APP_ROUTES, REGISTRATION_OPTIONS } from "../types/navigation";

export function AppRouter() {
  return (
    <BrowserRouter>
      <InstallMetadata />
      <Routes>
        <Route path={APP_ROUTES.access} element={<AccessLayout />}>
          <Route index element={<LoginPage />} />
        </Route>
        <Route path="/forgot-password" element={<AccessLayout />}>
          <Route index element={<ForgotPasswordPage />} />
        </Route>
        <Route path="/reset-password" element={<AccessLayout />}>
          <Route index element={<ResetPasswordPage />} />
        </Route>
        <Route path="/equipe/login" element={<AccessLayout />}>
          <Route index element={<TeamLoginPage />} />
        </Route>
        <Route path="/equipe" element={<TeamPortalPage />} />
        <Route path={APP_ROUTES.adminLogin} element={<AccessLayout />}>
          <Route index element={<AdminLoginPage />} />
        </Route>
        <Route element={<SessionGuard audience="admin" />}>
          <Route
            path={`${APP_ROUTES.platformAdmin}/*`}
            element={<AdminLayout />}
          >
            <Route index element={<AdminHomePage />} />
            <Route
              path="*"
              element={
                <Navigate to={APP_ROUTES.platformAdmin} replace />
              }
            />
          </Route>
        </Route>
        <Route
          element={
            <SessionGuard audience="client" allowPasswordChange />
          }
        >
          <Route path="/change-password" element={<AccessLayout />}>
            <Route index element={<ChangePasswordPage />} />
          </Route>
        </Route>
        <Route element={<SessionGuard audience="client" />}>
          <Route
            path={`${APP_ROUTES.company}/*`}
            element={<CompanyLayout />}
          >
            <Route index element={<CompanyHomePage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="customers/:customerId" element={<CustomersPage />} />
            <Route path="cadastros">
              <Route index element={<RegistrationCatalogPage />} />
              {REGISTRATION_OPTIONS.map((option) => (
                <Route
                  element={
                    <RegistrationFormPage formType={option.formType} />
                  }
                  key={option.route}
                  path={option.route}
                />
              ))}
            </Route>
            <Route path="finance" element={<FinancialPage />} />
            <Route path="service-orders" element={<ServiceOrdersPage />} />
            <Route path="schedule" element={<SchedulePage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="team" element={<TeamManagementPage />} />
            <Route
              path="*"
              element={<Navigate to={APP_ROUTES.company} replace />}
            />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to={APP_ROUTES.access} replace />} />
      </Routes>
    </BrowserRouter>
  );
}

function InstallMetadata() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.dispatchEvent(new Event("nexvg:route-change"));
  }, [pathname]);
  return null;
}
