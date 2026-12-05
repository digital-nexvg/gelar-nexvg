import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { PageHeader } from "../../components/PageHeader";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";
import { ApiError, type CompanySessionUser } from "../../services/api";
import {
  operationsApi,
  type Appointment,
} from "../../services/operationsApi";

type ScheduleView = "upcoming" | "day" | "week";

const scheduleOptions = [
  { value: "upcoming", label: "Próximos" },
  { value: "day", label: "Dia" },
  { value: "week", label: "Semana" },
] as const;

const statusLabels: Record<Appointment["status"], StatusValue> = {
  scheduled: "Agendada",
  confirmed: "Confirmado",
  in_route: "Em rota",
  completed: "Concluída",
  cancelled: "Cancelada",
};

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatLongDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(year, month - 1, day));
}

function formatShortDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "short",
  }).format(new Date(year, month - 1, day));
}

function AppointmentCard({
  appointment,
  showDate = false,
  isAutomotive = false,
  isAesthetics = false,
}: {
  appointment: Appointment;
  showDate?: boolean;
  isAutomotive?: boolean;
  isAesthetics?: boolean;
}) {
  return (
    <article className="appointment-card">
      <div className="appointment-card__time">
        {appointment.time}
        {showDate ? (
          <span className="appointment-card__date">
            {formatShortDate(appointment.date)}
          </span>
        ) : null}
      </div>
      <div className="appointment-card__content">
        <div className="appointment-card__topline">
          <h3>{appointment.customerName}</h3>
          <StatusBadge status={statusLabels[appointment.status]} />
        </div>
        <p>{appointment.service}</p>
        <div className="appointment-card__details">
          <span>
            {isAesthetics ? "Sala/unidade: " : ""}
            {appointment.address}
          </span>
          <span>
            {isAesthetics
              ? "Profissional responsável"
              : isAutomotive
                ? "Responsável"
                : "Técnico"}:{" "}
            {appointment.technician}
          </span>
          {appointment.recurrence !== "none" ? (
            <span>{recurrenceLabel(appointment.recurrence)}</span>
          ) : null}
        </div>
        {appointment.notes ? <p>{appointment.notes}</p> : null}
      </div>
    </article>
  );
}

export function SchedulePage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const [activeView, setActiveView] = useState<ScheduleView>("upcoming");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let midnightRefresh: number;

    async function loadAppointments() {
      try {
        const result = await operationsApi.getAppointments();
        if (active) {
          setAppointments(result);
          setError("");
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      } finally {
        if (active) setLoading(false);
      }
    }

    function scheduleMidnightRefresh() {
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 0);
      midnightRefresh = window.setTimeout(() => {
        void loadAppointments().finally(() => {
          if (active) scheduleMidnightRefresh();
        });
      }, nextMidnight.getTime() - now.getTime());
    }

    function refreshWhenVisible() {
      if (document.visibilityState === "visible") {
        void loadAppointments();
      }
    }

    void loadAppointments();
    scheduleMidnightRefresh();
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      active = false;
      window.clearTimeout(midnightRefresh);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  const today = toDateKey(new Date());
  const todayAppointments = appointments
    .filter((appointment) => appointment.date === today)
    .sort((left, right) => left.time.localeCompare(right.time));
  const upcomingAppointments = appointments
    .filter((appointment) => appointment.date >= today)
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) ||
        left.time.localeCompare(right.time),
    );
  const weekStart = new Date();
  weekStart.setHours(0, 0, 0, 0);
  const dayOfWeek = weekStart.getDay();
  weekStart.setDate(weekStart.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart);
    date.setDate(weekStart.getDate() + index);
    return {
      date: toDateKey(date),
      label: new Intl.DateTimeFormat("pt-BR", { weekday: "short" })
        .format(date)
        .replace(".", "")
        .toUpperCase(),
      number: String(date.getDate()),
      month: new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(date),
    };
  });
  const weekAppointments = appointments
    .filter(
      (appointment) =>
        appointment.date >= weekDays[0].date &&
        appointment.date <= weekDays[weekDays.length - 1].date,
    )
    .sort((left, right) => left.date.localeCompare(right.date) || left.time.localeCompare(right.time));

  return (
    <div className="module-page">
      <PageHeader
        eyebrow={
          isAesthetics
            ? "Agenda da clínica"
            : isAutomotive
              ? "Agenda da loja"
              : "Rotina da equipe"
        }
        title={
          isAesthetics
            ? "Agenda"
            : isAutomotive
              ? "Agenda de serviços"
              : "Agendamentos"
        }
        description={
          isAutomotive
            ? "Organize instalações, aplicações de insulfilm e trocas de vidros."
            : isAesthetics
              ? "Organize os horários da clínica e acompanhe os próximos procedimentos."
            : "Acompanhe os próximos atendimentos ou filtre por dia e semana."
        }
        actions={
          <SegmentedControl
            label="Visualização dos agendamentos"
            options={scheduleOptions}
            value={activeView}
            onChange={setActiveView}
          />
        }
      />
      <section className="panel schedule-panel">
        <div className="panel__heading">
          <div>
            <h2>
              {activeView === "upcoming"
                ? isAesthetics
                  ? "Próximos procedimentos"
                  : "Próximos atendimentos"
                : activeView === "day"
                  ? formatLongDate(today)
                  : `Semana de ${formatShortDate(weekDays[0].date)} a ${formatShortDate(weekDays[6].date)}`}
            </h2>
            <p>
              {activeView === "upcoming"
                ? `${upcomingAppointments.length} ${isAesthetics ? "procedimentos" : "atendimentos"} futuros`
                : activeView === "day"
                  ? `${todayAppointments.length} ${isAesthetics ? "procedimentos" : "atendimentos"} na agenda de hoje`
                  : `${weekAppointments.length} ${isAesthetics ? "procedimentos" : "atendimentos"} nesta semana`}
            </p>
          </div>
          <span className="schedule-panel__timezone">Horário local</span>
        </div>

        {error ? <p className="module-request-error" role="alert">{error}</p> : null}
        {loading ? <p className="table-empty" role="status">Carregando agenda...</p> : null}
        {!loading && !error && activeView === "upcoming" ? (
          upcomingAppointments.length ? (
            <div className="daily-agenda">
              {upcomingAppointments.map((appointment) => (
                <AppointmentCard
                  appointment={appointment}
                  isAutomotive={isAutomotive}
                  isAesthetics={isAesthetics}
                  key={appointment.id}
                  showDate
                />
              ))}
            </div>
          ) : (
            <p className="table-empty">
              {isAesthetics
                ? "Nenhum procedimento futuro encontrado."
                : "Nenhum agendamento futuro encontrado."}
            </p>
          )
        ) : null}
        {!loading && !error && activeView === "day" ? (
          todayAppointments.length ? (
            <div className="daily-agenda">
              {todayAppointments.map((appointment) => (
                <AppointmentCard
                  appointment={appointment}
                  isAutomotive={isAutomotive}
                  isAesthetics={isAesthetics}
                  key={appointment.id}
                />
              ))}
            </div>
          ) : (
            <p className="table-empty">
              {isAesthetics
                ? "Nenhum procedimento agendado para hoje."
                : "Nenhum atendimento agendado para hoje."}
            </p>
          )
        ) : null}
        {!loading && !error && activeView === "week" ? (
          <div className="week-board-scroll">
            <div className="week-board">
              {weekDays.map((day) => {
                const dayAppointments = weekAppointments.filter(
                  (appointment) => appointment.date === day.date,
                );
                return (
                  <section
                    className={`week-column${day.date === today ? " week-column--today" : ""}`}
                    key={day.date}
                  >
                    <header className="week-column__heading">
                      <span>{day.label}</span>
                      <strong>{day.number}</strong>
                      <span>{day.month}</span>
                    </header>
                    <div className="week-column__events">
                      {dayAppointments.map((appointment) => (
                        <article className="week-event" key={appointment.id}>
                          <time>{appointment.time}</time>
                          <strong>{appointment.customerName}</strong>
                          <span>{appointment.service}</span>
                          <span className="week-event__technician">
                            {isAesthetics ? "Profissional: " : ""}
                            {appointment.technician}
                          </span>
                          {appointment.recurrence !== "none" ? (
                            <span>{recurrenceLabel(appointment.recurrence)}</span>
                          ) : null}
                          <StatusBadge status={statusLabels[appointment.status]} />
                        </article>
                      ))}
                      {dayAppointments.length === 0 ? (
                        <span className="week-column__empty">
                          {isAesthetics ? "Sem procedimentos" : "Sem atendimentos"}
                        </span>
                      ) : null}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        ) : null}
        <p className="panel__footnote">
          A agenda mostra os próximos dois meses. Os registros continuam salvos,
          mesmo quando ficam fora dessa janela.
        </p>
      </section>
    </div>
  );
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Não foi possível carregar os agendamentos.";
}

function recurrenceLabel(recurrence: Appointment["recurrence"]) {
  if (recurrence === "none") return "";
  const labels: Record<Exclude<Appointment["recurrence"], "none">, string> = {
    every_15_days: "A cada 15 dias",
    every_30_days: "A cada 30 dias",
    every_3_months: "A cada 3 meses",
    every_6_months: "A cada 6 meses",
  };
  return labels[recurrence];
}
