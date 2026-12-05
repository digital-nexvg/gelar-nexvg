import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { MetricCard } from "../../components/MetricCard";
import { PageHeader } from "../../components/PageHeader";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";
import { ApiError, type CompanySessionUser } from "../../services/api";
import {
  operationsApi,
  type InventoryItem,
  type InventoryMovement,
} from "../../services/operationsApi";

type InventoryView = "items" | "movements";

const inventoryOptions = [
  { value: "items", label: "Materiais" },
  { value: "movements", label: "Movimentações" },
] as const;

const aestheticsInventoryOptions = [
  { value: "items", label: "Produtos e insumos" },
  { value: "movements", label: "Movimentações" },
] as const;

const categoryLabels: Record<InventoryItem["category"], string> = {
  refrigerant: "Refrigerante",
  electrical: "Elétrica",
  piping: "Tubulação",
  insulation: "Isolamento",
  automotive: "Peças e acessórios automotivos",
  other: "Outros",
};

const unitLabels: Record<InventoryItem["unit"], string> = {
  unit: "un.",
  meter: "m",
  kilogram: "kg",
  liter: "L",
};

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

function stockStatus(item: InventoryItem): StatusValue {
  if (item.quantity < item.minimum) return "Baixo";
  if (item.quantity === item.minimum) return "Atenção";
  return "Normal";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function InventoryPage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const [activeView, setActiveView] = useState<InventoryView>("items");
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setError("");
    try {
      const [inventoryItems, inventoryMovements] = await Promise.all([
        operationsApi.getInventoryItems(),
        operationsApi.getInventoryMovements(),
      ]);
      setItems(inventoryItems);
      setMovements(inventoryMovements);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const lowStockCount = items.filter(
    (item) => item.quantity <= item.minimum,
  ).length;

  async function handleMovementSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const itemId = formValue(values, "itemId");
    const kind = formValue(values, "kind");
    if (kind !== "in" && kind !== "out") {
      setError("Selecione uma movimentação válida.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await operationsApi.createInventoryMovement(itemId, {
        kind,
        quantity: Number(formValue(values, "quantity")),
        reference: formValue(values, "reference"),
      });
      form.reset();
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="module-page">
      <PageHeader
        eyebrow={
          isAesthetics
            ? "Controle de produtos"
            : isAutomotive
              ? "Peças e reposição"
              : "Materiais e reposição"
        }
        title={
          isAesthetics
            ? "Produtos e insumos"
            : isAutomotive
              ? "Peças e estoque"
              : "Estoque"
        }
        description={
          isAutomotive
            ? "Consulte peças, acessórios e materiais de instalação."
            : isAesthetics
              ? "Consulte produtos, insumos e quantidades disponíveis na clínica."
              : "Consulte saldos e registre entradas e saídas de materiais."
        }
        actions={
          <SegmentedControl
            label={isAesthetics ? "Visualização dos produtos" : "Visualização do estoque"}
            options={
              isAesthetics ? aestheticsInventoryOptions : inventoryOptions
            }
            value={activeView}
            onChange={setActiveView}
          />
        }
      />

      <section className="metrics-grid" aria-label="Resumo do estoque">
        <MetricCard
          label={isAesthetics ? "Produtos cadastrados" : "Itens cadastrados"}
          value={String(items.length).padStart(2, "0")}
          detail={
            isAutomotive
              ? "Peças, acessórios e insumos"
              : isAesthetics
                ? "Produtos e materiais para procedimentos"
              : "Peças, componentes e insumos"
          }
          tone="blue"
        />
        <MetricCard
          label="No mínimo ou abaixo"
          value={String(lowStockCount).padStart(2, "0")}
          detail="Precisam de reposição"
          tone="amber"
        />
        <MetricCard
          label="Movimentações"
          value={String(movements.length).padStart(2, "0")}
          detail="Entradas e saídas registradas"
          tone="teal"
        />
      </section>

      {activeView === "movements" && items.length > 0 ? (
        <section className="panel inventory-movement-form-panel">
          <div className="panel__heading">
            <div>
              <h2>Registrar movimentação</h2>
              <p>As saídas não podem ultrapassar o saldo disponível.</p>
            </div>
          </div>
          <form
            className="inventory-movement-form"
            onSubmit={(event) => void handleMovementSubmit(event)}
          >
            <label>
              <span>{isAesthetics ? "Produto ou insumo" : "Material"}</span>
              <select name="itemId" required defaultValue="">
                <option value="" disabled>Selecione um item</option>
                {items.map((item) => (
                  <option value={item.id} key={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Movimento</span>
              <select name="kind" required defaultValue="in">
                <option value="in">Entrada</option>
                <option value="out">Saída</option>
              </select>
            </label>
            <label>
              <span>Quantidade</span>
              <input min="0.01" name="quantity" required step="0.01" type="number" />
            </label>
            <label>
              <span>Referência</span>
              <input
                maxLength={160}
                name="reference"
                placeholder={
                  isAesthetics ? "Compra, procedimento..." : "Nota fiscal, OS..."
                }
                required
              />
            </label>
            <button disabled={saving} type="submit">
              {saving ? "Salvando..." : "Registrar"}
            </button>
          </form>
        </section>
      ) : null}

      <section className="panel data-panel" aria-labelledby="inventory-title">
        <div className="panel__heading">
          <div>
            <h2 id="inventory-title">
              {activeView === "items"
                ? isAesthetics
                  ? "Produtos e insumos cadastrados"
                  : "Materiais cadastrados"
                : "Histórico de movimentações"}
            </h2>
            <p>
              {activeView === "items"
                ? isAesthetics
                  ? "O destaque indica produtos ou insumos no nível mínimo ou abaixo dele."
                  : "O destaque indica materiais no nível mínimo ou abaixo dele."
                : "Entradas e saídas registradas no estoque."}
            </p>
          </div>
          <span className="panel__count">
            {activeView === "items"
              ? `${items.length} ${isAesthetics ? "produtos" : "itens"}`
              : `${movements.length} registros`}
          </span>
        </div>
        {error ? <p className="module-request-error" role="alert">{error}</p> : null}
        <div className="table-scroll">
          {activeView === "items" ? (
            <table className="data-table inventory-table">
              <thead>
                <tr>
                  <th scope="col">
                    {isAesthetics ? "Produto / insumo" : "Peça / insumo"}
                  </th>
                  <th scope="col">Categoria</th>
                  <th scope="col">Disponível</th>
                  <th scope="col">Custo unitário</th>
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
                      <td>
                        {isAesthetics && item.category === "other"
                          ? "Produtos e insumos"
                          : categoryLabels[item.category]}
                      </td>
                      <td className="inventory-quantity">
                        <strong>{item.quantity}</strong>
                        <span>{unitLabels[item.unit]}</span>
                      </td>
                      <td className="data-table__numeric">
                        {currency.format(item.unitCost)}
                      </td>
                      <td>{item.minimum} {unitLabels[item.unit]}</td>
                      <td><StatusBadge status={status} /></td>
                    </tr>
                  );
                })}
                {loading ? (
                  <tr><td className="table-empty" colSpan={6}>Carregando estoque...</td></tr>
                ) : null}
                {!loading && items.length === 0 ? (
                  <tr>
                    <td className="table-empty" colSpan={6}>
                      {isAesthetics
                        ? "Nenhum produto ou insumo cadastrado."
                        : "Nenhum material cadastrado."}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Data e hora</th>
                  <th scope="col">
                    {isAesthetics ? "Produto / insumo" : "Peça / insumo"}
                  </th>
                  <th scope="col">Movimento</th>
                  <th scope="col">Quantidade</th>
                  <th scope="col">Referência</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((movement) => {
                  const item = items.find((record) => record.id === movement.itemId);
                  return (
                    <tr key={movement.id}>
                      <td className="table-date">{formatDate(movement.createdAt)}</td>
                      <td className="table-primary">{movement.item}</td>
                      <td>
                        <span className={`movement-kind movement-kind--${movement.kind === "in" ? "in" : "out"}`}>
                          {movement.kind === "in" ? "Entrada" : "Saída"}
                        </span>
                      </td>
                      <td className="table-amount">
                        {movement.kind === "in" ? "+ " : "− "}
                        {movement.quantity} {item ? unitLabels[item.unit] : ""}
                      </td>
                      <td>{movement.reference}</td>
                    </tr>
                  );
                })}
                {loading ? (
                  <tr><td className="table-empty" colSpan={5}>Carregando movimentações...</td></tr>
                ) : null}
                {!loading && movements.length === 0 ? (
                  <tr><td className="table-empty" colSpan={5}>Nenhuma movimentação registrada.</td></tr>
                ) : null}
              </tbody>
            </table>
          )}
        </div>
        <p className="panel__footnote">
          Saldos e movimentações separados por empresa no armazenamento local de desenvolvimento.
        </p>
      </section>
    </div>
  );
}

function formValue(values: FormData, name: string) {
  const value = values.get(name);
  return typeof value === "string" ? value : "";
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Não foi possível carregar o estoque.";
}
