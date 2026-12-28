import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { EditFinanceEntryDialog } from "../../components/EditFinanceEntryDialog";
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

function formatLongDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(year, month - 1, day));
}

function getLocalDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftDate(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return getLocalDateKey(date);
}

function isOnDate(value: string | null, day: string) {
  return value !== null && getLocalDateKey(new Date(value)) === day;
}

function isDueExpense(entry: FinanceEntry, day: string) {
  return entry.kind === "expense" && entry.dueDate === day;
}

function getDailyActivity(entry: FinanceEntry, day: string) {
  const createdToday = isOnDate(entry.createdAt, day);
  const paidToday = entry.status === "paid" && isOnDate(entry.paidAt, day);

  if (createdToday && paidToday) return "Cadastrada e paga";
  if (paidToday) {
    return entry.kind === "income"
      ? "Recebimento confirmado"
      : "Despesa paga";
  }
  if (isDueExpense(entry, day)) {
    return entry.status === "paid" && entry.paidAt
      ? `Vencimento · paga em ${formatDate(getLocalDateKey(new Date(entry.paidAt)))}`
      : "Vencimento";
  }
  return "Lançamento cadastrado";
}

function getDailyActivityTime(entry: FinanceEntry, day: string) {
  if (entry.status === "paid" && isOnDate(entry.paidAt, day)) {
    return entry.paidAt ?? entry.createdAt;
  }
  return entry.createdAt;
}

function sumAmounts(entries: FinanceEntry[]) {
  return entries.reduce((total, entry) => total + entry.amount, 0);
}

export function FinancialPage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const today = getLocalDateKey(new Date());
  const [activeView, setActiveView] = useState<FinanceView>("receivables");
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [monthDraft, setMonthDraft] = useState(today.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(today);
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryMonth, setSummaryMonth] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const requestId = useRef(0);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<FinanceEntry | null>(null);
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
    activeView === "receivables"
      ? entries.filter(
          (entry) =>
            entry.kind === "income" &&
            (entry.status === "paid"
              ? entry.paidAt !== null &&
                getLocalDateKey(new Date(entry.paidAt)) === selectedDay
              : entry.dueDate.startsWith(`${selectedMonth}-`)),
        )
      : activeView === "cashflow"
        ? monthEntries
        : entries
            .filter(
              (entry) =>
                entry.kind === "expense" &&
                (entry.status !== "paid" || isOnDate(entry.paidAt, selectedDay)),
            )
            .sort((left, right) => left.dueDate.localeCompare(right.dueDate));
  const dailyPaidEntries = entries
    .filter(
      (entry) =>
        entry.status === "paid" &&
        isOnDate(entry.paidAt, selectedDay),
    )
    .sort((left, right) =>
      (right.paidAt ?? "").localeCompare(left.paidAt ?? ""),
    );
  const dailyTransactions = entries
    .filter(
      (entry) =>
        getLocalDateKey(new Date(entry.createdAt)) === selectedDay ||
        isDueExpense(entry, selectedDay) ||
        (entry.status === "paid" && isOnDate(entry.paidAt, selectedDay)),
    )
    .sort((left, right) =>
      getDailyActivityTime(right, selectedDay).localeCompare(
        getDailyActivityTime(left, selectedDay),
      ),
    );
  const dailyIncome = sumAmounts(
    dailyPaidEntries.filter((entry) => entry.kind === "income"),
  );
  const dailyExpenses = sumAmounts(
    dailyPaidEntries.filter((entry) => entry.kind === "expense"),
  );
  const dailyBalance = dailyIncome - dailyExpenses;

  function applyMonthFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSelectedMonth(monthDraft);
  }

  async function markAsPaid(entryId: string) {
    setUpdatingId(entryId);
    setError("");
    try {
      const result = await operationsApi.updateFinancialEntryStatus(
        entryId,
        "paid",
      );
      if (!result?.paidAt) {
        throw new Error(
          "O servidor publicado está desatualizado e não registrou a data do pagamento. Atualize o backend.",
        );
      }
      const paidAt = result.paidAt;
      setSelectedDay(getLocalDateKey(new Date(paidAt)));
      setEntries((currentEntries) =>
        currentEntries.map((entry) =>
          entry.id === entryId
            ? { ...entry, status: "paid", paidAt }
            : entry,
        ),
      );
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

      <form className="finance-month-filter" onSubmit={applyMonthFilter}>
        <label htmlFor="finance-month">Mês de referência</label>
        <input
          id="finance-month"
          onChange={(event) => setMonthDraft(event.target.value)}
          required
          type="month"
          value={monthDraft}
        />
        <button className="finance-filter-button" type="submit">
          Filtrar mês
        </button>
        <span>
          O resumo, o fluxo de caixa e os recebimentos pendentes consideram o
          vencimento dos lançamentos.
        </span>
      </form>

      <section
        className="finance-daily-card"
        aria-labelledby="finance-daily-title"
      >
        <div className="finance-daily-card__heading">
          <div>
            <span className="finance-daily-card__eyebrow">
              Valores confirmados
            </span>
            <h2 id="finance-daily-title">Movimentação do dia</h2>
            <p>{formatLongDate(selectedDay)}</p>
          </div>
          <div className="finance-daily-card__filter">
            <button
              aria-label="Consultar o dia anterior"
              onClick={() => setSelectedDay((day) => shiftDate(day, -1))}
              type="button"
            >
              Dia anterior
            </button>
            <label htmlFor="finance-day">Data da transação</label>
            <input
              id="finance-day"
              onChange={(event) => {
                if (event.target.value) setSelectedDay(event.target.value);
              }}
              required
              type="date"
              value={selectedDay}
            />
            {selectedDay !== today ? (
              <button onClick={() => setSelectedDay(today)} type="button">
                Hoje
              </button>
            ) : null}
          </div>
        </div>
        <div className="finance-daily-card__metrics">
          <div className="finance-daily-card__featured">
            <span>Faturamento recebido</span>
            <strong>{currency.format(dailyIncome)}</strong>
          </div>
          <div>
            <span>Despesas pagas</span>
            <strong>{currency.format(dailyExpenses)}</strong>
          </div>
          <div>
            <span>Saldo do dia</span>
            <strong>{currency.format(dailyBalance)}</strong>
          </div>
          <div>
            <span>Registros do dia</span>
            <strong>{dailyTransactions.length}</strong>
          </div>
        </div>
      </section>

      <section
        className="panel data-panel"
        aria-labelledby="finance-daily-transactions-title"
      >
        <div className="panel__heading">
          <div>
            <h2 id="finance-daily-transactions-title">
              Transações de {formatDate(selectedDay)}
            </h2>
            <p>
              Lançamentos criados, despesas com vencimento e pagamentos
              confirmados nesta data.
            </p>
          </div>
          <span className="panel__count">
            {dailyTransactions.length} transações
          </span>
        </div>
        <div className="table-scroll">
          <table className="data-table finance-table">
            <thead>
              <tr>
                <th scope="col">Transação</th>
                <th scope="col">Cliente / fornecedor</th>
                <th scope="col">Movimento</th>
                <th scope="col" className="data-table__numeric">
                  Valor
                </th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {dailyTransactions.map((entry) => (
                <tr key={entry.id}>
                  <td className="table-primary">{entry.description}</td>
                  <td>{entry.counterparty}</td>
                  <td>
                    <div className="finance-daily-activity">
                      <span
                        className={`movement-kind movement-kind--${entry.kind === "income" ? "in" : "out"}`}
                      >
                        {entry.kind === "income" ? "Receita" : "Despesa"}
                      </span>
                      <span>{getDailyActivity(entry, selectedDay)}</span>
                      <StatusBadge status={statusLabels[entry.status]} />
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
                  <td>
                    <button
                      aria-label={`Editar ${entry.description}`}
                      className="finance-mark-paid"
                      onClick={() => setEditingEntry(entry)}
                      type="button"
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
              {loading ? (
                <tr>
                  <td className="table-empty" colSpan={5}>
                    Carregando transações...
                  </td>
                </tr>
              ) : null}
              {!loading && dailyTransactions.length === 0 ? (
                <tr>
                  <td className="table-empty" colSpan={5}>
                    Nenhuma transação nesta data.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="panel__footnote">
          Pagamentos confirmados antes deste registro não têm data de pagamento
          disponível para consulta diária.
        </p>
      </section>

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
                : activeView === "receivables"
                  ? "Pendentes do mês de referência e recebimentos pagos na data selecionada."
                  : "Todas as despesas pendentes e as pagas na data selecionada."}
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
          <table className="data-table finance-table">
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
                <th scope="col">Ações</th>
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
                  <td>
                    <button
                      aria-label={`Editar ${entry.description}`}
                      className="finance-mark-paid"
                      onClick={() => setEditingEntry(entry)}
                      type="button"
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && visibleEntries.length === 0 ? (
                <tr>
                  <td className="table-empty" colSpan={activeView === "cashflow" ? 8 : 7}>
                    {selectedMonth
                      ? "Nenhum lançamento neste filtro."
                      : "Selecione um mês para consultar os lançamentos."}
                  </td>
                </tr>
              ) : null}
              {loading ? (
                <tr>
                  <td className="table-empty" colSpan={activeView === "cashflow" ? 8 : 7}>
                    Carregando lançamentos...
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="panel__footnote">
          {activeView === "payables"
            ? "Despesas pendentes permanecem na lista, de qualquer mês, até serem marcadas como pagas."
            : "Os lançamentos do mês selecionado permanecem disponíveis para consulta."}
        </p>
      </section>
      {editingEntry ? (
        <EditFinanceEntryDialog
          entry={editingEntry}
          key={editingEntry.id}
          onClose={() => setEditingEntry(null)}
          onSaved={() => {
            setEditingEntry(null);
            setRefreshVersion((version) => version + 1);
          }}
        />
      ) : null}
    </div>
  );
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Não foi possível carregar os dados financeiros.";
}
