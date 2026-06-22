import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { projects } from "./projects.js";

/**
 * Cache de chunks + embeddings para el RAG del agente VALIDATE.
 *
 * Sustituye al microservicio Python de la app original: en lugar de un store
 * en memoria/pickle, persistimos en Postgres. La similitud coseno se calcula
 * en Node (no requiere pgvector). Cada chunk guarda su embedding como array de
 * floats en jsonb. La clave de ingesta `ingest_key` (= url|empresa|kpi|ano)
 * permite dedupe e idempotencia: re-validar una evidencia ya indexada es gratis.
 */
export const rag_chunks = pgTable(
  "rag_chunks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    project_id: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    ingest_key: text("ingest_key").notNull(),
    url: text("url").notNull(),
    empresa: text("empresa"),
    kpi: text("kpi"),
    ano: text("ano"),
    chunk_index: integer("chunk_index").notNull(),
    text: text("text").notNull(),
    embedding: jsonb("embedding").notNull(),
    created_at: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => ({
    projIdx: index("rag_chunks_project_idx").on(t.project_id),
    keyIdx: index("rag_chunks_key_idx").on(t.project_id, t.ingest_key),
    kpiIdx: index("rag_chunks_kpi_idx").on(t.project_id, t.kpi),
  }),
);

export const insertRagChunkSchema = createInsertSchema(rag_chunks);
export const selectRagChunkSchema = createSelectSchema(rag_chunks);

export type RagChunk = typeof rag_chunks.$inferSelect;
export type NewRagChunk = typeof rag_chunks.$inferInsert;
