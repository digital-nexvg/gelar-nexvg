import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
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
    <main className="password-reset-page">
      <Brand subtitle="Portal da Equipe" />
      <section className="login-card">
        <div className="login-card__heading">
          <span className="login-card__eyebrow">Operação de campo</span>
          <h1>Portal da Equipe</h1>
          <p>Entre para consultar seus atendimentos.</p>
        </div>
        <form className="login-form" onSubmit={(event) => void submit(event)}>
          <label className="login-form__field">Código da empresa
            <input autoComplete="organization" maxLength={16} minLength={16} onChange={(event) => setCompanyCode(event.target.value)} required value={companyCode} />
          </label>
          <label className="login-form__field">Usuário
            <input autoComplete="username" maxLength={80} onChange={(event) => setLogin(event.target.value)} required value={login} />
          </label>
          <label className="login-form__field">Senha
            <input autoComplete="current-password" maxLength={72} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          </label>
          {error ? <p className="login-form__notice login-form__notice--error" role="alert">{error}</p> : null}
          <Button className="login-form__submit" disabled={submitting} type="submit">
            {submitting ? "Entrando..." : "Entrar"} <span aria-hidden="true">→</span>
          </Button>
        </form>
        <p className="password-reset-page__back">
          <Link className="login-form__help" to="/login">Acesso da empresa</Link>
        </p>
      </section>
    </main>
  );
}

export function TeamPortalPage() {
  const navigate = useNavigate();
  const [session, setSession] = useState<TeamSession | null>(null);
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [events, setEvents] = useState<TeamOrderEvent[]>([]);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [revision, setRevision] = useState(0);
  const selectedOrder = orders.find((order) => order.id === selectedId);

  useEffect(() => {
    let active = true;
    Promise.all([teamApi.me(), teamApi.orders()])
      .then(([currentSession, result]) => {
        if (active) {
          setSession(currentSession);
          setOrders(result.orders);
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

  async function updateStatus(status: "in_progress" | "waiting_parts" | "completed") {
    if (!selectedOrder) return;
    setSaving(true);
    setError("");
    try {
      await teamApi.updateStatus(selectedOrder.id, status);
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
        <Brand subtitle="Portal da Equipe" />
        {session ? <Button type="button" variant="secondary" onClick={() => void logout()}>Sair</Button> : null}
      </header>
      {error ? <p className="module-request-error" role="alert">{error}</p> : null}
      {sessionExpired ? <p><Link to="/equipe/login">Entrar novamente</Link></p> : null}
      {loading ? <p role="status">Carregando atendimentos...</p> : null}
      {session ? (
        <>
          <div className="team-portal__welcome">
            <h1>Olá, {session.employee.name}</h1>
            <p>{session.company.name} · Atendimentos disponíveis</p>
          </div>
          <section className="panel team-panel">
            <h2>Ordens de serviço</h2>
            {orders.length === 0 ? <p>Nenhuma ordem disponível.</p> : (
              <div className="team-order-list">
                {orders.map((order) => (
                  <button className="team-order-card" key={order.id}
                    onClick={() => { setSelectedId(order.id); setNote(""); setError(""); }}
                    type="button">
                    <strong>{order.number} · {order.customerName}</strong>
                    <span>{order.address} · {statusLabel(order.status)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
          {selectedOrder ? (
            <section className="panel team-panel">
              <h2>{selectedOrder.number} · {selectedOrder.customerName}</h2>
              <p><strong>Status:</strong> {statusLabel(selectedOrder.status)}</p>
              <p><strong>Telefone:</strong> {selectedOrder.phone}</p>
              <p><strong>Endereço:</strong> {selectedOrder.address}</p>
              <p><strong>Equipamento:</strong> {selectedOrder.equipment}</p>
              <p><strong>Problema:</strong> {selectedOrder.problem}</p>
              {session.employee.permissions.updateStatus ? (
                <div className="team-actions">
                  {["open", "scheduled", "waiting_parts"].includes(selectedOrder.status) ? (
                    <Button disabled={saving} onClick={() => void updateStatus("in_progress")} type="button">
                      Iniciar atendimento
                    </Button>
                  ) : null}
                  {selectedOrder.status === "in_progress" ? (
                    <>
                      <Button disabled={saving} onClick={() => void updateStatus("completed")} type="button">
                        Finalizar atendimento
                      </Button>
                      <Button disabled={saving} onClick={() => void updateStatus("waiting_parts")} type="button" variant="secondary">
                        Aguardando peças
                      </Button>
                    </>
                  ) : null}
                </div>
              ) : null}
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
