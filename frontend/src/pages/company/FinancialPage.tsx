import { useCallback, useEffect, useState } from "react";
import { MetricCard } from "../../components/MetricCard";
import { PageHeader } from "../../components/PageHeader";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";
import { ApiError } from "../../services/api";
import {
  operationsApi,
  type DashboardSummary,
  type FinanceEntry,
} from "../../services/operationsApi";

type FinanceView = "receivables" | "payables" | "cashflow";

const financeOptions = [
  { value: "receivables", label: "A receber" },
  { value: "payables", label: "A pagar" },
  { value: "cashflow", label: "Fluxo de caixa" },
] as const;

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const statusLabels: Record<FinanceEntry["status"], StatusValue> = {
  paid: "Pago",
  pending: "Pendente",
  overdue: "Vencido",
};

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
  }).format(new Date(year, month - 1, day));
}

export function FinancialPage() {
  const [activeView, setActiveView] = useState<FinanceView>("receivables");
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setError("");
    try {
      const [financeEntries, dashboard] = await Promise.all([
        operationsApi.getFinancialEntries(),
        operationsApi.getDashboard(),
      ]);
      setEntries(financeEntries);
      setSummary(dashboard);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const visibleEntries =
    activeView === "cashflow"
      ? entries
      : entries.filter((entry) =>
          activeView === "receivables"
            ? entry.kind === "income"
            : entry.kind === "expense",
        );

  async function markAsPaid(entryId: string) {
    setUpdatingId(entryId);
    setError("");
    try {
      await operationsApi.updateFinancialEntryStatus(entryId, "paid");
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="module-page">
      <PageHeader
        eyebrow="Gestão financeira"
        title="Financeiro"
        description="Acompanhe recebimentos, despesas e fluxo de caixa da sua empresa."
        actions={
          <SegmentedControl
            label="Visualização financeira"
            options={financeOptions}
            value={activeView}
            onChange={setActiveView}
          />
        }
      />

      <section className="metrics-grid" aria-label="Resumo financeiro">
        <MetricCard
          label="Receitas no mês"
          value={summary ? currency.format(summary.monthlyIncome) : "—"}
          detail="Conforme vencimento dos lançamentos"
          tone="teal"
        />
        <MetricCard
          label="Despesas no mês"
          value={summary ? currency.format(summary.monthlyExpenses) : "—"}
          detail="Contas e custos operacionais"
          tone="amber"
        />
        <MetricCard
          label="Saldo projetado"
          value={summary ? currency.format(summary.projectedBalance) : "—"}
          detail="Receitas menos despesas no mês"
          tone="blue"
        />
      </section>

      <section className="panel data-panel" aria-labelledby="finance-list-title">
        <div className="panel__heading">
          <div>
            <h2 id="finance-list-title">
              {activeView === "receivables"
                ? "Contas a receber"
                : activeView === "payables"
                  ? "Contas a pagar"
                  : "Fluxo de caixa"}
            </h2>
            <p>
              {activeView === "cashflow"
                ? "Entradas e saídas cadastradas."
                : "Lançamentos e respectivos vencimentos."}
            </p>
          </div>
          <span className="panel__count">
            {visibleEntries.length} lançamentos
          </span>
        </div>
        {error ? (
          <p className="module-request-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Vencimento</th>
                <th scope="col">Lançamento</th>
                <th scope="col">Cliente / fornecedor</th>
                {activeView === "cashflow" ? (
                  <th scope="col">Movimento</th>
                ) : null}
                <th scope="col">Ordem de serviço</th>
                <th scope="col">Situação</th>
                <th scope="col" className="data-table__numeric">
                  Valor
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleEntries.map((entry) => (
                <tr key={entry.id}>
                  <td className="table-date">{formatDate(entry.dueDate)}</td>
                  <td className="table-primary">{entry.description}</td>
                  <td>{entry.counterparty}</td>
                  {activeView === "cashflow" ? (
                    <td>
                      <span
                        className={`movement-kind movement-kind--${entry.kind === "income" ? "in" : "out"}`}
                      >
                        {entry.kind === "income" ? "Receita" : "Despesa"}
                      </span>
                    </td>
                  ) : null}
                  <td>
                    {entry.serviceOrder ? (
                      <span className="os-reference">{entry.serviceOrder}</span>
                    ) : (
                      <span className="table-muted">—</span>
                    )}
                  </td>
                  <td>
                    <div className="finance-status-cell">
                      <StatusBadge status={statusLabels[entry.status]} />
                      {entry.status !== "paid" ? (
                        <button
                          className="finance-mark-paid"
                          disabled={updatingId === entry.id}
                          onClick={() => void markAsPaid(entry.id)}
                          type="button"
                        >
                          {updatingId === entry.id
                            ? "Salvando..."
                            : "Marcar pago"}
                        </button>
                      ) : null}
                    </div>
                  </td>
                  <td
                    className={`data-table__numeric table-amount${
                      entry.kind === "expense" ? " table-amount--out" : ""
                    }`}
                  >
                    {entry.kind === "expense" ? "− " : ""}
                    {currency.format(entry.amount)}
                  </td>
                </tr>
              ))}
              {!loading && visibleEntries.length === 0 ? (
                <tr>
                  <td className="table-empty" colSpan={activeView === "cashflow" ? 7 : 6}>
                    Nenhum lançamento neste filtro.
                  </td>
                </tr>
              ) : null}
              {loading ? (
                <tr>
                  <td className="table-empty" colSpan={activeView === "cashflow" ? 7 : 6}>
                    Carregando lançamentos...
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="panel__footnote">
          Lançamentos persistidos no armazenamento local de desenvolvimento.
        </p>
      </section>
    </div>
  );
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Não foi possível carregar os dados financeiros.";
}
