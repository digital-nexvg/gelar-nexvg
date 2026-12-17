import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useParams, useOutletContext } from "react-router-dom";
import { PageHeader } from "../../components/PageHeader";
import { ApiError, type CompanySessionUser } from "../../services/api";
import {
  operationsApi,
  type Customer,
  type CustomerServiceHistory,
  type ServiceOrder,
} from "../../services/operationsApi";
import { COMPANY_ROUTES } from "../../types/navigation";
import "../../styles/customers.css";

const PAGE_SIZE = 15;

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const serviceLabels: Partial<Record<ServiceOrder["serviceType"], string>> = {
  installation: "Instalação",
  preventive: "Manutenção preventiva",
  corrective: "Manutenção corretiva",
  cleaning: "Higienização",
  repair: "Reparo",
  window_film: "Instalação de insulfilm",
  windshield_replacement: "Troca de para-brisa",
  multimedia_installation: "Instalação de multimídia",
  alarm_lock_installation: "Instalação de alarmes e travas",
  hitch_cover_installation: "Instalação de engates e capotas",
  power_window_installation: "Instalação de vidro elétrico",
  other_automotive: "Outro serviço automotivo",
  skin_cleansing: "Limpeza de pele",
  facial_treatment: "Tratamento facial",
  body_treatment: "Tratamento corporal",
  massage: "Massagem",
  hair_removal: "Depilação",
  other_aesthetic: "Outro procedimento",
};

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function normalizeSearch(value: string) {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

function vehicleSummary(customer: Customer) {
  return [
    customer.vehiclePlate,
    [customer.vehicleMake, customer.vehicleModel].filter(Boolean).join(" "),
    customer.vehicleYear,
    customer.vehicleColor,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function CustomersPage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const { customerId } = useParams();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<CustomerServiceHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editNotice, setEditNotice] = useState("");

  useEffect(() => {
    let active = true;
    operationsApi
      .getCustomers()
      .then((result) => {
        if (active) setCustomers(result);
      })
      .catch((requestError: unknown) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedCustomer = customers.find(
    (customer) => customer.id === customerId,
  );

  useEffect(() => {
    if (!selectedCustomer) {
      setHistory([]);
      return;
    }

    let active = true;
    setHistoryLoading(true);
    setError("");
    operationsApi
      .getCustomerServiceHistory(selectedCustomer.id)
      .then((result) => {
        if (active) setHistory(result);
      })
      .catch((requestError: unknown) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedCustomer]);

  useEffect(() => {
    setEditing(false);
    setEditError("");
    setEditNotice("");
  }, [customerId]);

  async function handleUpdateCustomer(
    event: FormEvent<HTMLFormElement>,
    customer: Customer,
  ) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setSaving(true);
    setEditError("");
    setEditNotice("");
    try {
      const updated = await operationsApi.updateCustomer(customer.id, {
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
      setCustomers((current) =>
        current.map((item) => item.id === updated.id ? updated : item),
      );
      setEditing(false);
      setEditNotice("Informações atualizadas com sucesso.");
    } catch (requestError) {
      setEditError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  const filteredCustomers = useMemo(() => {
    const search = normalizeSearch(query);
    const plateSearch = query.toLocaleUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!search) return customers;
    return customers.filter((customer) =>
      [
        customer.name,
        customer.email,
        customer.phone,
      ].some((value) => normalizeSearch(value).includes(search)) ||
      customer.vehiclePlate
        .toLocaleUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .includes(plateSearch),
    );
  }, [customers, query]);

  const pageCount = Math.ceil(filteredCustomers.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(pageCount, 1));
  const pageCustomers = filteredCustomers.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  if (customerId) {
    if (loading) {
      return <p className="customers-message" role="status">Carregando cadastro do cliente...</p>;
    }
    if (!selectedCustomer) {
      return (
        <div className="module-page">
          <PageHeader
            eyebrow="Cadastro do cliente"
            title="Cliente não encontrado"
            description="Este cadastro não existe ou não pertence à empresa."
            actions={
              <Link className="customers-back-link" to={COMPANY_ROUTES.customers}>
                Voltar para clientes
              </Link>
            }
          />
          {error ? (
            <p className="customers-message customers-message--error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      );
    }

    return (
      <div className="module-page">
        <PageHeader
          eyebrow={isAutomotive ? "Cadastro do cliente e veículo" : "Cadastro do cliente"}
          title={selectedCustomer.name}
          description={vehicleSummary(selectedCustomer) || selectedCustomer.email || selectedCustomer.phone || "Dados do cliente"}
          actions={
            <div className="customer-detail-actions">
              <button
                type="button"
                className="customers-edit-link"
                onClick={() => {
                  setEditError("");
                  setEditNotice("");
                  setEditing((current) => !current);
                }}
              >
                {editing ? "Cancelar edição" : "Editar informações"}
              </button>
              <Link className="customers-back-link" to={COMPANY_ROUTES.customers}>
                Voltar para clientes
              </Link>
            </div>
          }
        />
        {editNotice ? (
          <p className="customers-message customers-message--success" role="status">{editNotice}</p>
        ) : null}
        {editing ? (
          <section className="panel customer-edit-panel" aria-labelledby="customer-edit-title">
            <div className="panel__heading">
              <div>
                <h2 id="customer-edit-title">Editar cliente</h2>
                <p>Altere apenas as informações necessárias e salve as mudanças.</p>
              </div>
            </div>
            {editError ? (
              <p className="customers-message customers-message--error" role="alert">{editError}</p>
            ) : null}
            <form
              className="customer-edit-form"
              onSubmit={(event) => handleUpdateCustomer(event, selectedCustomer)}
            >
              <label htmlFor="edit-name">
                <span>{isAesthetics ? "Nome completo" : isAutomotive ? "Nome do cliente" : "Nome da empresa"}</span>
                <input id="edit-name" name="name" type="text" required maxLength={120} defaultValue={selectedCustomer.name} />
              </label>
              <label htmlFor="edit-email">
                <span>E-mail</span>
                <input id="edit-email" name="email" type="email" maxLength={254} defaultValue={selectedCustomer.email} />
              </label>
              <label htmlFor="edit-phone">
                <span>Telefone</span>
                <input id="edit-phone" name="phone" type="tel" maxLength={30} defaultValue={selectedCustomer.phone} />
              </label>
              <label htmlFor="edit-document">
                <span>CPF ou CNPJ</span>
                <input id="edit-document" name="document" type="text" maxLength={30} defaultValue={selectedCustomer.document} />
              </label>
              <label htmlFor="edit-address">
                <span>Endereço</span>
                <input id="edit-address" name="address" type="text" maxLength={160} defaultValue={selectedCustomer.address} />
              </label>
              <label htmlFor="edit-number">
                <span>Número</span>
                <input id="edit-number" name="number" type="text" maxLength={30} defaultValue={selectedCustomer.number} />
              </label>
              <label htmlFor="edit-neighborhood">
                <span>Bairro</span>
                <input id="edit-neighborhood" name="neighborhood" type="text" maxLength={100} defaultValue={selectedCustomer.neighborhood} />
              </label>
              <label htmlFor="edit-city">
                <span>Cidade</span>
                <input id="edit-city" name="city" type="text" maxLength={100} defaultValue={selectedCustomer.city} />
              </label>
              {isAutomotive ? (
                <>
                  <label htmlFor="edit-vehiclePlate">
                    <span>Placa</span>
                    <input id="edit-vehiclePlate" name="vehiclePlate" type="text" maxLength={10} defaultValue={selectedCustomer.vehiclePlate} />
                  </label>
                  <label htmlFor="edit-vehicleMake">
                    <span>Marca do veículo</span>
                    <input id="edit-vehicleMake" name="vehicleMake" type="text" maxLength={80} defaultValue={selectedCustomer.vehicleMake} />
                  </label>
                  <label htmlFor="edit-vehicleModel">
                    <span>Modelo</span>
                    <input id="edit-vehicleModel" name="vehicleModel" type="text" maxLength={100} defaultValue={selectedCustomer.vehicleModel} />
                  </label>
                  <label htmlFor="edit-vehicleYear">
                    <span>Ano/modelo</span>
                    <input id="edit-vehicleYear" name="vehicleYear" type="text" maxLength={10} defaultValue={selectedCustomer.vehicleYear} />
                  </label>
                  <label htmlFor="edit-vehicleColor">
                    <span>Cor</span>
                    <input id="edit-vehicleColor" name="vehicleColor" type="text" maxLength={50} defaultValue={selectedCustomer.vehicleColor} />
                  </label>
                </>
              ) : null}
              <label className="customer-edit-form__notes" htmlFor="edit-notes">
                <span>Observações</span>
                <textarea id="edit-notes" name="notes" maxLength={1000} rows={3} defaultValue={selectedCustomer.notes} />
              </label>
              <div className="customer-edit-form__actions">
                <button type="submit" className="customers-edit-link" disabled={saving}>
                  {saving ? "Salvando..." : "Salvar alterações"}
                </button>
                <button type="button" className="customers-back-link" onClick={() => setEditing(false)}>
                  Cancelar
                </button>
              </div>
            </form>
          </section>
        ) : null}
        <section className="panel customer-detail" aria-labelledby="customer-history-title">
          <div className="panel__heading">
            <div>
              <h2 id="customer-history-title">
                {isAesthetics ? "Histórico de procedimentos" : "Histórico de serviços"}
              </h2>
              <p>
                {isAesthetics
                  ? "Consulte os procedimentos registrados para este cliente."
                  : "Serviços são registrados quando a receita é marcada como paga. A OS é opcional."}
              </p>
            </div>
            <span className="panel__count">{history.length} registros</span>
          </div>
          {error ? <p className="customers-message customers-message--error" role="alert">{error}</p> : null}
          {historyLoading ? (
            <p className="customers-message" role="status">Carregando histórico...</p>
          ) : history.length ? (
            <ul className="customer-history-list">
              {history.map((record) => (
                <li className="customer-history-item" key={record.financialEntryId}>
                  <div className="customer-history-item__service">
                    <strong>
                      {record.serviceType
                        ? serviceLabels[record.serviceType] ?? record.serviceType
                        : record.description}
                    </strong>
                    {record.serviceType ? (
                      <span>{record.description}</span>
                    ) : null}
                    {record.serviceOrderNumber ? (
                      <small>{record.serviceOrderNumber}</small>
                    ) : null}
                  </div>
                  <time dateTime={record.serviceDate}>{formatDate(record.serviceDate)}</time>
                  <strong className="customer-history-item__amount">{currency.format(record.amount)}</strong>
                </li>
              ))}
            </ul>
          ) : !error ? (
            <p className="customers-message">
              Ainda não há serviços pagos vinculados a este cliente.
            </p>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <div className="module-page">
      <PageHeader
        eyebrow={isAesthetics ? "Relacionamento da clínica" : "Relacionamento"}
        title={isAutomotive ? "Clientes e veículos" : "Clientes"}
        description={
          isAutomotive
            ? "Pesquise clientes pela placa e consulte os serviços registrados."
            : isAesthetics
              ? "Consulte os clientes e os procedimentos registrados pela clínica."
            : "Consulte e encontre os clientes cadastrados na empresa."
        }
        actions={
          <Link className="customers-create-link" to={COMPANY_ROUTES.customerRegistration}>
            Cadastrar cliente
          </Link>
        }
      />
      <section className="panel customers-panel" aria-labelledby="customers-list-title">
        <div className="panel__heading">
          <div>
            <h2 id="customers-list-title">{isAutomotive ? "Clientes e veículos" : "Lista de clientes"}</h2>
            <p>Exibindo até {PAGE_SIZE} clientes por página.</p>
          </div>
          <span className="panel__count">{filteredCustomers.length} clientes</span>
        </div>
        <label className="customers-search">
          <span>{isAutomotive ? "Buscar pela placa ou nome do cliente" : "Buscar cliente"}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder={isAutomotive ? "Ex.: ABC1D23" : "Nome, e-mail ou telefone"}
          />
        </label>
        {error ? <p className="customers-message customers-message--error" role="alert">{error}</p> : null}
        {loading ? (
          <p className="customers-message" role="status">Carregando clientes...</p>
        ) : pageCustomers.length ? (
          <>
            <ul className="customers-list">
              {pageCustomers.map((customer) => (
                <li key={customer.id}>
                  <Link className="customer-list-link" to={`${COMPANY_ROUTES.customers}/${customer.id}`}>
                    <span className="customer-list-link__avatar" aria-hidden="true">
                      {customer.name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase()}
                    </span>
                    <span className="customer-list-link__details">
                      <strong>{customer.name}</strong>
                      <span>
                        {isAutomotive
                          ? vehicleSummary(customer) || customer.phone || customer.email
                          : [customer.phone, customer.email].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="customer-list-link__arrow" aria-hidden="true">›</span>
                  </Link>
                </li>
              ))}
            </ul>
            {pageCount > 1 ? (
              <nav className="customers-pagination" aria-label="Páginas de clientes">
                <button
                  type="button"
                  onClick={() => setPage(currentPage - 1)}
                  disabled={currentPage === 1}
                >
                  Anterior
                </button>
                {Array.from({ length: pageCount }, (_, index) => index + 1).map((pageNumber) => (
                  <button
                    type="button"
                    key={pageNumber}
                    aria-label={`Página ${pageNumber}`}
                    aria-current={pageNumber === currentPage ? "page" : undefined}
                    onClick={() => setPage(pageNumber)}
                  >
                    {pageNumber}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPage(currentPage + 1)}
                  disabled={currentPage === pageCount}
                >
                  Próxima
                </button>
              </nav>
            ) : null}
          </>
        ) : (
          <p className="customers-message">
            {query
              ? "Nenhum cliente corresponde à pesquisa."
              : "Nenhum cliente cadastrado ainda."}
          </p>
        )}
      </section>
    </div>
  );
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Não foi possível carregar os dados dos clientes.";
}

function formValue(values: FormData, name: string) {
  return String(values.get(name) ?? "").trim();
}
