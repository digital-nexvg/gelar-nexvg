import { useState } from "react";
import { MetricCard } from "../../components/MetricCard";
import { PageHeader } from "../../components/PageHeader";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";

type InventoryView = "items" | "movements";
type StockItem = {
  id: string;
  name: string;
  category: string;
  unit: string;
  available: number;
  minimum: number;
};

type Movement = {
  id: string;
  date: string;
  item: string;
  kind: "Entrada" | "Saída";
  quantity: string;
  reference: string;
};

const items: StockItem[] = [
  {
    id: "mat-1",
    name: "Tubo de cobre flexível 1/4”",
    category: "Tubulação",
    unit: "m",
    available: 18,
    minimum: 25,
  },
  {
    id: "mat-2",
    name: "Fluido refrigerante R-410A",
    category: "Refrigerante",
    unit: "kg",
    available: 7,
    minimum: 5,
  },
  {
    id: "mat-3",
    name: "Capacitor permanente 35 µF",
    category: "Elétrica",
    unit: "un.",
    available: 4,
    minimum: 8,
  },
  {
    id: "mat-4",
    name: "Cabo PP 4 x 1,5 mm²",
    category: "Elétrica",
    unit: "m",
    available: 42,
    minimum: 20,
  },
  {
    id: "mat-5",
    name: "Isolante elastomérico 1/2”",
    category: "Isolamento",
    unit: "m",
    available: 12,
    minimum: 12,
  },
  {
    id: "mat-6",
    name: "Contator tripolar 25 A",
    category: "Elétrica",
    unit: "un.",
    available: 9,
    minimum: 4,
  },
];

const movements: Movement[] = [
  {
    id: "mov-1",
    date: "27 nov · 11:12",
    item: "Tubo de cobre flexível 1/4”",
    kind: "Saída",
    quantity: "− 6 m",
    reference: "OS-2848 · Marcos Lima",
  },
  {
    id: "mov-2",
    date: "27 nov · 09:40",
    item: "Fluido refrigerante R-410A",
    kind: "Entrada",
    quantity: "+ 4 kg",
    reference: "NF 01842 · FrioPeças",
  },
  {
    id: "mov-3",
    date: "26 nov · 15:18",
    item: "Capacitor permanente 35 µF",
    kind: "Saída",
    quantity: "− 1 un.",
    reference: "OS-2837 · Rafael Costa",
  },
  {
    id: "mov-4",
    date: "26 nov · 10:05",
    item: "Cabo PP 4 x 1,5 mm²",
    kind: "Saída",
    quantity: "− 8 m",
    reference: "OS-2851 · Ana Souza",
  },
  {
    id: "mov-5",
    date: "25 nov · 16:32",
    item: "Contator tripolar 25 A",
    kind: "Entrada",
    quantity: "+ 5 un.",
    reference: "NF 01836 · Elétrica Sul",
  },
];

const inventoryOptions = [
  { value: "items", label: "Materiais" },
  { value: "movements", label: "Movimentações" },
] as const;

function stockStatus(item: StockItem): StatusValue {
  if (item.available < item.minimum) return "Baixo";
  if (item.available === item.minimum) return "Atenção";
  return "Normal";
}

export function InventoryPage() {
  const [activeView, setActiveView] = useState<InventoryView>("items");
  const lowStockCount = items.filter(
    (item) => item.available < item.minimum,
  ).length;

  return (
    <div className="module-page">
      <PageHeader
        eyebrow="Materiais e reposição"
        title="Estoque"
        description="Peças e insumos usados nos atendimentos da equipe."
        actions={
          <SegmentedControl
            label="Visualização do estoque"
            options={inventoryOptions}
            value={activeView}
            onChange={setActiveView}
          />
        }
      />

      <section className="metrics-grid" aria-label="Resumo do estoque">
        <MetricCard
          label="Itens cadastrados"
          value={String(items.length).padStart(2, "0")}
          detail="Peças, componentes e insumos"
          tone="blue"
        />
        <MetricCard
          label="Abaixo do mínimo"
          value={String(lowStockCount).padStart(2, "0")}
          detail="Precisam de reposição"
          tone="amber"
        />
        <MetricCard
          label="Movimentações recentes"
          value={String(movements.length).padStart(2, "0")}
          detail="Entradas e saídas registradas"
          tone="teal"
        />
      </section>

      <section className="panel data-panel" aria-labelledby="inventory-title">
        <div className="panel__heading">
          <div>
            <h2 id="inventory-title">
              {activeView === "items" ? "Materiais cadastrados" : "Histórico de movimentações"}
            </h2>
            <p>
              {activeView === "items"
                ? "O destaque indica materiais no nível mínimo ou abaixo dele."
                : "Movimentações recentes relacionadas a compras e ordens de serviço."}
            </p>
          </div>
          <span className="panel__count">
            {activeView === "items" ? `${items.length} itens` : `${movements.length} registros`}
          </span>
        </div>

        <div className="table-scroll">
          {activeView === "items" ? (
            <table className="data-table inventory-table">
              <thead>
                <tr>
                  <th scope="col">Peça / insumo</th>
                  <th scope="col">Categoria</th>
                  <th scope="col">Disponível</th>
                  <th scope="col">Estoque mínimo</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const status = stockStatus(item);
                  return (
                    <tr
                      key={item.id}
                      className={status === "Baixo" ? "inventory-row--low" : ""}
                    >
                      <td className="table-primary">{item.name}</td>
                      <td>{item.category}</td>
                      <td className="inventory-quantity">
                        <strong>{item.available}</strong>
                        <span>{item.unit}</span>
                      </td>
                      <td>
                        {item.minimum} {item.unit}
                      </td>
                      <td>
                        <StatusBadge status={status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Data e hora</th>
                  <th scope="col">Peça / insumo</th>
                  <th scope="col">Movimento</th>
                  <th scope="col">Quantidade</th>
                  <th scope="col">Referência</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td className="table-date">{movement.date}</td>
                    <td className="table-primary">{movement.item}</td>
                    <td>
                      <span
                        className={`movement-kind movement-kind--${movement.kind === "Entrada" ? "in" : "out"}`}
                      >
                        {movement.kind}
                      </span>
                    </td>
                    <td className="table-amount">{movement.quantity}</td>
                    <td>{movement.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="panel__footnote">
          Saldos e movimentações são fictícios e não alteram inventário real.
        </p>
      </section>
    </div>
  );
}
