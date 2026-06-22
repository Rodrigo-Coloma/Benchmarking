import { describe, it, expect } from "vitest";
import {
  buildFrameworkContext,
  EFQM_DEFAULT,
  GENERIC_DEFAULT,
  renderSourceLevels,
} from "../lib/agents/frameworkContext.js";

describe("buildFrameworkContext", () => {
  it("uses the EFQM default when framework is EFQM or unset", () => {
    expect(buildFrameworkContext({}).context).toBe(EFQM_DEFAULT.context);
    expect(buildFrameworkContext({ framework: "EFQM 2025" }).target_years).toEqual(
      [2022, 2023, 2024, 2025],
    );
  });

  it("uses the generic default for other frameworks", () => {
    const ctx = buildFrameworkContext({ framework: "GRI" });
    expect(ctx.context).toBe(GENERIC_DEFAULT.context);
    expect(ctx.company_types).toEqual(GENERIC_DEFAULT.company_types);
  });

  it("shallow-merges project overrides over the default", () => {
    const ctx = buildFrameworkContext({
      framework: "EFQM",
      framework_context: {
        context: "Contexto personalizado",
        target_years: [2024, 2025],
      },
    });
    expect(ctx.context).toBe("Contexto personalizado");
    expect(ctx.target_years).toEqual([2024, 2025]);
    // un campo no sobrescrito se hereda del default EFQM
    expect(ctx.comparability_scale).toEqual(EFQM_DEFAULT.comparability_scale);
  });

  it("ignores empty overrides and falls back to the default", () => {
    const ctx = buildFrameworkContext({
      framework: "EFQM",
      framework_context: { context: "   ", source_levels: [] },
    });
    expect(ctx.context).toBe(EFQM_DEFAULT.context);
    expect(ctx.source_levels).toEqual(EFQM_DEFAULT.source_levels);
  });

  it("renders source levels compactly", () => {
    expect(renderSourceLevels(EFQM_DEFAULT)).toContain("Nivel 1=");
  });
});
