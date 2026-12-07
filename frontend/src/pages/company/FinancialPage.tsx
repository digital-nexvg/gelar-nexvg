import { useCallback, useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { MetricCard } from "../../components/MetricCard";
import { PageHeader } from "../../components/PageHeader";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";
import { ApiError, type CompanySessionUser } from "../../services/api";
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
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const [activeView, setActiveView] = useState<FinanceView>("receivables");
  const [selectedMonth, setSelectedMonth] = useState(
    () => new Date().toISOString().slice(0, 7),
  );
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryMonth, setSummaryMonth] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const requestId = useRef(0);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [editingServiceDateId, setEditingServiceDateId] = useState<string | null>(null);
  const [serviceDateDrafts, setServiceDateDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setError("");
    setLoading(true);
    if (!selectedMonth) {
      setLoading(false);
      setSummary(null);
      return;
    }
    try {
      const [financeEntries, dashboard] = await Promise.all([
        operationsApi.getFinancialEntries(),
        operationsApi.getDashboard(selectedMonth),
      ]);
      if (currentRequest === requestId.current) {
        setEntries(financeEntries);
        setSummary(dashboard);
        setSummaryMonth(selectedMonth);
      }
    } catch (requestError) {
      if (currentRequest === requestId.current) {
        setSummary(null);
        setError(getErrorMessage(requestError));
      }
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false);
      }
    }
  }, [selectedMonth]);

  useEffect(() => {
    void loadData();
    return () => {
      requestId.current += 1;
    };
  }, [loadData, refreshVersion]);

  const monthEntries = selectedMonth
    ? entries.filter((entry) => entry.dueDate.startsWith(`${selectedMonth}-`))
    : [];
  const monthSummary = summaryMonth === selectedMonth ? summary : null;
  const visibleEntries =
    activeView === "cashflow"
      ? monthEntries
      : monthEntries.filter((entry) =>
          activeView === "receivables"
            ? entry.kind === "income"
            : entry.kind === "expense",
        );

  async function markAsPaid(entryId: string) {
    setUpdatingId(entryId);
    setError("");
    try {
      await operationsApi.updateFinancialEntryStatus(entryId, "paid");
      setRefreshVersion((version) => version + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setUpdatingId(null);
    }
  }

  async function saveServiceDate(entryId: string) {
    const serviceDate = serviceDateDrafts[entryId];
    if (!serviceDate) {
      setError("Informe a data do serviço para adicionar ao histórico.");
      return;
    }

    setUpdatingId(entryId);
    setError("");
    try {
      await operationsApi.updateFinancialEntryServiceDate(entryId, serviceDate);
      setEditingServiceDateId(null);
      setServiceDateDrafts((drafts) => {
        const nextDrafts = { ...drafts };
        delete nextDrafts[entryId];
        return nextDrafts;
      });
      setRefreshVersion((version) => version + 1);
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

      <div className="finance-month-filter">
        <label htmlFor="finance-month">Mês de referência</label>
        <input
          id="finance-month"
          onChange={(event) => setSelectedMonth(event.target.value)}
          type="month"
          value={selectedMonth}
        />
        <span>
          Por vencimento, incluindo lançamentos pendentes. Os resultados são
          atualizados conforme os lançamentos mudam.
        </span>
      </div>

      <section
        className="metrics-grid metrics-grid--five"
        aria-label="Resumo financeiro do mês selecionado"
      >
        <MetricCard
          label="Receitas no mês"
          value={
            monthSummary ? currency.format(monthSummary.monthlyIncome) : "—"
          }
          detail="Conforme vencimento dos lançamentos"
          tone="teal"
        />
        <MetricCard
          label="Despesas no mês"
          value={
            monthSummary ? currency.format(monthSummary.monthlyExpenses) : "—"
          }
          detail="Contas e custos operacionais"
          tone="amber"
        />
        <MetricCard
          label="Saldo projetado"
          value={
            monthSummary ? currency.format(monthSummary.projectedBalance) : "—"
          }
          detail="Receitas menos despesas no mês"
          tone="blue"
        />
        <MetricCard
          label="Materiais no mês"
          value={
            monthSummary
              ? currency.format(monthSummary.monthlyMaterialCosts)
              : "—"
          }
          detail="Custos de materiais vinculados"
          tone="amber"
        />
        <MetricCard
          label="Lucro líquido no mês"
          value={monthSummary ? currency.format(monthSummary.netProfit) : "—"}
          detail="Receitas menos despesas e materiais"
          tone={monthSummary && monthSummary.netProfit < 0 ? "amber" : "teal"}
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
                <th scope="col">
                  {isAesthetics
                    ? "Procedimento vinculado"
                    : isAutomotive
                      ? "OS / histórico"
                      : "Ordem de serviço"}
                </th>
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
                    ) : isAutomotive &&
                      entry.kind === "income" &&
                      entry.category === "service" &&
                      entry.status === "paid" &&
                      !entry.serviceOrderId &&
                      !entry.serviceOrder &&
                      !entry.serviceDate ? (
                      <div className="finance-service-date">
                        {editingServiceDateId === entry.id ? (
                          <>
                            <label>
                              <span>Data do serviço</span>
                              <input
                                aria-label={`Data do serviço: ${entry.description}`}
                                onChange={(event) =>
                                  setServiceDateDrafts((drafts) => ({
                                    ...drafts,
                                    [entry.id]: event.target.value,
                                  }))
                                }
                                type="date"
                                value={serviceDateDrafts[entry.id] ?? ""}
                              />
                            </label>
                            <button
                              className="finance-mark-paid"
                              disabled={
                                updatingId === entry.id ||
                                !serviceDateDrafts[entry.id]
                              }
                              onClick={() => void saveServiceDate(entry.id)}
                              type="button"
                            >
                              {updatingId === entry.id
                                ? "Salvando..."
                                : "Adicionar ao histórico"}
                            </button>
                            <button
                              className="finance-service-date__cancel"
                              onClick={() => {
                                setEditingServiceDateId(null);
                                setServiceDateDrafts((drafts) => {
                                  const nextDrafts = { ...drafts };
                                  delete nextDrafts[entry.id];
                                  return nextDrafts;
                                });
                              }}
                              type="button"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            className="finance-mark-paid"
                            onClick={() => setEditingServiceDateId(entry.id)}
                            type="button"
                          >
                            Adicionar ao histórico
                          </button>
                        )}
                      </div>
                    ) : entry.serviceDate ? (
                      <span className="table-muted">
                        {formatDate(entry.serviceDate)}
                      </span>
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
                    {selectedMonth
                      ? "Nenhum lançamento neste filtro."
                      : "Selecione um mês para consultar os lançamentos."}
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
          Os lançamentos do mês selecionado permanecem disponíveis para consulta.
        </p>
      </section>
    </div>
  );
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Não foi possível carregar os dados financeiros.";
}
