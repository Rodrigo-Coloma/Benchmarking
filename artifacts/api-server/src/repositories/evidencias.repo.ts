import { and, eq, ilike, desc, or, sql, type SQL } from "drizzle-orm";
import {
  evidencias,
  type Db,
  type Evidencia,
  type NewEvidencia,
  type Tx,
} from "@workspace/db";

type Executor = Db | Tx;

export interface ListFilters {
  kpi_id?: string;
  empresa_comparable?: string;
  decision_final?: string;
  fuente_tipo?: string;
  comparabilidad?: string;
  tipo_compania?: string;
  search?: string;
}

export async function listByProject(
  exec: Executor,
  projectId: string,
  filters: ListFilters = {},
): Promise<Evidencia[]> {
  const conds: SQL[] = [eq(evidencias.project_id, projectId)];
  if (filters.kpi_id) conds.push(eq(evidencias.kpi_id, filters.kpi_id));
  if (filters.empresa_comparable) {
    conds.push(
      ilike(evidencias.empresa_comparable, `%${filters.empresa_comparable}%`),
    );
  }
  if (filters.decision_final) {
    conds.push(eq(evidencias.decision_final, filters.decision_final));
  }
  if (filters.fuente_tipo) {
    conds.push(eq(evidencias.fuente_tipo, filters.fuente_tipo));
  }
  if (filters.comparabilidad) {
    conds.push(eq(evidencias.comparabilidad, filters.comparabilidad));
  }
  if (filters.tipo_compania) {
    conds.push(eq(evidencias.tipo_compania, filters.tipo_compania));
  }
  if (filters.search) {
    const q = `%${filters.search}%`;
    const searchCond = or(
      ilike(evidencias.empresa_comparable, q),
      ilike(evidencias.indicador, q),
      ilike(evidencias.entidad_fuente, q),
      ilike(evidencias.fuente_titulo, q),
      ilike(evidencias.texto_evidencia, q),
      ilike(evidencias.unidad, q),
    );
    if (searchCond) conds.push(searchCond);
  }

  return exec
    .select()
    .from(evidencias)
    .where(and(...conds))
    .orderBy(desc(evidencias.created_at));
}

export async function findById(
  exec: Executor,
  projectId: string,
  id: number,
): Promise<Evidencia | undefined> {
  const [row] = await exec
    .select()
    .from(evidencias)
    .where(and(eq(evidencias.id, id), eq(evidencias.project_id, projectId)))
    .limit(1);
  return row;
}

export async function insert(
  exec: Executor,
  input: NewEvidencia,
): Promise<Evidencia> {
  const [row] = await exec.insert(evidencias).values(input).returning();
  return row;
}

export async function update(
  exec: Executor,
  id: number,
  patch: Partial<Evidencia>,
): Promise<Evidencia> {
  const [row] = await exec
    .update(evidencias)
    .set(patch)
    .where(eq(evidencias.id, id))
    .returning();
  return row;
}

export async function remove(exec: Executor, id: number): Promise<void> {
  await exec.delete(evidencias).where(eq(evidencias.id, id));
}

export interface EvidenciasStats {
  total: number;
  empresas_count: number;
  by_decision: { decision_final: string | null; count: number }[];
  by_comparabilidad: { comparabilidad: string | null; count: number }[];
  by_codigo_indicador: { codigo_indicador: string | null; count: number }[];
}

export async function stats(
  exec: Executor,
  projectId: string,
): Promise<EvidenciasStats> {
  const proj = eq(evidencias.project_id, projectId);

  const [totals] = await exec
    .select({
      total: sql<number>`count(*)::int`,
      empresas_count: sql<number>`count(distinct ${evidencias.empresa_comparable})::int`,
    })
    .from(evidencias)
    .where(proj);

  const by_decision = await exec
    .select({
      decision_final: evidencias.decision_final,
      count: sql<number>`count(*)::int`,
    })
    .from(evidencias)
    .where(proj)
    .groupBy(evidencias.decision_final);

  const by_comparabilidad = await exec
    .select({
      comparabilidad: evidencias.comparabilidad,
      count: sql<number>`count(*)::int`,
    })
    .from(evidencias)
    .where(proj)
    .groupBy(evidencias.comparabilidad);

  const by_codigo_indicador = await exec
    .select({
      codigo_indicador: evidencias.codigo_indicador,
      count: sql<number>`count(*)::int`,
    })
    .from(evidencias)
    .where(proj)
    .groupBy(evidencias.codigo_indicador)
    .orderBy(desc(sql`count(*)`));

  return {
    total: totals?.total ?? 0,
    empresas_count: totals?.empresas_count ?? 0,
    by_decision,
    by_comparabilidad,
    by_codigo_indicador,
  };
}

export interface EvidenciasOptions {
  fuente_nivel: string[];
  fuente_tipo: string[];
  comparabilidad: string[];
  decision_final: string[];
  empresa_comparable: string[];
  tipo_compania: string[];
}

async function distinct(
  exec: Executor,
  projectId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  column: any,
): Promise<string[]> {
  const rows = (await exec
    .selectDistinct({ v: column })
    .from(evidencias)
    .where(eq(evidencias.project_id, projectId))) as { v: string | null }[];
  return rows
    .map((r) => r.v)
    .filter((v): v is string => Boolean(v))
    .sort((a, b) => a.localeCompare(b, "es"));
}

export async function options(
  exec: Executor,
  projectId: string,
): Promise<EvidenciasOptions> {
  const [
    fuente_nivel,
    fuente_tipo,
    comparabilidad,
    decision_final,
    empresa_comparable,
    tipo_compania,
  ] = await Promise.all([
    distinct(exec, projectId, evidencias.fuente_nivel),
    distinct(exec, projectId, evidencias.fuente_tipo),
    distinct(exec, projectId, evidencias.comparabilidad),
    distinct(exec, projectId, evidencias.decision_final),
    distinct(exec, projectId, evidencias.empresa_comparable),
    distinct(exec, projectId, evidencias.tipo_compania),
  ]);
  return {
    fuente_nivel,
    fuente_tipo,
    comparabilidad,
    decision_final,
    empresa_comparable,
    tipo_compania,
  };
}
