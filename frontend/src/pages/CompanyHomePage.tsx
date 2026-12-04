import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { MetricCard } from "../components/MetricCard";
import { ModuleIcon } from "../components/ModuleIcon";
import { PageHeader } from "../components/PageHeader";
import { ApiError, type CompanySessionUser } from "../services/api";
import {
  operationsApi,
  type Customer,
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
  note: (summary: DashboardSummary) => string;
}> = [
  {
    to: COMPANY_ROUTES.finance,
    icon: "finance" as const,
    title: "Financeiro",
    description: "Acompanhe recebimentos, despesas e fluxo de caixa.",
    automotiveDescription:
      "Acompanhe pagamentos de serviços, peças e acessórios.",
    note: (summary) => `${currency.format(summary.pendingReceivables)} a receber`,
  },
  {
    to: COMPANY_ROUTES.serviceOrders,
    icon: "orders" as const,
    title: "Ordens de serviço",
    description: "Consulte atendimentos, diagnósticos e serviços da equipe.",
    automotiveDescription:
      "Acompanhe instalações, insulfilm, vidros e acessórios automotivos.",
    note: (summary) => `${summary.openServiceOrders} ordens em aberto`,
  },
  {
    to: COMPANY_ROUTES.schedule,
    icon: "schedule" as const,
    title: "Agendamentos",
    description: "Organize a rotina diária e semanal dos técnicos.",
    automotiveDescription:
      "Organize instalações, trocas e retiradas de veículos.",
    note: (summary) => `${summary.appointmentsToday} atendimentos hoje`,
  },
  {
    to: COMPANY_ROUTES.inventory,
    icon: "inventory" as const,
    title: "Estoque",
    description: "Confira peças, insumos e níveis mínimos de reposição.",
    automotiveDescription:
      "Confira peças, acessórios e materiais de instalação.",
    note: (summary) => `${summary.lowStockCount} itens abaixo do mínimo`,
  },
];

export function CompanyHomePage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([operationsApi.getDashboard(), operationsApi.getCustomers()])
      .then(([dashboard, companyCustomers]) => {
        if (active) {
          setSummary(dashboard);
          setCustomers(companyCustomers);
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
        title={`Olá, ${sessionUser.company.name}`}
        description={
          isAutomotive
            ? "Acompanhe clientes, veículos, serviços e resultados da sua loja."
            : "Acompanhe a operação e acesse os módulos de gestão da sua empresa."
        }
      />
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
            <span className="overview-card__title">{module.title}</span>
            <span className="overview-card__description">
              {isAutomotive
                ? module.automotiveDescription
                : module.description}
            </span>
            <span className="overview-card__note">
              {summary
                ? module.note(summary)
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
      <section
        className="panel overview-clients"
        aria-labelledby="overview-clients-title"
      >
        <div className="panel__heading">
          <div>
            <h2 id="overview-clients-title">
              {isAutomotive ? "Clientes e veículos" : "Clientes"}
            </h2>
            <p>
              {isAutomotive
                ? "Consulte proprietários e os veículos cadastrados."
                : "Lista de clientes da empresa"}
            </p>
          </div>
          <div className="overview-clients__actions">
            <span className="panel__count">
              {summary?.customerCount ?? customers.length} clientes
            </span>
            <Link
              className="overview-clients__add-link"
              to={COMPANY_ROUTES.customerRegistration}
            >
              Cadastrar
            </Link>
          </div>
        </div>
        {loading ? (
          <p className="overview-clients__message" role="status">
            Carregando clientes...
          </p>
        ) : error ? (
          <p className="overview-clients__message overview-clients__message--error" role="alert">
            {error}
          </p>
        ) : customers.length ? (
          <ul className="overview-clients__list">
            {customers.map((client) => (
              <li className="overview-clients__item" key={client.id}>
                <span className="overview-clients__avatar" aria-hidden="true">
                  {client.name
                    .split(" ")
                    .slice(0, 2)
                    .map((part) => part.charAt(0))
                    .join("")
                    .toUpperCase()}
                </span>
                <span className="overview-clients__details">
                  <strong className="overview-clients__name">{client.name}</strong>
                  <span>
                    {isAutomotive
                      ? vehicleSummary(client) || client.email
                      : client.email}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="overview-clients__message">
            {isAutomotive
              ? "Nenhum cliente ou veículo cadastrado. "
              : "Nenhum cliente cadastrado. "}
            <Link to={COMPANY_ROUTES.customerRegistration}>
              Cadastrar primeiro cliente
            </Link>
          </p>
        )}
        <p className="panel__footnote">
          Dados separados por empresa e salvos no armazenamento local de desenvolvimento.
        </p>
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

function vehicleSummary(customer: Customer) {
  const details = [
    customer.vehiclePlate,
    [customer.vehicleMake, customer.vehicleModel].filter(Boolean).join(" "),
    customer.vehicleYear,
  ].filter(Boolean);
  return details.join(" · ");
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message;
  }
  return "Não foi possível carregar os dados do painel.";
}
