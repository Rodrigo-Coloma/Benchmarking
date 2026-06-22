import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Loader2,
  ShieldCheck,
  X,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  SkipForward,
  Database,
  Search,
} from "lucide-react";
import * as api from "../lib/api";
import { Button } from "./Button";
import { Overlay } from "./EvidenceFormModal";

const CONCURRENCY = 6;

type ResultItem = Omit<api.ValidateResult, "mecanismo"> & {
  empresa: string;
  mecanismo?: "RAG" | "WEB_SEARCH" | "ERROR";
};

/** "Prevalidar" (VALIDATE) — REBUILD_PROMPT_V2 §16.8, adaptado a jobs. */
export function AgentValidateModal({
  projectId,
  onClose,
}: {
  projectId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [completed, setCompleted] = useState(0);

  const nuevas = useQuery({
    queryKey: ["projects", projectId, "evidencias", { decision_final: "NUEVA" }],
    queryFn: () => api.listEvidencias(projectId, { decision_final: "NUEVA" }),
  });

  const all = nuevas.data ?? [];
  const withUrl = all.filter((e) => e.url_validada);
  const withoutUrl = all.length - withUrl.length;

  const invalidate = () =>
    queryClient.invalidateQueries({
      queryKey: ["projects", projectId, "evidencias"],
    });

  async function run() {
    if (withUrl.length === 0) return;
    setRunning(true);
    setResults([]);
    setCompleted(0);
    let idx = 0;

    async function worker() {
      while (idx < withUrl.length) {
        const ev = withUrl[idx++];
        try {
          const { jobId } = await api.enqueueValidate(projectId, ev.id);
          const r = await api.pollJob<api.ValidateResult>(jobId);
          setResults((rs) => [
            ...rs,
            { ...r, empresa: ev.empresa_comparable, mecanismo: r.mecanismo },
          ]);
        } catch (err) {
          setResults((rs) => [
            ...rs,
            {
              id: ev.id,
              empresa: ev.empresa_comparable,
              valido: false,
              razon: err instanceof Error ? err.message : "Error",
              decision: "REVISION MANUAL",
              skipped: false,
              mecanismo: "ERROR",
            },
          ]);
        } finally {
          setCompleted((c) => c + 1);
          void invalidate();
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, withUrl.length) }, worker),
    );
    setRunning(false);

    const ok = resultsCount("PREVALIDADO IA");
    toast.message(`Prevalidación completada · ${ok} prevalidadas IA`);
  }

  function resultsCount(decision: string) {
    return results.filter((r) => r.decision === decision).length;
  }

  const okCount = results.filter((r) => r.valido).length;
  const koCount = results.filter((r) => r.decision === "DESCARTAR").length;
  const revCount = results.filter((r) => r.decision === "REVISION MANUAL").length;
  const ragCount = results.filter((r) => r.mecanismo === "RAG").length;
  const webCount = results.filter((r) => r.mecanismo === "WEB_SEARCH").length;

  return (
    <Overlay onClose={running ? () => undefined : onClose}>
      <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-5 py-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ShieldCheck className="h-5 w-5 text-primary" /> Prevalidar
        </h2>
        <button onClick={onClose} disabled={running} aria-label="Cerrar">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="max-h-[70vh] overflow-y-auto px-5 py-4">
        {nuevas.isLoading ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Cargando…</p>
        ) : (
          <p className="text-sm">
            <strong>{all.length}</strong> evidencias con decisión "NUEVA" ·{" "}
            <strong>{withUrl.length}</strong> con URL (se prevalidarán, hasta{" "}
            {Math.min(CONCURRENCY, Math.max(withUrl.length, 1))} en paralelo) ·{" "}
            <strong>{withoutUrl}</strong> sin URL (se saltarán).
          </p>
        )}

        {running && (
          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--muted))]">
              <div
                className="h-full bg-primary transition-all"
                style={{
                  width: `${withUrl.length ? (completed / withUrl.length) * 100 : 0}%`,
                }}
              />
            </div>
            <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
              {completed}/{withUrl.length} procesadas
            </p>
          </div>
        )}

        {results.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-3 text-xs">
            <span className="text-emerald-700">✓ {okCount} Prevalidado IA</span>
            <span className="text-red-700">✗ {koCount} Descartar</span>
            <span className="text-orange-700">⚠ {revCount} Revisión manual</span>
            <span className="text-[hsl(var(--muted-foreground))]">
              Mecanismos: RAG × {ragCount} / Web × {webCount}
            </span>
          </div>
        )}

        <div className="mt-3 space-y-1">
          {results.map((r, i) => (
            <div
              key={`${r.id}-${i}`}
              className="flex items-start gap-2 rounded-md border border-[hsl(var(--border))] px-3 py-2 text-sm"
            >
              <ResultIcon r={r} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{r.empresa}</span>
                  <MecanismoBadge m={r.mecanismo} chunks={r.fases?.rag?.chunks} />
                </div>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">{r.razon}</p>
                {r.valor_corregido && (
                  <p className="text-xs">
                    <span className="line-through">{r.valor_original}</span> →{" "}
                    <strong>{r.valor_corregido}</strong> {r.unidad_corregida ?? ""}
                  </p>
                )}
                {r.fases?.rag && !r.fases.rag.ok && r.fases.rag.razon_fallo && (
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    Fase 1 fallida: {r.fases.rag.razon_fallo}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-[hsl(var(--border))] px-5 py-3">
        <Button variant="outline" onClick={onClose} disabled={running}>
          {results.length > 0 && !running ? "Cerrar" : "Cancelar"}
        </Button>
        <Button onClick={run} disabled={running || withUrl.length === 0}>
          {running ? (
            <><Loader2 className="h-4 w-4 animate-spin" /> Validando…</>
          ) : (
            <>Prevalidar ({withUrl.length})</>
          )}
        </Button>
      </div>
    </Overlay>
  );
}

function ResultIcon({ r }: { r: ResultItem }) {
  if (r.skipped && !r.mecanismo)
    return <SkipForward className="mt-0.5 h-4 w-4 text-slate-400" />;
  if (r.valido) return <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" />;
  if (r.decision === "REVISION MANUAL")
    return <AlertTriangle className="mt-0.5 h-4 w-4 text-orange-500" />;
  return <XCircle className="mt-0.5 h-4 w-4 text-red-600" />;
}

function MecanismoBadge({
  m,
  chunks,
}: {
  m?: "RAG" | "WEB_SEARCH" | "ERROR";
  chunks?: number;
}) {
  if (!m) return null;
  if (m === "RAG")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-800">
        <Database className="h-3 w-3" /> RAG{chunks ? ` · ${chunks} chunks` : ""}
      </span>
    );
  if (m === "WEB_SEARCH")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
        <Search className="h-3 w-3" /> Búsqueda web
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800">
      <XCircle className="h-3 w-3" /> Error
    </span>
  );
}
