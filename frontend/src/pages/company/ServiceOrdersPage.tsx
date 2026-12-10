import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { MetricCard } from "../../components/MetricCard";
import { PageHeader } from "../../components/PageHeader";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";
import { TeamOrderAssignment } from "../../components/TeamOrderAssignment";
import { TeamAttendance } from "../../components/TeamAttendance";
import { ApiError, type CompanySessionUser } from "../../services/api";
import {
  operationsApi,
  type ServiceOrder,
  type ServiceOrderListItem,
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

type ServiceOrderPeriod = "all" | "7days" | "1month" | "3months";

const serviceOrderPeriods: Array<{ value: ServiceOrderPeriod; label: string }> = [
  { value: "all", label: "Todas as datas" },
  { value: "7days", label: "Últimos 7 dias" },
  { value: "1month", label: "Último mês" },
  { value: "3months", label: "Últimos 3 meses" },
];

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function dateKey(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function subtractMonths(value: Date, months: number) {
  const result = new Date(value);
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() - months);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, lastDay));
  return result;
}

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function ServiceOrdersPage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const isAesthetics = sessionUser.company.segment === "aesthetics";
  const isFieldOperation = !isAutomotive && !isAesthetics;
  const [orders, setOrders] = useState<ServiceOrderListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [period, setPeriod] = useState<ServiceOrderPeriod>("all");
  const [customerSearch, setCustomerSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ServiceOrder["status"] | "main">("main");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [today, setToday] = useState(() => new Date());
  const [detailRefreshing, setDetailRefreshing] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [managerAttendanceOpen, setManagerAttendanceOpen] = useState(false);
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
    let timer: number;
    function updateToday() {
      const now = new Date();
      setToday(now);
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      window.clearTimeout(timer);
      timer = window.setTimeout(updateToday, midnight.getTime() - now.getTime());
    }
    updateToday();
    window.addEventListener("focus", updateToday);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", updateToday);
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

  const todayKey = dateKey(today);
  const periodStart = period === "7days"
    ? dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6))
    : period === "1month"
      ? dateKey(subtractMonths(today, 1))
      : period === "3months"
        ? dateKey(subtractMonths(today, 3))
        : null;
  const normalizedCustomerSearch = normalizeSearch(customerSearch.trim());
  const filteredOrders = orders.filter((order) =>
    (!periodStart || (order.date >= periodStart && order.date <= todayKey)) &&
    (!normalizedCustomerSearch ||
      normalizeSearch(order.customerName).includes(normalizedCustomerSearch)) &&
    (!isFieldOperation || (statusFilter === "main"
      ? order.status !== "completed" ||
        (order.completedAt !== null && dateKey(new Date(order.completedAt)) === todayKey)
      : order.status === statusFilter)),
  );
  const openCount = filteredOrders.filter(
    (order) => !["completed", "cancelled"].includes(order.status),
  ).length;
  const inProgressCount = filteredOrders.filter(
    (order) => order.status === "in_progress",
  ).length;
  const waitingCount = filteredOrders.filter(
    (order) => order.status === "waiting_parts",
  ).length;
  const completedCount = filteredOrders.filter(
    (order) => order.status === "completed",
  ).length;

  async function changeStatus(status: ServiceOrder["status"]) {
    if (!selectedOrder || detailRefreshing || detailError) return;
    setSaving(true);
    setError("");
    try {
      await operationsApi.updateServiceOrderStatus(selectedOrder.id, status);
      try {
        setOrders(await operationsApi.getServiceOrders());
      } catch (requestError) {
        setOrders((current) =>
          current.map((order) =>
            order.id === selectedOrder.id ? { ...order, status, completedAt: null } : order,
          ),
        );
        setError(`Status salvo, mas não foi possível atualizar a lista: ${getErrorMessage(requestError)}`);
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  function closeDetails() {
    setSelectedId(null);
    setManagerAttendanceOpen(false);
    setDetailRefreshing(false);
    setDetailError("");
    window.setTimeout(() => {
      listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  }

  function selectOrder(orderId: string) {
    if (saving || exporting) return;
    if (orderId !== selectedId) {
      setManagerAttendanceOpen(false);
      setDetailRefreshing(!isAutomotive && !isAesthetics);
      setDetailError("");
      setExportError("");
      setSelectedId(orderId);
    }
  }

  async function exportPdf() {
    if (!selectedOrder || exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const [report, pdf] = await Promise.all([
        operationsApi.getServiceOrderReport(selectedOrder.id),
        import("../../services/serviceOrderPdf"),
      ]);
      pdf.downloadServiceOrderPdf(report, sessionUser.company, {
        status: (status) => getStatusLabel(status, isAesthetics),
        service: (serviceType) => getServiceLabel(serviceType, isAutomotive, isAesthetics),
      });
    } catch (requestError) {
      setExportError(`Não foi possível exportar o PDF: ${getErrorMessage(requestError)}`);
    } finally {
      setExporting(false);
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
          value={String(filteredOrders.length).padStart(2, "0")}
          detail={isAesthetics ? "Procedimentos encontrados" : "Ordens encontradas"}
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
          <div className="service-orders-filter-actions">
            <span className="panel__count">
              {filteredOrders.length} {isAesthetics ? "procedimentos" : "ordens"}
            </span>
            <button
              type="button"
              className="service-orders-filter-toggle"
              aria-expanded={filtersOpen}
              aria-controls="service-orders-filter-options"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                <path d="M4 5h16l-6.5 7.3V19l-3 1v-7.7L4 5Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
              </svg>
              Filtros
              {(period !== "all" || customerSearch.trim() || (isFieldOperation && statusFilter !== "main")) ? (
                <span className="service-orders-filter-indicator">Ativos</span>
              ) : null}
            </button>
          </div>
        </div>
        {error ? (
          <p className="module-request-error" role="alert">{error}</p>
        ) : null}
        <div id="service-orders-filter-options" hidden={!filtersOpen}>
          <div className="service-orders-filters">
            {isFieldOperation ? (
              <label>
                Status
                <select
                  disabled={saving || exporting}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === "main" || statusOptions.some((option) => option.value === value)) {
                      const selected = statusOptions.find((option) => option.value === value);
                      setStatusFilter(selected?.value ?? "main");
                      setSelectedId(null);
                    }
                  }}
                  value={statusFilter}
                >
                  <option value="main">Visão principal</option>
                  {statusOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <label>
              Período da OS
              <select
                onChange={(event) => setPeriod(
                  serviceOrderPeriods.find((option) => option.value === event.target.value)?.value ?? "all",
                )}
                value={period}
              >
                {serviceOrderPeriods.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <label>
              Cliente
              <input
                autoComplete="off"
                onChange={(event) => setCustomerSearch(event.target.value)}
                placeholder="Digite o nome do cliente"
                type="search"
                value={customerSearch}
              />
            </label>
          </div>
          {isFieldOperation && statusFilter === "main" ? (
            <p className="service-orders-filter-note">
              Concluídas aparecem nesta visão apenas no dia da conclusão. Para consultar as anteriores, selecione o status Concluída.
            </p>
          ) : null}
        </div>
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
              {filteredOrders.map((order) => (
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
              {!loading && filteredOrders.length === 0 ? (
                <tr>
                  <td className="table-empty" colSpan={5}>
                    {orders.length === 0
                      ? "Nenhuma ordem cadastrada."
                      : "Nenhuma OS encontrada com os filtros selecionados."}
                  </td>
                </tr>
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
              {!["completed", "cancelled"].includes(selectedOrder.status) ? (
                <button
                  type="button"
                  className="order-detail__close"
                  disabled={saving || exporting || detailRefreshing || Boolean(detailError)}
                  onClick={() => setManagerAttendanceOpen(true)}
                >
                  Registrar atendimento
                </button>
              ) : null}
              <button
                type="button"
                className="order-detail__close"
                disabled={exporting || saving}
                onClick={() => void exportPdf()}
              >
                {exporting ? "Gerando PDF..." : "Exportar PDF"}
              </button>
              <button
                type="button"
                className="order-detail__close"
                disabled={exporting}
                onClick={closeDetails}
              >
                Voltar à listagem
              </button>
            </div>
          </div>
          {exportError ? <p className="module-request-error" role="alert">{exportError}</p> : null}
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
            <div>
              <span>Garantia</span>
              <strong>
                {selectedOrder.warrantyDays
                  ? `${selectedOrder.warrantyDays} dias`
                  : "Não informada"}
              </strong>
            </div>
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
                disabled={saving || exporting || detailRefreshing || Boolean(detailError)}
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
          {managerAttendanceOpen ? (
            <TeamAttendance
              key={`operation-${selectedOrder.id}`}
              orderId={selectedOrder.id}
              manager
              editable
              canClose
              onBack={() => setManagerAttendanceOpen(false)}
              onSaved={(closed, attendance) => {
                if (!closed) return;
                setManagerAttendanceOpen(false);
                const completedAt =
                  attendance.closures[attendance.closures.length - 1]?.closedAt ?? null;
                setOrders((current) => current.map((order) =>
                  order.id === selectedOrder.id
                    ? { ...order, status: "completed", completedAt }
                    : order,
                ));
                operationsApi.getServiceOrders()
                  .then(setOrders)
                  .catch((requestError: unknown) => {
                    setError(`OS encerrada, mas não foi possível atualizar a lista: ${getErrorMessage(requestError)}`);
                  });
              }}
            />
          ) : !isAutomotive && !isAesthetics ? detailRefreshing ? (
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
