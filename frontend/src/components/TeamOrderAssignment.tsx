import { useEffect, useState, type FormEvent } from "react";
import { Button } from "./Button";
import { TeamAttendance } from "./TeamAttendance";
import { teamApi, type TeamEmployee, type TeamOrderEvent } from "../services/teamApi";
import { teamOrderTimeLabels } from "../services/teamOrderTimes";
import type { ServiceOrder } from "../services/operationsApi";
import "../styles/team.css";

export function TeamOrderAssignment({ order }: { order: ServiceOrder }) {
  const [employees, setEmployees] = useState<TeamEmployee[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [events, setEvents] = useState<TeamOrderEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { startLabel, completionLabel } = teamOrderTimeLabels(events, order.status, loading, !loaded && Boolean(error));

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoaded(false);
    setError("");
    setNotice("");
    Promise.all([
      teamApi.management(),
      teamApi.assignments(order.id),
      teamApi.managementEvents(order.id),
    ]).then(([team, assignment, history]) => {
      if (active) {
        setEmployees(team.employees);
        setSelected(assignment.employeeIds);
        setEvents(history.events);
        setLoaded(true);
      }
    }).catch((requestError: unknown) => {
      if (active) setError(errorMessage(requestError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [order.id, order.status, attempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await teamApi.setAssignments(order.id, selected);
      const history = await teamApi.managementEvents(order.id);
      setEvents(history.events);
      setNotice("Responsáveis atualizados.");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="team-order-section">
      <div className="order-detail__summary">
        <div><span>Início do atendimento</span><strong>{startLabel}</strong></div>
        <div><span>Encerramento da OS</span><strong>{completionLabel}</strong></div>
      </div>
      <h3>Equipe responsável</h3>
      {error ? <p className="module-request-error" role="alert">{error}</p> : null}
      {!loading && !loaded && error ? (
        <Button type="button" variant="secondary" onClick={() => setAttempt((value) => value + 1)}>Tentar novamente</Button>
      ) : null}
      {notice ? <p className="team-notice" role="status">{notice}</p> : null}
      {loading ? <p>Carregando equipe...</p> : loaded ? (
        <form className="team-form" onSubmit={(event) => void save(event)}>
          <p>Selecione os funcionários responsáveis por esta ordem.</p>
          {employees.length === 0 ? <p>Cadastre funcionários no módulo Equipe.</p> : null}
          {employees.map((employee) => (
            <label className="team-checkbox" key={employee.id}>
              <input
                checked={selected.includes(employee.id)}
                disabled={employee.status !== "active" && !selected.includes(employee.id)}
                onChange={(event) => setSelected((current) =>
                  event.target.checked
                    ? [...current, employee.id]
                    : current.filter((id) => id !== employee.id))
                }
                type="checkbox"
              />
              {employee.name} · {employee.jobTitle}{employee.status !== "active" ? " (inativo: remova antes de salvar)" : ""}
            </label>
          ))}
          <Button disabled={saving} type="submit">{saving ? "Salvando..." : "Salvar responsáveis"}</Button>
        </form>
      ) : null}
      {loaded ? <TeamAttendance key={order.id} orderId={order.id} manager /> : null}
      {loaded ? <TeamEventList events={events} /> : null}
    </div>
  );
}

export function TeamEventList({ events }: { events: TeamOrderEvent[] }) {
  return (
    <section className="team-history" aria-label="Histórico da ordem">
      <h3>Histórico da ordem</h3>
      {events.length === 0 ? <p>Nenhuma alteração registrada.</p> : (
        <ol>
          {events.map((event) => (
            <li key={event.id}>
              <strong>{event.actorName}</strong>{" · "}
              <time dateTime={event.createdAt}>
                {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(event.createdAt))}
              </time>
              <p>{event.kind === "status"
                ? `Status: ${statusLabel(event.previousStatus)} → ${statusLabel(event.newStatus)}`
                : event.note}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function statusLabel(status: ServiceOrder["status"] | null) {
  const labels: Record<ServiceOrder["status"], string> = {
    open: "Aberta", scheduled: "Agendada", in_progress: "Em andamento",
    waiting_parts: "Aguardando peças", completed: "Concluída", cancelled: "Cancelada",
  };
  return status ? labels[status] : "—";
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível carregar a equipe.";
}
