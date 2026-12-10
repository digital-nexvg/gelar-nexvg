import { describe, expect, it } from "vitest";
import { createServiceOrderSchema } from "../src/domain/operations.js";

describe("createServiceOrderSchema", () => {
  it("accepts a manually entered service type without equipment", () => {
    const result = createServiceOrderSchema.parse({
      customerId: "123e4567-e89b-42d3-a456-426614174000",
      phone: "11999999999",
      serviceType: "Instalação de ar-condicionado",
      address: "Rua das Flores, 10",
      date: "2026-12-10",
      priority: "normal",
    });

    expect(result.serviceType).toBe("Instalação de ar-condicionado");
    expect(result.equipment).toBe("");
    expect(result).not.toHaveProperty("warrantyDays");
  });

  it("does not retain warranty details when opening an order", () => {
    expect(() => createServiceOrderSchema.parse({
      customerId: "123e4567-e89b-42d3-a456-426614174000",
      phone: "11999999999",
      serviceType: "Instalação de ar-condicionado",
      address: "Rua das Flores, 10",
      date: "2026-12-10",
      priority: "normal",
      warrantyDays: 60,
    })).toThrow();
  });
});
