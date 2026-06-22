import { describe, it, expect } from "vitest";
import {
  conversionFactor,
  computeStdValue,
} from "../lib/agents/unitConversion.js";

describe("conversionFactor", () => {
  it("returns no-op when raw unit or target missing", () => {
    expect(conversionFactor(null, "M€")).toEqual([1, false]);
    expect(conversionFactor("M€", null)).toEqual([1, false]);
  });

  it("skips non-magnitude units", () => {
    expect(conversionFactor("cualitativo", "Personas")).toEqual([1, false]);
    expect(conversionFactor("compromiso", "M€")).toEqual([1, false]);
  });

  it("converts currencies to M€", () => {
    expect(conversionFactor("millones de euros", "M€")).toEqual([1, true]);
    expect(conversionFactor("millones usd", "M€")).toEqual([0.93, true]);
    expect(conversionFactor("millones gbp", "M€")).toEqual([1.17, true]);
    expect(conversionFactor("miles de euros", "M€")).toEqual([0.001, true]);
    expect(conversionFactor("eur", "M€")).toEqual([1e-6, true]);
  });

  it("handles percentage prefixes", () => {
    expect(conversionFactor("%", "%")).toEqual([1, true]);
    expect(conversionFactor("porcentaje de mujeres", "%")).toEqual([1, true]);
    expect(conversionFactor("kg", "%")).toEqual([1, false]);
  });

  it("treats tCO2e intensities as non-comparable", () => {
    expect(conversionFactor("tCO2e", "tCO2e")).toEqual([1, true]);
    expect(conversionFactor("ktCO2e", "tCO2e")).toEqual([1000, true]);
    expect(conversionFactor("tCO2e/kWh", "tCO2e")).toEqual([1, false]);
  });

  it("catch-all accepts unmapped targets like Nº and Visitas", () => {
    expect(conversionFactor("visitas", "Visitas")).toEqual([1, true]);
    expect(conversionFactor("número", "Nº")).toEqual([1, true]);
  });
});

describe("computeStdValue", () => {
  it("returns nulls when there is no target unit", () => {
    expect(computeStdValue(null, 10, "%")).toEqual({
      unidad_estandarizada: null,
      valor_estandarizado: null,
    });
  });

  it("keeps target unit but null value when not convertible", () => {
    expect(computeStdValue("M€", 100, "toneladas")).toEqual({
      unidad_estandarizada: "M€",
      valor_estandarizado: null,
    });
  });

  it("keeps target unit but null value when value is not numeric", () => {
    expect(computeStdValue("Personas", "n/d", "personas")).toEqual({
      unidad_estandarizada: "Personas",
      valor_estandarizado: null,
    });
  });

  it("applies the conversion factor and rounds to 6 decimals", () => {
    expect(computeStdValue("M€", 5000, "miles de euros")).toEqual({
      unidad_estandarizada: "M€",
      valor_estandarizado: 5,
    });
    expect(computeStdValue("M€", 2_000_000, "eur")).toEqual({
      unidad_estandarizada: "M€",
      valor_estandarizado: 2,
    });
  });

  it("passes through catch-all targets unchanged", () => {
    expect(computeStdValue("%", 4.56, "%")).toEqual({
      unidad_estandarizada: "%",
      valor_estandarizado: 4.56,
    });
  });
});
