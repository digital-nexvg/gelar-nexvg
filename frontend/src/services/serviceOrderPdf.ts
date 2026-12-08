import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import type { CompanySessionUser } from "./api";
import type { ServiceOrder, ServiceOrderReport } from "./operationsApi";
import { formatDateTime } from "./teamOrderTimes";

type ReportLabels = {
  status: (status: ServiceOrder["status"]) => string;
  service: (serviceType: string) => string;
};

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const quantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const units = { unit: "un.", meter: "m", kilogram: "kg", liter: "L" } as const;
const paymentMethods = {
  pix: "Pix", cash: "Dinheiro", card: "Cartão", transfer: "Transferência", boleto: "Boleto",
} as const;
const financeStatuses = { pending: "Pendente", paid: "Pago", overdue: "Vencido" } as const;
const categories = {
  service: "Serviços", parts: "Peças e materiais", transport: "Transporte",
  utilities: "Despesas fixas", other: "Outros",
} as const;

function date(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

export function createServiceOrderPdf(
  report: ServiceOrderReport,
  company: CompanySessionUser["company"],
  labels: ReportLabels,
) {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  doc.setFont("helvetica", "bold").setFontSize(13);
  const companyLines = doc.splitTextToSize(company.name, pageWidth - 2 * margin) as string[];
  const headerHeight = 24 + companyLines.length * 5;
  const top = headerHeight + 9;
  const bottom = 20;
  let y = top;

  function ensureSpace(height: number) {
    if (y + height > pageHeight - bottom) {
      doc.addPage();
      y = top;
    }
  }

  function table(title: string, headings: string[], rows: string[][]) {
    if (!rows.length) return;
    ensureSpace(25);
    autoTable(doc, {
      startY: y,
      margin: { top, bottom, left: margin, right: margin },
      theme: "grid",
      head: [
        [{ content: title, colSpan: headings.length, styles: { fillColor: [30, 74, 83], textColor: 255, fontStyle: "bold", fontSize: 10 } }],
        headings,
      ],
      body: rows,
      headStyles: { fillColor: [233, 241, 242], textColor: [42, 60, 68], fontStyle: "bold" },
      styles: {
        font: "helvetica", fontSize: 9, cellPadding: 2.4, overflow: "linebreak",
        lineColor: [219, 228, 230], lineWidth: 0.15, textColor: [35, 48, 56],
      },
      alternateRowStyles: { fillColor: [249, 251, 251] },
      didDrawPage: (data) => { if (data.cursor) y = data.cursor.y + 6; },
    });
  }

  function fields(title: string, rows: Array<[string, string | null | undefined]>) {
    const present = rows.filter((row): row is [string, string] => Boolean(row[1]?.trim()));
    table(title, ["Campo", "Informação"], present);
  }

  const { order, customer, attendance } = report;
  fields("Identificação do atendimento", [
    ["Empresa", company.name],
    ["E-mail da empresa", company.email],
    ["Número", order.number],
    ["Status", labels.status(order.status)],
    ["Abertura", formatDateTime(order.createdAt)],
    ["Conclusão", order.completedAt ? formatDateTime(order.completedAt) : null],
    ["Data prevista", `${date(order.date)}${order.scheduledTime ? ` às ${order.scheduledTime}` : ""}`],
    ["Tipo de serviço", labels.service(order.serviceType)],
    ["Prioridade", { normal: "Normal", high: "Alta", urgent: "Urgente" }[order.priority]],
  ]);
  fields("Dados do cliente", [
    ["Nome", customer.name],
    ["Telefone do atendimento", order.phone],
    ["Telefone cadastrado", customer.phone],
    ["E-mail", customer.email],
    ["CPF / CNPJ", customer.document],
    ["Endereço do atendimento", order.address],
    ["Endereço cadastrado", [customer.address, customer.number, customer.neighborhood, customer.city].filter(Boolean).join(", ")],
    ["Observações do cliente", customer.notes],
  ]);
  fields("Equipamento ou veículo", [
    ["Equipamento / veículo", order.equipment],
    ["Placa", customer.vehiclePlate],
    ["Marca", customer.vehicleMake],
    ["Modelo", customer.vehicleModel],
    ["Ano / modelo", customer.vehicleYear],
    ["Cor", customer.vehicleColor],
  ]);
  fields("Problema ou solicitação", [["Descrição", order.problem]]);
  fields("Atendimento registrado", [["Descrição do serviço", attendance?.description]]);
  table("Responsáveis atribuídos", ["Nome", "Função"], report.responsible.map((person) => [person.name, person.jobTitle]));
  table("Etapas e histórico", ["Data e hora", "Responsável", "Registro"], report.events.map((event) => [
    formatDateTime(event.createdAt),
    event.actorName,
    event.kind === "status"
      ? `Status: ${event.previousStatus ? labels.status(event.previousStatus) : "Não informado"} para ${event.newStatus ? labels.status(event.newStatus) : "Não informado"}`
      : event.note || (event.kind === "assignment" ? "Atribuição atualizada" : "Sem observação"),
  ]));
  table("Materiais e peças utilizados", ["Item", "Quantidade", "Custo unitário", "Data"], report.materials.map((item) => [
    item.itemName ?? "Item indisponível",
    `${quantity.format(item.quantity)}${item.unit ? ` ${units[item.unit]}` : ""}`,
    currency.format(item.unitCost),
    date(item.date),
  ]));
  table("Lançamentos financeiros vinculados", ["Descrição", "Detalhes", "Vencimento", "Valor"], report.entries.map((entry) => [
    entry.description,
    [
      entry.kind === "income" ? "Receita" : "Despesa",
      `Contraparte: ${entry.counterparty}`,
      categories[entry.category],
      financeStatuses[entry.status],
      entry.paymentMethod ? paymentMethods[entry.paymentMethod] : null,
      entry.serviceDate ? `Serviço: ${date(entry.serviceDate)}` : null,
      `Registro: ${formatDateTime(entry.createdAt)}`,
    ].filter(Boolean).join("\n"),
    date(entry.dueDate),
    currency.format(entry.amount),
  ]));

  for (const [index, closure] of (attendance?.closures ?? []).entries()) {
    fields(`Encerramento ${index + 1}`, [
      ["Responsável", closure.employeeName],
      ["Data e hora", formatDateTime(closure.closedAt)],
      ["Serviço executado", closure.description],
      ["Causa", closure.cause],
      ["Solução", closure.solution],
    ]);
    if (closure.signature.length) {
      ensureSpace(36);
      doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(42, 60, 68);
      doc.text("Assinatura do cliente", margin, y);
      y += 3;
      const signatureWidth = 75;
      const signatureHeight = 24;
      doc.setDrawColor(180, 193, 197);
      doc.rect(margin, y, signatureWidth, signatureHeight);
      doc.setDrawColor(20, 44, 56).setLineWidth(0.35);
      for (const stroke of closure.signature) {
        for (let point = 1; point < stroke.length; point += 1) {
          const previous = stroke[point - 1];
          const current = stroke[point];
          doc.line(margin + previous.x * signatureWidth, y + previous.y * signatureHeight,
            margin + current.x * signatureWidth, y + current.y * signatureHeight);
        }
      }
      y += signatureHeight + 8;
    }
  }

  for (const [index, photo] of (attendance?.photos ?? []).entries()) {
    const data = `data:${photo.type};base64,${photo.data}`;
    const properties = doc.getImageProperties(data);
    const width = Math.min(150, properties.width * 90 / properties.height);
    const height = width * properties.height / properties.width;
    doc.setFont("helvetica", "bold").setFontSize(9);
    const title = doc.splitTextToSize(`Foto ${index + 1}: ${photo.name}`, pageWidth - 2 * margin) as string[];
    const titleHeight = title.length * 4;
    ensureSpace(titleHeight + height + 8);
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(42, 60, 68);
    doc.text(title, margin, y);
    y += titleHeight;
    doc.addImage(data, photo.type === "image/jpeg" ? "JPEG" : photo.type === "image/png" ? "PNG" : "WEBP",
      margin, y, width, height);
    y += height + 8;
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFillColor(30, 74, 83);
    doc.rect(0, 0, pageWidth, headerHeight, "F");
    doc.setTextColor(255, 255, 255).setFont("helvetica", "bold").setFontSize(13);
    doc.text(companyLines, margin, 9);
    doc.setFont("helvetica", "normal").setFontSize(10);
    doc.text("Relatório de Ordem de Serviço", margin, 13 + companyLines.length * 5);
    doc.text(`${order.number} | ${labels.status(order.status)}`, margin, 19 + companyLines.length * 5);
    doc.setDrawColor(219, 228, 230).line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setTextColor(100, 114, 120).setFontSize(8);
    doc.text(`Relatório ${order.number}`, margin, pageHeight - 9);
    doc.text(`Página ${page} de ${pages}`, pageWidth - margin, pageHeight - 9, { align: "right" });
  }
  return doc;
}

export function downloadServiceOrderPdf(
  report: ServiceOrderReport,
  company: CompanySessionUser["company"],
  labels: ReportLabels,
) {
  const filename = report.order.number.replace(/[^a-zA-Z0-9_-]/g, "_");
  createServiceOrderPdf(report, company, labels).save(`relatorio-${filename}.pdf`);
}
