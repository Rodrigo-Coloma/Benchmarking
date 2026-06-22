import { describe, it, expect } from "vitest";
import { classifyTipoCompania } from "../utils/tipoCompania.js";
import { buildFrameworkContext } from "../lib/agents/frameworkContext.js";

describe("classifyTipoCompania (EFQM default)", () => {
  it("detects ILUNION", () => {
    expect(classifyTipoCompania("ILUNION Hotels")).toBe("ILUNION");
    expect(classifyTipoCompania("Grupo ilunion")).toBe("ILUNION");
  });

  it("detects ONCE-family entities", () => {
    expect(classifyTipoCompania("Fundación ONCE")).toBe("ONCE");
    expect(classifyTipoCompania("FUNDOSA")).toBe("ONCE");
    expect(classifyTipoCompania("Grupo Social ONCE")).toBe("ONCE");
  });

  it("falls back to Externa", () => {
    expect(classifyTipoCompania("Meliá")).toBe("Externa");
    expect(classifyTipoCompania("")).toBe("Externa");
  });
});

describe("classifyTipoCompania (per-project company_types)", () => {
  it("uses the framework_context company_types when provided", () => {
    const ctx = buildFrameworkContext({
      framework: "GRI",
      framework_context: {
        company_types: [
          { label: "Grupo", aliases: ["\\bacme\\b"] },
          { label: "Tercero" }, // catch-all
        ],
      },
    });
    expect(classifyTipoCompania("ACME Corp", ctx.company_types)).toBe("Grupo");
    expect(classifyTipoCompania("Otra SA", ctx.company_types)).toBe("Tercero");
  });
});
