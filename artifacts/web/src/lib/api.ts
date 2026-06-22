/**
 * Wrappers manuales de los endpoints PR1 mientras esperamos a que el codegen
 * de Orval se ejecute. Una vez ejecutado `pnpm codegen`, los hooks generados
 * (useListProjects, useCreateProject, …) pueden sustituir a estas funciones.
 */
import {
  customFetch,
  getBaseUrl,
  ApiError,
  type ApiErrorBody,
} from "@workspace/api-client-react";

export interface User {
  id: string;
  email: string;
  name: string;
  created_at: string;
  last_login_at: string | null;
}

export interface Project {
  id: string;
  slug: string;
  name: string;
  description: string;
  framework: string | null;
  framework_context: Record<string, unknown> | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface ProjectWithRole extends Project {
  role: "owner" | "editor" | "viewer";
}

export interface Kpi {
  id: string;
  project_id: string;
  external_code: string;
  name: string;
  scope: string | null;
  responsible_area: string | null;
  direction: "ASCENDENTE" | "DESCENDENTE" | "NEUTRO" | null;
  standard_unit: string | null;
  category: string | null;
  description: string | null;
  comparable_companies: string[] | null;
  extra: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

// ---------- Auth ----------
export const signup = (data: {
  email: string;
  password: string;
  name: string;
}) =>
  customFetch<User>({
    url: "/auth/signup",
    method: "POST",
    data,
  });

export const login = (data: { email: string; password: string }) =>
  customFetch<User>({ url: "/auth/login", method: "POST", data });

export const logout = () =>
  customFetch<void>({ url: "/auth/logout", method: "POST" });

export const getMe = () => customFetch<User>({ url: "/auth/me" });

// ---------- Projects ----------
export const listProjects = () =>
  customFetch<ProjectWithRole[]>({ url: "/projects" });

export const getProject = (id: string) =>
  customFetch<ProjectWithRole>({ url: `/projects/${id}` });

export const createProject = (data: {
  name: string;
  description: string;
  framework?: string | null;
  slug?: string | null;
}) =>
  customFetch<Project>({ url: "/projects", method: "POST", data });

// ---------- KPIs ----------
export const listKpis = (projectId: string) =>
  customFetch<Kpi[]>({ url: `/projects/${projectId}/kpis` });

// ---------- KPI Ingestions (PR3) ----------

export interface ColumnMappingEntry {
  source_col: string;
  header: string;
  confidence: number;
}

export interface DiscoveredSchema {
  sheet: string;
  header_row: number;
  skip_rows: number[];
  column_mapping: Record<string, ColumnMappingEntry>;
  notes: string;
}

export interface KpiDiffRow {
  kind: "new" | "updated" | "removed" | "unchanged";
  external_code: string;
  parsed?: Kpi;
  current?: Kpi;
  changes?: Record<string, { old: unknown; new: unknown }>;
}

export interface KpiDiff {
  rows: KpiDiffRow[];
  summary: {
    new: number;
    updated: number;
    removed: number;
    unchanged: number;
    removed_with_evidence: number;
  };
}

export interface KpiIngestionRun {
  id: string;
  project_id: string;
  user_id: string;
  filename: string;
  file_hash: string;
  status: "previewed" | "committed" | "discarded" | "failed";
  summary: Record<string, unknown>;
  diff: {
    workbook_structure: { sheet_names: string[] };
    schema: DiscoveredSchema;
    parser_errors: Array<{ row_number: number; message: string }>;
    diff: KpiDiff;
    source: "template_cache" | "discoverer";
  };
  error: string | null;
  created_at: string;
  committed_at: string | null;
}

export interface KpiIngestionPreview {
  run: KpiIngestionRun;
  needs_review: boolean;
  template_used: { id: string; uses_count: number } | null;
  discovery?: {
    low_confidence: boolean;
    attempts: number;
    usage: {
      input_tokens: number;
      output_tokens: number;
      estimated_cost_usd: number;
    };
  };
}

/**
 * Sube el XLSX. customFetch no soporta multipart bien, así que aquí usamos
 * fetch nativo con FormData. Mantiene credentials include para la cookie.
 */
export async function uploadKpiXlsx(
  projectId: string,
  file: File,
): Promise<KpiIngestionPreview> {
  const form = new FormData();
  form.append("file", file);

  const res = await fetch(
    `${getBaseUrl()}/projects/${projectId}/kpi-ingestions`,
    {
      method: "POST",
      credentials: "include",
      body: form,
    },
  );

  if (!res.ok) {
    let body: ApiErrorBody = {
      error: res.statusText || "HTTP error",
      code: "INTERNAL_ERROR",
    };
    try {
      body = (await res.json()) as ApiErrorBody;
    } catch {
      /* keep default */
    }
    throw new ApiError(res.status, body);
  }

  return (await res.json()) as KpiIngestionPreview;
}

export const getKpiIngestionRun = (projectId: string, runId: string) =>
  customFetch<KpiIngestionRun>({
    url: `/projects/${projectId}/kpi-ingestions/${runId}`,
  });

export const commitKpiIngestion = (
  projectId: string,
  runId: string,
  body?: {
    override_schema?: DiscoveredSchema;
    accepted_changes?: {
      add?: string[];
      update?: string[];
      remove?: string[];
    };
  },
) =>
  customFetch<{ summary: unknown; applied: boolean }>({
    url: `/projects/${projectId}/kpi-ingestions/${runId}/commit`,
    method: "POST",
    data: body ?? {},
  });

export const discardKpiIngestion = (projectId: string, runId: string) =>
  customFetch<void>({
    url: `/projects/${projectId}/kpi-ingestions/${runId}`,
    method: "DELETE",
  });

/** URLs absolutas para descargas — el fetch nativo lleva las cookies. */
export function kpisTemplateUrl(projectId: string): string {
  return `${getBaseUrl()}/projects/${projectId}/kpis/template.xlsx`;
}

export function evidenciasTemplateUrl(projectId: string): string {
  return `${getBaseUrl()}/projects/${projectId}/evidencias/template.xlsx`;
}

export function evidenciasDownloadUrl(projectId: string): string {
  return `${getBaseUrl()}/projects/${projectId}/evidencias/download.xlsx`;
}

// ---------- Evidencias (PR2) ----------

export interface Evidencia {
  id: number;
  project_id: string;
  kpi_id: string | null;
  codigo_indicador: string | null;
  empresa_comparable: string;
  entidad_fuente: string | null;
  ano: number | null;
  indicador: string | null;
  categoria_efqm: string | null;
  pilar_ilunion: string | null;
  fuente_nivel: string | null;
  fuente_tipo: string;
  fuente_titulo: string | null;
  url_validada: string | null;
  ubicacion_fuente: string | null;
  texto_evidencia: string | null;
  valor_reportado: number | null;
  unidad: string | null;
  comparabilidad: string | null;
  observacion_metodologica: string | null;
  decision_final: string | null;
  definicion_referencia: string | null;
  unidad_base_referencia: string | null;
  indicador_fuente: string | null;
  encaje_indicador: string | null;
  estado_auditoria: string | null;
  id_data: string | null;
  tipo_compania: string | null;
  unidad_estandarizada: string | null;
  valor_estandarizado: number | null;
  created_at: string;
}

export interface EvidenciaImportRun {
  id: string;
  project_id: string;
  filename: string;
  file_hash: string;
  mode: "upsert" | "replace";
  status: "previewed" | "committed" | "discarded" | "failed";
  summary: {
    filename: string;
    file_hash: string;
    mode: "upsert" | "replace";
    totals: {
      rows_in_file: number;
      parse_errors: number;
      new: number;
      updated: number;
      unchanged: number;
      kpi_not_in_catalog: number;
      will_remove_in_replace: number;
    };
  };
  diff: Record<string, unknown>;
  error: string | null;
  created_at: string;
  committed_at: string | null;
}

export interface EvidenciaFilters {
  kpi_id?: string;
  empresa_comparable?: string;
  decision_final?: string;
  fuente_tipo?: string;
  comparabilidad?: string;
  tipo_compania?: string;
  search?: string;
}

export const listEvidencias = (projectId: string, filters?: EvidenciaFilters) =>
  customFetch<Evidencia[]>({
    url: `/projects/${projectId}/evidencias`,
    params: filters as Record<string, string | undefined> | undefined,
  });

export interface EvidenciasStats {
  total: number;
  empresas_count: number;
  by_decision: { decision_final: string | null; count: number }[];
  by_comparabilidad: { comparabilidad: string | null; count: number }[];
  by_codigo_indicador: { codigo_indicador: string | null; count: number }[];
}

export const getEvidenciasStats = (projectId: string) =>
  customFetch<EvidenciasStats>({ url: `/projects/${projectId}/evidencias/stats` });

export interface EvidenciasOptions {
  fuente_nivel: string[];
  fuente_tipo: string[];
  comparabilidad: string[];
  decision_final: string[];
  empresa_comparable: string[];
  tipo_compania: string[];
}

export const getEvidenciasOptions = (projectId: string) =>
  customFetch<EvidenciasOptions>({
    url: `/projects/${projectId}/evidencias/options`,
  });

export type EvidenciaInput = Partial<
  Omit<Evidencia, "id" | "project_id" | "created_at">
> & {
  empresa_comparable: string;
  fuente_tipo: string;
};

export const createEvidencia = (projectId: string, data: EvidenciaInput) =>
  customFetch<Evidencia>({
    url: `/projects/${projectId}/evidencias`,
    method: "POST",
    data,
  });

export const updateEvidencia = (
  projectId: string,
  id: number,
  data: Partial<EvidenciaInput>,
) =>
  customFetch<Evidencia>({
    url: `/projects/${projectId}/evidencias/${id}`,
    method: "PATCH",
    data,
  });

export const deleteEvidencia = (projectId: string, id: number) =>
  customFetch<void>({
    url: `/projects/${projectId}/evidencias/${id}`,
    method: "DELETE",
  });

// ---------- Agentes IA (GATHER / VALIDATE) ----------

export interface AgentUsage {
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number;
}

export interface GatherResult {
  message: string;
  inserted: Evidencia[];
  raw?: string;
  usage: AgentUsage;
}

export interface ValidateResult {
  id: number;
  valido: boolean;
  razon: string;
  decision: string;
  skipped: boolean;
  mecanismo?: "RAG" | "WEB_SEARCH";
  fases?: {
    rag: { ok: boolean; ingestion_ok?: boolean; chunks?: number; razon_fallo?: string };
    fetch: null;
  };
  valor_corregido?: string;
  valor_original?: string;
  unidad_corregida?: string;
}

export const enqueueGather = (
  projectId: string,
  data: { kpi_id: string; extra_instructions?: string },
) =>
  customFetch<{ jobId: string; queue: string }>({
    url: `/projects/${projectId}/agent/gather`,
    method: "POST",
    data,
  });

export const enqueueValidate = (projectId: string, id: number) =>
  customFetch<{ jobId: string; queue: string }>({
    url: `/projects/${projectId}/agent/validate`,
    method: "POST",
    data: { id },
  });

export interface JobStatus<T = unknown> {
  id: string;
  name: string;
  state: "created" | "retry" | "active" | "completed" | "cancelled" | "failed";
  data?: unknown;
  result?: T | null;
  started_on?: string | null;
  completed_on?: string | null;
}

export const getJob = <T = unknown>(jobId: string) =>
  customFetch<JobStatus<T>>({ url: `/jobs/${jobId}` });

/**
 * Encola un job y hace polling hasta que termina. Devuelve el resultado o
 * lanza si el job falla.
 */
export async function pollJob<T>(
  jobId: string,
  opts: { intervalMs?: number; timeoutMs?: number } = {},
): Promise<T> {
  const interval = opts.intervalMs ?? 2500;
  const timeout = opts.timeoutMs ?? 320_000;
  const start = Date.now();
  for (;;) {
    const job = await getJob<T>(jobId);
    if (job.state === "completed") return job.result as T;
    if (job.state === "failed" || job.state === "cancelled") {
      throw new Error(`El job terminó en estado ${job.state}`);
    }
    if (Date.now() - start > timeout) {
      throw new Error("Timeout esperando el job");
    }
    await new Promise((r) => setTimeout(r, interval));
  }
}

export async function uploadEvidenciasXlsx(
  projectId: string,
  file: File,
  mode: "upsert" | "replace" = "upsert",
): Promise<{ run: EvidenciaImportRun; summary: EvidenciaImportRun["summary"] }> {
  const form = new FormData();
  form.append("file", file);
  form.append("mode", mode);

  const res = await fetch(
    `${getBaseUrl()}/projects/${projectId}/evidencias/import`,
    {
      method: "POST",
      credentials: "include",
      body: form,
    },
  );
  if (!res.ok) {
    let body: ApiErrorBody = {
      error: res.statusText || "HTTP error",
      code: "INTERNAL_ERROR",
    };
    try {
      body = (await res.json()) as ApiErrorBody;
    } catch {
      /* keep */
    }
    throw new ApiError(res.status, body);
  }
  return (await res.json()) as {
    run: EvidenciaImportRun;
    summary: EvidenciaImportRun["summary"];
  };
}

export const commitEvidenciaImport = (
  projectId: string,
  runId: string,
  body?: { dry_run?: boolean; confirm_project_name?: string },
) =>
  customFetch<{ summary: unknown; applied: boolean }>({
    url: `/projects/${projectId}/evidencias/imports/${runId}/commit`,
    method: "POST",
    data: body ?? {},
  });

export const discardEvidenciaImport = (projectId: string, runId: string) =>
  customFetch<void>({
    url: `/projects/${projectId}/evidencias/imports/${runId}`,
    method: "DELETE",
  });
