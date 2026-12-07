import {
  useEffect,
  useRef,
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
  type InventoryItem,
  type ServiceOrder,
} from "../../services/operationsApi";
import { teamApi, type TeamEmployee } from "../../services/teamApi";
import {
  COMPANY_ROUTES,
  type RegistrationFormType,
} from "../../types/navigation";
import type { CompanySegment } from "../../types/companySegment";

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
      kind: "service-order-select";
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

const aestheticProcedureOptions = [
  { value: "skin_cleansing", label: "Limpeza de pele" },
  { value: "facial_treatment", label: "Tratamento facial" },
  { value: "body_treatment", label: "Tratamento corporal" },
  { value: "massage", label: "Massagem" },
  { value: "hair_removal", label: "Depilação" },
  { value: "other_aesthetic", label: "Outro procedimento" },
] as const;

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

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
      {
        name: "serviceOrderId",
        label: "Ordem de serviço (opcional)",
        kind: "service-order-select",
        when: { field: "kind", value: "income" },
      },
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
      { name: "scheduledTime", label: "Horário previsto (opcional)", kind: "input", type: "time" },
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
        label: "Problema relatado (opcional)",
        kind: "textarea",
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
    description: "Adicione o custo unitário do item e configure a quantidade mínima.",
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
      { name: "unitCost", label: "Custo unitário (R$)", kind: "input", type: "number", min: 0, step: "0.01", required: true },
      { name: "minimum", label: "Estoque mínimo", kind: "input", type: "number", min: 0, step: "0.01", required: true },
      { name: "supplier", label: "Fornecedor (opcional)", kind: "input", type: "text" },
    ],
  },
};

function getFormDefinition(
  formType: RegistrationFormType,
  segment: CompanySegment,
): FormDefinition {
  const definition = formDefinitions[formType];
  const isAutomotive = segment === "automotive";
  const isAesthetics = segment === "aesthetics";
  if (isAesthetics) {
    if (formType === "customer") {
      return {
        ...definition,
        eyebrow: "Cadastro de clientes",
        title: "Novo cliente",
        description:
          "Cadastre os dados de contato dos clientes da clínica.",
        fields: definition.fields.map((field) =>
          field.name === "name" ? { ...field, label: "Nome completo" } : field,
        ),
      };
    }

    if (formType === "serviceOrder") {
      return {
        eyebrow: "Procedimentos da clínica",
        title: "Registrar procedimento",
        description:
          "Registre o procedimento e as observações do atendimento.",
        fields: [
          {
            name: "customerId",
            label: "Cliente",
            kind: "customer-select",
            required: true,
          },
          {
            name: "serviceType",
            label: "Procedimento",
            kind: "select",
            required: true,
            options: [...aestheticProcedureOptions],
          },
          {
            name: "date",
            label: "Data do procedimento",
            kind: "input",
            type: "date",
          },
          {
            name: "scheduledTime",
            label: "Horário previsto (opcional)",
            kind: "input",
            type: "time",
          },
          {
            name: "problem",
            label: "Observações",
            kind: "textarea",
            placeholder: "Informações adicionais sobre o atendimento",
          },
        ],
      };
    }

    if (formType === "appointment") {
      return {
        ...definition,
        eyebrow: "Agenda da clínica",
        description:
          "Organize os horários da clínica e da equipe de profissionais.",
        fields: definition.fields.map((field) => {
          if (field.name === "service") {
            return {
              name: "service",
              label: "Procedimento",
              kind: "select" as const,
              required: true,
              options: [...aestheticProcedureOptions],
            };
          }
          if (field.name === "technician") {
            return { ...field, label: "Profissional responsável" };
          }
          if (field.name === "address") {
            return { ...field, label: "Sala ou unidade" };
          }
          if (field.name === "notes") {
            return {
              ...field,
              placeholder: "Observações para o atendimento",
            };
          }
          return field;
        }),
      };
    }

    if (formType === "finance") {
      return {
        ...definition,
        description:
          "Registre os recebimentos de procedimentos e as despesas da clínica.",
        fields: definition.fields.map((field) => {
          if (field.name === "category" && field.kind === "select") {
            return {
              ...field,
              options: field.options.map((option) =>
                option.value === "service"
                  ? { ...option, label: "Procedimentos" }
                  : option.value === "parts"
                    ? { ...option, label: "Produtos e insumos" }
                    : option,
              ),
            };
          }
          if (field.name === "serviceOrderId") {
            return { ...field, label: "Procedimento vinculado (opcional)" };
          }
          return field;
        }),
      };
    }

    return {
      ...definition,
      eyebrow: "Produtos e insumos",
      title: "Cadastrar produto ou insumo",
      description:
        "Controle produtos, materiais e quantidades disponíveis na clínica.",
      fields: definition.fields.map((field) => {
        if (field.name === "name") {
          return { ...field, label: "Produto ou insumo" };
        }
        if (field.name === "category" && field.kind === "select") {
          return {
            ...field,
            options: [{ value: "other", label: "Produtos e insumos" }],
          };
        }
        if (field.name === "supplier") {
          return { ...field, label: "Fornecedor (opcional)" };
        }
        return field;
      }),
    };
  }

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
      fields: definition.fields
        .filter(
          (field) => !["phone", "address", "equipment"].includes(field.name),
        )
        .map((field) => {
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
          if (field.name === "date" || field.name === "problem") {
            return { ...field, required: false };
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
      fields: [
        ...definition.fields.map((field) =>
          field.name === "customerId"
            ? { ...field, label: "Cliente / veículo" }
            : field,
        ),
        {
          name: "serviceDate",
          label: "Data do serviço",
          kind: "input",
          type: "date",
          when: { field: "kind", value: "income" },
        },
      ],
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
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState("");
  const [serviceOrders, setServiceOrders] = useState<ServiceOrder[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [financeOptionsLoading, setFinanceOptionsLoading] = useState(false);
  const [financeOptionsError, setFinanceOptionsError] = useState("");
  const [materialRows, setMaterialRows] = useState<number[]>([]);
  const nextMaterialRowId = useRef(0);
  const [financeKind, setFinanceKind] = useState<"income" | "expense">("income");
  const [financeCategory, setFinanceCategory] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedFinanceCustomerId, setSelectedFinanceCustomerId] = useState("");
  const [orderPhone, setOrderPhone] = useState("");
  const [orderAddress, setOrderAddress] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const [employees, setEmployees] = useState<TeamEmployee[]>([]);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [teamReady, setTeamReady] = useState(false);
  const [teamError, setTeamError] = useState("");
  const [teamNotice, setTeamNotice] = useState("");
  const [teamSkipped, setTeamSkipped] = useState(false);
  const [teamRevision, setTeamRevision] = useState(0);
  const definition = getFormDefinition(formType, sessionUser.company.segment);
  const needsFinanceOptions =
    formType === "finance" && financeKind === "income";
  const needsCustomers =
    (formType === "finance" && financeKind === "income") ||
    formType === "serviceOrder" ||
    formType === "appointment";
  const needsTeam = formType === "serviceOrder" && sessionUser.company.segment === "climatization";

  useEffect(() => {
    if (!needsTeam) return;
    let active = true;
    setTeamReady(false);
    setTeamError("");
    setTeamSkipped(false);
    teamApi.management()
      .then((team) => {
        if (active) {
          setEmployees(team.employees.filter((employee) => employee.status === "active"));
          setTeamReady(true);
        }
      })
      .catch((requestError: unknown) => {
        if (active) setTeamError(getErrorMessage(requestError));
      });
    return () => { active = false; };
  }, [needsTeam, teamRevision]);

  useEffect(() => {
    if (!needsTeam || !teamReady) return;
    const activeIds = new Set(employees.map((employee) => employee.id));
    const validSelection = selectedEmployeeIds.filter((id) => activeIds.has(id));
    if (validSelection.length !== selectedEmployeeIds.length) {
      setSelectedEmployeeIds(validSelection);
      setTeamNotice("Funcionários que não estão mais ativos foram removidos da seleção.");
    }
  }, [employees, needsTeam, selectedEmployeeIds, teamReady]);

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

  useEffect(() => {
    if (!needsFinanceOptions) {
      setServiceOrders([]);
      setInventoryItems([]);
      setFinanceOptionsError("");
      setFinanceOptionsLoading(false);
      setMaterialRows([]);
      return;
    }

    let active = true;
    setFinanceOptionsLoading(true);
    setFinanceOptionsError("");
    Promise.all([
      operationsApi.getServiceOrders(),
      operationsApi.getInventoryItems(),
    ])
      .then(([orders, items]) => {
        if (active) {
          setServiceOrders(orders);
          setInventoryItems(items);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setFinanceOptionsError(getErrorMessage(requestError));
        }
      })
      .finally(() => {
        if (active) setFinanceOptionsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [needsFinanceOptions]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setSubmitting(true);
    setSubmitted(false);
    setError("");

    try {
      if (
        formType === "finance" &&
        financeKind === "income" &&
        isAutomotive &&
        !selectedFinanceCustomerId
      ) {
        throw new Error("Busque e selecione o cliente pelo nome ou pela placa.");
      }
      if (
        formType === "finance" &&
        financeKind === "income" &&
        isAutomotive &&
        financeCategory === "service" &&
        !formValue(values, "serviceDate")
      ) {
        throw new Error("Informe a data do serviço.");
      }
      await submitRegistration(
        formType,
        values,
        sessionUser.company.segment,
        materialRows,
        selectedEmployeeIds,
      );
      form.reset();
      setFinanceKind("income");
      setFinanceCategory("");
      setMaterialRows([]);
      setCustomerSearch("");
      setSelectedFinanceCustomerId("");
      setOrderPhone("");
      setOrderAddress("");
      setScheduledTime("");
      setSelectedEmployeeIds([]);
      setTeamNotice("");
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
            const serviceDateRequired =
              formType === "finance" &&
              isAutomotive &&
              financeKind === "income" &&
              financeCategory === "service" &&
              field.name === "serviceDate";
            const fieldRequired = Boolean(
              field.required || serviceDateRequired ||
              (formType === "serviceOrder" && field.name === "date" && scheduledTime),
            );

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
                      if (field.name === "category") {
                        setFinanceCategory(event.target.value);
                      }
                    }}
                    required={fieldRequired}
                  >
                    <option value="">Selecione</option>
                    {field.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : field.kind === "customer-select" ? (
                  formType === "finance" && isAutomotive ? (
                    <div className="customer-picker">
                      <input
                        autoComplete="off"
                        disabled={customersLoading || customers.length === 0}
                        id={fieldId}
                        onChange={(event) => {
                          setCustomerSearch(event.target.value);
                          setSelectedFinanceCustomerId("");
                        }}
                        placeholder={
                          customersLoading
                            ? "Carregando clientes..."
                            : customers.length
                              ? "Digite o nome ou a placa"
                              : "Cadastre um cliente primeiro"
                        }
                        required={fieldRequired}
                        type="search"
                        value={customerSearch}
                      />
                      <input
                        name={field.name}
                        type="hidden"
                        value={selectedFinanceCustomerId}
                      />
                      {customerSearch && !selectedFinanceCustomerId ? (
                        <CustomerSearchResults
                          customers={customers}
                          query={customerSearch}
                          onSelect={(customer) => {
                            setSelectedFinanceCustomerId(customer.id);
                            setCustomerSearch(
                              customerOptionLabel(customer, true),
                            );
                          }}
                        />
                      ) : null}
                    </div>
                  ) : (
                    <select
                      defaultValue=""
                      disabled={customersLoading || customers.length === 0}
                      id={fieldId}
                      name={field.name}
                      onChange={(event) => {
                        if (formType === "serviceOrder" && !isAutomotive && !isAesthetics) {
                          const customer = customers.find((item) => item.id === event.target.value);
                          setOrderPhone(customer?.phone ?? "");
                          setOrderAddress(customer
                            ? [customer.address, customer.number, customer.neighborhood, customer.city]
                              .map((part) => part.trim()).filter(Boolean).join(", ")
                            : "");
                        }
                      }}
                      required={fieldRequired}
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
                  )
                ) : field.kind === "service-order-select" ? (
                  <select
                    defaultValue=""
                    disabled={financeOptionsLoading}
                    id={fieldId}
                    name={field.name}
                  >
                    <option value="">
                      {financeOptionsLoading
                        ? isAesthetics
                          ? "Carregando procedimentos..."
                          : "Carregando ordens..."
                        : isAesthetics
                          ? "Sem procedimento vinculado"
                          : "Sem vínculo com uma OS"}
                    </option>
                    {serviceOrders.map((order) => (
                      <option key={order.id} value={order.id}>
                        {isAesthetics
                          ? `${order.number} · ${order.customerName} · ${aestheticProcedureLabel(order.serviceType)}`
                          : `${order.number} · ${order.customerName} · ${order.equipment}`}
                      </option>
                    ))}
                  </select>
                ) : field.kind === "textarea" ? (
                  <textarea
                    id={fieldId}
                    name={field.name}
                    placeholder={field.placeholder}
                    required={fieldRequired}
                    rows={field.rows ?? 4}
                  />
                ) : (
                  <input
                    id={fieldId}
                    key={`${formType}-${field.name}`}
                    min={field.min}
                    name={field.name}
                    onChange={(event) => {
                      if (formType !== "serviceOrder") return;
                      if (field.name === "phone") setOrderPhone(event.target.value);
                      if (field.name === "address") setOrderAddress(event.target.value);
                      if (field.name === "scheduledTime") setScheduledTime(event.target.value);
                    }}
                    placeholder={field.placeholder}
                    required={fieldRequired}
                    defaultValue={
                      formType === "finance" &&
                      isAutomotive &&
                      field.name === "serviceDate"
                        ? todayDateInputValue()
                        : undefined
                    }
                    step={field.step}
                    maxLength={field.maxLength}
                    type={field.type}
                    value={formType === "serviceOrder"
                      ? field.name === "phone" ? orderPhone
                        : field.name === "address" ? orderAddress
                          : field.name === "scheduledTime" ? scheduledTime
                            : undefined
                      : undefined}
                  />
                )}
              </label>
            );
          })}

          {needsTeam ? (
            <fieldset className="registration-materials registration-employees">
              <legend>Funcionários responsáveis (opcional)</legend>
              <p>Selecione quem receberá esta ordem no Portal da Equipe.</p>
              {teamNotice ? <p role="status">{teamNotice}</p> : null}
              {teamError ? (
                <>
                  <p className="registration-form__error" role="alert">{teamError}</p>
                  <button className="registration-materials__add" onClick={() => setTeamRevision((value) => value + 1)} type="button">
                    Tentar carregar equipe novamente
                  </button>
                  <button className="registration-materials__add" onClick={() => {
                    setSelectedEmployeeIds([]);
                    setEmployees([]);
                    setTeamError("");
                    setTeamNotice("");
                    setTeamSkipped(true);
                    setTeamReady(true);
                  }} type="button">
                    Continuar sem atribuir funcionários
                  </button>
                </>
              ) : !teamReady ? <p role="status">Carregando equipe...</p> : teamSkipped ? (
                <p role="status">A lista não foi carregada. Esta ordem será criada sem responsáveis.</p>
              ) : employees.length === 0 ? (
                <p>Nenhum funcionário ativo. <Link to={COMPANY_ROUTES.team}>Gerenciar equipe</Link></p>
              ) : (
                <>
                  <div className="registration-employees__list">
                    {employees.map((employee) => (
                      <label key={employee.id}>
                        <input
                          checked={selectedEmployeeIds.includes(employee.id)}
                          disabled={!selectedEmployeeIds.includes(employee.id) && selectedEmployeeIds.length >= 50}
                          onChange={(event) => setSelectedEmployeeIds((current) =>
                            event.target.checked
                              ? [...current, employee.id]
                              : current.filter((id) => id !== employee.id))
                          }
                          type="checkbox"
                        />
                        <span>{employee.name} · {employee.jobTitle}</span>
                      </label>
                    ))}
                  </div>
                  <p>{selectedEmployeeIds.length} selecionado(s) · máximo de 50</p>
                </>
              )}
              {teamReady ? (
                <button className="registration-materials__add" disabled={submitting} onClick={() => {
                  setTeamNotice("");
                  setTeamRevision((value) => value + 1);
                }} type="button">
                  Atualizar lista de funcionários
                </button>
              ) : null}
            </fieldset>
          ) : null}

          {formType === "finance" && financeKind === "income" ? (
            <fieldset className="registration-materials">
              <legend>
                {isAesthetics
                  ? "Produtos e insumos usados neste procedimento (opcional)"
                  : "Materiais usados nesta ordem (opcional)"}
              </legend>
              <p>
                O custo é calculado pelo valor unitário cadastrado e a quantidade
                utilizada será descontada do estoque.
              </p>
              {financeOptionsError ? (
                <p className="registration-form__error" role="alert">
                  {financeOptionsError}
                </p>
              ) : null}
              {materialRows.map((rowId) => (
                <div className="registration-material-row" key={rowId}>
                  <label htmlFor={`material-item-${rowId}`}>
                    <span>{isAesthetics ? "Produto ou insumo" : "Material"}</span>
                    <select
                      defaultValue=""
                      disabled={financeOptionsLoading || inventoryItems.length === 0}
                      id={`material-item-${rowId}`}
                      name={`materialItem-${rowId}`}
                    >
                      <option value="">
                        {inventoryItems.length
                          ? "Selecione um item"
                          : "Nenhum item cadastrado"}
                      </option>
                      {inventoryItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} · {currency.format(item.unitCost)} / {inventoryUnitLabel(item.unit)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label htmlFor={`material-quantity-${rowId}`}>
                    <span>Quantidade usada</span>
                    <input
                      id={`material-quantity-${rowId}`}
                      min="0.001"
                      name={`materialQuantity-${rowId}`}
                      step="0.001"
                      type="number"
                    />
                  </label>
                  <button
                    className="registration-material-row__remove"
                    onClick={() =>
                      setMaterialRows((current) =>
                        current.filter((id) => id !== rowId),
                      )
                    }
                    type="button"
                  >
                    Remover
                  </button>
                </div>
              ))}
              <button
                className="registration-materials__add"
                disabled={financeOptionsLoading || inventoryItems.length === 0}
                onClick={() => {
                  const id = nextMaterialRowId.current;
                  nextMaterialRowId.current += 1;
                  setMaterialRows((current) => [...current, id]);
                }}
                type="button"
              >
                {isAesthetics
                  ? "Adicionar produto ou insumo usado"
                  : "Adicionar material usado"}
              </button>
            </fieldset>
          ) : null}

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
                (needsTeam && !teamReady) ||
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
  segment: CompanySegment,
  materialRows: number[],
  employeeIds: string[],
) {
  const isAutomotive = segment === "automotive";
  const isAesthetics = segment === "aesthetics";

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
    const materials = materialRows.flatMap((rowId) => {
      const itemId = formValue(values, `materialItem-${rowId}`);
      const rawQuantity = formValue(values, `materialQuantity-${rowId}`);
      if (!itemId && !rawQuantity) return [];
      const quantity = Number(rawQuantity);
      if (!itemId || !Number.isFinite(quantity) || quantity <= 0) {
        throw new Error("Complete o material e a quantidade utilizada.");
      }
      return [{ itemId, quantity }];
    });
    const serviceOrderId = formValue(values, "serviceOrderId") || null;
    if (materials.length > 0 && !serviceOrderId) {
        throw new Error(
          isAesthetics
            ? "Vincule um procedimento para registrar os insumos utilizados."
            : "Selecione a ordem de serviço dos materiais utilizados.",
        );
    }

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
      serviceDate: formValue(values, "serviceDate") || null,
      paymentMethod: optionalChoice(
        values,
        "paymentMethod",
        ["pix", "cash", "card", "transfer", "boleto"],
        "forma de pagamento",
      ),
      serviceOrderId,
      materials,
    };
    await operationsApi.createFinancialEntry(input);
    return;
  }

  if (formType === "serviceOrder") {
    await operationsApi.createServiceOrder({
      customerId: formValue(values, "customerId"),
      employeeIds: !isAutomotive && !isAesthetics ? employeeIds : undefined,
      phone: formValue(values, "phone") || undefined,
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
          : isAesthetics
            ? [
                "skin_cleansing",
                "facial_treatment",
                "body_treatment",
                "massage",
                "hair_removal",
                "other_aesthetic",
              ]
            : ["installation", "preventive", "corrective", "cleaning", "repair"],
        "tipo de serviço",
      ),
      equipment: formValue(values, "equipment") || undefined,
      address: formValue(values, "address") || undefined,
      date: formValue(values, "date") || undefined,
      scheduledTime: formValue(values, "scheduledTime") || undefined,
      priority: isAesthetics
        ? "normal"
        : choice(
            values,
            "priority",
            ["normal", "high", "urgent"],
            "prioridade",
          ),
      problem: formValue(values, "problem") || undefined,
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
        : isAesthetics
          ? ["other"]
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
    unitCost: Number(formValue(values, "unitCost")),
    supplier: formValue(values, "supplier"),
  });
}

function aestheticProcedureLabel(serviceType: ServiceOrder["serviceType"]) {
  const labels: Partial<Record<ServiceOrder["serviceType"], string>> = {
    skin_cleansing: "Limpeza de pele",
    facial_treatment: "Tratamento facial",
    body_treatment: "Tratamento corporal",
    massage: "Massagem",
    hair_removal: "Depilação",
    other_aesthetic: "Outro procedimento",
  };
  return labels[serviceType] ?? "Procedimento";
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

function CustomerSearchResults({
  customers,
  query,
  onSelect,
}: {
  customers: Customer[];
  query: string;
  onSelect: (customer: Customer) => void;
}) {
  const normalizedQuery = normalizeCustomerSearch(query);
  const normalizedPlateQuery = query.toLocaleUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!normalizedQuery && !normalizedPlateQuery) {
    return (
      <div className="customer-picker__results">
        <p role="status">Digite o nome ou a placa para pesquisar.</p>
      </div>
    );
  }
  const matchingCustomers = customers.filter(
    (customer) =>
      normalizeCustomerSearch(customer.name).includes(normalizedQuery) ||
      (normalizedPlateQuery.length > 0 &&
        customer.vehiclePlate
          .toLocaleUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .includes(normalizedPlateQuery)),
  );
  const visibleCustomers = matchingCustomers.slice(0, 8);

  return (
    <div className="customer-picker__results">
      {visibleCustomers.length ? (
        <>
          <ul>
            {visibleCustomers.map((customer) => (
              <li key={customer.id}>
                <button
                  onClick={() => onSelect(customer)}
                  type="button"
                >
                  {customerOptionLabel(customer, true)}
                </button>
              </li>
            ))}
          </ul>
          {matchingCustomers.length > visibleCustomers.length ? (
            <p role="status">
              Digite mais para refinar ({matchingCustomers.length} resultados).
            </p>
          ) : null}
        </>
      ) : (
        <p role="status">Nenhum cliente encontrado por esse nome ou placa.</p>
      )}
    </div>
  );
}

function normalizeCustomerSearch(value: string) {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

function todayDateInputValue() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

function formValue(values: FormData, name: string) {
  const value = values.get(name);
  return typeof value === "string" ? value : "";
}

function inventoryUnitLabel(unit: InventoryItem["unit"]) {
  const labels: Record<InventoryItem["unit"], string> = {
    unit: "un.",
    meter: "m",
    kilogram: "kg",
    liter: "L",
  };
  return labels[unit];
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
