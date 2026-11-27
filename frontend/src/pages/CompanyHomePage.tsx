import { Link } from "react-router-dom";
import { ModuleIcon } from "../components/ModuleIcon";
import { PageHeader } from "../components/PageHeader";
import { COMPANY_ROUTES } from "../types/navigation";

const modules = [
  {
    to: COMPANY_ROUTES.finance,
    icon: "finance" as const,
    title: "Financeiro",
    description: "Acompanhe recebimentos, despesas e fluxo de caixa.",
    note: "2 contas vencidas no período",
  },
  {
    to: COMPANY_ROUTES.serviceOrders,
    icon: "orders" as const,
    title: "Ordens de serviço",
    description: "Consulte atendimentos, diagnósticos e serviços da equipe.",
    note: "4 ordens ativas",
  },
  {
    to: COMPANY_ROUTES.schedule,
    icon: "schedule" as const,
    title: "Agendamentos",
    description: "Organize a rotina diária e semanal dos técnicos.",
    note: "3 visitas programadas hoje",
  },
  {
    to: COMPANY_ROUTES.inventory,
    icon: "inventory" as const,
    title: "Estoque",
    description: "Confira peças, insumos e níveis mínimos de reposição.",
    note: "2 itens precisam de atenção",
  },
];

export function CompanyHomePage() {
  return (
    <div className="module-page">
      <PageHeader
        eyebrow="Sexta-feira, 27 de novembro"
        title="Olá, equipe ClimaSul"
        description="Acompanhe a operação e acesse os módulos de gestão da sua empresa."
      />
      <section className="overview-grid" aria-label="Módulos da empresa">
        {modules.map((module) => (
          <Link
            className="overview-card"
            key={module.to}
            to={module.to}
          >
            <span className="overview-card__icon">
              <ModuleIcon name={module.icon} />
            </span>
            <span className="overview-card__title">{module.title}</span>
            <span className="overview-card__description">
              {module.description}
            </span>
            <span className="overview-card__note">{module.note}</span>
            <span className="overview-card__arrow" aria-hidden="true">
              →
            </span>
          </Link>
        ))}
      </section>
      <aside className="overview-notice">
        <span className="overview-notice__indicator" />
        <p>
          <strong>Resumo operacional</strong>
          <span>
            Dados demonstrativos para a ClimaSul Refrigeração. Os registros
            serão conectados à empresa após a integração com o backend.
          </span>
        </p>
      </aside>
    </div>
  );
}
