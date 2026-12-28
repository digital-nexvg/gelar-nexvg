import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { CompanyLogo } from "../components/CompanyLogo";
import { MetricCard } from "../components/MetricCard";
import { ModuleIcon } from "../components/ModuleIcon";
import { PageHeader } from "../components/PageHeader";
import { ApiError, type CompanySessionUser } from "../services/api";
import {
  operationsApi,
  type DashboardSummary,
} from "../services/operationsApi";
import { COMPANY_ROUTES } from "../types/navigation";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const modules: Array<{
  to: string;
  icon: "finance" | "orders" | "schedule" | "inventory";
  title: string;
  description: string;
  automotiveDescription: string;
  aestheticsTitle?: string;
  aestheticsDescription?: string;
  aestheticsNote?: (summary: DashboardSummary) => string;
  note: (summary: DashboardSummary) => string;
}> = [
  {
    to: COMPANY_ROUTES.finance,
    icon: "finance" as const,
    title: "Financeiro",
    description: "Acompanhe recebimentos, despesas e fluxo de caixa.",
    automotiveDescription:
      "Acompanhe pagamentos de serviços, peças e acessórios.",
    aestheticsDescription:
      "Acompanhe recebimentos de procedimentos e despesas da clínica.",
    note: (summary) => `${currency.format(summary.pendingReceivables)} a receber`,
  },
  {
    to: COMPANY_ROUTES.serviceOrders,
    icon: "orders" as const,
    title: "Ordens de serviço",
    description: "Consulte atendimentos, diagnósticos e serviços da equipe.",
    automotiveDescription:
      "Acompanhe instalações, insulfilm, vidros e acessórios automotivos.",
    aestheticsTitle: "Procedimentos",
    aestheticsDescription:
      "Consulte procedimentos, status e registros dos atendimentos.",
    aestheticsNote: (summary) => `${summary.openServiceOrders} procedimentos em aberto`,
    note: (summary) => `${summary.openServiceOrders} ordens em aberto`,
  },
  {
    to: COMPANY_ROUTES.schedule,
    icon: "schedule" as const,
    title: "Agendamentos",
    description: "Organize a rotina diária e semanal dos técnicos.",
    automotiveDescription:
      "Organize instalações, trocas e retiradas de veículos.",
    aestheticsTitle: "Agenda",
    aestheticsDescription:
      "Organize os horários da clínica e acompanhe os próximos atendimentos.",
    note: (summary) => `${summary.appointmentsToday} atendimentos hoje`,
  },
  {
    to: COMPANY_ROUTES.inventory,
    icon: "inventory" as const,
    title: "Estoque",
    description: "Confira peças, insumos e níveis mínimos de reposição.",
    automotiveDescription:
      "Confira peças, acessórios e materiais de instalação.",
    aestheticsTitle: "Produtos e insumos",
    aestheticsDescription:
      "Acompanhe produtos, materiais e níveis de reposição.",
    note: (summary) => `${summary.lowStockCount} itens abaixo do mínimo`,
  },
];

export function CompanyHomePage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    operationsApi.getDashboard()
      .then((dashboard) => {
        if (active) {
          setSummary(dashboard);
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const todayLabel = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  return (
    <div className="module-page">
      <PageHeader
        eyebrow={todayLabel}
        title={
          sessionUser.company.logoDataUrl ? (
            <>
              Olá,{" "}
              <CompanyLogo
                companyName={sessionUser.company.name}
                className="company-greeting__logo"
                logoDataUrl={sessionUser.company.logoDataUrl}
              />
            </>
          ) : (
            `Olá, ${sessionUser.company.name}`
          )
        }
        description={
          isAutomotive
            ? "Acompanhe clientes, veículos, serviços e resultados da sua loja."
            : isAesthetics
              ? "Acompanhe clientes, procedimentos, agenda e resultados da sua clínica."
              : "Acompanhe a operação e acesse os módulos de gestão da sua empresa."
        }
      />
      {error ? (
        <p className="module-request-error" role="alert">
          {error}
        </p>
      ) : null}
      <section
        className="metrics-grid metrics-grid--five"
        aria-label="Resumo financeiro do mês"
      >
        <MetricCard
          label="Receitas no mês"
          value={summary ? currency.format(summary.monthlyIncome) : "—"}
          detail="Lançamentos com vencimento neste mês"
          tone="teal"
        />
        <MetricCard
          label="Despesas no mês"
          value={summary ? currency.format(summary.monthlyExpenses) : "—"}
          detail="Contas com vencimento neste mês"
          tone="amber"
        />
        <MetricCard
          label="Saldo projetado"
          value={summary ? currency.format(summary.projectedBalance) : "—"}
          detail="Receitas menos despesas"
          tone="blue"
        />
        <MetricCard
          label="A receber"
          value={summary ? currency.format(summary.pendingReceivables) : "—"}
          detail="Receitas ainda não pagas"
          tone="rose"
        />
        <MetricCard
          label="Lucro líquido no mês"
          value={summary ? currency.format(summary.netProfit) : "—"}
          detail="Receitas menos despesas e materiais usados"
          tone={summary && summary.netProfit < 0 ? "amber" : "teal"}
        />
      </section>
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
            <span className="overview-card__title">
              {isAesthetics ? module.aestheticsTitle ?? module.title : module.title}
            </span>
            <span className="overview-card__description">
              {isAutomotive
                ? module.automotiveDescription
                : isAesthetics
                  ? module.aestheticsDescription ?? module.description
                  : module.description}
            </span>
            <span className="overview-card__note">
              {summary
                ? isAesthetics
                  ? module.aestheticsNote?.(summary) ?? module.note(summary)
                  : module.note(summary)
                : loading
                  ? "Carregando resumo..."
                  : "Resumo indisponível"}
            </span>
            <span className="overview-card__arrow" aria-hidden="true">
              →
            </span>
          </Link>
        ))}
      </section>
      <aside className="overview-notice">
        <span className="overview-notice__indicator" />
        <p>
          <strong>Resumo operacional da empresa</strong>
          <span>
            Indicadores atualizados a partir dos cadastros e movimentações da
            empresa autenticada.
          </span>
        </p>
      </aside>
    </div>
  );
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message;
  }
  return "Não foi possível carregar os dados do painel.";
}
