/**
 * RAG Node-native para el agente VALIDATE. Reemplaza al microservicio Python
 * (REBUILD_PROMPT_V2 §14) manteniendo su comportamiento:
 *   - ingesta: fetch URL → chunk → embed → persistir (dedupe por ingest_key)
 *   - retrieve: coseno con umbral 0.25, filtrando por KPI y empresa propia/peer
 *   - audit: fast-path (valor exacto en top-chunk con score≥0.65) o LLM
 *
 * Si no hay OPENAI_API_KEY, la ingesta falla limpiamente y el caller cae al
 * fallback de búsqueda web del agente.
 */
import { getDb } from "@workspace/db";
import type { RagChunk } from "@workspace/db";
import { getAnthropic, HAIKU_MODEL } from "../agents/anthropic.client.js";
import { logger } from "../../logger.js";
import * as repo from "../../repositories/ragChunks.repo.js";
import { fetchUrlText } from "./fetchUrl.js";
import { chunkText } from "./chunk.js";
import { embed, embedOne, cosineSimilarity, embeddingsAvailable } from "./embed.js";

const SIMILARITY_THRESHOLD = 0.25;
const FAST_PATH_GATE = 0.65;

export interface IngestInput {
  url: string;
  empresa: string;
  kpi: string;
  ano: string | null;
}

export interface IngestResult {
  success: boolean;
  chunks_added: number;
  already_indexed: boolean;
  error?: string;
}

function ingestKey(i: IngestInput): string {
  return `${i.url}|${i.empresa}|${i.kpi}|${i.ano ?? ""}`;
}

function normalize(s: string): string {
  return (s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export async function ingestUrl(
  projectId: string,
  input: IngestInput,
): Promise<IngestResult> {
  if (!embeddingsAvailable()) {
    return {
      success: false,
      chunks_added: 0,
      already_indexed: false,
      error: "Embeddings no disponibles (OPENAI_API_KEY ausente)",
    };
  }

  const db = getDb();
  const key = ingestKey(input);

  const existing = await repo.countByKey(db, projectId, key);
  if (existing > 0) {
    return { success: true, chunks_added: 0, already_indexed: true };
  }

  const fetched = await fetchUrlText(input.url);
  if (!fetched.success) {
    return {
      success: false,
      chunks_added: 0,
      already_indexed: false,
      error: fetched.error ?? "fetch falló",
    };
  }

  const chunks = chunkText(fetched.content);
  if (chunks.length === 0) {
    return {
      success: false,
      chunks_added: 0,
      already_indexed: false,
      error: "Sin chunks tras trocear",
    };
  }

  let vectors: number[][];
  try {
    vectors = await embed(chunks);
  } catch (err) {
    return {
      success: false,
      chunks_added: 0,
      already_indexed: false,
      error: `Embeddings: ${(err as Error).message}`,
    };
  }

  await repo.insertMany(
    db,
    chunks.map((text, idx) => ({
      project_id: projectId,
      ingest_key: key,
      url: input.url,
      empresa: input.empresa,
      kpi: input.kpi,
      ano: input.ano,
      chunk_index: idx,
      text,
      embedding: vectors[idx],
    })),
  );

  return { success: true, chunks_added: chunks.length, already_indexed: false };
}

export interface RetrievedChunk {
  text: string;
  empresa: string | null;
  ano: string | null;
  url: string;
  score: number;
}

/**
 * Recupera los `n` chunks más similares dentro de un KPI. `other=false` filtra
 * a la propia empresa; `other=true` a empresas distintas (referencias peer).
 */
export async function retrieve(
  projectId: string,
  query: string,
  empresa: string,
  kpi: string,
  n: number,
  other: boolean,
): Promise<RetrievedChunk[]> {
  const db = getDb();
  const all = await repo.listByKpi(db, projectId, kpi);
  if (all.length === 0) return [];

  const qVec = await embedOne(query);
  const empNorm = normalize(empresa);

  const scored = all
    .filter((c: RagChunk) => {
      const same = normalize(c.empresa ?? "") === empNorm;
      return other ? !same : same;
    })
    .map((c: RagChunk) => ({
      text: c.text,
      empresa: c.empresa,
      ano: c.ano,
      url: c.url,
      score: cosineSimilarity(qVec, c.embedding as number[]),
    }))
    .filter((c) => c.score > SIMILARITY_THRESHOLD)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, n);
}

export interface AuditEvidencia {
  empresa_comparable: string;
  indicador: string | null;
  codigo_indicador: string;
  valor_reportado: number | null;
  unidad: string | null;
  ano: number | null;
  texto_evidencia: string | null;
  magnitudes_referencia: string;
}

export interface AuditResult {
  resultado: "OK" | "DESCARTAR" | "REVISION MANUAL";
  razon: string;
  chunks_usados: number;
  recuperacion_ok: boolean;
  valor_corregido: string | null;
  unidad_corregida: string | null;
}

/** Fast-path: el valor declarado aparece literalmente en el top-chunk. */
function fastPathCheck(
  valor: number | null,
  own: RetrievedChunk[],
): boolean {
  if (valor == null || own.length === 0) return false;
  if (own[0].score < FAST_PATH_GATE) return false;
  const digits = String(valor).replace(/[\s.,]/g, "");
  if (digits.length < 2) return false;
  const chunkDigits = normalize(own[0].text).replace(/[\s.,]/g, "");
  return chunkDigits.includes(digits);
}

const AUDIT_SYSTEM =
  "Eres auditor EFQM. Validas evidencias de benchmarking verificando si el " +
  "valor declarado aparece o es coherente con los fragmentos recuperados de la " +
  "fuente. Respondes ÚNICAMENTE con JSON válido, sin texto adicional.";

function buildAuditUser(
  ev: AuditEvidencia,
  own: RetrievedChunk[],
  peers: RetrievedChunk[],
): string {
  const ownBlock =
    own.length > 0
      ? own
          .map(
            (c, i) =>
              `[F${i} score=${c.score.toFixed(2)}]: ${c.text.slice(0, 250)}`,
          )
          .join("\n")
      : "(Sin fragmentos recuperados)";

  const peerBlock =
    peers.length > 0
      ? peers
          .map((c) => `[Ref ${c.empresa} ${c.ano}]: ${c.text.slice(0, 150)}`)
          .join("\n")
      : ev.magnitudes_referencia.slice(0, 300);

  return `EVIDENCIA: ${ev.empresa_comparable} | ${ev.indicador ?? ev.codigo_indicador} | ${ev.valor_reportado ?? "n/d"} ${ev.unidad ?? ""} (${ev.ano ?? "n/d"})
Texto: "${(ev.texto_evidencia ?? "").slice(0, 80)}"
FRAGMENTOS FUENTE:
${ownBlock}
REFERENCIAS:
${peerBlock}
REGLAS:
1. Fragmentos contienen valor o texto coherente → OK
2. Fragmentos contienen valor DIFERENTE válido → OK + valor_corregido (solo número puro) + unidad_corregida
3. Fragmentos contradicen claramente → DESCARTAR
4. Sin fragmentos suficientes o ambiguo → REVISION MANUAL
JSON: {"resultado":"OK"|"DESCARTAR"|"REVISION MANUAL","razon":"≤20 palabras","valor_corregido":"solo número (omite si igual o no numérico)","unidad_corregida":"omite si no cambia"}`;
}

function parseAudit(
  text: string,
  original: number | null,
): Pick<AuditResult, "resultado" | "razon" | "valor_corregido" | "unidad_corregida"> {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) {
    return {
      resultado: "REVISION MANUAL",
      razon: text.slice(0, 100),
      valor_corregido: null,
      unidad_corregida: null,
    };
  }
  try {
    const obj = JSON.parse(match[0]) as Record<string, unknown>;
    let resultado = String(obj.resultado ?? "REVISION MANUAL").toUpperCase();
    if (!["OK", "DESCARTAR", "REVISION MANUAL"].includes(resultado)) {
      resultado = "REVISION MANUAL";
    }
    // valor_corregido sólo válido si es número puro y distinto del original.
    const vcRaw = obj.valor_corregido == null ? "" : String(obj.valor_corregido).trim();
    const isPure = /^-?\d+(\.\d+)?$/.test(vcRaw);
    const differs = isPure && vcRaw !== String(original ?? "").trim();
    const valor_corregido = differs ? vcRaw : null;
    const unidad_corregida = differs && obj.unidad_corregida ? String(obj.unidad_corregida) : null;
    return {
      resultado: resultado as AuditResult["resultado"],
      razon: String(obj.razon ?? "").slice(0, 200),
      valor_corregido,
      unidad_corregida,
    };
  } catch {
    return {
      resultado: "REVISION MANUAL",
      razon: text.slice(0, 100),
      valor_corregido: null,
      unidad_corregida: null,
    };
  }
}

export async function auditWithRAG(
  projectId: string,
  ev: AuditEvidencia,
): Promise<AuditResult> {
  const query = `${ev.indicador ?? ev.codigo_indicador} ${ev.valor_reportado ?? ""} ${ev.unidad ?? ""} ${ev.ano ?? ""}`.trim();

  let own: RetrievedChunk[] = [];
  let peers: RetrievedChunk[] = [];
  try {
    [own, peers] = await Promise.all([
      retrieve(projectId, query, ev.empresa_comparable, ev.codigo_indicador, 3, false),
      retrieve(projectId, query, ev.empresa_comparable, ev.codigo_indicador, 2, true),
    ]);
  } catch (err) {
    logger.warn({ err }, "RAG retrieve falló");
    return {
      resultado: "REVISION MANUAL",
      razon: "Error recuperando fragmentos",
      chunks_usados: 0,
      recuperacion_ok: false,
      valor_corregido: null,
      unidad_corregida: null,
    };
  }

  // Fast-path: ahorra la llamada al LLM cuando el valor aparece literal.
  if (fastPathCheck(ev.valor_reportado, own)) {
    return {
      resultado: "OK",
      razon: "Valor encontrado literalmente en la fuente (fast-path)",
      chunks_usados: own.length,
      recuperacion_ok: true,
      valor_corregido: null,
      unidad_corregida: null,
    };
  }

  try {
    const client = getAnthropic();
    const resp = await client.messages.create({
      model: HAIKU_MODEL,
      max_tokens: 200,
      system: AUDIT_SYSTEM,
      messages: [{ role: "user", content: buildAuditUser(ev, own, peers) }],
    });
    const fullText = resp.content
      .filter((c): c is { type: "text"; text: string } => c.type === "text")
      .map((c) => c.text)
      .join("\n");
    const parsed = parseAudit(fullText, ev.valor_reportado);
    return {
      ...parsed,
      chunks_usados: own.length,
      recuperacion_ok: own.length > 0,
    };
  } catch (err) {
    logger.warn({ err }, "RAG audit LLM falló");
    return {
      resultado: "REVISION MANUAL",
      razon: "Error en adjudicación LLM",
      chunks_usados: own.length,
      recuperacion_ok: own.length > 0,
      valor_corregido: null,
      unidad_corregida: null,
    };
  }
}
