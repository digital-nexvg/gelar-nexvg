import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../components/Button";
import { ModuleIcon } from "../components/ModuleIcon";
import { TeamAttendance } from "../components/TeamAttendance";
import { statusLabel, TeamEventList } from "../components/TeamOrderAssignment";
import { ApiError } from "../services/api";
import type { ServiceOrder } from "../services/operationsApi";
import { teamApi, type TeamOrderEvent, type TeamSession } from "../services/teamApi";
import "../styles/team.css";

export function TeamLoginPage() {
  const navigate = useNavigate();
  const [companyCode, setCompanyCode] = useState("");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await teamApi.login(companyCode, login, password);
      navigate("/equipe", { replace: true });
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="team-login">
      <header className="team-login__header">
        <h1 className="team-login__brand">Equipe<span>OS</span></h1>
      </header>
      <section className="team-login__content" aria-label="Acesso da equipe">
        <form className="team-login__form" onSubmit={(event) => void submit(event)}>
          <label>Código da empresa
            <input autoCapitalize="none" autoComplete="organization" maxLength={16} minLength={16} onChange={(event) => setCompanyCode(event.target.value)} required spellCheck={false} value={companyCode} />
          </label>
          <label>Login
            <input autoCapitalize="none" autoComplete="username" maxLength={80} onChange={(event) => setLogin(event.target.value)} required spellCheck={false} value={login} />
          </label>
          <label>Senha
            <input autoComplete="current-password" maxLength={72} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          </label>
          {error ? <p className="team-login__error" role="alert">{error}</p> : null}
          <Button className="team-login__submit" disabled={submitting} type="submit">
            {submitting ? "Entrando..." : "Entrar"}
          </Button>
        </form>
      </section>
      <footer className="team-login__footer">
        <Link className="team-login__company-link" to="/login">Acesso da empresa</Link>
        <Link className="team-login__hub" to="/login" aria-label="NEXVG Hub — acesso da empresa">
          <img src="/logo.jpg" alt="NEXVG Hub" />
        </Link>
      </footer>
    </main>
  );
}

export function TeamPortalPage() {
  const navigate = useNavigate();
  const [session, setSession] = useState<TeamSession | null>(null);
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [section, setSection] = useState<"pending" | "history">("pending");
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailRef = useRef<HTMLElement>(null);
  const selectedCardRef = useRef<HTMLButtonElement>(null);
  const [events, setEvents] = useState<TeamOrderEvent[]>([]);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [revision, setRevision] = useState(0);
  const selectedOrder = orders.find((order) => order.id === selectedId);
  const query = normalizeSearch(search.trim());
  const matchingOrders = query ? orders.filter((order) =>
    [order.number, order.customerName, order.phone, order.address, order.equipment, order.problem, statusLabel(order.status)]
      .some((value) => normalizeSearch(value).includes(query)),
  ) : orders;
  const pendingOrders = matchingOrders.filter((order) => !["completed", "cancelled"].includes(order.status));
  const historyOrders = matchingOrders.filter((order) => ["completed", "cancelled"].includes(order.status));
  const visibleOrders = section === "pending" ? pendingOrders : historyOrders;
  const selectedIsVisible = visibleOrders.some((order) => order.id === selectedId);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  useEffect(() => {
    let active = true;
    Promise.all([teamApi.me(), teamApi.orders()])
      .then(([currentSession, result]) => {
        if (active) {
          setSession(currentSession);
          setOrders(result.orders);
          setSessionExpired(false);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          const expired = requestError instanceof ApiError && requestError.status === 401;
          setSessionExpired(expired);
          if (expired) {
            setSession(null);
            setOrders([]);
          }
          setError(errorMessage(requestError));
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);

  useEffect(() => {
    let active = true;
    setEvents([]);
    if (selectedId) {
      teamApi.events(selectedId)
        .then((result) => { if (active) setEvents(result.events); })
        .catch((requestError: unknown) => { if (active) setError(errorMessage(requestError)); });
    }
    return () => { active = false; };
  }, [selectedId, revision]);

  useEffect(() => {
    if (selectedId) detailRef.current?.scrollIntoView({ block: "start" });
  }, [selectedId]);

  async function updateStatus(status: "in_progress" | "waiting_parts" | "completed") {
    if (!selectedOrder) return;
    setSaving(true);
    setError("");
    try {
      await teamApi.updateStatus(selectedOrder.id, status);
      if (status === "completed") setSection("history");
      setRevision((value) => value + 1);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrder) return;
    setSaving(true);
    setError("");
    try {
      await teamApi.addNote(selectedOrder.id, note);
      setNote("");
      setRevision((value) => value + 1);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    setError("");
    try {
      await teamApi.logout();
      navigate("/equipe/login", { replace: true });
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  return (
    <main className="team-portal">
      <header className="team-portal__header">
        <button
          aria-controls={searchOpen ? "team-order-search" : undefined}
          aria-expanded={searchOpen}
          aria-label={searchOpen ? "Fechar busca" : "Buscar ordens"}
          className="team-portal__icon"
          disabled={!session}
          onClick={() => {
            setSearchOpen((open) => !open);
            if (searchOpen) setSearch("");
          }}
          type="button"
        >
          <ModuleIcon name="search" />
        </button>
        <img className="team-portal__logo" src="/logo.jpg" alt="NEXVG Hub" />
        <div className="team-portal__header-actions">
          <button
            aria-label="Atualizar atendimentos"
            className="team-portal__icon"
            disabled={loading || saving}
            onClick={() => { setError(""); setLoading(true); setRevision((value) => value + 1); }}
            type="button"
          >
            <ModuleIcon name="refresh" />
          </button>
          {session ? (
            <details className="team-profile" onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}>
              <summary aria-label="Minha conta" className="team-portal__icon">
                <ModuleIcon name="profile" />
              </summary>
              <div className="team-profile__menu">
                <span>Funcionário</span>
                <strong>{session.employee.name}</strong>
                <Button type="button" variant="secondary" onClick={() => void logout()}>Sair do acesso</Button>
              </div>
            </details>
          ) : null}
        </div>
      </header>
      {searchOpen ? (
        <div className="team-portal__search" id="team-order-search">
          <label htmlFor="team-order-search-input">Buscar ordens de serviço</label>
          <input
            autoFocus
            id="team-order-search-input"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Número, cliente, endereço..."
            type="search"
            value={search}
          />
        </div>
      ) : null}
      {error ? <p className="module-request-error" role="alert">{error}</p> : null}
      {sessionExpired ? <p><Link to="/equipe/login">Entrar novamente</Link></p> : null}
      {loading ? <p role="status">Carregando atendimentos...</p> : null}
      {session ? (
        <>
          <section className="panel team-panel">
            <h1>Ordens de serviço</h1>
            <div className="team-order-tabs" role="group" aria-label="Filtrar ordens de serviço">
              <button aria-pressed={section === "pending"} onClick={() => {
                if (section !== "pending") { setSection("pending"); setSelectedId(null); setNote(""); }
              }} type="button">
                Pendentes <span>{pendingOrders.length}</span>
              </button>
              <button aria-pressed={section === "history"} onClick={() => {
                if (section !== "history") { setSection("history"); setSelectedId(null); setNote(""); }
              }} type="button">
                Histórico <span>{historyOrders.length}</span>
              </button>
            </div>
            {visibleOrders.length === 0 ? (
              <p>{query ? "Nenhuma ordem encontrada nesta seção." : section === "pending" ? "Nenhuma ordem pendente." : "Nenhuma ordem no histórico."}</p>
            ) : (
              <div className="team-order-list">
                {visibleOrders.map((order) => (
                  <button className="team-order-card" key={order.id}
                    aria-pressed={selectedId === order.id}
                    ref={selectedId === order.id ? selectedCardRef : undefined}
                    onClick={() => { setSelectedId(order.id); setNote(""); setError(""); }}
                    type="button">
                    <strong>{order.number} · {order.customerName}</strong>
                    <span className="team-order-card__meta">
                      <span>{statusLabel(order.status)}</span>
                      <time dateTime={order.date}>{order.date.split("-").reverse().join("/")}</time>
                      {order.scheduledTime ? <span>{order.scheduledTime}</span> : null}
                      {section === "pending" && order.date < today ? (
                        <span className="team-order-card__overdue">Atrasada</span>
                      ) : null}
                    </span>
                    <span>{order.address}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
          {selectedOrder && selectedIsVisible ? (
            <section className="panel team-panel team-portal__detail" ref={detailRef}>
              <div className="team-portal__detail-heading">
                <h2>{selectedOrder.number} · {selectedOrder.customerName}</h2>
                {section === "history" ? (
                  <button
                    aria-label="Fechar detalhes da ordem"
                    className="team-portal__icon team-portal__detail-close"
                    disabled={saving}
                    onClick={() => {
                      selectedCardRef.current?.focus();
                      setSelectedId(null);
                      setNote("");
                    }}
                    type="button"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                ) : null}
              </div>
              <p><strong>Status:</strong> {statusLabel(selectedOrder.status)}</p>
              <p><strong>Telefone:</strong> {selectedOrder.phone}</p>
              <p><strong>Endereço:</strong> {selectedOrder.address}</p>
              <p><strong>Previsão:</strong> {selectedOrder.date.split("-").reverse().join("/")}{selectedOrder.scheduledTime ? ` às ${selectedOrder.scheduledTime}` : ""}</p>
              <p><strong>Equipamento:</strong> {selectedOrder.equipment}</p>
              <p><strong>Problema:</strong> {selectedOrder.problem || "Não informado."}</p>
              {session.employee.permissions.updateStatus ? (
                <div className="team-actions">
                  {["open", "scheduled", "waiting_parts"].includes(selectedOrder.status) ? (
                    <Button disabled={saving} onClick={() => void updateStatus("in_progress")} type="button">
                      Iniciar atendimento
                    </Button>
                  ) : null}
                  {selectedOrder.status === "in_progress" ? (
                    <>
                      <Button disabled={saving} onClick={() => void updateStatus("waiting_parts")} type="button" variant="secondary">
                        Aguardando peças
                      </Button>
                    </>
                  ) : null}
                </div>
              ) : null}
              <TeamAttendance
                key={selectedOrder.id}
                orderId={selectedOrder.id}
                editable={selectedOrder.status === "in_progress" && session.employee.permissions.addNotes}
                canClose={session.employee.permissions.updateStatus}
                onSaved={(closed) => {
                  if (closed) {
                    setOrders((current) => current.map((order) => order.id === selectedOrder.id ? { ...order, status: "completed" } : order));
                    setSection("history");
                  }
                  setRevision((value) => value + 1);
                }}
              />
              {session.employee.permissions.addNotes ? (
                <form className="team-form" onSubmit={(event) => void addNote(event)}>
                  <label>Observação do atendimento
                    <textarea maxLength={2000} onChange={(event) => setNote(event.target.value)} required rows={3} value={note} />
                  </label>
                  <Button disabled={saving} type="submit">Registrar observação</Button>
                </form>
              ) : null}
              <TeamEventList events={events} />
            </section>
          ) : null}
        </>
      ) : !loading && !sessionExpired && error ? <p>Tente novamente mais tarde.</p> : null}
    </main>
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
