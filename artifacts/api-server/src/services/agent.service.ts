/**
 * Orquestación de los agentes GATHER y VALIDATE. Encola jobs de pg-boss y
 * ejecuta la lógica real (Anthropic + RAG + DB). Port multi-proyecto de
 * REBUILD_PROMPT_V2 §11 (gather) y §12 (validate).
 */
import { getDb } from "@workspace/db";
import type { Evidencia, Kpi } from "@workspace/db";
import {
  getAnthropic,
  HAIKU_MODEL,
  estimateCost,
  type UsageMetrics,
} from "../lib/agents/anthropic.client.js";
import { logger } from "../logger.js";
import { getJobs } from "../jobs/index.js";
import { NotFoundError } from "../lib/errors.js";
import * as projectsRepo from "../repositories/projects.repo.js";
import * as kpisRepo from "../repositories/kpis.repo.js";
import * as evRepo from "../repositories/evidencias.repo.js";
import { buildFrameworkContext } from "../lib/agents/frameworkContext.js";
import { classifyTipoCompania } from "../utils/tipoCompania.js";
import { computeStdValue } from "../lib/agents/unitConversion.js";
import {
  buildSystemPrompt,
  buildUserPrompt,
  buildCompactExistingBlock,
  buildHighDuplicateNote,
  extractEvidencias,
  TARGET_TOTAL,
  MAX_ATTEMPTS,
  GATHER_BUDGET_MS,
  HIGH_DUP_THRESHOLD,
  type RawEvidencia,
} from "../lib/agents/gather.js";
import {
  ingestUrl,
  auditWithRAG,
  type AuditEvidencia,
} from "../lib/rag/index.js";
import { embeddingsAvailable } from "../lib/rag/embed.js";

export const GATHER_QUEUE = "agent.gather";
export const VALIDATE_QUEUE = "agent.validate";

export interface GatherResult {
  message: string;
  inserted: Evidencia[];
  raw?: string;
  usage: UsageMetrics;
}

// El tipo `web_search` (server tool) no existe en los tipos del SDK 0.32.1; se
// reenvía tal cual a la API. Casteamos para evitar el error de tipos.
const webSearchTool = (maxUses: number) => ({
  type: "web_search_20250305",
  name: "web_search",
  max_uses: maxUses,
});

function textOf(content: unknown[]): string {
  return (content as { type: string; text?: string }[])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text as string)
    .join("\n");
}

async function loadKpiAndProject(projectId: string, kpiId: string) {
  const db = getDb();
  const project = await projectsRepo.findById(db, projectId);
  if (!project) {
    throw new NotFoundError("PROJECT_NOT_FOUND", "Proyecto no encontrado");
  }
  const kpi = await kpisRepo.findById(db, projectId, kpiId);
  if (!kpi) throw new NotFoundError("KPI_NOT_FOUND", "KPI no encontrado");
  return { project, kpi };
}

/** Ejecuta el bucle de recopilación para un KPI. */
export async function runGather(
  projectId: string,
  kpiId: string,
  extraInstructions?: string,
): Promise<GatherResult> {
  const db = getDb();
  const { project, kpi } = await loadKpiAndProject(projectId, kpiId);
  const ctx = buildFrameworkContext(project);
  const targetYears = ctx.target_years;
  const system = buildSystemPrompt(ctx);
  const anthropic = getAnthropic();

  const allInserted: Evidencia[] = [];
  let lastRaw = "";
  let attempt = 0;
  let totalIn = 0;
  let totalOut = 0;
  let highDuplicateNote = "";
  let consecutiveHighDupAttempts = 0;
  let caught: Error | undefined;
  const gatherStart = Date.now();

  while (attempt < MAX_ATTEMPTS) {
    if (Date.now() - gatherStart >= GATHER_BUDGET_MS) break;
    attempt++;

   try {
    const existing = await evRepo.listByProject(db, projectId, {
      kpi_id: kpiId,
    });
    const existingByCompany = new Map<string, Set<number>>();
    let existingNuevaCount = 0;
    for (const r of existing) {
      if (r.decision_final === "DESCARTAR") continue; // descartadas no bloquean
      const key = (r.empresa_comparable ?? "").trim();
      if (!key) continue;
      if (!existingByCompany.has(key)) existingByCompany.set(key, new Set());
      if (typeof r.ano === "number") existingByCompany.get(key)!.add(r.ano);
      if (r.decision_final === "NUEVA") existingNuevaCount++;
    }
    const existingTotal = existingNuevaCount;
    if (existingTotal >= TARGET_TOTAL && attempt > 1) break;

    const existingBlock = buildCompactExistingBlock(
      existingByCompany,
      targetYears,
    );
    const userPrompt = buildUserPrompt({
      indicador: kpi.name,
      alcance: kpi.scope ?? null,
      sentido: kpi.direction ?? null,
      suggestedPeers: kpi.comparable_companies ?? [],
      existingBlock,
      attempt,
      existingTotal,
      highDuplicateNote,
      extraInstructions,
      targetYears,
    });

    const response = await anthropic.messages.create(
      {
        model: HAIKU_MODEL,
        max_tokens: 8192,
        system,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        tools: [webSearchTool(15)] as any,
        messages: [{ role: "user", content: userPrompt }],
      },
      { timeout: 6_000_000 },
    );

    totalIn += response.usage.input_tokens;
    totalOut += response.usage.output_tokens;
    const fullText = textOf(response.content);
    lastRaw = fullText;

    const evidencias = extractEvidencias(fullText);
    if (evidencias.length === 0) break;

    const toInsert = evidencias
      .filter((e: RawEvidencia) => {
        const company = (e.empresa_comparable ?? "").trim();
        const year = typeof e.ano === "number" ? e.ano : null;
        if (!company) return true;
        const years = existingByCompany.get(company);
        return !(years && year != null && years.has(year));
      })
      .map((e: RawEvidencia) => {
        const empresa = e.empresa_comparable || "Desconocido";
        return {
          project_id: projectId,
          kpi_id: kpiId,
          empresa_comparable: empresa,
          entidad_fuente: e.entidad_fuente ?? null,
          ano: typeof e.ano === "number" ? e.ano : null,
          codigo_indicador: kpi.external_code,
          indicador: kpi.name,
          categoria_efqm: e.categoria_efqm ?? kpi.category ?? null,
          pilar_ilunion: null,
          id_data: kpi.external_code,
          fuente_nivel: e.fuente_nivel ?? null,
          fuente_tipo: e.fuente_tipo || "Sin especificar",
          fuente_titulo: e.fuente_titulo ?? null,
          url_validada: e.url_validada ?? null,
          ubicacion_fuente: e.ubicacion_fuente ?? null,
          texto_evidencia: e.texto_evidencia ?? null,
          valor_reportado:
            typeof e.valor_reportado === "number" ? e.valor_reportado : null,
          unidad: e.unidad ?? null,
          comparabilidad: e.comparabilidad ?? null,
          observacion_metodologica: e.observacion_metodologica ?? null,
          decision_final: "NUEVA",
          definicion_referencia: e.definicion_referencia ?? null,
          unidad_base_referencia: e.unidad_base_referencia ?? null,
          indicador_fuente: e.indicador_fuente ?? null,
          encaje_indicador: null,
          estado_auditoria: "Pendiente revisión IA",
          tipo_compania: classifyTipoCompania(empresa, ctx.company_types),
        };
      });

    const duplicates = evidencias.length - toInsert.length;
    const duplicateRate =
      evidencias.length > 0 ? duplicates / evidencias.length : 0;

    if (duplicateRate >= HIGH_DUP_THRESHOLD) {
      consecutiveHighDupAttempts++;
      highDuplicateNote = buildHighDuplicateNote(
        attempt,
        duplicateRate,
        [...existingByCompany.keys()],
      );
      if (toInsert.length === 0 && consecutiveHighDupAttempts >= 2) break;
    } else {
      consecutiveHighDupAttempts = 0;
      highDuplicateNote = "";
    }

    if (toInsert.length === 0) continue;

    for (const row of toInsert) {
      const inserted = await evRepo.insert(db, row);
      allInserted.push(inserted);
    }

    if (existingTotal + allInserted.length >= TARGET_TOTAL) break;
   } catch (err) {
      caught = err as Error;
      logger.warn({ err, attempt, kpiId }, "GATHER intento falló");
      break;
   }
  }

  const usage = estimateCost({
    input_tokens: totalIn,
    output_tokens: totalOut,
  });

  if (allInserted.length === 0) {
    if (caught) throw new Error(`Error del agente: ${caught.message}`);
    return {
      message:
        "El agente no encontró evidencias verificables nuevas para este KPI.",
      inserted: [],
      raw: lastRaw.slice(0, 2000),
      usage,
    };
  }
  return {
    message: caught
      ? `${allInserted.length} evidencias añadidas (proceso interrumpido en intento ${attempt}: ${caught.message})`
      : `${allInserted.length} evidencias añadidas para "${kpi.name}" en ${attempt} intento(s)`,
    inserted: allInserted,
    usage,
  };
}

// ---------------------------------------------------------------------------
// Encolado de jobs
// ---------------------------------------------------------------------------

export interface GatherJobData {
  projectId: string;
  kpiId: string;
  extraInstructions?: string;
}

export async function enqueueGather(data: GatherJobData): Promise<string> {
  const boss = getJobs();
  if (!boss) throw new Error("Sistema de jobs no inicializado");
  const jobId = await boss.send(GATHER_QUEUE, data, {
    expireInSeconds: 320,
    retryLimit: 0,
  });
  if (!jobId) throw new Error("No se pudo encolar el job de gather");
  return jobId;
}

export interface ValidateJobData {
  projectId: string;
  evidenciaId: number;
}

export async function enqueueValidate(data: ValidateJobData): Promise<string> {
  const boss = getJobs();
  if (!boss) throw new Error("Sistema de jobs no inicializado");
  const jobId = await boss.send(VALIDATE_QUEUE, data, {
    expireInSeconds: 320,
    retryLimit: 0,
  });
  if (!jobId) throw new Error("No se pudo encolar el job de validate");
  return jobId;
}

// ---------------------------------------------------------------------------
// VALIDATE (Phase 4)
// ---------------------------------------------------------------------------

export interface ValidatePhase {
  rag: { ok: boolean; ingestion_ok?: boolean; chunks?: number; razon_fallo?: string };
  fetch: null;
}

export interface ValidateResult {
  id: number;
  valido: boolean;
  razon: string;
  decision: string;
  skipped: boolean;
  mecanismo?: "RAG" | "WEB_SEARCH";
  fases?: ValidatePhase;
  valor_corregido?: string;
  valor_original?: string;
  unidad_corregida?: string;
}

const VALIDATE_WEB_SYSTEM =
  "Auditor de benchmarking. Verifica si el dato figura en la fuente y es coherente con el KPI.";

export async function runValidate(
  projectId: string,
  evidenciaId: number,
): Promise<ValidateResult> {
  const db = getDb();
  const row = await evRepo.findById(db, projectId, evidenciaId);
  if (!row) throw new NotFoundError("EVIDENCE_NOT_FOUND", "Evidencia no encontrada");

  if (!row.url_validada) {
    return {
      id: evidenciaId,
      valido: false,
      razon: "Sin URL, no se puede verificar",
      decision: "NUEVA",
      skipped: true,
    };
  }

  const { project, kpi } = await loadKpiContext(projectId, row.kpi_id);
  const targetUnit = kpi?.standard_unit ?? null;

  // Otras evidencias del mismo KPI como referencia.
  const otras = (
    await evRepo.listByProject(db, projectId, {
      kpi_id: row.kpi_id ?? undefined,
    })
  ).filter((e) => e.id !== evidenciaId);
  const referencia =
    otras
      .slice(0, 6)
      .map(
        (e) =>
          `  · ${e.empresa_comparable} (${e.ano}): ${e.valor_reportado} ${e.unidad ?? ""} — "${(e.texto_evidencia ?? "").slice(0, 80)}"`,
      )
      .join("\n") || "  (sin otras evidencias en la base de datos)";

  const empresa = row.empresa_comparable;
  const kpiCode = row.codigo_indicador || row.indicador || "";
  const ano = row.ano != null ? String(row.ano) : null;

  let ragChunks = 0;
  let ragFalloRazon = "Ingesta fallida";

  // ---- FASE 1: RAG ----
  if (embeddingsAvailable()) {
    const ingestion = await ingestUrl(projectId, {
      url: row.url_validada,
      empresa,
      kpi: kpiCode,
      ano,
    });

    if (ingestion.success || ingestion.already_indexed) {
      const payload: AuditEvidencia = {
        empresa_comparable: empresa,
        indicador: row.indicador,
        codigo_indicador: kpiCode,
        valor_reportado: row.valor_reportado,
        unidad: row.unidad,
        ano: row.ano,
        texto_evidencia: row.texto_evidencia,
        magnitudes_referencia: referencia.replace(/\n/g, " | "),
      };
      const ragResult = await auditWithRAG(projectId, payload);
      ragChunks = ragResult.chunks_usados;

      if (ragResult.recuperacion_ok || ragResult.resultado !== "REVISION MANUAL") {
        const newDecision =
          ragResult.resultado === "OK" ? "PREVALIDADO IA" : ragResult.resultado;

        const vc = ragResult.valor_corregido;
        const isNumeric = vc != null && /^-?\d+(\.\d+)?$/.test(vc.trim());
        const valorCorregido = isNumeric ? vc!.trim() : null;
        const haCorrection =
          valorCorregido != null &&
          valorCorregido !== String(row.valor_reportado ?? "").trim();
        const finalValor = haCorrection
          ? valorCorregido
          : String(row.valor_reportado ?? "");
        const finalUnidad =
          haCorrection && ragResult.unidad_corregida
            ? ragResult.unidad_corregida
            : row.unidad;

        const std = computeStdValue(targetUnit, finalValor, finalUnidad);
        const patch: Record<string, unknown> = {
          decision_final: newDecision,
          unidad_estandarizada: std.unidad_estandarizada,
          valor_estandarizado: std.valor_estandarizado,
        };
        if (haCorrection) {
          patch.valor_reportado = Number(valorCorregido);
          if (ragResult.unidad_corregida) patch.unidad = ragResult.unidad_corregida;
        }
        await evRepo.update(db, evidenciaId, patch);

        return {
          id: evidenciaId,
          valido: ragResult.resultado === "OK",
          razon: ragResult.razon,
          decision: newDecision,
          skipped: false,
          mecanismo: "RAG",
          fases: { rag: { ok: true, ingestion_ok: true, chunks: ragChunks }, fetch: null },
          ...(haCorrection
            ? {
                valor_corregido: valorCorregido!,
                valor_original: String(row.valor_reportado ?? ""),
                ...(ragResult.unidad_corregida
                  ? { unidad_corregida: ragResult.unidad_corregida }
                  : {}),
              }
            : {}),
        };
      }
      ragFalloRazon =
        ragChunks === 0 ? "Sin chunks relevantes" : "Resultado inconclusivo";
    } else {
      ragFalloRazon = ingestion.error
        ? `Ingesta fallida: ${ingestion.error}`
        : "Ingesta fallida";
    }
  } else {
    ragFalloRazon = "RAG no disponible (sin OPENAI_API_KEY)";
  }

  // ---- FASE 2: fallback búsqueda web ----
  const anthropic = getAnthropic();
  const userMsg = `${empresa} | ${row.indicador ?? kpiCode} | ${row.valor_reportado ?? "n/d"} ${row.unidad ?? ""} (${row.ano ?? "n/d"})
Texto: "${(row.texto_evidencia ?? "").slice(0, 100)}"
URL: ${row.url_validada}
Refs: ${referencia.replace(/\n/g, " | ")}
Busca en la URL o fuentes equivalentes. OK si el dato es coherente. DESCARTAR si contradice. REVISION MANUAL si inconcluyente.
JSON: {"resultado":"OK"|"DESCARTAR"|"REVISION MANUAL","razon":"≤20 palabras"}`;

  const resp = await anthropic.messages.create(
    {
      model: HAIKU_MODEL,
      max_tokens: 512,
      system: VALIDATE_WEB_SYSTEM,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tools: [webSearchTool(2)] as any,
      messages: [{ role: "user", content: userMsg }],
    },
    { timeout: 120_000 },
  );
  const fullText = textOf(resp.content);
  let resultado = "REVISION MANUAL";
  let razon = fullText.slice(0, 100);
  const m = fullText.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const obj = JSON.parse(m[0]) as Record<string, unknown>;
      const raw = obj.resultado ?? (typeof obj.valido === "boolean" ? (obj.valido ? "OK" : "DESCARTAR") : undefined);
      resultado = String(raw ?? "REVISION MANUAL").toUpperCase();
      if (!["OK", "DESCARTAR", "REVISION MANUAL"].includes(resultado)) {
        resultado = "REVISION MANUAL";
      }
      razon = String(obj.razon ?? "").slice(0, 200) || razon;
    } catch {
      /* keep defaults */
    }
  }
  const newDecision = resultado === "OK" ? "PREVALIDADO IA" : resultado;
  const std = computeStdValue(targetUnit, row.valor_reportado, row.unidad);
  await evRepo.update(db, evidenciaId, {
    decision_final: newDecision,
    unidad_estandarizada: std.unidad_estandarizada,
    valor_estandarizado: std.valor_estandarizado,
  });

  return {
    id: evidenciaId,
    valido: resultado === "OK",
    razon,
    decision: newDecision,
    skipped: false,
    mecanismo: "WEB_SEARCH",
    fases: { rag: { ok: false, razon_fallo: ragFalloRazon, chunks: ragChunks }, fetch: null },
  };
}

async function loadKpiContext(
  projectId: string,
  kpiId: string | null,
): Promise<{ project: Awaited<ReturnType<typeof projectsRepo.findById>>; kpi: Kpi | undefined }> {
  const db = getDb();
  const project = await projectsRepo.findById(db, projectId);
  const kpi = kpiId ? await kpisRepo.findById(db, projectId, kpiId) : undefined;
  return { project, kpi };
}
