import { useState } from "react";
import { MetricCard } from "../../components/MetricCard";
import { PageHeader } from "../../components/PageHeader";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";

type FinanceView = "receivables" | "payables" | "cashflow";
type EntryKind = "Receita" | "Despesa";
type FinanceStatus = Extract<StatusValue, "Pago" | "Pendente" | "Vencido">;

type FinanceEntry = {
  date: string;
  description: string;
  counterparty: string;
  serviceOrder?: string;
  kind: EntryKind;
  status: FinanceStatus;
  amount: number;
};

const entries: FinanceEntry[] = [
  {
    date: "27 nov",
    description: "Manutenção preventiva de equipamentos",
    counterparty: "Supermercado Ponto Sul",
    serviceOrder: "OS-2848",
    kind: "Receita",
    status: "Pendente",
    amount: 1850,
  },
  {
    date: "25 nov",
    description: "Higienização de evaporadoras",
    counterparty: "Clínica Vida Nova",
    serviceOrder: "OS-2821",
    kind: "Receita",
    status: "Pago",
    amount: 780,
  },
  {
    date: "17 nov",
    description: "Reparo em câmara fria comercial",
    counterparty: "Empório Central",
    serviceOrder: "OS-2810",
    kind: "Receita",
    status: "Vencido",
    amount: 2430,
  },
  {
    date: "30 nov",
    description: "Instalação de três evaporadoras",
    counterparty: "Residencial Aurora",
    serviceOrder: "OS-2851",
    kind: "Receita",
    status: "Pendente",
    amount: 4900,
  },
  {
    date: "26 nov",
    description: "Tubos de cobre e isolamento térmico",
    counterparty: "FrioPeças Distribuidora",
    kind: "Despesa",
    status: "Pendente",
    amount: 1260,
  },
  {
    date: "24 nov",
    description: "Combustível — equipe técnica",
    counterparty: "Posto Avenida",
    kind: "Despesa",
    status: "Pago",
    amount: 460,
  },
  {
    date: "19 nov",
    description: "Disjuntores e cabos elétricos",
    counterparty: "Elétrica Sul",
    serviceOrder: "OS-2837",
    kind: "Despesa",
    status: "Vencido",
    amount: 834,
  },
];

const financeOptions = [
  { value: "receivables", label: "A receber" },
  { value: "payables", label: "A pagar" },
  { value: "cashflow", label: "Fluxo de caixa" },
] as const;

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function FinancialPage() {
  const [activeView, setActiveView] = useState<FinanceView>("receivables");
  const visibleEntries =
    activeView === "cashflow"
      ? entries
      : entries.filter((entry) =>
          activeView === "receivables"
            ? entry.kind === "Receita"
            : entry.kind === "Despesa",
        );

  return (
    <div className="module-page">
      <PageHeader
        eyebrow="Gestão financeira"
        title="Financeiro"
        description="Visão prática das contas e movimentações da ClimaSul."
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
          value="R$ 48.920,00"
          detail="Até 27 de novembro"
          tone="teal"
        />
        <MetricCard
          label="Despesas no mês"
          value="R$ 31.450,00"
          detail="Contas e custos operacionais"
          tone="amber"
        />
        <MetricCard
          label="Saldo projetado"
          value="R$ 17.470,00"
          detail="Receitas menos despesas"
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
                ? "Entradas e saídas previstas e realizadas."
                : "Lançamentos recentes e seus vencimentos."}
            </p>
          </div>
          <span className="panel__count">
            {visibleEntries.length} lançamentos
          </span>
        </div>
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
                <tr key={`${entry.date}-${entry.description}`}>
                  <td className="table-date">{entry.date}</td>
                  <td className="table-primary">{entry.description}</td>
                  <td>{entry.counterparty}</td>
                  {activeView === "cashflow" ? (
                    <td>
                      <span
                        className={`movement-kind movement-kind--${entry.kind === "Receita" ? "in" : "out"}`}
                      >
                        {entry.kind}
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
                    <StatusBadge status={entry.status} />
                  </td>
                  <td
                    className={`data-table__numeric table-amount${
                      entry.kind === "Despesa" ? " table-amount--out" : ""
                    }`}
                  >
                    {entry.kind === "Despesa" ? "− " : ""}
                    {currency.format(entry.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="panel__footnote">
          Valores ilustrativos. Os lançamentos poderão ser associados a uma OS
          quando os dados reais estiverem disponíveis.
        </p>
      </section>
    </div>
  );
}
