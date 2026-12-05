export type StatusValue =
  | "Pago"
  | "Pendente"
  | "Vencido"
  | "Aberta"
  | "Agendada"
  | "Em execução"
  | "Aguardando peças"
  | "Aguardando insumos"
  | "Concluída"
  | "Cancelada"
  | "Confirmado"
  | "Em rota"
  | "Normal"
  | "Baixo"
  | "Atenção";

const statusClassNames: Record<StatusValue, string> = {
  Pago: "paid",
  Pendente: "pending",
  Vencido: "overdue",
  Aberta: "open",
  Agendada: "scheduled",
  "Em execução": "progress",
  "Aguardando peças": "waiting",
  "Aguardando insumos": "waiting",
  Concluída: "completed",
  Cancelada: "cancelled",
  Confirmado: "confirmed",
  "Em rota": "progress",
  Normal: "normal",
  Baixo: "overdue",
  Atenção: "pending",
};

export function StatusBadge({ status }: { status: StatusValue }) {
  return (
    <span className={`status-badge status-badge--${statusClassNames[status]}`}>
      <span className="status-badge__dot" />
      {status}
    </span>
  );
}
