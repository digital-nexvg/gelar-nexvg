import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createServiceOrderPdf } from "../../frontend/src/services/serviceOrderPdf.js";
import type { ServiceOrderReport } from "../../frontend/src/services/operationsApi.js";

describe("service order PDF", () => {
  it("includes recorded data, signatures and photos across numbered pages", () => {
    const report: ServiceOrderReport = {
      order: {
        id: "order", number: "OS-0042", customerId: "customer", customerName: "Cliente Teste",
        phone: "11999999999", serviceType: "Limpeza", equipment: "", address: "Rua Teste",
        date: "2026-03-15", scheduledTime: null, priority: "normal",
        problem: `Falha relatada ${"detalhe ".repeat(220)}fim-do-relato`,
        status: "completed", createdAt: "2026-03-14T12:00:00.000Z",
        completedAt: "2026-03-15T12:00:00.000Z",
      },
      customer: {
        id: "customer", name: "Cliente Teste", email: "", phone: "", document: "",
        address: "", number: "", neighborhood: "", city: "", vehiclePlate: "", vehicleMake: "",
        vehicleModel: "", vehicleYear: "", vehicleColor: "", notes: "", createdAt: "2026-01-01T00:00:00.000Z",
      },
      entries: [{
        id: "entry", customerId: "customer", counterparty: "Cliente Teste", description: "Servico teste",
        kind: "income", category: "service", status: "paid", amount: 120, dueDate: "2026-03-15",
        serviceDate: null, paymentMethod: "pix", serviceOrderId: "order", serviceOrder: "OS-0042",
        createdAt: "2026-03-15T12:00:00.000Z",
      }],
      materials: [{ id: "material", itemName: "Filtro teste", unit: "unit", quantity: 2, unitCost: 15, date: "2026-03-15" }],
      responsible: [{ name: "Tecnico Teste", jobTitle: "Tecnico" }],
      events: Array.from({ length: 60 }, (_, index) => ({
        id: String(index), actorName: "Tecnico Teste", actorType: "employee", kind: "note",
        previousStatus: null, newStatus: null, note: `Etapa ${index + 1}`,
        createdAt: "2026-03-15T12:00:00.000Z",
      })),
      attendance: {
        description: "Servico realizado", revision: "revision",
        photos: [{
          id: "photo", name: "foto.png", type: "image/png",
          data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        }],
        closures: [{
          id: "closure", cause: "Filtro obstruido", solution: "Filtro trocado",
          signature: [[{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.7 }]],
          description: "Servico realizado", employeeName: "Tecnico Teste", closedAt: "2026-03-15T12:00:00.000Z",
        }],
      },
    };
    const pdf = createServiceOrderPdf(report, {
      id: "company", name: "Empresa Teste", email: "empresa@example.test",
      segment: "climatization", status: "active",
    }, { status: () => "Concluida", service: (value) => value });

    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    const output = pdf.output();
    const contents = [...output.matchAll(/<<\s*\/Length (\d+)\s*\/Filter \/FlateDecode\s*>>\s*stream\r?\n/g)]
      .map((match) => {
        const start = match.index! + match[0].length;
        const data = output.slice(start, start + Number(match[1]));
        return inflateSync(Buffer.from(data, "latin1")).toString("latin1");
      }).join("\n");
    for (const text of [
      "Empresa Teste", "OS-0042", "Cliente Teste", "Falha relatada", "Servico realizado",
      "Filtro teste", "Servico teste", "Tecnico Teste", "Etapa 60", "Filtro trocado",
      "foto.png", "fim-do-relato", `de ${pdf.getNumberOfPages()}`,
    ]) {
      expect(contents).toContain(text);
    }
  });
});
