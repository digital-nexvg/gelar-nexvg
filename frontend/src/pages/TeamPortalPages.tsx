import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../components/Button";
import { ModuleIcon } from "../components/ModuleIcon";
import { TeamAttendance } from "../components/TeamAttendance";
import { statusLabel, TeamEventList } from "../components/TeamOrderAssignment";
import { ApiError } from "../services/api";
import { teamApi, type TeamOrderEvent, type TeamPushSubscriptionInput, type TeamServiceOrder, type TeamSession } from "../services/teamApi";
import { formatDateTime, isTeamHistoryOrder, teamOrderTimeLabels } from "../services/teamOrderTimes";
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
  const [orders, setOrders] = useState<TeamServiceOrder[]>([]);
  const [section, setSection] = useState<"pending" | "history">("pending");
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("orderId"),
  );
  const [view, setView] = useState<"details" | "attendance">("details");
  const detailRef = useRef<HTMLElement>(null);
  const selectedCardRef = useRef<HTMLButtonElement>(null);
  const [events, setEvents] = useState<TeamOrderEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [attendanceDirty, setAttendanceDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const [pushNotice, setPushNotice] = useState("");
  const selectedOrder = orders.find((order) => order.id === selectedId);
  const query = normalizeSearch(search.trim());
  const matchingOrders = query ? orders.filter((order) =>
    [order.number, order.customerName, order.phone, order.address, order.equipment, order.problem, statusLabel(order.status)]
      .some((value) => normalizeSearch(value).includes(query)),
  ) : orders;
  const pendingOrders = matchingOrders.filter((order) => !["completed", "cancelled"].includes(order.status));
  const historyOrders = matchingOrders.filter((order) => isTeamHistoryOrder(order, now));
  const visibleOrders = section === "pending" ? pendingOrders : historyOrders;
  const selectedIsVisible = visibleOrders.some((order) => order.id === selectedId);
  const showingDetail = Boolean(selectedOrder && selectedIsVisible);
  const { startLabel, completionLabel } = teamOrderTimeLabels(
    events, selectedOrder?.status, eventsLoading, Boolean(eventsError),
  );
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  useEffect(() => {
    let timer: number;
    function updateToday() {
      const current = new Date();
      setNow(current);
      const midnight = new Date(current);
      midnight.setHours(24, 0, 0, 0);
      window.clearTimeout(timer);
      timer = window.setTimeout(updateToday, midnight.getTime() - current.getTime());
    }
    updateToday();
    window.addEventListener("focus", updateToday);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", updateToday);
    };
  }, []);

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
    if (
      !session ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window) ||
      Notification.permission !== "granted"
    ) return;
    let active = true;
    navigator.serviceWorker.getRegistration("/")
      .then((registration) => registration?.pushManager.getSubscription() ?? null)
      .then(async (subscription) => {
        if (!subscription) return;
        await teamApi.savePushSubscription(pushSubscriptionInput(subscription));
        if (active) setPushEnabled(true);
      })
      .catch((requestError: unknown) => {
        if (active) setPushError(errorMessage(requestError));
      });
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    let active = true;
    setEvents([]);
    setEventsError("");
    if (selectedId) {
      setEventsLoading(true);
      teamApi.events(selectedId)
        .then((result) => { if (active) setEvents(result.events); })
        .catch((requestError: unknown) => { if (active) setEventsError(errorMessage(requestError)); })
        .finally(() => { if (active) setEventsLoading(false); });
    } else {
      setEventsLoading(false);
    }
    return () => { active = false; };
  }, [selectedId, revision]);

  useEffect(() => {
    if (selectedId) detailRef.current?.scrollIntoView({ block: "start" });
  }, [selectedId, view]);

  async function updateStatus(status: "in_progress" | "waiting_parts") {
    if (!selectedOrder) return;
    setSaving(true);
    setError("");
    try {
      await teamApi.updateStatus(selectedOrder.id, status);
      setOrders((current) => current.map((order) => order.id === selectedOrder.id ? { ...order, status } : order));
      setEventsLoading(true);
      setRevision((value) => value + 1);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function cancelAttendance() {
    if (!selectedOrder) throw new Error("Ordem não encontrada.");
    await teamApi.updateStatus(selectedOrder.id, "cancelled");
    setOrders((current) => current.map((order) => order.id === selectedOrder.id ? { ...order, status: "cancelled" } : order));
    setSection("history");
    setSelectedId(null);
    setView("details");
    setNote("");
    setNotice("OS cancelada e movida para o histórico.");
    setRevision((value) => value + 1);
  }

  function closeDetails() {
    if (note.trim() && !window.confirm("A observação ainda não foi registrada. Deseja descartá-la e voltar?")) return;
    const card = selectedCardRef.current;
    setSelectedId(null);
    setView("details");
    setNote("");
    window.requestAnimationFrame(() => card?.focus());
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

  async function enablePushNotifications() {
    setPushBusy(true);
    setPushError("");
    setPushNotice("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("Este navegador não oferece suporte a notificações em segundo plano.");
      }
      const permission = Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("Permita notificações no navegador para receber avisos de novas OS.");
      }
      const { publicKey } = await teamApi.pushPublicKey();
      const registration = await navigator.serviceWorker.register("/team-sw.js", { scope: "/" });
      const subscription = await registration.pushManager.getSubscription() ??
        await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidKey(publicKey),
        });
      await teamApi.savePushSubscription(pushSubscriptionInput(subscription));
      setPushEnabled(true);
      setPushNotice("Notificações de novas OS ativadas neste aparelho.");
    } catch (requestError) {
      setPushError(errorMessage(requestError));
    } finally {
      setPushBusy(false);
    }
  }

  async function logout() {
    if ((attendanceDirty || note.trim()) && !window.confirm("Há alterações não salvas no atendimento. Deseja descartá-las e sair?")) return;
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
          disabled={!session || showingDetail}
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
            disabled={loading || saving || (showingDetail && view === "attendance")}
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
                <span>{session.employee.jobTitle}</span>
                <strong>{session.employee.name}</strong>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pushBusy || pushEnabled}
                  onClick={() => void enablePushNotifications()}
                >
                  {pushBusy ? "Ativando..." : pushEnabled ? "Notificações ativadas" : "Ativar notificações"}
                </Button>
                <small>Receba avisos quando uma OS for atribuída a você.</small>
                {pushError ? <p className="module-request-error" role="alert">{pushError}</p> : null}
                {pushNotice ? <p className="team-notice" role="status">{pushNotice}</p> : null}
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
      {notice ? <p className="team-notice" role="status">{notice}</p> : null}
      {sessionExpired ? <p><Link to="/equipe/login">Entrar novamente</Link></p> : null}
      {loading ? <p role="status">Carregando atendimentos...</p> : null}
      {session ? (
        <>
          <section className="panel team-panel" hidden={showingDetail}>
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
                    onClick={() => {
                      setSelectedId(order.id); setView("details"); setNote(""); setError(""); setNotice(""); setEventsLoading(true);
                      setSearchOpen(false); setSearch("");
                    }}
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
          {selectedOrder && selectedIsVisible && view === "details" ? (
            <section className="panel team-panel team-portal__detail" ref={detailRef}>
              <div className="team-portal__detail-heading">
                <h2>{selectedOrder.number} · {selectedOrder.customerName}</h2>
                  <button
                    aria-label="Fechar detalhes da ordem"
                    className="team-portal__icon team-portal__detail-close"
                    disabled={saving}
                    onClick={closeDetails}
                    type="button"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
              </div>
              <p><strong>Status:</strong> {statusLabel(selectedOrder.status)}</p>
              <p><strong>Início do atendimento:</strong> {startLabel}</p>
              <p><strong>Encerramento da OS:</strong> {completionLabel}</p>
              <p><strong>Cliente:</strong> {selectedOrder.customerName}</p>
              <p><strong>Telefone:</strong> {selectedOrder.phone}</p>
              <p><strong>Endereço:</strong> {selectedOrder.address}</p>
              <p><strong>Abertura do chamado:</strong> {formatDateTime(selectedOrder.createdAt)}</p>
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
              {eventsError ? (
                <div className="team-confirm" role="alert">
                  <p>{eventsError}</p>
                  <Button type="button" variant="secondary" onClick={() => setRevision((value) => value + 1)}>Tentar carregar histórico novamente</Button>
                </div>
              ) : null}
              <details className="team-order-history">
                <summary>Histórico do atendimento <span aria-hidden="true">⌄</span></summary>
                <TeamAttendance key={selectedOrder.id} orderId={selectedOrder.id} />
                {session.employee.permissions.addNotes ? (
                  <form className="team-form" onSubmit={(event) => void addNote(event)}>
                    <label>Observação do atendimento
                      <textarea maxLength={2000} onChange={(event) => setNote(event.target.value)} required rows={3} value={note} />
                    </label>
                    <Button disabled={saving} type="submit">Registrar observação</Button>
                  </form>
                ) : null}
                {eventsLoading ? <p role="status">Carregando histórico...</p> : eventsError ? null : <TeamEventList events={events} />}
              </details>
              {selectedOrder.status === "in_progress" && session.employee.permissions.addNotes ? (
                <Button className="team-register-button" disabled={saving} type="button" onClick={() => setView("attendance")}>
                  Registrar atendimento <span aria-hidden="true">→</span>
                </Button>
              ) : null}
            </section>
          ) : null}
          {selectedOrder && selectedIsVisible && view === "attendance" ? (
            <section className="panel team-panel team-portal__detail" ref={detailRef}>
              <TeamAttendance
                key={selectedOrder.id}
                orderId={selectedOrder.id}
                editable={selectedOrder.status === "in_progress" && session.employee.permissions.addNotes}
                canClose={session.employee.permissions.updateStatus}
                startLabel={startLabel}
                responsibleNames={selectedOrder.responsibleNames}
                onBack={() => setView("details")}
                onDirtyChange={setAttendanceDirty}
                onCancelAttendance={session.employee.permissions.updateStatus ? cancelAttendance : undefined}
                onSaved={(closed, attendance) => {
                  if (closed) {
                    const completedAt = attendance.closures[attendance.closures.length - 1]?.closedAt ?? null;
                    setOrders((current) => current.map((order) => order.id === selectedOrder.id ? { ...order, status: "completed", completedAt } : order));
                    setSection("history");
                    setView("details");
                    setEventsLoading(true);
                  }
                  setRevision((value) => value + 1);
                }}
              />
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

function pushSubscriptionInput(subscription: PushSubscription): TeamPushSubscriptionInput {
  const value = subscription.toJSON();
  if (!value.endpoint || !value.keys?.p256dh || !value.keys.auth) {
    throw new Error("O navegador retornou uma inscrição de notificações inválida.");
  }
  return {
    endpoint: value.endpoint,
    keys: { p256dh: value.keys.p256dh, auth: value.keys.auth },
  };
}

function decodeVapidKey(value: string) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const base64 = `${value}${padding}`.replace(/-/g, "+").replace(/_/g, "/");
  const decoded = window.atob(base64);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
