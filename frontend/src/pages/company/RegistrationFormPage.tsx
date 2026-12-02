import { useState, type FormEvent, type InputHTMLAttributes } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/Button";
import { PageHeader } from "../../components/PageHeader";
import {
  COMPANY_ROUTES,
  type RegistrationFormType,
} from "../../types/navigation";

type InputType = NonNullable<InputHTMLAttributes<HTMLInputElement>["type"]>;

type FormField =
  | {
      name: string;
      label: string;
      kind: "input";
      type: InputType;
      required?: boolean;
      placeholder?: string;
      min?: number;
      step?: string;
    }
  | {
      name: string;
      label: string;
      kind: "select";
      options: Array<{ value: string; label: string }>;
      required?: boolean;
    }
  | {
      name: string;
      label: string;
      kind: "textarea";
      required?: boolean;
      placeholder?: string;
      rows?: number;
    };

type FormDefinition = {
  eyebrow: string;
  title: string;
  description: string;
  fields: FormField[];
};

const formDefinitions: Record<RegistrationFormType, FormDefinition> = {
  customer: {
    eyebrow: "Cadastro de clientes",
    title: "Novo cliente",
    description: "Adicione os dados de contato e atendimento do cliente.",
    fields: [
      { name: "name", label: "Nome ou empresa", kind: "input", type: "text", required: true },
      { name: "email", label: "E-mail", kind: "input", type: "email", required: true },
      { name: "phone", label: "Telefone", kind: "input", type: "tel", required: true },
      { name: "document", label: "CPF ou CNPJ", kind: "input", type: "text" },
      { name: "address", label: "Endereço", kind: "input", type: "text", required: true },
      { name: "number", label: "Número", kind: "input", type: "text", required: true },
      { name: "neighborhood", label: "Bairro", kind: "input", type: "text" },
      { name: "city", label: "Cidade", kind: "input", type: "text", required: true },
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
      { name: "counterparty", label: "Cliente ou fornecedor", kind: "input", type: "text", required: true },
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
      { name: "client", label: "Cliente", kind: "input", type: "text", required: true },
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
    description: "Programe uma visita técnica para o cliente.",
    fields: [
      { name: "client", label: "Cliente", kind: "input", type: "text", required: true },
      { name: "service", label: "Serviço", kind: "input", type: "text", required: true },
      { name: "date", label: "Data", kind: "input", type: "date", required: true },
      { name: "time", label: "Horário", kind: "input", type: "time", required: true },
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

export function RegistrationFormPage({
  formType,
}: {
  formType: RegistrationFormType;
}) {
  const [submitted, setSubmitted] = useState(false);
  const definition = formDefinitions[formType];

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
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
          {definition.fields.map((field) => {
            const fieldId = `registration-${formType}-${field.name}`;

            return (
              <label className="registration-form__field" htmlFor={fieldId} key={field.name}>
                <span>{field.label}</span>
                {field.kind === "select" ? (
                  <select
                    id={fieldId}
                    name={field.name}
                    required={field.required}
                  >
                    <option value="">Selecione</option>
                    {field.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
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
                    type={field.type}
                  />
                )}
              </label>
            );
          })}

          {submitted ? (
            <p className="registration-form__feedback" role="status">
              Formulário validado para demonstração. Nenhum dado foi salvo ou
              enviado; a integração será feita quando houver backend.
            </p>
          ) : null}

          <div className="registration-form__actions">
            <Button type="submit">Concluir cadastro</Button>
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
