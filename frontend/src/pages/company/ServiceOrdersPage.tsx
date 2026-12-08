import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { MetricCard } from "../../components/MetricCard";
import { PageHeader } from "../../components/PageHeader";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";
import { TeamOrderAssignment } from "../../components/TeamOrderAssignment";
import { ApiError, type CompanySessionUser } from "../../services/api";
import {
  operationsApi,
  type ServiceOrder,
} from "../../services/operationsApi";

const statusLabels: Record<ServiceOrder["status"], StatusValue> = {
  open: "Aberta",
  scheduled: "Agendada",
  in_progress: "Em execução",
  waiting_parts: "Aguardando peças",
  completed: "Concluída",
  cancelled: "Cancelada",
};

const serviceLabels: Partial<Record<ServiceOrder["serviceType"], string>> = {
  installation: "Instalação",
  preventive: "Manutenção preventiva",
  corrective: "Manutenção corretiva",
  cleaning: "Higienização",
  repair: "Reparo",
  window_film: "Aplicação de insulfilm",
  windshield_replacement: "Troca de para-brisa ou vidro",
  multimedia_installation: "Instalação de multimídia",
  alarm_lock_installation: "Instalação de alarme ou trava elétrica",
  hitch_cover_installation: "Instalação de engate ou capota",
  power_window_installation: "Instalação de vidro elétrico",
  other_automotive: "Outro serviço automotivo",
  skin_cleansing: "Limpeza de pele",
  facial_treatment: "Tratamento facial",
  body_treatment: "Tratamento corporal",
  massage: "Massagem",
  hair_removal: "Depilação",
  other_aesthetic: "Outro procedimento",
};

const automotiveServiceLabels: Partial<
  Record<ServiceOrder["serviceType"], string>
> = {
  window_film: "Insulfilm",
  windshield_replacement: "Para-brisa / vidros",
  multimedia_installation: "Multimídia",
  alarm_lock_installation: "Alarmes / travas",
  hitch_cover_installation: "Engates / capotas",
  power_window_installation: "Vidro elétrico",
  other_automotive: "Outro serviço",
};

const aestheticServiceLabels: Partial<
  Record<ServiceOrder["serviceType"], string>
> = {
  skin_cleansing: "Limpeza de pele",
  facial_treatment: "Tratamento facial",
  body_treatment: "Tratamento corporal",
  massage: "Massagem",
  hair_removal: "Depilação",
  other_aesthetic: "Outro procedimento",
};

const aestheticStatusLabels: Partial<
  Record<ServiceOrder["status"], StatusValue>
> = {
  waiting_parts: "Aguardando insumos",
};

const statusOptions: Array<{ value: ServiceOrder["status"]; label: string }> = [
  { value: "open", label: "Aberta" },
  { value: "scheduled", label: "Agendada" },
  { value: "in_progress", label: "Em execução" },
  { value: "waiting_parts", label: "Aguardando peças" },
  { value: "completed", label: "Concluída" },
  { value: "cancelled", label: "Cancelada" },
];

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

export function ServiceOrdersPage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [detailRefreshing, setDetailRefreshing] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailAttempt, setDetailAttempt] = useState(0);
  const listRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const selectedOrder = orders.find((order) => order.id === selectedId);

  useEffect(() => {
    let active = true;
    operationsApi
      .getServiceOrders()
      .then((result) => {
        if (active) setOrders(result);
      })
      .catch((requestError: unknown) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (selectedId !== null) {
      detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || isAutomotive || isAesthetics) return;
    let active = true;
    setDetailRefreshing(true);
    setDetailError("");
    operationsApi.getServiceOrders()
      .then((result) => { if (active) setOrders(result); })
      .catch((requestError: unknown) => { if (active) setDetailError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setDetailRefreshing(false); });
    return () => { active = false; };
  }, [selectedId, isAutomotive, isAesthetics, detailAttempt]);

  const openCount = orders.filter(
    (order) => !["completed", "cancelled"].includes(order.status),
  ).length;
  const inProgressCount = orders.filter(
    (order) => order.status === "in_progress",
  ).length;
  const waitingCount = orders.filter(
    (order) => order.status === "waiting_parts",
  ).length;
  const completedCount = orders.filter(
    (order) => order.status === "completed",
  ).length;

  async function changeStatus(status: ServiceOrder["status"]) {
    if (!selectedOrder || detailRefreshing || detailError) return;
    setSaving(true);
    setError("");
    try {
      await operationsApi.updateServiceOrderStatus(selectedOrder.id, status);
      setOrders((current) =>
        current.map((order) =>
          order.id === selectedOrder.id ? { ...order, status } : order,
        ),
      );
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  function closeDetails() {
    setSelectedId(null);
    setDetailRefreshing(false);
    setDetailError("");
    window.setTimeout(() => {
      listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  }

  function selectOrder(orderId: string) {
    if (saving) return;
    if (orderId !== selectedId) {
      setDetailRefreshing(!isAutomotive && !isAesthetics);
      setDetailError("");
      setSelectedId(orderId);
    }
  }

  return (
    <div className="module-page">
      <PageHeader
        eyebrow={isAesthetics ? "Atendimentos da clínica" : "Operação de campo"}
        title={isAesthetics ? "Procedimentos" : "Ordens de serviço"}
        description={
          isAutomotive
            ? "Acompanhe insulfilm, vidros, multimídia e acessórios automotivos."
            : isAesthetics
              ? "Acompanhe os procedimentos e os atendimentos da clínica."
            : "Acompanhe atendimentos, equipamentos e registros técnicos."
        }
      />

      <section className="metrics-grid metrics-grid--four" aria-label={isAesthetics ? "Resumo dos procedimentos" : "Resumo das ordens"}>
        <MetricCard
          label={isAesthetics ? "Registrados" : "Na lista"}
          value={String(orders.length).padStart(2, "0")}
          detail={isAesthetics ? "Procedimentos cadastrados" : "Ordens cadastradas"}
          tone="blue"
        />
        <MetricCard
          label={isAesthetics ? "Em atendimento" : "Em andamento"}
          value={String(inProgressCount).padStart(2, "0")}
          detail={
            isAesthetics
              ? `${openCount} procedimentos não finalizados`
              : `${openCount} ordens não finalizadas`
          }
          tone="teal"
        />
        <MetricCard
          label={isAesthetics ? "Aguardando insumos" : "Aguardando peças"}
          value={String(waitingCount).padStart(2, "0")}
          detail="Dependem de material"
          tone="amber"
        />
        <MetricCard
          label={isAesthetics ? "Concluídos" : "Concluídas"}
          value={String(completedCount).padStart(2, "0")}
          detail="Serviços finalizados"
          tone="blue"
        />
      </section>

      <section
        className="panel data-panel"
        aria-labelledby="orders-list-title"
        ref={listRef}
      >
        <div className="panel__heading">
          <div>
            <h2 id="orders-list-title">
              {isAesthetics ? "Procedimentos registrados" : "Ordens de serviço"}
            </h2>
            <p>
              {isAesthetics
                ? "Selecione um procedimento para consultar ou atualizar o atendimento."
                : "Selecione uma OS para consultar ou atualizar o status."}
            </p>
          </div>
          <span className="panel__count">
            {orders.length} {isAesthetics ? "procedimentos" : "ordens"}
          </span>
        </div>
        {error ? (
          <p className="module-request-error" role="alert">{error}</p>
        ) : null}
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{isAesthetics ? "Registro" : "Número"}</th>
                <th scope="col">
                  {isAutomotive
                    ? "Cliente / veículo"
                    : isAesthetics
                      ? "Cliente"
                      : "Cliente / equipamento"}
                </th>
                <th scope="col">
                  {isAesthetics
                    ? "Procedimento"
                    : isAutomotive
                      ? "Serviço"
                      : "Atendimento"}
                </th>
                <th scope="col">Data</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr
                  key={order.id}
                  className={`service-order-row${selectedId === order.id ? " is-selected" : ""}`}
                  tabIndex={0}
                  aria-label={`Abrir detalhes de ${order.number}, ${order.customerName}`}
                  onClick={() => selectOrder(order.id)}
                  onKeyDown={(event) => {
                    if (
                      event.target === event.currentTarget &&
                      (event.key === "Enter" || event.key === " ")
                    ) {
                      event.preventDefault();
                      selectOrder(order.id);
                    }
                  }}
                >
                  <td>
                    <button
                      type="button"
                      className="order-select"
                      aria-pressed={selectedId === order.id}
                      aria-label={`Ver detalhes da ordem ${order.number}`}
                      aria-expanded={selectedId === order.id}
                      onClick={(event) => {
                        event.stopPropagation();
                        selectOrder(order.id);
                      }}
                    >
                      <span>{order.number}</span>
                      <span className="order-select__hint">Ver detalhes</span>
                    </button>
                  </td>
                  <td>
                    <span className="table-primary">{order.customerName}</span>
                    {!isAesthetics && order.equipment ? (
                      <span className="table-secondary">{order.equipment}</span>
                    ) : null}
                  </td>
                  <td>
                    {getServiceLabel(order.serviceType, isAutomotive, isAesthetics)}
                  </td>
                  <td className="table-date">
                    {formatDate(order.date)}{order.scheduledTime ? ` · ${order.scheduledTime}` : ""}
                  </td>
                  <td>
                    <StatusBadge status={getStatusLabel(order.status, isAesthetics)} />
                  </td>
                </tr>
              ))}
              {loading ? (
                <tr><td className="table-empty" colSpan={5}>Carregando ordens...</td></tr>
              ) : null}
              {!loading && orders.length === 0 ? (
                <tr><td className="table-empty" colSpan={5}>Nenhuma ordem cadastrada.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="panel__footnote">
          Ordens salvas no armazenamento local de desenvolvimento.
        </p>
      </section>

      {selectedOrder ? (
        <section
          className="panel order-detail"
          aria-labelledby="order-detail-title"
          ref={detailRef}
        >
          <div className="panel__heading">
            <div>
              <span className="module-heading__eyebrow">
                {isAesthetics ? "Ficha do procedimento" : "Ficha técnica"}
              </span>
              <h2 id="order-detail-title">{selectedOrder.number}</h2>
              <p>{selectedOrder.customerName}</p>
            </div>
            <div className="order-detail__actions">
              <StatusBadge
                status={getStatusLabel(selectedOrder.status, isAesthetics)}
              />
              <button
                type="button"
                className="order-detail__close"
                onClick={closeDetails}
              >
                Voltar à listagem
              </button>
            </div>
          </div>
          <div className="order-detail__summary">
            <div><span>Cliente</span><strong>{selectedOrder.customerName}</strong></div>
            {!isAesthetics ? (
              <>
                <div><span>Telefone</span><strong>{selectedOrder.phone}</strong></div>
                <div><span>Endereço</span><strong>{selectedOrder.address}</strong></div>
                <div>
                  <span>{isAutomotive ? "Veículo / serviço" : "Equipamento"}</span>
                  <strong>{selectedOrder.equipment}</strong>
                </div>
              </>
            ) : null}
            <div>
              <span>
                {isAesthetics
                  ? "Procedimento"
                  : isAutomotive
                    ? "Serviço"
                    : "Tipo de atendimento"}
              </span>
              <strong>
                {getServiceLabel(
                  selectedOrder.serviceType,
                  isAutomotive,
                  isAesthetics,
                )}
              </strong>
            </div>
            <div>
              <span>{isAesthetics ? "Data do procedimento" : "Data prevista"}</span>
              <strong>
                {formatDate(selectedOrder.date)}
                {selectedOrder.scheduledTime ? ` · ${selectedOrder.scheduledTime}` : ""}
              </strong>
            </div>
            {!isAesthetics ? (
              <div><span>Prioridade</span><strong>{priorityLabel(selectedOrder.priority)}</strong></div>
            ) : null}
          </div>
          <div className="order-detail__body">
            {!isAesthetics || selectedOrder.problem ? (
              <div>
                <h3>{isAesthetics ? "Observações" : "Problema relatado"}</h3>
                <p>{selectedOrder.problem || "Não informado."}</p>
              </div>
            ) : null}
            <label className="order-status-control">
              <span>Atualizar status</span>
              <select
                disabled={saving || detailRefreshing || Boolean(detailError)}
                onChange={(event) => {
                  const status = statusOptions.find(
                    (option) => option.value === event.target.value,
                  )?.value;
                  if (status) void changeStatus(status);
                }}
                value={selectedOrder.status}
              >
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {isAesthetics && option.value === "waiting_parts"
                      ? "Aguardando insumos"
                      : option.label}
                  </option>
                ))}
              </select>
              {saving ? <small>Salvando status...</small> : null}
            </label>
          </div>
          {!isAutomotive && !isAesthetics ? detailRefreshing ? (
            <div className="team-order-section"><p role="status">Atualizando informações da OS...</p></div>
          ) : detailError ? (
            <div className="team-order-section">
              <p className="module-request-error" role="alert">{detailError}</p>
              <button type="button" className="order-detail__close" onClick={() => setDetailAttempt((value) => value + 1)}>
                Tentar novamente
              </button>
            </div>
          ) : <TeamOrderAssignment key={selectedOrder.id} order={selectedOrder} /> : null}
        </section>
      ) : null}
    </div>
  );
}

function getServiceLabel(
  serviceType: ServiceOrder["serviceType"],
  isAutomotive: boolean,
  isAesthetics: boolean,
) {
  return (
    (isAesthetics ? aestheticServiceLabels[serviceType] : undefined) ??
    (isAutomotive ? automotiveServiceLabels[serviceType] : undefined) ??
    serviceLabels[serviceType] ?? serviceType
  );
}

function getStatusLabel(
  status: ServiceOrder["status"],
  isAesthetics: boolean,
) {
  return (
    (isAesthetics ? aestheticStatusLabels[status] : undefined) ??
    statusLabels[status]
  );
}
function priorityLabel(priority: ServiceOrder["priority"]) {
  const labels: Record<ServiceOrder["priority"], string> = {
    normal: "Normal",
    high: "Alta",
    urgent: "Urgente",
  };
  return labels[priority];
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Não foi possível carregar as ordens de serviço.";
}
