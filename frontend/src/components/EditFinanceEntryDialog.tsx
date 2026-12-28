import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "./Button";
import {
  operationsApi,
  type Customer,
  type FinanceEntry,
} from "../services/operationsApi";

const categoryOptions: Array<[FinanceEntry["category"], string]> = [
  ["service", "Serviços"],
  ["parts", "Peças e materiais"],
  ["transport", "Transporte"],
  ["utilities", "Despesas fixas"],
  ["other", "Outros"],
];

const paymentOptions: Array<[NonNullable<FinanceEntry["paymentMethod"]>, string]> = [
  ["pix", "Pix"],
  ["cash", "Dinheiro"],
  ["card", "Cartão"],
  ["transfer", "Transferência"],
  ["boleto", "Boleto"],
];

export function EditFinanceEntryDialog({ entry, onClose, onSaved }: {
  entry: FinanceEntry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [draft, setDraft] = useState({
    customerId: entry.customerId ?? "",
    counterparty: entry.counterparty,
    description: entry.description,
    category: entry.category,
    amount: String(entry.amount),
    dueDate: entry.dueDate,
    serviceDate: entry.serviceDate ?? "",
    paymentMethod: entry.paymentMethod ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isIncome = entry.kind === "income";
  const linkedToOrder = Boolean(entry.serviceOrderId || entry.serviceOrder);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  useEffect(() => {
    if (!isIncome) return;
    let active = true;
    operationsApi
      .getCustomers()
      .then((list) => {
        if (active) setCustomers(list);
      })
      .catch(() => {
        if (active) setError("Não foi possível carregar os clientes.");
      });
    return () => {
      active = false;
    };
  }, [isIncome]);

  function change(field: keyof typeof draft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  async function run(action: () => Promise<unknown>) {
    setSaving(true);
    setError("");
    try {
      await action();
      onSaved();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Não foi possível concluir a operação.",
      );
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(() =>
      operationsApi.updateFinancialEntry(entry.id, {
        customerId: draft.customerId || null,
        counterparty: draft.counterparty,
        description: draft.description,
        category: draft.category,
        amount: Number(draft.amount),
        dueDate: draft.dueDate,
        serviceDate: draft.serviceDate || null,
        paymentMethod:
          (draft.paymentMethod as FinanceEntry["paymentMethod"]) || null,
      }),
    );
  }

  function remove() {
    const confirmed = window.confirm(
      `Excluir a transação "${entry.description}"? Essa ação não pode ser desfeita.`,
    );
    if (confirmed) {
      void run(() => operationsApi.deleteFinancialEntry(entry.id));
    }
  }

  return (
    <dialog
      aria-labelledby="edit-finance-title"
      className="finance-edit-dialog"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <form onSubmit={submit}>
        <h2 id="edit-finance-title">
          Editar {isIncome ? "receita" : "despesa"}
        </h2>
        <label>
          <span>Descrição</span>
          <input
            maxLength={160}
            minLength={2}
            onChange={(event) => change("description", event.target.value)}
            required
            value={draft.description}
          />
        </label>
        {isIncome ? (
          <label>
            <span>Cliente</span>
            <select
              disabled={linkedToOrder}
              onChange={(event) => change("customerId", event.target.value)}
              value={draft.customerId}
            >
              {!customers.some((customer) => customer.id === draft.customerId) ? (
                <option value={draft.customerId}>{entry.counterparty}</option>
              ) : null}
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            <span>Fornecedor</span>
            <input
              maxLength={120}
              onChange={(event) => change("counterparty", event.target.value)}
              required
              value={draft.counterparty}
            />
          </label>
        )}
        <label>
          <span>Categoria</span>
          <select
            onChange={(event) => change("category", event.target.value)}
            value={draft.category}
          >
            {categoryOptions.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Valor (R$)</span>
          <input
            min="0.01"
            onChange={(event) => change("amount", event.target.value)}
            required
            step="0.01"
            type="number"
            value={draft.amount}
          />
        </label>
        <label>
          <span>Vencimento</span>
          <input
            onChange={(event) => change("dueDate", event.target.value)}
            required
            type="date"
            value={draft.dueDate}
          />
        </label>
        {isIncome ? (
          <label>
            <span>Data do serviço</span>
            <input
              onChange={(event) => change("serviceDate", event.target.value)}
              type="date"
              value={draft.serviceDate}
            />
          </label>
        ) : null}
        <label>
          <span>Forma de pagamento</span>
          <select
            onChange={(event) => change("paymentMethod", event.target.value)}
            value={draft.paymentMethod}
          >
            <option value="">Não informada</option>
            {paymentOptions.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        {error ? (
          <p className="module-request-error" role="alert">{error}</p>
        ) : null}
        <div className="finance-edit-dialog__actions">
          <button
            className="finance-edit-dialog__delete"
            disabled={saving}
            onClick={remove}
            type="button"
          >
            Excluir
          </button>
          <Button disabled={saving} onClick={onClose} type="button" variant="secondary">
            Cancelar
          </Button>
          <Button disabled={saving} type="submit">
            {saving ? "Aguarde..." : "Salvar"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
