/**
 * GATHER agent — helpers puros (prompts, bloque compacto de existentes, parser).
 * Port fiel de REBUILD_PROMPT_V2 §11, parametrizado por el contexto de
 * framework del proyecto (en vez de EFQM hardcodeado). La orquestación
 * (Anthropic + DB) vive en services/agent.service.ts.
 */
import type { FrameworkContext } from "./frameworkContext.js";

export const TARGET_TOTAL = 20;
export const MAX_ATTEMPTS = 5;
export const GATHER_BUDGET_MS = 250_000; // parar antes del corte de proxy de 300s
export const HIGH_DUP_THRESHOLD = 0.8;

/** Forma de cada evidencia que devuelve el modelo. */
export interface RawEvidencia {
  empresa_comparable?: string;
  entidad_fuente?: string | null;
  ano?: number | null;
  fuente_nivel?: string;
  fuente_tipo?: string;
  fuente_titulo?: string | null;
  url_validada?: string | null;
  ubicacion_fuente?: string | null;
  texto_evidencia?: string;
  valor_reportado?: number | null;
  unidad?: string | null;
  comparabilidad?: string;
  observacion_metodologica?: string | null;
  categoria_efqm?: string;
  definicion_referencia?: string | null;
  unidad_base_referencia?: string | null;
  indicador_fuente?: string | null;
}

/** Construye el system prompt a partir del contexto del proyecto. */
export function buildSystemPrompt(ctx: FrameworkContext): string {
  const niveles = ctx.source_levels.map((l) => `"${l.nivel}"`).join("|");
  const comparabilidades = ctx.comparability_scale
    .map((c) => `"${c}"`)
    .join("|");

  return `${ctx.context}

Eres analista de benchmarking. Tu misión es encontrar el máximo número de evidencias numéricas verificables para el KPI solicitado, cubriendo empresas comparables y los años objetivo.

Devuelve SOLO el bloque siguiente, sin texto adicional:
<evidencias>
[
  {
    "empresa_comparable": string,
    "entidad_fuente": string|null,
    "ano": number|null,
    "fuente_nivel": ${niveles},
    "fuente_tipo": string,
    "fuente_titulo": string|null,
    "url_validada": string|null,
    "ubicacion_fuente": string|null,
    "texto_evidencia": string,
    "valor_reportado": number|null,
    "unidad": string|null,
    "comparabilidad": ${comparabilidades},
    "observacion_metodologica": string|null,
    "categoria_efqm": string,
    "definicion_referencia": string|null,
    "unidad_base_referencia": string|null,
    "indicador_fuente": string|null
  }
]
</evidencias>

Reglas críticas:
1. Busca hasta obtener 12 evidencias: amplía peers, sectores y años si al principio no las encuentras. Si tras agotar las búsquedas no llegas a 12, devuelve igualmente el bloque con las que hayas encontrado (aunque sean 1 ó 2) — nunca dejes el bloque vacío.
2. Solo URLs reales y verificables.
3. No repitas pares (empresa, año) ya en BBDD.
4. Cubre los años objetivo indicados.`;
}

/**
 * Bloque compacto de evidencias existentes (REBUILD_PROMPT_V2 §11.5): sólo
 * deltas empresa→años faltantes, para minimizar tokens de entrada.
 */
export function buildCompactExistingBlock(
  existingByCompany: Map<string, Set<number>>,
  targetYears: number[],
  maxEntries = 30,
): string {
  if (existingByCompany.size === 0) {
    return "Sin evidencias previas para este KPI.";
  }

  const complete: string[] = [];
  const partial: string[] = [];

  for (const [company, years] of existingByCompany) {
    const missing = targetYears.filter((y) => !years.has(y));
    if (missing.length === 0) complete.push(company);
    else partial.push(`${company}→${missing.join(",")}`);
  }

  const lines: string[] = [
    "BBDD — excluir estos pares empresa+año ya existentes:",
  ];

  if (complete.length > 0) {
    const shown = complete.slice(0, maxEntries);
    const extra = complete.length - shown.length;
    lines.push(
      `COMPLETAS (omitir totalmente): ${shown.join(", ")}${extra > 0 ? ` (+${extra} más)` : ""}`,
    );
  }

  if (partial.length > 0) {
    const remaining = Math.max(5, maxEntries - complete.length);
    const shown = partial.slice(0, remaining);
    const extra = partial.length - shown.length;
    lines.push(
      `PARCIALES (solo faltan los años indicados): ${shown.join(" | ")}${extra > 0 ? ` (+${extra} más)` : ""}`,
    );
  }

  return lines.join("\n");
}

export interface UserPromptInput {
  indicador: string;
  alcance: string | null;
  sentido: string | null;
  suggestedPeers: string[];
  existingBlock: string;
  attempt: number;
  existingTotal: number;
  highDuplicateNote: string;
  extraInstructions?: string;
  targetYears: number[];
}

export function buildUserPrompt(i: UserPromptInput): string {
  const retryNote =
    i.attempt > 1
      ? `[Intento ${i.attempt}/${MAX_ATTEMPTS}: ${i.existingTotal}/${TARGET_TOTAL} evidencias. Amplía a más peers y años faltantes.] `
      : "";

  const empresasSugeridas =
    i.suggestedPeers.length > 0
      ? `\nEMPRESAS SUGERIDAS (no estricto — añade otras del mismo sector si las encuentras con datos): ${i.suggestedPeers.join(", ")}`
      : "";

  const years = i.targetYears.length
    ? `${i.targetYears[0]}-${i.targetYears[i.targetYears.length - 1]}`
    : "los años objetivo";

  return `${retryNote}KPI: "${i.indicador}" | Alcance: ${i.alcance ?? "n/d"} | Sentido: ${i.sentido ?? "n/d"}${empresasSugeridas}
${i.existingBlock}
OBJETIVO: Busca el valor de este KPI en informes anuales, memorias de sostenibilidad o EINF de empresas comparables para ${years}. Empieza por las sugeridas; si no tienen datos públicos, sustitúyelas por otras del mismo sector.${i.highDuplicateNote ? "\n\n" + i.highDuplicateNote : ""}${i.extraInstructions ? "\nInstrucciones adicionales: " + i.extraInstructions : ""}`;
}

/** Extrae el array de evidencias del bloque <evidencias>…</evidencias>. */
export function extractEvidencias(text: string): RawEvidencia[] {
  const match = text.match(/<evidencias>([\s\S]*?)<\/evidencias>/);
  const jsonText = match ? match[1] : text;
  const arrayMatch = jsonText.match(/\[[\s\S]*\]/);
  if (!arrayMatch) return [];
  try {
    const parsed = JSON.parse(arrayMatch[0]);
    return Array.isArray(parsed) ? (parsed as RawEvidencia[]) : [];
  } catch {
    return [];
  }
}

/** Nota de saturación cuando demasiados resultados ya están en BBDD. */
export function buildHighDuplicateNote(
  attempt: number,
  duplicateRate: number,
  knownCompanies: string[],
): string {
  const pct = Math.round(duplicateRate * 100);
  const shown = knownCompanies.slice(0, 20);
  const extra = knownCompanies.length - shown.length;
  return (
    `⚠️ AVISO DE SATURACIÓN (intento ${attempt}): El ${pct}% de los datos encontrados ya están en la BBDD. ` +
    "Las empresas más conocidas de este sector ya están cubiertas. En el siguiente intento busca EXCLUSIVAMENTE en:\n" +
    "- Empresas y organizaciones de menor tamaño, sectores adyacentes o menos evidentes para este KPI\n" +
    "- Fuentes alternativas: rankings ESG, estudios sectoriales, informes de asociaciones empresariales\n" +
    `- NO busques en ninguna de estas empresas ya presentes: ${shown.join(", ")}${extra > 0 ? ` (+${extra} más)` : ""}`
  );
}
