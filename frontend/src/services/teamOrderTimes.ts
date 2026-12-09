import type { ServiceOrder } from "./operationsApi";
import type { TeamOrderEvent, TeamServiceOrder } from "./teamApi";

export function isTeamHistoryOrder(order: Pick<TeamServiceOrder, "status" | "completedAt">, today: Date) {
  return order.status === "cancelled" ||
    (order.status === "completed" && order.completedAt !== null &&
      new Date(order.completedAt).toDateString() === today.toDateString());
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export function teamOrderTimeLabels(
  events: TeamOrderEvent[], status: ServiceOrder["status"] | undefined, loading: boolean, failed: boolean,
) {
  const latest = [...events].reverse();
  const start = latest.find((event) => event.kind === "status" && event.newStatus === "in_progress");
  const completion = latest.find((event) => event.kind === "status" && event.newStatus === "completed");
  const startLabel = loading
    ? "Carregando..."
    : failed
      ? "Não foi possível carregar o início."
      : start ? `${formatDateTime(start.createdAt)} · ${start.actorName}` : "Não registrado.";
  const completionLabel = status === "cancelled"
    ? "OS cancelada."
    : status !== "completed"
      ? "Ainda não encerrada."
      : loading
        ? "Carregando..."
        : failed
          ? "Não foi possível carregar o encerramento."
          : completion ? `${formatDateTime(completion.createdAt)} · ${completion.actorName}` : "Não registrado.";
  return { startLabel, completionLabel };
}
