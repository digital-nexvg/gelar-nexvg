import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "../components/Button";
import { PageHeader } from "../components/PageHeader";
import { ApiError, apiRequest, jsonBody } from "../services/api";
import type { AdminClient, AdminClientStatus } from "../types/adminClient";

type ClientFilter = "all" | AdminClientStatus;

type ClientFormValues = {
  companyName: string;
  email: string;
  login: string;
  password: string;
};

type ApiCompany = {
  id: string;
  name: string;
  email: string;
  status: "active" | "inactive";
  createdAt: string;
  users: Array<{
    id: string;
    login: string;
    email: string;
    status: "active" | "blocked";
  }>;
};

function toAdminClient(company: ApiCompany): AdminClient {
  return {
    id: company.id,
    companyName: company.name,
    email: company.email,
    status: company.status,
    createdAt: company.createdAt,
    users: company.users.map((user) => ({
      id: user.id,
      login: user.login,
      email: user.email,
      status: user.status === "active" ? "active" : "inactive",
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

const emptyForm: ClientFormValues = {
  companyName: "",
  email: "",
  login: "",
  password: "",
};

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
  const [updatingClientId, setUpdatingClientId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ClientFilter>("all");
  const [newCredential, setNewCredential] = useState<{
    companyName: string;
    login: string;
    password: string;
  } | null>(null);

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

  function updateFormValue(field: keyof ClientFormValues, value: string) {
    setFormValues((current) => ({ ...current, [field]: value }));
    setFormError("");
  }

  async function handleCreateClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const companyName = formValues.companyName.trim();
    const email = formValues.email.trim();
    const login = formValues.login.trim();

    if (!companyName || !email || !login || !formValues.password.trim()) {
      setFormError("Preencha todos os campos antes de criar o acesso.");
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest("/admin/companies", {
        method: "POST",
        ...jsonBody({
          companyName,
          email,
          login,
          temporaryPassword: formValues.password,
        }),
      });
      setNewCredential({
        companyName,
        login,
        password: formValues.password,
      });
      setFormValues(emptyForm);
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
        errorMessage(error, "Não foi possível criar o acesso."),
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

  return (
    <div className="admin-dashboard">
      <PageHeader
        eyebrow="Ambiente NEXVG"
        title="Clientes e acessos"
        description="Cadastre as empresas clientes e acompanhe a situação dos acessos."
        actions={
          <Button
            onClick={() => {
              setIsFormOpen((isOpen) => !isOpen);
              setFormError("");
            }}
            type="button"
          >
            {isFormOpen ? "Fechar cadastro" : "+ Novo cliente"}
          </Button>
        }
      />

      <aside className="admin-demo-notice" role="note">
        <strong>Armazenamento local:</strong> empresas e usuários ficam no
        arquivo JSON do backend. Senhas são armazenadas somente como hash; a
        senha provisória aparece apenas após a criação.
      </aside>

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
              <span className="admin-panel__eyebrow">Novo cadastro</span>
              <h2>Criar acesso de cliente</h2>
            </div>
          </div>
          <form className="admin-client-form" onSubmit={handleCreateClient}>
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
                minLength={12}
                maxLength={72}
                onChange={(event) =>
                  updateFormValue("password", event.target.value)
                }
                required
                type="password"
                value={formValues.password}
              />
            </label>
            {formError ? (
              <p className="admin-error admin-client-form__error" role="alert">
                {formError}
              </p>
            ) : null}
            <p className="admin-client-form__hint">
              Use entre 12 e 72 caracteres. A senha será mostrada uma vez
              após o cadastro; o backend armazenará apenas o hash.
            </p>
            <div className="admin-client-form__actions">
              <Button disabled={submitting} type="submit">
                {submitting ? "Criando..." : "Criar acesso"}
              </Button>
              <Button
                onClick={() => {
                  setIsFormOpen(false);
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
                  <th scope="col">E-mail</th>
                  <th scope="col">Login</th>
                  <th scope="col">Status</th>
                  <th scope="col">Cadastro</th>
                  <th scope="col">
                    <span className="admin-visually-hidden">Ação</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleClients.map((client) => (
                  <tr key={client.id}>
                    <td data-label="Empresa">
                      <strong>{client.companyName}</strong>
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
                      <button
                        className={`admin-client-action admin-client-action--${client.status}`}
                        onClick={() => toggleClientStatus(client)}
                        disabled={updatingClientId === client.id}
                        type="button"
                      >
                        {updatingClientId === client.id
                          ? "Atualizando..."
                          : client.status === "active"
                            ? "Bloquear"
                            : "Desbloquear"}
                      </button>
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
    </div>
  );
}
