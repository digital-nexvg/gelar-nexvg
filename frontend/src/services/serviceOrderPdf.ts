import { jsPDF } from "jspdf";
import { autoTable, type CellInput } from "jspdf-autotable";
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
  const margin = 12;
  doc.setFont("helvetica", "bold").setFontSize(11);
  const companyLines = company.logoDataUrl
    ? []
    : doc.splitTextToSize(company.name, pageWidth - 2 * margin) as string[];
  const headerHeight = company.logoDataUrl ? 27 : 19 + companyLines.length * 4.5;
  const top = headerHeight + 5;
  const bottom = 16;
  let y = top;

  function ensureSpace(height: number) {
    if (y + height > pageHeight - bottom) {
      doc.addPage();
      y = top;
    }
  }

  function table(title: string, headings: string[], rows: string[][]) {
    if (!rows.length) return;
    ensureSpace(18);
    autoTable(doc, {
      startY: y,
      margin: { top, bottom, left: margin, right: margin },
      theme: "grid",
      head: [
        [{ content: title, colSpan: headings.length, styles: { fillColor: [30, 74, 83], textColor: 255, fontStyle: "bold", fontSize: 9 } }],
        headings,
      ],
      body: rows,
      headStyles: { fillColor: [233, 241, 242], textColor: [42, 60, 68], fontStyle: "bold" },
      styles: {
        font: "helvetica", fontSize: 8, cellPadding: 1.1, overflow: "linebreak",
        lineColor: [219, 228, 230], lineWidth: 0.15, textColor: [35, 48, 56],
      },
      alternateRowStyles: { fillColor: [249, 251, 251] },
      didDrawPage: (data) => { if (data.cursor) y = data.cursor.y + 2; },
    });
  }

  function fields(title: string, rows: Array<[string, string | null | undefined]>) {
    const present = rows.filter((row): row is [string, string] => Boolean(row[1]?.trim()));
    if (!present.length) return;
    const body: CellInput[][] = [];
    let pending: [string, string] | null = null;
    for (const [label, value] of present) {
      if (value.length > 85 || value.includes("\n")) {
        if (pending) {
          body.push([pending[0], { content: pending[1], colSpan: 3 }]);
          pending = null;
        }
        body.push([label, { content: value, colSpan: 3 }]);
      } else if (pending) {
        body.push([pending[0], pending[1], label, value]);
        pending = null;
      } else {
        pending = [label, value];
      }
    }
    if (pending) body.push([pending[0], { content: pending[1], colSpan: 3 }]);
    const width = pageWidth - margin * 2;
    ensureSpace(16);
    autoTable(doc, {
      startY: y,
      margin: { top, bottom, left: margin, right: margin },
      theme: "grid",
      columns: [0, 1, 2, 3].map((dataKey) => ({ dataKey })),
      head: [[{ content: title, colSpan: 4 }]],
      body,
      headStyles: { fillColor: [30, 74, 83], textColor: 255, fontStyle: "bold", fontSize: 9 },
      styles: {
        font: "helvetica", fontSize: 8, cellPadding: 1.1, overflow: "linebreak",
        lineColor: [219, 228, 230], lineWidth: 0.15, textColor: [35, 48, 56],
      },
      columnStyles: {
        0: { cellWidth: width * 0.16, fontStyle: "bold" },
        1: { cellWidth: width * 0.34 },
        2: { cellWidth: width * 0.16, fontStyle: "bold" },
        3: { cellWidth: width * 0.34 },
      },
      alternateRowStyles: { fillColor: [249, 251, 251] },
      didDrawPage: (data) => { if (data.cursor) y = data.cursor.y + 2; },
    });
  }

  const { order, customer, attendance } = report;
  fields("Identificação do atendimento", [
    ...(company.logoDataUrl ? [] : [["Empresa", company.name] as [string, string]]),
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
    ].filter(Boolean).join(" | "),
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
      ensureSpace(29);
      doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(42, 60, 68);
      doc.text("Assinatura do cliente", margin, y);
      y += 3;
      const signatureWidth = 65;
      const signatureHeight = 20;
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
      y += signatureHeight + 5;
    }
  }

  const photos = attendance?.photos ?? [];
  const photoColumnWidth = (pageWidth - margin * 2 - 6) / 2;
  for (let index = 0; index < photos.length; index += 2) {
    doc.setFont("helvetica", "bold").setFontSize(8);
    const row = photos.slice(index, index + 2).map((photo, column) => {
      const data = `data:${photo.type};base64,${photo.data}`;
      const properties = doc.getImageProperties(data);
      const width = Math.min(photoColumnWidth, properties.width * 55 / properties.height);
      const height = width * properties.height / properties.width;
      const title = doc.splitTextToSize(`Foto ${index + column + 1}: ${photo.name}`, photoColumnWidth) as string[];
      return { photo, data, width, height, title, titleHeight: title.length * 3.5 };
    });
    const rowHeight = Math.max(...row.map((item) => item.titleHeight + item.height));
    ensureSpace(rowHeight + 5);
    doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(42, 60, 68);
    for (const [column, item] of row.entries()) {
      const x = margin + column * (photoColumnWidth + 6);
      doc.text(item.title, x, y);
      doc.addImage(item.data, item.photo.type === "image/jpeg" ? "JPEG" : item.photo.type === "image/png" ? "PNG" : "WEBP",
        x, y + item.titleHeight, item.width, item.height);
    }
    y += rowHeight + 5;
  }

  const pages = doc.getNumberOfPages();
  const logoFormat = company.logoDataUrl
    ? imageFormat(company.logoDataUrl)
    : null;
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFillColor(30, 74, 83);
    doc.rect(0, 0, pageWidth, headerHeight, "F");
    doc.setTextColor(255, 255, 255).setFont("helvetica", "bold").setFontSize(11);
    if (company.logoDataUrl && logoFormat) {
      const logoBoxWidth = 46;
      const logoBoxHeight = 12;
      const logo = doc.getImageProperties(company.logoDataUrl);
      const scale = Math.min(
        (logoBoxWidth - 4) / logo.width,
        (logoBoxHeight - 4) / logo.height,
      );
      const logoWidth = logo.width * scale;
      const logoHeight = logo.height * scale;
      doc.setFillColor(255, 255, 255);
      doc.rect(margin, 3, logoBoxWidth, logoBoxHeight, "F");
      doc.addImage(
        company.logoDataUrl,
        logoFormat,
        margin + (logoBoxWidth - logoWidth) / 2,
        3 + (logoBoxHeight - logoHeight) / 2,
        logoWidth,
        logoHeight,
      );
    } else {
      doc.text(companyLines, margin, 7);
    }
    doc.setFont("helvetica", "normal").setFontSize(9);
    const reportTitleY = company.logoDataUrl ? 19 : 10 + companyLines.length * 4.5;
    doc.text("Relatório de Ordem de Serviço", margin, reportTitleY);
    doc.text(`${order.number} | ${labels.status(order.status)}`, margin, reportTitleY + 5);
    doc.setDrawColor(219, 228, 230).line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);
    doc.setTextColor(100, 114, 120).setFontSize(8);
    doc.text(`Relatório ${order.number}`, margin, pageHeight - 6);
    doc.text(`Página ${page} de ${pages}`, pageWidth - margin, pageHeight - 6, { align: "right" });
  }
  return doc;
}

function imageFormat(dataUrl: string) {
  const mimeType = dataUrl.slice(5, dataUrl.indexOf(";"));
  switch (mimeType) {
    case "image/png":
      return "PNG";
    case "image/jpeg":
      return "JPEG";
    case "image/webp":
      return "WEBP";
    default:
      throw new Error("Formato de logo não suportado no PDF.");
  }
}

export function downloadServiceOrderPdf(
  report: ServiceOrderReport,
  company: CompanySessionUser["company"],
  labels: ReportLabels,
) {
  const filename = report.order.number.replace(/[^a-zA-Z0-9_-]/g, "_");
  createServiceOrderPdf(report, company, labels).save(`relatorio-${filename}.pdf`);
}
