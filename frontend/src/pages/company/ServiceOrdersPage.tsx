import { useEffect, useRef, useState } from "react";
import { MetricCard } from "../../components/MetricCard";
import { PageHeader } from "../../components/PageHeader";
import { StatusBadge, type StatusValue } from "../../components/StatusBadge";

type ServiceType =
  | "Instalação"
  | "Manutenção preventiva"
  | "Manutenção corretiva"
  | "Higienização"
  | "Reparo";

type ServiceOrder = {
  id: string;
  client: string;
  address: string;
  equipment: string;
  type: ServiceType;
  problem: string;
  diagnosis: string;
  services: string[];
  materials: string[];
  technician: string;
  date: string;
  status: Extract<
    StatusValue,
    | "Aberta"
    | "Agendada"
    | "Em execução"
    | "Aguardando peças"
    | "Concluída"
    | "Cancelada"
  >;
};

const orders: ServiceOrder[] = [
  {
    id: "OS-2848",
    client: "Supermercado Ponto Sul",
    address: "Av. Independência, 1820 · Centro",
    equipment: "Splitão Carrier 60.000 BTU",
    type: "Manutenção preventiva",
    problem: "Revisão trimestral do sistema de climatização da loja.",
    diagnosis: "Filtros saturados e pressão de sucção dentro do esperado.",
    services: ["Limpeza de filtros", "Medição de pressão e temperatura"],
    materials: ["Desengraxante alcalino — 1 L", "Filtro lavável — 2 un."],
    technician: "Marcos Lima",
    date: "27 nov · 14:00",
    status: "Em execução",
  },
  {
    id: "OS-2851",
    client: "Residencial Aurora",
    address: "Rua das Palmeiras, 420 · Centro",
    equipment: "Multi-split LG — 3 evaporadoras",
    type: "Instalação",
    problem: "Instalação de sistema multi-split em três ambientes.",
    diagnosis: "Pontos elétricos e drenos conferidos; tubulação dimensionada.",
    services: ["Instalação de evaporadoras", "Vácuo e teste de estanqueidade"],
    materials: ["Tubo de cobre 1/4 — 12 m", "Cabo PP 4 x 1,5 mm² — 15 m"],
    technician: "Ana Souza",
    date: "27 nov · 08:00",
    status: "Agendada",
  },
  {
    id: "OS-2842",
    client: "Padaria Trigo Bom",
    address: "Rua Paraná, 36 · Jardim América",
    equipment: "Câmara fria — unidade condensadora",
    type: "Manutenção corretiva",
    problem: "Temperatura da câmara acima do ponto de operação.",
    diagnosis: "Sensor de degelo fora da faixa; aguardando peça compatível.",
    services: ["Inspeção do circuito de comando", "Teste de continuidade"],
    materials: ["Sensor NTC para câmara fria — 1 un. (pendente)"],
    technician: "Rafael Costa",
    date: "27 nov · 10:30",
    status: "Aguardando peças",
  },
  {
    id: "OS-2839",
    client: "Clínica Vida Nova",
    address: "Rua XV de Novembro, 510 · Centro",
    equipment: "Cassete Daikin 36.000 BTU",
    type: "Higienização",
    problem: "Odor no retorno de ar e redução de vazão.",
    diagnosis: "Bandeja de condensado com acúmulo de biofilme.",
    services: ["Higienização de evaporadora", "Desobstrução do dreno"],
    materials: ["Sanitizante HVAC — 500 ml", "Manta filtrante — 1 un."],
    technician: "Marcos Lima",
    date: "26 nov · 09:00",
    status: "Concluída",
  },
  {
    id: "OS-2837",
    client: "Escritório Horizonte",
    address: "Rua do Comércio, 215 · Alto da Serra",
    equipment: "Split Midea 18.000 BTU",
    type: "Reparo",
    problem: "Equipamento desarma após alguns minutos de funcionamento.",
    diagnosis: "Capacitor de partida fora da faixa nominal.",
    services: ["Substituição do capacitor", "Teste de corrente do compressor"],
    materials: ["Capacitor 35 µF — 1 un."],
    technician: "Rafael Costa",
    date: "27 nov · 11:00",
    status: "Aberta",
  },
  {
    id: "OS-2831",
    client: "Loja Estação",
    address: "Av. Brasil, 880 · Vila Nova",
    equipment: "Cortina de ar Elgin 1,5 m",
    type: "Reparo",
    problem: "Ruído na partida da cortina de ar.",
    diagnosis: "Solicitação cancelada pelo cliente antes do atendimento.",
    services: ["Atendimento cancelado"],
    materials: ["Nenhum material aplicado"],
    technician: "Ana Souza",
    date: "25 nov · 15:30",
    status: "Cancelada",
  },
];

export function ServiceOrdersPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const listRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const selectedOrder =
    orders.find((order) => order.id === selectedId);
  const countByStatus = (status: ServiceOrder["status"]) =>
    orders.filter((order) => order.status === status).length;

  useEffect(() => {
    if (selectedId !== null) {
      detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [selectedId]);

  function closeDetails() {
    setSelectedId(null);
    window.setTimeout(() => {
      listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  }

  return (
    <div className="module-page">
      <PageHeader
        eyebrow="Operação de campo"
        title="Ordens de serviço"
        description="Acompanhe atendimentos, equipamentos e registros técnicos."
      />

      <section className="metrics-grid metrics-grid--four" aria-label="Resumo das ordens">
        <MetricCard
          label="Na lista"
          value={String(orders.length).padStart(2, "0")}
          detail="Ordens recentes"
          tone="blue"
        />
        <MetricCard
          label="Em execução"
          value={String(countByStatus("Em execução")).padStart(2, "0")}
          detail="Atendimento em campo"
          tone="teal"
        />
        <MetricCard
          label="Aguardando peças"
          value={String(countByStatus("Aguardando peças")).padStart(2, "0")}
          detail="Dependem de material"
          tone="amber"
        />
        <MetricCard
          label="Concluídas"
          value={String(countByStatus("Concluída")).padStart(2, "0")}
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
            <h2 id="orders-list-title">Ordens recentes</h2>
            <p>Selecione uma OS para consultar o registro técnico.</p>
          </div>
          <span className="panel__count">{orders.length} ordens</span>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Número</th>
                <th scope="col">Cliente / equipamento</th>
                <th scope="col">Atendimento</th>
                <th scope="col">Técnico</th>
                <th scope="col">Data</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr
                  key={order.id}
                  className={`service-order-row${
                    selectedId === order.id ? " is-selected" : ""
                  }`}
                  tabIndex={0}
                  aria-label={`Abrir detalhes de ${order.id}, ${order.client}`}
                  onClick={() => setSelectedId(order.id)}
                  onKeyDown={(event) => {
                    if (
                      event.target === event.currentTarget &&
                      (event.key === "Enter" || event.key === " ")
                    ) {
                      event.preventDefault();
                      setSelectedId(order.id);
                    }
                  }}
                >
                  <td>
                    <button
                      type="button"
                      className="order-select"
                      aria-pressed={selectedId === order.id}
                      aria-label={`Ver detalhes da ordem ${order.id}`}
                      aria-expanded={selectedId === order.id}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedId(order.id);
                      }}
                    >
                      <span>{order.id}</span>
                      <span className="order-select__hint">Ver detalhes</span>
                    </button>
                  </td>
                  <td>
                    <span className="table-primary">{order.client}</span>
                    <span className="table-secondary">{order.equipment}</span>
                  </td>
                  <td>{order.type}</td>
                  <td>{order.technician}</td>
                  <td className="table-date">{order.date}</td>
                  <td>
                    <StatusBadge status={order.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selectedOrder ? (
        <section
          className="panel order-detail"
          aria-labelledby="order-detail-title"
          ref={detailRef}
        >
          <div className="panel__heading">
            <div>
              <span className="module-heading__eyebrow">Ficha técnica</span>
              <h2 id="order-detail-title">{selectedOrder.id}</h2>
              <p>{selectedOrder.client}</p>
            </div>
            <div className="order-detail__actions">
              <StatusBadge status={selectedOrder.status} />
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
            <div>
              <span>Cliente</span>
              <strong>{selectedOrder.client}</strong>
            </div>
            <div>
              <span>Endereço</span>
              <strong>{selectedOrder.address}</strong>
            </div>
            <div>
              <span>Equipamento</span>
              <strong>{selectedOrder.equipment}</strong>
            </div>
            <div>
              <span>Tipo de atendimento</span>
              <strong>{selectedOrder.type}</strong>
            </div>
            <div>
              <span>Técnico responsável</span>
              <strong>{selectedOrder.technician}</strong>
            </div>
            <div>
              <span>Data prevista</span>
              <strong>{selectedOrder.date}</strong>
            </div>
          </div>
          <div className="order-detail__body">
            <div className="order-detail__text">
              <div>
                <h3>Problema relatado</h3>
                <p>{selectedOrder.problem}</p>
              </div>
              <div>
                <h3>Diagnóstico técnico</h3>
                <p>{selectedOrder.diagnosis}</p>
              </div>
            </div>
            <div className="order-detail__lists">
              <div>
                <h3>Serviços executados</h3>
                <ul>
                  {selectedOrder.services.map((service) => (
                    <li key={service}>{service}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3>Materiais utilizados</h3>
                <ul>
                  {selectedOrder.materials.map((material) => (
                    <li key={material}>{material}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
