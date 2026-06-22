import { useQuery } from "@tanstack/react-query";
import { FileCheck2, Building2, TrendingUp, ListFilter } from "lucide-react";
import * as api from "../lib/api";

/** Tarjetas de estadísticas (REBUILD_PROMPT_V2 §16.3). */
export function EvidenceStats({ projectId }: { projectId: string }) {
  const stats = useQuery({
    queryKey: ["projects", projectId, "evidencias", "stats"],
    queryFn: () => api.getEvidenciasStats(projectId),
  });

  const s = stats.data;
  const ok = s?.by_decision.find((d) => d.decision_final === "OK")?.count ?? 0;
  const alta =
    s?.by_comparabilidad.find((c) => c.comparabilidad === "Alta")?.count ?? 0;
  const loading = stats.isLoading;

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Card
        icon={<FileCheck2 className="h-5 w-5" />}
        label="Total Evidencias"
        value={loading ? "…" : s?.total ?? 0}
        color="text-blue-600"
      />
      <Card
        icon={<Building2 className="h-5 w-5" />}
        label="Empresas"
        value={loading ? "…" : s?.empresas_count ?? 0}
        color="text-indigo-600"
      />
      <Card
        icon={<TrendingUp className="h-5 w-5" />}
        label="Decisión OK"
        value={loading ? "…" : ok}
        color="text-emerald-600"
      />
      <Card
        icon={<ListFilter className="h-5 w-5" />}
        label="Comparabilidad Alta"
        value={loading ? "…" : alta}
        color="text-sky-600"
      />
    </div>
  );
}

function Card({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  color: string;
}) {
  return (
    <div className="rounded-md border border-[hsl(var(--border))] bg-white p-4">
      <div className={"flex items-center gap-2 " + color}>{icon}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
      <div className="text-xs text-[hsl(var(--muted-foreground))]">{label}</div>
    </div>
  );
}
