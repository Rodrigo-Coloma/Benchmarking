import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Sparkles, X } from "lucide-react";
import * as api from "../lib/api";
import { Button } from "./Button";
import { Overlay } from "./EvidenceFormModal";

const CONCURRENCY = 3;

interface UsageAcc {
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number;
}

/** "Buscar con IA" (GATHER) — REBUILD_PROMPT_V2 §16.7, adaptado a jobs. */
export function AgentSearchModal({
  projectId,
  kpis,
  onClose,
}: {
  projectId: string;
  kpis: api.Kpi[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [extra, setExtra] = useState("");
  const [running, setRunning] = useState(false);
  const [completed, setCompleted] = useState(0);
  const [active, setActive] = useState<string[]>([]);
  const [usage, setUsage] = useState<UsageAcc>({
    input_tokens: 0,
    output_tokens: 0,
    estimated_cost_usd: 0,
  });

  const filtered = kpis
    .filter((k) => {
      const q = filter.toLowerCase();
      return (
        !q ||
        k.name.toLowerCase().includes(q) ||
        k.external_code.toLowerCase().includes(q) ||
        (k.responsible_area ?? "").toLowerCase().includes(q)
      );
    })
    .slice(0, 200);

  const toggle = (id: string) => {
    if (running) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const invalidate = () =>
    queryClient.invalidateQueries({
      queryKey: ["projects", projectId, "evidencias"],
    });

  async function run() {
    const ids = [...selected];
    if (ids.length === 0) return;
    setRunning(true);
    setCompleted(0);
    setUsage({ input_tokens: 0, output_tokens: 0, estimated_cost_usd: 0 });

    let succeeded = 0;
    let failed = 0;
    let totalInserted = 0;
    let idx = 0;

    async function worker() {
      while (idx < ids.length) {
        const kpiId = ids[idx++];
        const kpi = kpis.find((k) => k.id === kpiId);
        const label = kpi?.name ?? kpiId;
        setActive((a) => [...a, label]);
        try {
          const { jobId } = await api.enqueueGather(projectId, {
            kpi_id: kpiId,
            extra_instructions: extra.trim() || undefined,
          });
          const result = await api.pollJob<api.GatherResult>(jobId);
          succeeded++;
          totalInserted += result.inserted.length;
          setUsage((u) => ({
            input_tokens: u.input_tokens + (result.usage?.input_tokens ?? 0),
            output_tokens: u.output_tokens + (result.usage?.output_tokens ?? 0),
            estimated_cost_usd:
              u.estimated_cost_usd + (result.usage?.estimated_cost_usd ?? 0),
          }));
          toast.success(`✓ ${label}`, { description: result.message });
        } catch (err) {
          failed++;
          toast.error(`✗ ${label}`, {
            description: err instanceof Error ? err.message : "Error",
          });
        } finally {
          setActive((a) => a.filter((x) => x !== label));
          setCompleted((c) => c + 1);
          void invalidate();
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, ids.length) }, worker),
    );

    setRunning(false);
    toast.message(
      `${succeeded}/${ids.length} KPIs procesados · ${totalInserted} evidencias añadidas${failed ? ` · ${failed} con error` : ""}`,
    );
  }

  const total = selected.size;
  const fmtCost =
    usage.estimated_cost_usd < 0.01
      ? `$${(usage.estimated_cost_usd * 1000).toFixed(2)}m`
      : `$${usage.estimated_cost_usd.toFixed(4)}`;

  return (
    <Overlay onClose={running ? () => undefined : onClose}>
      <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-5 py-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Sparkles className="h-5 w-5 text-primary" /> Buscar con IA
        </h2>
        <button onClick={onClose} disabled={running} aria-label="Cerrar">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="max-h-[70vh] overflow-y-auto px-5 py-4">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtrar KPIs por nombre, código o área…"
          disabled={running}
          className="h-9 w-full rounded-md border border-[hsl(var(--border))] bg-transparent px-3 text-sm"
        />

        <p className="mt-2 text-xs text-[hsl(var(--muted-foreground))]">
          {total} seleccionados · hasta {Math.min(CONCURRENCY, Math.max(total, 1))} en paralelo
        </p>

        <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-[hsl(var(--border))]">
          {filtered.map((k) => (
            <label
              key={k.id}
              className="flex cursor-pointer items-center gap-2 border-b border-[hsl(var(--border))] px-3 py-1.5 text-sm last:border-0 hover:bg-[hsl(var(--muted))]"
            >
              <input
                type="checkbox"
                checked={selected.has(k.id)}
                onChange={() => toggle(k.id)}
                disabled={running}
              />
              <span className="font-mono text-xs">{k.external_code}</span>
              <span className="truncate">{k.name}</span>
              {k.scope && (
                <span className="ml-auto text-xs text-[hsl(var(--muted-foreground))]">
                  {k.scope}
                </span>
              )}
            </label>
          ))}
          {filtered.length === 0 && (
            <p className="px-3 py-4 text-center text-sm text-[hsl(var(--muted-foreground))]">
              Sin KPIs. Importa el catálogo primero.
            </p>
          )}
        </div>

        <label className="mt-3 block text-xs">
          <span className="text-[hsl(var(--muted-foreground))]">
            Instrucciones adicionales (opcional)
          </span>
          <textarea
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            rows={2}
            disabled={running}
            className="mt-1 w-full rounded-md border border-[hsl(var(--border))] bg-transparent px-2 py-1 text-sm"
          />
        </label>

        {running && (
          <div className="mt-4 rounded-md border border-[hsl(var(--border))] p-3">
            <div className="flex items-center justify-between text-sm">
              <span>
                {completed}/{total} completados
              </span>
              <span className="text-[hsl(var(--muted-foreground))]">
                {usage.input_tokens.toLocaleString("es-ES")} in ·{" "}
                {usage.output_tokens.toLocaleString("es-ES")} out · {fmtCost}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[hsl(var(--muted))]">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${total ? (completed / total) * 100 : 0}%` }}
              />
            </div>
            {active.map((l) => (
              <p key={l} className="mt-1 flex items-center gap-1 text-xs text-[hsl(var(--muted-foreground))]">
                <Loader2 className="h-3 w-3 animate-spin" /> {l}
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-[hsl(var(--border))] px-5 py-3">
        <Button variant="outline" onClick={onClose} disabled={running}>
          Cerrar
        </Button>
        <Button onClick={run} disabled={running || total === 0}>
          {running ? (
            <><Loader2 className="h-4 w-4 animate-spin" /> Buscando…</>
          ) : (
            <>Buscar ({total})</>
          )}
        </Button>
      </div>
    </Overlay>
  );
}
