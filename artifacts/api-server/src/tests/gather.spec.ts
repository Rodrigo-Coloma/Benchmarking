import { describe, it, expect } from "vitest";
import {
  buildCompactExistingBlock,
  extractEvidencias,
  buildUserPrompt,
  buildSystemPrompt,
} from "../lib/agents/gather.js";
import { EFQM_DEFAULT } from "../lib/agents/frameworkContext.js";

describe("buildCompactExistingBlock", () => {
  const years = [2022, 2023, 2024, 2025];

  it("reports no previous evidence when empty", () => {
    expect(buildCompactExistingBlock(new Map(), years)).toBe(
      "Sin evidencias previas para este KPI.",
    );
  });

  it("classifies complete vs partial companies", () => {
    const map = new Map<string, Set<number>>([
      ["Acme", new Set([2022, 2023, 2024, 2025])],
      ["Globex", new Set([2022, 2024])],
    ]);
    const out = buildCompactExistingBlock(map, years);
    expect(out).toContain("COMPLETAS (omitir totalmente): Acme");
    expect(out).toContain("Globex→2023,2025");
  });
});

describe("extractEvidencias", () => {
  it("parses the <evidencias> block", () => {
    const text =
      'bla <evidencias>[{"empresa_comparable":"Acme","ano":2023}]</evidencias> end';
    const out = extractEvidencias(text);
    expect(out).toHaveLength(1);
    expect(out[0].empresa_comparable).toBe("Acme");
  });

  it("falls back to a bare array", () => {
    expect(extractEvidencias('[{"ano":2024}]')).toHaveLength(1);
  });

  it("returns empty on malformed JSON", () => {
    expect(extractEvidencias("<evidencias>[not json]</evidencias>")).toEqual([]);
    expect(extractEvidencias("no array here")).toEqual([]);
  });
});

describe("prompt builders", () => {
  it("system prompt embeds the framework context and source levels", () => {
    const sys = buildSystemPrompt(EFQM_DEFAULT);
    expect(sys).toContain("CONTEXTO EFQM");
    expect(sys).toContain('"Nivel 1"');
    expect(sys).toContain('"Alta"');
  });

  it("user prompt includes retry note and suggested peers on attempt>1", () => {
    const p = buildUserPrompt({
      indicador: "Tasa de absentismo",
      alcance: "ILUNION",
      sentido: "DESCENDENTE",
      suggestedPeers: ["Eulen", "Clece"],
      existingBlock: "Sin evidencias previas para este KPI.",
      attempt: 2,
      existingTotal: 5,
      highDuplicateNote: "",
      targetYears: [2022, 2023, 2024, 2025],
    });
    expect(p).toContain("[Intento 2/5");
    expect(p).toContain("EMPRESAS SUGERIDAS");
    expect(p).toContain("2022-2025");
  });
});
