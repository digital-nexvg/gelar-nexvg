import { useState } from "react";
import { PageHeader } from "../../components/PageHeader";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";

type ScheduleView = "day" | "week";
type Appointment = {
  id: string;
  date: string;
  time: string;
  client: string;
  address: string;
  technician: string;
  service: string;
  status: Extract<StatusValue, "Confirmado" | "Em rota" | "Concluída">;
};

const appointments: Appointment[] = [
  {
    id: "ag-1",
    date: "2026-11-23",
    time: "08:00",
    client: "Residencial Parque das Flores",
    address: "Rua das Acácias, 142 · Centro",
    technician: "Ana Souza",
    service: "Instalação",
    status: "Concluída",
  },
  {
    id: "ag-2",
    date: "2026-11-23",
    time: "13:30",
    client: "Loja Estação",
    address: "Av. Brasil, 880 · Vila Nova",
    technician: "Rafael Costa",
    service: "Reparo",
    status: "Concluída",
  },
  {
    id: "ag-3",
    date: "2026-11-24",
    time: "09:00",
    client: "Clínica Vida Nova",
    address: "Rua XV de Novembro, 510 · Centro",
    technician: "Marcos Lima",
    service: "Higienização",
    status: "Concluída",
  },
  {
    id: "ag-4",
    date: "2026-11-24",
    time: "14:00",
    client: "Padaria Trigo Bom",
    address: "Rua Paraná, 36 · Jardim América",
    technician: "Ana Souza",
    service: "Manutenção preventiva",
    status: "Concluída",
  },
  {
    id: "ag-5",
    date: "2026-11-25",
    time: "08:30",
    client: "Empório Central",
    address: "Av. Independência, 1040 · Centro",
    technician: "Rafael Costa",
    service: "Manutenção corretiva",
    status: "Concluída",
  },
  {
    id: "ag-6",
    date: "2026-11-25",
    time: "15:00",
    client: "Escritório Horizonte",
    address: "Rua do Comércio, 215 · Alto da Serra",
    technician: "Marcos Lima",
    service: "Reparo",
    status: "Concluída",
  },
  {
    id: "ag-7",
    date: "2026-11-26",
    time: "09:00",
    client: "Academia Movimento",
    address: "Av. das Torres, 755 · Jardim",
    technician: "Ana Souza",
    service: "Manutenção preventiva",
    status: "Concluída",
  },
  {
    id: "ag-8",
    date: "2026-11-26",
    time: "13:00",
    client: "Padaria Trigo Bom",
    address: "Rua Paraná, 36 · Jardim América",
    technician: "Rafael Costa",
    service: "Manutenção corretiva",
    status: "Concluída",
  },
  {
    id: "ag-9",
    date: "2026-11-27",
    time: "08:00",
    client: "Residencial Aurora",
    address: "Rua das Palmeiras, 420 · Centro",
    technician: "Ana Souza",
    service: "Instalação",
    status: "Confirmado",
  },
  {
    id: "ag-10",
    date: "2026-11-27",
    time: "10:30",
    client: "Padaria Trigo Bom",
    address: "Rua Paraná, 36 · Jardim América",
    technician: "Rafael Costa",
    service: "Manutenção corretiva",
    status: "Em rota",
  },
  {
    id: "ag-11",
    date: "2026-11-27",
    time: "14:00",
    client: "Supermercado Ponto Sul",
    address: "Av. Independência, 1820 · Centro",
    technician: "Marcos Lima",
    service: "Manutenção preventiva",
    status: "Confirmado",
  },
  {
    id: "ag-12",
    date: "2026-11-28",
    time: "09:00",
    client: "Condomínio Alameda",
    address: "Rua dos Ipês, 75 · Jardim América",
    technician: "Ana Souza",
    service: "Higienização",
    status: "Confirmado",
  },
];

const weekDays = [
  { date: "2026-11-23", day: "SEG", number: "23" },
  { date: "2026-11-24", day: "TER", number: "24" },
  { date: "2026-11-25", day: "QUA", number: "25" },
  { date: "2026-11-26", day: "QUI", number: "26" },
  { date: "2026-11-27", day: "SEX", number: "27" },
];

const scheduleOptions = [
  { value: "day", label: "Dia" },
  { value: "week", label: "Semana" },
] as const;

const dailyAppointments = appointments.filter(
  (appointment) => appointment.date === "2026-11-27",
);

function AppointmentCard({ appointment }: { appointment: Appointment }) {
  return (
    <article className="appointment-card">
      <div className="appointment-card__time">{appointment.time}</div>
      <div className="appointment-card__content">
        <div className="appointment-card__topline">
          <h3>{appointment.client}</h3>
          <StatusBadge status={appointment.status} />
        </div>
        <p>{appointment.service}</p>
        <div className="appointment-card__details">
          <span>{appointment.address}</span>
          <span>Técnico: {appointment.technician}</span>
        </div>
      </div>
    </article>
  );
}

export function SchedulePage() {
  const [activeView, setActiveView] = useState<ScheduleView>("day");

  return (
    <div className="module-page">
      <PageHeader
        eyebrow="Rotina da equipe"
        title="Agendamentos"
        description="Atendimentos programados e distribuição dos técnicos."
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
              {activeView === "day"
                ? "Sexta-feira, 27 de novembro"
                : "Semana de 23 a 27 de novembro"}
            </h2>
            <p>
              {activeView === "day"
                ? `${dailyAppointments.length} atendimentos na agenda de hoje`
                : "Agenda da equipe · 2026"}
            </p>
          </div>
          <span className="schedule-panel__timezone">Horário local</span>
        </div>

        {activeView === "day" ? (
          <div className="daily-agenda">
            {dailyAppointments.map((appointment) => (
              <AppointmentCard
                appointment={appointment}
                key={appointment.id}
              />
            ))}
          </div>
        ) : (
          <div className="week-board">
            {weekDays.map((day) => {
              const dayAppointments = appointments.filter(
                (appointment) => appointment.date === day.date,
              );
              return (
                <section className="week-column" key={day.date}>
                  <header className="week-column__heading">
                    <span>{day.day}</span>
                    <strong>{day.number}</strong>
                  </header>
                  <div className="week-column__events">
                    {dayAppointments.map((appointment) => (
                      <article
                        className="week-event"
                        key={appointment.id}
                      >
                        <time>{appointment.time}</time>
                        <strong>{appointment.client}</strong>
                        <span>{appointment.service}</span>
                        <span className="week-event__technician">
                          {appointment.technician}
                        </span>
                        <StatusBadge status={appointment.status} />
                      </article>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
        <p className="panel__footnote">
          Endereços e responsáveis são dados demonstrativos da equipe técnica.
        </p>
      </section>
    </div>
  );
}
