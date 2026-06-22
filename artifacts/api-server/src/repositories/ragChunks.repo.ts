import { and, eq } from "drizzle-orm";
import {
  rag_chunks,
  type Db,
  type NewRagChunk,
  type RagChunk,
  type Tx,
} from "@workspace/db";

type Executor = Db | Tx;

export async function countByKey(
  exec: Executor,
  projectId: string,
  ingestKey: string,
): Promise<number> {
  const rows = await exec
    .select({ id: rag_chunks.id })
    .from(rag_chunks)
    .where(
      and(
        eq(rag_chunks.project_id, projectId),
        eq(rag_chunks.ingest_key, ingestKey),
      ),
    );
  return rows.length;
}

export async function insertMany(
  exec: Executor,
  rows: NewRagChunk[],
): Promise<void> {
  if (rows.length === 0) return;
  await exec.insert(rag_chunks).values(rows);
}

/** Devuelve todos los chunks de un KPI dentro de un proyecto (para ranking en Node). */
export async function listByKpi(
  exec: Executor,
  projectId: string,
  kpi: string,
): Promise<RagChunk[]> {
  return exec
    .select()
    .from(rag_chunks)
    .where(and(eq(rag_chunks.project_id, projectId), eq(rag_chunks.kpi, kpi)));
}
