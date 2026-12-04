import {
  useEffect,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
} from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Button } from "../../components/Button";
import { PageHeader } from "../../components/PageHeader";
import { ApiError, type CompanySessionUser } from "../../services/api";
import {
  operationsApi,
  type Customer,
  type FinanceEntryInput,
} from "../../services/operationsApi";
import {
  COMPANY_ROUTES,
  type RegistrationFormType,
} from "../../types/navigation";

type InputType = NonNullable<InputHTMLAttributes<HTMLInputElement>["type"]>;

type FormField = {
  name: string;
  label: string;
  required?: boolean;
  when?: { field: "kind"; value: string };
} & (
  | {
      kind: "input";
      type: InputType;
      placeholder?: string;
      min?: number;
      maxLength?: number;
      step?: string;
    }
  | {
      kind: "select";
      options: Array<{ value: string; label: string }>;
    }
  | {
      kind: "customer-select";
    }
  | {
      kind: "textarea";
      placeholder?: string;
      rows?: number;
    }
);

type FormDefinition = {
  eyebrow: string;
  title: string;
  description: string;
  fields: FormField[];
};

const automotiveServiceOptions = [
  { value: "window_film", label: "Aplicação de insulfilm" },
  { value: "windshield_replacement", label: "Troca de para-brisa ou vidro" },
  { value: "multimedia_installation", label: "Instalação de multimídia" },
  {
    value: "alarm_lock_installation",
    label: "Instalação de alarmes ou travas elétricas",
  },
  {
    value: "hitch_cover_installation",
    label: "Instalação de engates ou capotas",
  },
  { value: "power_window_installation", label: "Instalação de vidro elétrico" },
  { value: "other_automotive", label: "Outro serviço automotivo" },
] as const;

const formDefinitions: Record<RegistrationFormType, FormDefinition> = {
  customer: {
    eyebrow: "Cadastro de clientes",
    title: "Novo cliente",
    description: "Informe o nome da empresa. Os demais dados são opcionais.",
    fields: [
      { name: "name", label: "Nome da empresa", kind: "input", type: "text", required: true },
      { name: "email", label: "E-mail", kind: "input", type: "email" },
      { name: "phone", label: "Telefone", kind: "input", type: "tel" },
      { name: "document", label: "CPF ou CNPJ", kind: "input", type: "text" },
      { name: "address", label: "Endereço", kind: "input", type: "text" },
      { name: "number", label: "Número", kind: "input", type: "text" },
      { name: "neighborhood", label: "Bairro", kind: "input", type: "text" },
      { name: "city", label: "Cidade", kind: "input", type: "text" },
      {
        name: "notes",
        label: "Observações",
        kind: "textarea",
        placeholder: "Informações adicionais sobre o cliente",
      },
    ],
  },
  finance: {
    eyebrow: "Lançamento financeiro",
    title: "Novo lançamento",
    description: "Registre uma receita ou despesa da empresa.",
    fields: [
      {
        name: "kind",
        label: "Tipo de lançamento",
        kind: "select",
        required: true,
        options: [
          { value: "income", label: "Receita" },
          { value: "expense", label: "Despesa" },
        ],
      },
      { name: "description", label: "Descrição", kind: "input", type: "text", required: true },
      {
        name: "category",
        label: "Categoria",
        kind: "select",
        required: true,
        options: [
          { value: "service", label: "Serviços" },
          { value: "parts", label: "Peças e materiais" },
          { value: "transport", label: "Transporte" },
          { value: "utilities", label: "Despesas fixas" },
          { value: "other", label: "Outros" },
        ],
      },
      { name: "amount", label: "Valor (R$)", kind: "input", type: "number", min: 0.01, step: "0.01", required: true },
      { name: "dueDate", label: "Vencimento", kind: "input", type: "date", required: true },
      {
        name: "customerId",
        label: "Cliente",
        kind: "customer-select",
        required: true,
        when: { field: "kind", value: "income" },
      },
      {
        name: "counterparty",
        label: "Fornecedor",
        kind: "input",
        type: "text",
        required: true,
        when: { field: "kind", value: "expense" },
      },
      {
        name: "paymentMethod",
        label: "Forma de pagamento",
        kind: "select",
        options: [
          { value: "pix", label: "Pix" },
          { value: "cash", label: "Dinheiro" },
          { value: "card", label: "Cartão" },
          { value: "transfer", label: "Transferência" },
          { value: "boleto", label: "Boleto" },
        ],
      },
      { name: "serviceOrder", label: "Ordem de serviço (opcional)", kind: "input", type: "text" },
    ],
  },
  serviceOrder: {
    eyebrow: "Abertura de ordem de serviço",
    title: "Nova ordem de serviço",
    description: "Registre a solicitação e os dados iniciais do atendimento.",
    fields: [
      { name: "customerId", label: "Cliente", kind: "customer-select", required: true },
      { name: "phone", label: "Telefone para contato", kind: "input", type: "tel", required: true },
      {
        name: "serviceType",
        label: "Tipo de serviço",
        kind: "select",
        required: true,
        options: [
          { value: "installation", label: "Instalação" },
          { value: "preventive", label: "Manutenção preventiva" },
          { value: "corrective", label: "Manutenção corretiva" },
          { value: "cleaning", label: "Higienização" },
          { value: "repair", label: "Reparo" },
        ],
      },
      { name: "equipment", label: "Equipamento", kind: "input", type: "text", required: true },
      { name: "address", label: "Endereço do atendimento", kind: "input", type: "text", required: true },
      { name: "date", label: "Data prevista", kind: "input", type: "date", required: true },
      {
        name: "priority",
        label: "Prioridade",
        kind: "select",
        required: true,
        options: [
          { value: "normal", label: "Normal" },
          { value: "high", label: "Alta" },
          { value: "urgent", label: "Urgente" },
        ],
      },
      {
        name: "problem",
        label: "Problema relatado",
        kind: "textarea",
        required: true,
        placeholder: "Descreva o motivo do atendimento",
      },
    ],
  },
  appointment: {
    eyebrow: "Agenda da equipe",
    title: "Novo agendamento",
    description:
      "Programe uma visita técnica e escolha uma recorrência opcional sem data final.",
    fields: [
      { name: "customerId", label: "Cliente", kind: "customer-select", required: true },
      { name: "service", label: "Serviço", kind: "input", type: "text", required: true },
      { name: "date", label: "Data", kind: "input", type: "date", required: true },
      { name: "time", label: "Horário", kind: "input", type: "time", required: true },
      {
        name: "recurrence",
        label: "Recorrência",
        kind: "select",
        required: true,
        options: [
          { value: "none", label: "Sem recorrência" },
          { value: "every_15_days", label: "A cada 15 dias" },
          { value: "every_30_days", label: "A cada 30 dias" },
          { value: "every_3_months", label: "A cada 3 meses" },
          { value: "every_6_months", label: "A cada 6 meses" },
        ],
      },
      { name: "technician", label: "Técnico responsável", kind: "input", type: "text", required: true },
      { name: "address", label: "Endereço", kind: "input", type: "text", required: true },
      {
        name: "notes",
        label: "Observações",
        kind: "textarea",
        placeholder: "Instruções para a equipe técnica",
      },
    ],
  },
  inventory: {
    eyebrow: "Controle de materiais",
    title: "Cadastrar item no estoque",
    description: "Adicione um material e configure a quantidade mínima.",
    fields: [
      { name: "name", label: "Nome do item", kind: "input", type: "text", required: true },
      {
        name: "category",
        label: "Categoria",
        kind: "select",
        required: true,
        options: [
          { value: "refrigerant", label: "Refrigerante" },
          { value: "electrical", label: "Elétrica" },
          { value: "piping", label: "Tubulação" },
          { value: "insulation", label: "Isolamento" },
          { value: "other", label: "Outros" },
        ],
      },
      {
        name: "unit",
        label: "Unidade de medida",
        kind: "select",
        required: true,
        options: [
          { value: "unit", label: "Unidade (un.)" },
          { value: "meter", label: "Metro (m)" },
          { value: "kilogram", label: "Quilograma (kg)" },
          { value: "liter", label: "Litro (L)" },
        ],
      },
      { name: "quantity", label: "Quantidade inicial", kind: "input", type: "number", min: 0, step: "0.01", required: true },
      { name: "minimum", label: "Estoque mínimo", kind: "input", type: "number", min: 0, step: "0.01", required: true },
      { name: "supplier", label: "Fornecedor (opcional)", kind: "input", type: "text" },
    ],
  },
};

function getFormDefinition(
  formType: RegistrationFormType,
  isAutomotive: boolean,
): FormDefinition {
  const definition = formDefinitions[formType];
  if (!isAutomotive) {
    return definition;
  }

  if (formType === "customer") {
    const fields: FormField[] = [];
    for (const field of definition.fields) {
      fields.push(
        field.name === "name" ? { ...field, label: "Nome do cliente" } : field,
      );
      if (field.name === "phone") {
        fields.push(
          {
            name: "vehiclePlate",
            label: "Placa",
            kind: "input",
            type: "text",
            maxLength: 10,
            placeholder: "ABC1D23",
          },
          {
            name: "vehicleMake",
            label: "Marca do veículo",
            kind: "input",
            type: "text",
            maxLength: 80,
            placeholder: "Ex.: Honda",
          },
          {
            name: "vehicleModel",
            label: "Modelo",
            kind: "input",
            type: "text",
            maxLength: 100,
            placeholder: "Ex.: Civic",
          },
          {
            name: "vehicleYear",
            label: "Ano/modelo",
            kind: "input",
            type: "text",
            maxLength: 10,
            placeholder: "Ex.: 2022",
          },
          {
            name: "vehicleColor",
            label: "Cor",
            kind: "input",
            type: "text",
            maxLength: 50,
            placeholder: "Ex.: Prata",
          },
        );
      }
    }

    return {
      ...definition,
      eyebrow: "Cadastro de clientes e veículos",
      title: "Novo cliente e veículo",
      description:
        "Cadastre o proprietário e, se desejar, os dados do veículo atendido.",
      fields,
    };
  }

  if (formType === "serviceOrder") {
    return {
      ...definition,
      eyebrow: "Serviços automotivos",
      title: "Nova ordem de serviço",
      description:
        "Registre instalações, insulfilm, troca de vidros e acessórios automotivos.",
      fields: definition.fields.map((field) => {
        if (field.name === "customerId") {
          return { ...field, label: "Cliente / veículo" };
        }
        if (field.name === "serviceType" && field.kind === "select") {
          return {
            ...field,
            label: "Serviço solicitado",
            options: [...automotiveServiceOptions],
          };
        }
        if (field.name === "equipment") {
          return {
            ...field,
            label: "Veículo / serviço detalhado",
            placeholder: "Ex.: Civic 2022 — multimídia de 9 polegadas",
          };
        }
        if (field.name === "problem") {
          return {
            ...field,
            label: "Detalhes do serviço",
            placeholder: "Descreva o que será instalado, trocado ou reparado.",
          };
        }
        return field;
      }),
    };
  }

  if (formType === "appointment") {
    return {
      ...definition,
      eyebrow: "Agenda da loja",
      description:
        "Agende instalações, aplicações de insulfilm e trocas de vidros.",
      fields: definition.fields.map((field) => {
        if (field.name === "customerId") {
          return { ...field, label: "Cliente / veículo" };
        }
        if (field.name === "service") {
          return {
            ...field,
            label: "Serviço automotivo",
            placeholder: "Ex.: instalação de alarme",
          };
        }
        if (field.name === "technician") {
          return { ...field, label: "Responsável pelo serviço" };
        }
        return field;
      }),
    };
  }

  if (formType === "finance") {
    return {
      ...definition,
      fields: definition.fields.map((field) =>
        field.name === "customerId"
          ? { ...field, label: "Cliente / veículo" }
          : field,
      ),
    };
  }

  if (formType === "inventory") {
    return {
      ...definition,
      eyebrow: "Peças e acessórios",
      title: "Cadastrar item no estoque",
      description:
        "Adicione peças, acessórios e configure o nível mínimo de reposição.",
      fields: definition.fields.map((field) => {
        if (field.name === "name") {
          return { ...field, label: "Nome da peça ou acessório" };
        }
        if (field.name === "category" && field.kind === "select") {
          return {
            ...field,
            options: [
              { value: "automotive", label: "Peças e acessórios automotivos" },
              { value: "other", label: "Outros" },
            ],
          };
        }
        if (field.name === "supplier") {
          return { ...field, label: "Fornecedor (opcional)" };
        }
        return field;
      }),
    };
  }

  return definition;
}

export function RegistrationFormPage({
  formType,
}: {
  formType: RegistrationFormType;
}) {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState("");
  const [financeKind, setFinanceKind] = useState<"income" | "expense">("income");
  const definition = getFormDefinition(formType, isAutomotive);
  const needsCustomers =
    (formType === "finance" && financeKind === "income") ||
    formType === "serviceOrder" ||
    formType === "appointment";

  useEffect(() => {
    if (!needsCustomers) {
      setCustomers([]);
      setCustomersError("");
      setCustomersLoading(false);
      return;
    }

    let active = true;
    setCustomersLoading(true);
    setCustomersError("");
    operationsApi
      .getCustomers()
      .then((result) => {
        if (active) setCustomers(result);
      })
      .catch((requestError: unknown) => {
        if (active) setCustomersError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setCustomersLoading(false);
      });

    return () => {
      active = false;
    };
  }, [formType, needsCustomers]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setSubmitting(true);
    setSubmitted(false);
    setError("");

    try {
      await submitRegistration(formType, values, isAutomotive);
      form.reset();
      setFinanceKind("income");
      setSubmitted(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="module-page">
      <PageHeader
        eyebrow={definition.eyebrow}
        title={definition.title}
        description={definition.description}
        actions={
          <Link
            className="registration-back-link"
            to={COMPANY_ROUTES.registrations}
          >
            ← Todas as opções
          </Link>
        }
      />

      <section className="panel registration-form-panel">
        <form
          className="registration-form"
          onChange={() => setSubmitted(false)}
          onSubmit={handleSubmit}
        >
          {definition.fields
            .filter(
              (field) =>
                !field.when ||
                (field.when.field === "kind" &&
                  field.when.value === financeKind),
            )
            .map((field) => {
            const fieldId = `registration-${formType}-${field.name}`;

            return (
              <label className="registration-form__field" htmlFor={fieldId} key={field.name}>
                <span>{field.label}</span>
                {field.kind === "select" ? (
                  <select
                    defaultValue={
                      formType === "finance" && field.name === "kind"
                        ? "income"
                        : formType === "appointment" && field.name === "recurrence"
                          ? "none"
                        : undefined
                    }
                    id={fieldId}
                    name={field.name}
                    onChange={(event) => {
                      if (
                        field.name === "kind" &&
                        (event.target.value === "income" ||
                          event.target.value === "expense")
                      ) {
                        setFinanceKind(event.target.value);
                      }
                    }}
                    required={field.required}
                  >
                    <option value="">Selecione</option>
                    {field.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : field.kind === "customer-select" ? (
                  <select
                    defaultValue=""
                    disabled={customersLoading || customers.length === 0}
                    id={fieldId}
                    name={field.name}
                    required={field.required}
                  >
                    <option value="">
                      {customersLoading
                        ? "Carregando clientes..."
                        : customers.length
                          ? "Selecione um cliente"
                          : "Cadastre um cliente primeiro"}
                    </option>
                    {customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customerOptionLabel(customer, isAutomotive)}
                      </option>
                    ))}
                  </select>
                ) : field.kind === "textarea" ? (
                  <textarea
                    id={fieldId}
                    name={field.name}
                    placeholder={field.placeholder}
                    required={field.required}
                    rows={field.rows ?? 4}
                  />
                ) : (
                  <input
                    id={fieldId}
                    min={field.min}
                    name={field.name}
                    placeholder={field.placeholder}
                    required={field.required}
                    step={field.step}
                    maxLength={field.maxLength}
                    type={field.type}
                  />
                )}
              </label>
            );
          })}

          {customersError ? (
            <p className="registration-form__error" role="alert">
              {customersError}
            </p>
          ) : null}
          {needsCustomers && !customersLoading && customers.length === 0 ? (
            <p className="registration-form__hint">
              Cadastre um cliente antes de continuar.{" "}
              <Link to={COMPANY_ROUTES.customerRegistration}>
                Abrir cadastro de clientes
              </Link>
            </p>
          ) : null}
          {error ? (
            <p className="registration-form__error" role="alert">
              {error}
            </p>
          ) : null}

          {submitted ? (
            <p className="registration-form__feedback" role="status">
              {formType === "finance" ? (
                <>
                  Lançamento salvo. Consulte a{" "}
                  <Link to={COMPANY_ROUTES.finance}>gestão financeira</Link> ou a{" "}
                  <Link to={COMPANY_ROUTES.dashboard}>visão geral</Link> para
                  conferir os indicadores atualizados.
                </>
              ) : (
                "Cadastro salvo com sucesso e vinculado à sua empresa."
              )}
            </p>
          ) : null}

          <div className="registration-form__actions">
            <Button
              disabled={
                submitting ||
                (needsCustomers &&
                  (customersLoading || customers.length === 0 || Boolean(customersError)))
              }
              type="submit"
            >
              {submitting ? "Salvando..." : "Concluir cadastro"}
            </Button>
            <Link
              className="registration-form__cancel"
              to={COMPANY_ROUTES.registrations}
            >
              Cancelar
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}

async function submitRegistration(
  formType: RegistrationFormType,
  values: FormData,
  isAutomotive: boolean,
) {
  if (formType === "customer") {
    await operationsApi.createCustomer({
      name: formValue(values, "name"),
      email: formValue(values, "email"),
      phone: formValue(values, "phone"),
      document: formValue(values, "document"),
      address: formValue(values, "address"),
      number: formValue(values, "number"),
      neighborhood: formValue(values, "neighborhood"),
      city: formValue(values, "city"),
      vehiclePlate: formValue(values, "vehiclePlate").toUpperCase(),
      vehicleMake: formValue(values, "vehicleMake"),
      vehicleModel: formValue(values, "vehicleModel"),
      vehicleYear: formValue(values, "vehicleYear"),
      vehicleColor: formValue(values, "vehicleColor"),
      notes: formValue(values, "notes"),
    });
    return;
  }

  if (formType === "finance") {
    const input: FinanceEntryInput = {
      kind: choice(values, "kind", ["income", "expense"], "tipo"),
      customerId: formValue(values, "customerId") || null,
      counterparty: formValue(values, "counterparty"),
      description: formValue(values, "description"),
      category: choice(
        values,
        "category",
        ["service", "parts", "transport", "utilities", "other"],
        "categoria",
      ),
      amount: Number(formValue(values, "amount")),
      dueDate: formValue(values, "dueDate"),
      paymentMethod: optionalChoice(
        values,
        "paymentMethod",
        ["pix", "cash", "card", "transfer", "boleto"],
        "forma de pagamento",
      ),
      serviceOrder: formValue(values, "serviceOrder") || null,
    };
    await operationsApi.createFinancialEntry(input);
    return;
  }

  if (formType === "serviceOrder") {
    await operationsApi.createServiceOrder({
      customerId: formValue(values, "customerId"),
      phone: formValue(values, "phone"),
      serviceType: choice(
        values,
        "serviceType",
        isAutomotive
          ? [
              "window_film",
              "windshield_replacement",
              "multimedia_installation",
              "alarm_lock_installation",
              "hitch_cover_installation",
              "power_window_installation",
              "other_automotive",
            ]
          : ["installation", "preventive", "corrective", "cleaning", "repair"],
        "tipo de serviço",
      ),
      equipment: formValue(values, "equipment"),
      address: formValue(values, "address"),
      date: formValue(values, "date"),
      priority: choice(
        values,
        "priority",
        ["normal", "high", "urgent"],
        "prioridade",
      ),
      problem: formValue(values, "problem"),
    });
    return;
  }

  if (formType === "appointment") {
    await operationsApi.createAppointment({
      customerId: formValue(values, "customerId"),
      service: formValue(values, "service"),
      date: formValue(values, "date"),
      time: formValue(values, "time"),
      recurrence: choice(
        values,
        "recurrence",
        [
          "none",
          "every_15_days",
          "every_30_days",
          "every_3_months",
          "every_6_months",
        ],
        "recorrência",
      ),
      technician: formValue(values, "technician"),
      address: formValue(values, "address"),
      notes: formValue(values, "notes"),
    });
    return;
  }

  await operationsApi.createInventoryItem({
    name: formValue(values, "name"),
    category: choice(
      values,
      "category",
      isAutomotive
        ? ["automotive", "other"]
        : ["refrigerant", "electrical", "piping", "insulation", "other"],
      "categoria",
    ),
    unit: choice(
      values,
      "unit",
      ["unit", "meter", "kilogram", "liter"],
      "unidade",
    ),
    quantity: Number(formValue(values, "quantity")),
    minimum: Number(formValue(values, "minimum")),
    supplier: formValue(values, "supplier"),
  });
}

function customerOptionLabel(customer: Customer, isAutomotive: boolean) {
  if (!isAutomotive) {
    return customer.name;
  }

  const vehicleDetails = [
    customer.vehiclePlate,
    [customer.vehicleMake, customer.vehicleModel].filter(Boolean).join(" "),
  ].filter(Boolean);
  return vehicleDetails.length
    ? `${customer.name} · ${vehicleDetails.join(" · ")}`
    : customer.name;
}

function formValue(values: FormData, name: string) {
  const value = values.get(name);
  return typeof value === "string" ? value : "";
}

function choice<T extends string>(
  values: FormData,
  name: string,
  options: readonly T[],
  label: string,
): T {
  const value = formValue(values, name);
  const selected = options.find((option) => option === value);
  if (!selected) {
    throw new Error(`Selecione uma opção válida para ${label}.`);
  }
  return selected;
}

function optionalChoice<T extends string>(
  values: FormData,
  name: string,
  options: readonly T[],
  label: string,
) {
  const value = formValue(values, name);
  return value ? choice(values, name, options, label) : null;
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message;
  }
  return "Não foi possível concluir o cadastro.";
}
