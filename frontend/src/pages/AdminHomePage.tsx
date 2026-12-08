import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button } from "../components/Button";
import { PageHeader } from "../components/PageHeader";
import { ApiError, apiRequest, jsonBody } from "../services/api";
import {
  COMPANY_SEGMENT_LABELS,
  COMPANY_SEGMENT_OPTIONS,
  type CompanySegment,
} from "../types/companySegment";
import type { AdminClient, AdminClientStatus } from "../types/adminClient";

type ClientFilter = "all" | AdminClientStatus;

type ClientFormValues = {
  companyName: string;
  email: string;
  segment: CompanySegment;
  login: string;
  password: string;
  logoDataUrl: string | null;
};

type ApiCompany = {
  id: string;
  name: string;
  email: string;
  segment: CompanySegment;
  logoDataUrl: string | null;
  status: "active" | "inactive";
  createdAt: string;
  users: Array<{
    id: string;
    login: string;
    email: string;
    status: "active" | "blocked";
    mustChangePassword: boolean;
    lastSeenAt: string | null;
  }>;
};

function toAdminClient(company: ApiCompany): AdminClient {
  return {
    id: company.id,
    companyName: company.name,
    email: company.email,
    segment: company.segment,
    logoDataUrl: company.logoDataUrl,
    status: company.status,
    passwordSetupComplete:
      company.users.length > 0 &&
      company.users.every((user) => user.mustChangePassword === false),
    createdAt: company.createdAt,
    users: company.users.map((user) => ({
      id: user.id,
      login: user.login,
      email: user.email,
      status: user.status === "active" ? "active" : "inactive",
      mustChangePassword: user.mustChangePassword,
      lastSeenAt: user.lastSeenAt,
    })),
  };
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

function formatCreatedAt(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function formatLastSeen(value: string | null) {
  if (!value) {
    return { label: "Ainda não acessou", active: false };
  }

  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    return { label: "Último acesso indisponível", active: false };
  }

  const date = new Date(timestamp);
  const age = Date.now() - timestamp;
  if (age >= 0 && age <= 5 * 60_000) {
    return { label: "Ativo agora", active: true };
  }

  const time = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return { label: `Visto por último hoje às ${time}`, active: false };
  }

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return { label: `Visto por último ontem às ${time}`, active: false };
  }

  const dateLabel = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
  return {
    label: `Visto por último em ${dateLabel} às ${time}`,
    active: false,
  };
}

const emptyForm: ClientFormValues = {
  companyName: "",
  email: "",
  segment: "climatization",
  login: "",
  password: "",
  logoDataUrl: null,
};

const MAX_LOGO_BYTES = 1_000_000;
const ALLOWED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

function readLogoFile(file: File): Promise<string> {
  if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
    return Promise.reject(new Error("Escolha uma imagem PNG, JPG ou WebP."));
  }
  if (file.size > MAX_LOGO_BYTES) {
    return Promise.reject(new Error("A logo deve ter no máximo 1 MB."));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("O arquivo selecionado não pôde ser carregado."));
      }
    };
    reader.readAsDataURL(file);
  });
}

export function AdminHomePage() {
  const [clientState, setClientState] = useState<{
    clients: AdminClient[];
    error: string;
    loading: boolean;
  }>({ clients: [], error: "", loading: true });
  const [formValues, setFormValues] = useState(emptyForm);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [updatingClientId, setUpdatingClientId] = useState<string | null>(null);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ClientFilter>("all");
  const [newCredential, setNewCredential] = useState<{
    companyName: string;
    login: string;
    password: string;
  } | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<AdminClient | null>(
    null,
  );
  const [companyDetailsLoading, setCompanyDetailsLoading] = useState(false);
  const [companyDetailsError, setCompanyDetailsError] = useState("");
  const companyDetailsDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ companies: ApiCompany[] }>("/admin/companies")
      .then(({ companies }) => {
        if (active) {
          setClientState({
            clients: companies.map(toAdminClient),
            error: "",
            loading: false,
          });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setClientState({
            clients: [],
            error: errorMessage(
              error,
              "Não foi possível carregar as empresas do backend.",
            ),
            loading: false,
          });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const dialog = companyDetailsDialog.current;
    if (!dialog) {
      return;
    }

    if (selectedCompany && !dialog.open) {
      dialog.showModal();
    } else if (!selectedCompany && dialog.open) {
      dialog.close();
    }
  }, [selectedCompany]);

  const activeCount = clientState.clients.filter(
    (client) => client.status === "active",
  ).length;
  const inactiveCount = clientState.clients.length - activeCount;

  const visibleClients = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");

    return clientState.clients.filter((client) => {
      const matchesFilter = filter === "all" || client.status === filter;
      const matchesSearch =
        !query ||
        [client.companyName, client.email, ...client.users.flatMap((user) => [
          user.login,
          user.email,
        ])].some((value) => value.toLocaleLowerCase("pt-BR").includes(query));

      return matchesFilter && matchesSearch;
    });
  }, [clientState.clients, filter, search]);

  async function reloadClients() {
    const { companies } =
      await apiRequest<{ companies: ApiCompany[] }>("/admin/companies");
    setClientState({
      clients: companies.map(toAdminClient),
      error: "",
      loading: false,
    });
  }

  async function openCompanyDetails(client: AdminClient) {
    setSelectedCompany(client);
    setCompanyDetailsLoading(true);
    setCompanyDetailsError("");
    try {
      const { company } = await apiRequest<{ company: ApiCompany }>(
        `/admin/companies/${client.id}`,
      );
      setSelectedCompany(toAdminClient(company));
    } catch (error) {
      setCompanyDetailsError(
        errorMessage(error, "Não foi possível carregar os últimos acessos."),
      );
    } finally {
      setCompanyDetailsLoading(false);
    }
  }

  function updateFormValue<Field extends keyof ClientFormValues>(
    field: Field,
    value: ClientFormValues[Field],
  ) {
    setFormValues((current) => ({ ...current, [field]: value }));
    setFormError("");
  }

  async function handleLogoChange(file: File | null) {
    if (!file) return;
    try {
      updateFormValue("logoDataUrl", await readLogoFile(file));
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Não foi possível carregar a logo.",
      );
    }
  }

  function editClient(client: AdminClient) {
    setEditingClientId(client.id);
    setFormValues({
      companyName: client.companyName,
      email: client.email,
      segment: client.segment,
      login: "",
      password: "",
      logoDataUrl: client.logoDataUrl,
    });
    setFormError("");
    setIsFormOpen(true);
  }

  async function handleCreateClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const companyName = formValues.companyName.trim();
    const email = formValues.email.trim();
    const login = formValues.login.trim();

    if (
      !companyName ||
      !email ||
      (!editingClientId && (!login || !formValues.password.trim()))
    ) {
      setFormError("Preencha todos os campos obrigatórios.");
      return;
    }

    setSubmitting(true);
    try {
      if (editingClientId) {
        await apiRequest(`/admin/companies/${editingClientId}`, {
          method: "PATCH",
          ...jsonBody({
            companyName,
            email,
            segment: formValues.segment,
            logoDataUrl: formValues.logoDataUrl,
          }),
        });
      } else {
        await apiRequest("/admin/companies", {
          method: "POST",
          ...jsonBody({
            companyName,
            email,
            login,
            temporaryPassword: formValues.password,
            segment: formValues.segment,
            logoDataUrl: formValues.logoDataUrl,
          }),
        });
        setNewCredential({
          companyName,
          login,
          password: formValues.password,
        });
      }
      setFormValues(emptyForm);
      setEditingClientId(null);
      setFormError("");
      setIsFormOpen(false);
      try {
        await reloadClients();
      } catch (error) {
        setClientState((current) => ({
          ...current,
          error: errorMessage(
            error,
            "A empresa foi criada, mas a lista não pôde ser atualizada.",
          ),
        }));
      }
    } catch (error) {
      setFormError(
        errorMessage(
          error,
          editingClientId
            ? "Não foi possível atualizar a empresa."
            : "Não foi possível criar o acesso.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleClientStatus(client: AdminClient) {
    if (client.status === "active") {
      const confirmed = window.confirm(
        `Bloquear o acesso de ${client.companyName}? As sessões ativas da empresa serão encerradas.`,
      );
      if (!confirmed) {
        return;
      }
    }

    const nextStatus: AdminClientStatus =
      client.status === "active" ? "inactive" : "active";
    setUpdatingClientId(client.id);
    try {
      await apiRequest(`/admin/companies/${client.id}/status`, {
        method: "PATCH",
        ...jsonBody({ status: nextStatus === "active" ? "active" : "blocked" }),
      });
      await reloadClients();
    } catch (error) {
      setClientState((current) => ({
        ...current,
        error: errorMessage(error, "Não foi possível atualizar o acesso."),
      }));
    } finally {
      setUpdatingClientId(null);
    }
  }

  async function deleteClient(client: AdminClient) {
    const confirmed = window.confirm(
      `Excluir permanentemente ${client.companyName} e todos os dados associados, incluindo usuários e informações operacionais? Esta ação não pode ser desfeita.`,
    );
    if (!confirmed) {
      return;
    }

    const confirmation = window.prompt(
      `Para confirmar a exclusão, digite o nome da empresa: ${client.companyName}`,
    );
    if (confirmation === null) {
      return;
    }
    if (confirmation.trim() !== client.companyName) {
      setClientState((current) => ({
        ...current,
        error: "Exclusão cancelada: o nome digitado não corresponde.",
      }));
      return;
    }

    setDeletingClientId(client.id);
    try {
      await apiRequest(`/admin/companies/${client.id}`, {
        method: "DELETE",
      });
    } catch (error) {
      setClientState((current) => ({
        ...current,
        error: errorMessage(error, "Não foi possível excluir a empresa."),
      }));
      setDeletingClientId(null);
      return;
    }

    try {
      await reloadClients();
    } catch (error) {
      setClientState((current) => ({
        ...current,
        error: errorMessage(
          error,
          "A empresa foi excluída, mas a lista não pôde ser atualizada.",
        ),
      }));
    } finally {
      setDeletingClientId(null);
    }
  }

  return (
    <div className="admin-dashboard">
      <PageHeader
        eyebrow="Ambiente NEXVG"
        title="Clientes e acessos"
        description="Cadastre as empresas clientes e acompanhe a situação dos acessos."
        actions={
          <Button
            onClick={() => {
              if (isFormOpen) {
                setIsFormOpen(false);
                setEditingClientId(null);
                setFormValues(emptyForm);
              } else {
                setEditingClientId(null);
                setFormValues(emptyForm);
                setIsFormOpen(true);
              }
              setFormError("");
            }}
            type="button"
          >
            {isFormOpen
              ? editingClientId
                ? "Fechar edição"
                : "Fechar cadastro"
              : "+ Novo cliente"}
          </Button>
        }
      />

      {clientState.error ? (
        <p className="admin-error" role="alert">
          {clientState.error}
        </p>
      ) : null}

      {newCredential ? (
        <section className="admin-credential-notice" aria-live="polite">
          <div>
            <strong>Acesso criado para {newCredential.companyName}</strong>
            <p>
              Login: <code>{newCredential.login}</code>
              <span className="admin-credential-notice__separator">·</span>
              Senha provisória: <code>{newCredential.password}</code>
            </p>
            <small>
              Anote e compartilhe a senha agora. Ela não será exibida novamente;
              o backend guardou somente o hash.
            </small>
          </div>
          <button
            aria-label="Dispensar aviso da senha provisória"
            className="admin-credential-notice__dismiss"
            onClick={() => setNewCredential(null)}
            type="button"
          >
            Dispensar
          </button>
        </section>
      ) : null}

      {isFormOpen ? (
        <section className="admin-panel admin-create-panel">
          <div className="admin-panel__heading">
            <div>
              <span className="admin-panel__eyebrow">
                {editingClientId ? "Editar cadastro" : "Novo cadastro"}
              </span>
              <h2>{editingClientId ? "Editar empresa" : "Criar acesso de cliente"}</h2>
            </div>
          </div>
          <form className="admin-client-form" onSubmit={handleCreateClient}>
            <label>
              <span>Segmento</span>
              <select
                onChange={(event) => {
                  const option = COMPANY_SEGMENT_OPTIONS.find(
                    (item) => item.value === event.target.value,
                  );
                  if (option) updateFormValue("segment", option.value);
                }}
                value={formValues.segment}
              >
                {COMPANY_SEGMENT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Nome da empresa</span>
              <input
                autoComplete="organization"
                maxLength={120}
                onChange={(event) =>
                  updateFormValue("companyName", event.target.value)
                }
                required
                value={formValues.companyName}
              />
            </label>
            <label>
              <span>E-mail de contato</span>
              <input
                autoComplete="email"
                maxLength={254}
                onChange={(event) => updateFormValue("email", event.target.value)}
                required
                type="email"
                value={formValues.email}
              />
            </label>
            {!editingClientId ? (
              <>
                <label>
                  <span>Login</span>
                  <input
                    autoComplete="username"
                    maxLength={80}
                    onChange={(event) => updateFormValue("login", event.target.value)}
                    required
                    value={formValues.login}
                  />
                </label>
                <label>
                  <span>Senha provisória</span>
                  <input
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    onChange={(event) =>
                      updateFormValue("password", event.target.value)
                    }
                    required
                    type="password"
                    value={formValues.password}
                  />
                </label>
              </>
            ) : null}
            <label>
              <span>Logo da empresa (PNG, JPG ou WebP; até 1 MB)</span>
              <input
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0] ?? null;
                  event.currentTarget.value = "";
                  void handleLogoChange(file);
                }}
                type="file"
              />
            </label>
            {formValues.logoDataUrl ? (
              <div className="admin-logo-preview">
                <img alt="Prévia da logo da empresa" src={formValues.logoDataUrl} />
                <Button
                  onClick={() => updateFormValue("logoDataUrl", null)}
                  type="button"
                  variant="secondary"
                >
                  Remover logo
                </Button>
              </div>
            ) : null}
            {formError ? (
              <p className="admin-error admin-client-form__error" role="alert">
                {formError}
              </p>
            ) : null}
            {!editingClientId ? (
              <p className="admin-client-form__hint">
                Use entre 8 e 72 caracteres. A senha será mostrada uma vez
                após o cadastro; o backend armazenará apenas o hash.
              </p>
            ) : null}
            <div className="admin-client-form__actions">
              <Button disabled={submitting} type="submit">
                {submitting
                  ? editingClientId
                    ? "Salvando..."
                    : "Criando..."
                  : editingClientId
                    ? "Salvar alterações"
                    : "Criar acesso"}
              </Button>
              <Button
                onClick={() => {
                  setIsFormOpen(false);
                  setEditingClientId(null);
                  setFormValues(emptyForm);
                  setFormError("");
                }}
                type="button"
                variant="secondary"
              >
                Cancelar
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      <section aria-label="Resumo de clientes" className="admin-stats">
        <article className="admin-stat-card admin-stat-card--active">
          <span className="admin-stat-card__label">Clientes ativos</span>
          <strong>{activeCount}</strong>
          <span className="admin-stat-card__detail">
            com acesso habilitado no cadastro
          </span>
        </article>
        <article className="admin-stat-card">
          <span className="admin-stat-card__label">Total de clientes</span>
          <strong>{clientState.clients.length}</strong>
          <span className="admin-stat-card__detail">empresas cadastradas</span>
        </article>
        <article className="admin-stat-card admin-stat-card--inactive">
          <span className="admin-stat-card__label">Acessos desativados</span>
          <strong>{inactiveCount}</strong>
          <span className="admin-stat-card__detail">
            requerem reativação manual
          </span>
        </article>
      </section>

      <section className="admin-panel" aria-labelledby="client-list-title">
        <div className="admin-panel__heading">
          <div>
            <span className="admin-panel__eyebrow">Base de clientes</span>
            <h2 id="client-list-title">Empresas cadastradas</h2>
          </div>
          <span className="admin-panel__count">
            {visibleClients.length}{" "}
            {visibleClients.length === 1 ? "empresa" : "empresas"}
          </span>
        </div>

        <div className="admin-list-controls">
          <label className="admin-search">
            <span className="admin-visually-hidden">Buscar empresa</span>
            <input
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por empresa, e-mail ou login"
              type="search"
              value={search}
            />
          </label>
          <label className="admin-filter">
            <span className="admin-visually-hidden">Filtrar por status</span>
            <select
              onChange={(event) => {
                const nextFilter = event.target.value;
                if (
                  nextFilter === "all" ||
                  nextFilter === "active" ||
                  nextFilter === "inactive"
                ) {
                  setFilter(nextFilter);
                }
              }}
              value={filter}
            >
              <option value="all">Todos os status</option>
              <option value="active">Ativos</option>
              <option value="inactive">Desativados</option>
            </select>
          </label>
        </div>

        {clientState.loading ? (
          <p className="admin-loading" role="status">
            Carregando empresas...
          </p>
        ) : clientState.error ? (
          <div className="admin-empty-state">
            <h3>Não foi possível carregar a lista</h3>
            <p>Corrija o erro acima e tente atualizar a página.</p>
          </div>
        ) : visibleClients.length ? (
          <div className="admin-table-wrap">
            <table className="admin-client-table">
              <thead>
                <tr>
                  <th scope="col">Empresa</th>
                  <th scope="col">Segmento</th>
                  <th scope="col">E-mail</th>
                  <th scope="col">Login</th>
                  <th scope="col">Status</th>
                  <th scope="col">Cadastro</th>
                  <th scope="col">
                    <span className="admin-visually-hidden">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleClients.map((client) => (
                  <tr key={client.id}>
                    <td data-label="Empresa">
                      <button
                        aria-label={`Ver último acesso de ${client.companyName}`}
                        className="admin-company-name-button"
                        onClick={() => openCompanyDetails(client)}
                        type="button"
                      >
                        <span className="admin-client-company-name">
                          <strong>{client.companyName}</strong>
                          {client.passwordSetupComplete ? (
                            <span
                              aria-label="Todos os acessos alteraram a senha provisória"
                              className="admin-client-password-check"
                              role="img"
                              title="Todos os acessos alteraram a senha provisória"
                            >
                              ✓
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </td>
                    <td data-label="Segmento">
                      {COMPANY_SEGMENT_LABELS[client.segment]}
                    </td>
                    <td data-label="E-mail">{client.email}</td>
                    <td data-label="Login">
                      <div className="admin-client-logins">
                        {client.users.map((user) => (
                          <code key={user.id}>{user.login}</code>
                        ))}
                      </div>
                    </td>
                    <td data-label="Status">
                      <span
                        className={`admin-client-status admin-client-status--${client.status}`}
                      >
                        {client.status === "active" ? "Ativo" : "Desativado"}
                      </span>
                    </td>
                    <td data-label="Cadastro">
                      {formatCreatedAt(client.createdAt)}
                    </td>
                    <td className="admin-client-table__action">
                      <div className="admin-client-table__actions">
                        <button
                          className="admin-client-action"
                          onClick={() => editClient(client)}
                          disabled={
                            updatingClientId === client.id ||
                            deletingClientId === client.id
                          }
                          type="button"
                        >
                          Editar
                        </button>
                        <button
                          className={`admin-client-action admin-client-action--${client.status}`}
                          onClick={() => toggleClientStatus(client)}
                          disabled={
                            updatingClientId === client.id ||
                            deletingClientId === client.id
                          }
                          type="button"
                        >
                          {updatingClientId === client.id
                            ? "Atualizando..."
                            : client.status === "active"
                              ? "Bloquear"
                              : "Desbloquear"}
                        </button>
                        <button
                          aria-label={`Excluir permanentemente ${client.companyName}`}
                          className="admin-client-action admin-client-action--delete"
                          onClick={() => deleteClient(client)}
                          disabled={
                            updatingClientId === client.id ||
                            deletingClientId === client.id
                          }
                          type="button"
                        >
                          {deletingClientId === client.id
                            ? "Excluindo..."
                            : "Excluir"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty-state">
            <span aria-hidden="true" className="admin-empty-state__icon">
              +
            </span>
            <h3>
              {clientState.clients.length
                ? "Nenhum resultado encontrado"
                : "Nenhum cliente cadastrado"}
            </h3>
            <p>
              {clientState.clients.length
                ? "Tente mudar a busca ou o filtro de status."
                : "Cadastre uma empresa para começar a organizar os acessos."}
            </p>
            {!clientState.clients.length ? (
              <Button
                onClick={() => setIsFormOpen(true)}
                type="button"
                variant="secondary"
              >
                Cadastrar primeiro cliente
              </Button>
            ) : null}
          </div>
        )}
      </section>

      <dialog
        aria-labelledby="admin-company-details-title"
        className="admin-company-dialog"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            companyDetailsDialog.current?.close();
          }
        }}
        onClose={() => {
          setSelectedCompany(null);
          setCompanyDetailsError("");
        }}
        ref={companyDetailsDialog}
      >
        {selectedCompany ? (
          <>
            <header className="admin-company-dialog__header">
              <div>
                <span className="admin-panel__eyebrow">Base de clientes</span>
                <h2 id="admin-company-details-title">Atividade dos usuários</h2>
                <p>{selectedCompany.companyName}</p>
              </div>
              <button
                aria-label="Fechar detalhes da empresa"
                className="admin-company-dialog__close"
                onClick={() => companyDetailsDialog.current?.close()}
                type="button"
              >
                ×
              </button>
            </header>

            {companyDetailsLoading ? (
              <p className="admin-loading" role="status">
                Carregando últimos acessos...
              </p>
            ) : companyDetailsError ? (
              <p className="admin-error" role="alert">
                {companyDetailsError}
              </p>
            ) : selectedCompany.users.length ? (
              <ul className="admin-company-activity-list">
                {selectedCompany.users.map((user) => {
                  const lastSeen = formatLastSeen(user.lastSeenAt);
                  return (
                    <li key={user.id}>
                      <div>
                        <strong>{user.login}</strong>
                        <span>{user.email}</span>
                      </div>
                      <span
                        className={`admin-company-last-seen${lastSeen.active ? " admin-company-last-seen--active" : ""}`}
                      >
                        {lastSeen.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="admin-company-dialog__empty">
                Esta empresa ainda não possui usuários cadastrados.
              </p>
            )}
          </>
        ) : null}
      </dialog>
    </div>
  );
}
