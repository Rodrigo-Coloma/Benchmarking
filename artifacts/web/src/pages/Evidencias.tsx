import { useMemo, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@workspace/api-client-react";
import * as api from "../lib/api";
import { qk } from "../lib/queryKeys";
import { Button } from "../components/Button";
import { EvidenceStats } from "../components/EvidenceStats";
import { EvidenceFormModal } from "../components/EvidenceFormModal";
import { AgentSearchModal } from "../components/AgentSearchModal";
import { AgentValidateModal } from "../components/AgentValidateModal";
import {
  DecisionBadge,
  TipoCompaniaBadge,
  ComparabilidadBadge,
} from "../components/evidenceBadges";
import {
  Download,
  FileDown,
  Loader2,
  Upload,
  Search,
  Plus,
  Sparkles,
  ShieldCheck,
  ExternalLink,
  Check,
  X,
  Edit2,
  Trash2,
  ArrowUpDown,
  X as XIcon,
} from "lucide-react";

type SortDir = "asc" | "desc";
type SortCol =
  | "empresa_comparable"
  | "indicador"
  | "ano"
  | "valor_reportado"
  | "unidad"
  | "comparabilidad"
  | "decision_final"
  | "tipo_compania";

interface Filters {
  search: string;
  kpi_id: string;
  decision_final: string;
  empresa_comparable: string;
  fuente_tipo: string;
  comparabilidad: string;
  tipo_compania: string;
}

const EMPTY_FILTERS: Filters = {
  search: "",
  kpi_id: "",
  decision_final: "",
  empresa_comparable: "",
  fuente_tipo: "",
  comparabilidad: "",
  tipo_compania: "",
};

export function EvidenciasPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<{ col: SortCol; dir: SortDir } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMode, setUploadMode] = useState<"upsert" | "replace">("upsert");
  const [importResult, setImportResult] = useState<{
    run: api.EvidenciaImportRun;
    summary: api.EvidenciaImportRun["summary"];
  } | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Modales
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<api.Evidencia | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [validateOpen, setValidateOpen] = useState(false);

  const project = useQuery({
    queryKey: qk.project(id),
    queryFn: () => api.getProject(id),
  });
  const kpis = useQuery({ queryKey: qk.kpis(id), queryFn: () => api.listKpis(id) });
  const options = useQuery({
    queryKey: ["projects", id, "evidencias", "options"],
    queryFn: () => api.getEvidenciasOptions(id),
  });
  const evidencias = useQuery({
    queryKey: qk.evidencias(id, filters as unknown as Record<string, unknown>),
    queryFn: () =>
      api.listEvidencias(id, {
        search: filters.search || undefined,
        kpi_id: filters.kpi_id || undefined,
        decision_final: filters.decision_final || undefined,
        empresa_comparable: filters.empresa_comparable || undefined,
        fuente_tipo: filters.fuente_tipo || undefined,
        comparabilidad: filters.comparabilidad || undefined,
        tipo_compania: filters.tipo_compania || undefined,
      }),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({
      queryKey: ["projects", id, "evidencias"],
    });
  };

  const markMutation = useMutation({
    mutationFn: ({ ev, decision }: { ev: api.Evidencia; decision: string }) =>
      api.updateEvidencia(id, ev.id, { decision_final: decision }),
    onSuccess: () => {
      invalidateAll();
      toast.success("Decisión actualizada");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (evId: number) => api.deleteEvidencia(id, evId),
    onSuccess: () => {
      invalidateAll();
      toast.success("Evidencia eliminada");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Error"),
  });

  const onFile = async (f: File | null) => {
    if (!f) return;
    setError(null);
    setUploading(true);
    try {
      setImportResult(await api.uploadEvidenciasXlsx(id, f, uploadMode));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? `${err.message}${err.code === "EXCEL_NO_CHANGES" ? " (archivo ya importado)" : ""}`
          : "Error al subir el archivo",
      );
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const commitMutation = useMutation({
    mutationFn: () => {
      if (!importResult) throw new Error("no run");
      return api.commitEvidenciaImport(id, importResult.run.id, {
        confirm_project_name: uploadMode === "replace" ? confirmName : undefined,
      });
    },
    onSuccess: () => {
      invalidateAll();
      setImportResult(null);
      setConfirmName("");
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "Error al aplicar"),
  });

  const rows = useMemo(() => {
    const data = evidencias.data ?? [];
    if (!sort) return data;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...data].sort((a, b) => {
      const av = a[sort.col];
      const bv = b[sort.col];
      if (av == null && bv == null) return 0;
      if (av == null) return 1; // nulls last
      if (bv == null) return -1;
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
      return String(av).localeCompare(String(bv), "es", { sensitivity: "base" }) * dir;
    });
  }, [evidencias.data, sort]);

  const toggleSort = (col: SortCol) =>
    setSort((s) =>
      s?.col === col
        ? { col, dir: s.dir === "asc" ? "desc" : "asc" }
        : { col, dir: "asc" },
    );

  const anyFilter = Object.values(filters).some((v) => v);
  const setFilter = (k: keyof Filters, v: string) =>
    setFilters((f) => ({ ...f, [k]: v }));

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <Link href={`/projects/${id}`} className="text-sm underline">
        ← Volver al proyecto
      </Link>

      <header className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Evidencias</h1>
        <div className="flex flex-wrap gap-2">
          <a href={api.evidenciasTemplateUrl(id)}>
            <Button variant="outline" size="sm">
              <FileDown className="h-4 w-4" /> Plantilla XLSX
            </Button>
          </a>
          <a href={api.evidenciasDownloadUrl(id)}>
            <Button variant="outline" size="sm">
              <Download className="h-4 w-4" /> Exportar Excel
            </Button>
          </a>
          <Button size="sm" variant="outline" onClick={() => setValidateOpen(true)}>
            <ShieldCheck className="h-4 w-4" /> Prevalidar
          </Button>
          <Button size="sm" variant="outline" onClick={() => setSearchOpen(true)}>
            <Sparkles className="h-4 w-4" /> Buscar con IA
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Añadir Evidencia
          </Button>
          <select
            value={uploadMode}
            onChange={(e) => setUploadMode(e.target.value as "upsert" | "replace")}
            className="h-8 rounded-md border border-[hsl(var(--border))] bg-transparent px-2 text-sm"
          >
            <option value="upsert">upsert</option>
            <option value="replace">replace</option>
          </select>
          <Button size="sm" variant="outline" onClick={() => inputRef.current?.click()} disabled={uploading}>
            {uploading ? (
              <><Loader2 className="h-4 w-4 animate-spin" /> Procesando…</>
            ) : (
              <><Upload className="h-4 w-4" /> Importar XLSX</>
            )}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          />
        </div>
      </header>

      {error && (
        <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>
      )}

      {importResult && (
        <ImportPreview
          importResult={importResult}
          uploadMode={uploadMode}
          confirmName={confirmName}
          setConfirmName={setConfirmName}
          projectName={project.data?.name ?? ""}
          onDiscard={() => {
            void api.discardEvidenciaImport(id, importResult.run.id);
            setImportResult(null);
          }}
          onCommit={() => commitMutation.mutate()}
          committing={commitMutation.isPending}
        />
      )}

      <div className="mt-6">
        <EvidenceStats projectId={id} />
      </div>

      {/* Filtros */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => setFilter("search", e.target.value)}
            placeholder="Buscar en todos los campos…"
            className="h-9 w-full rounded-md border border-[hsl(var(--border))] bg-transparent pl-8 pr-3 text-sm"
          />
        </div>
        <FilterSelect
          value={filters.kpi_id}
          onChange={(v) => setFilter("kpi_id", v)}
          placeholder="Todos los KPIs"
          options={(kpis.data ?? []).map((k) => ({
            value: k.id,
            label: `${k.external_code} — ${k.name.slice(0, 30)}`,
          }))}
        />
        <FilterSelect
          value={filters.empresa_comparable}
          onChange={(v) => setFilter("empresa_comparable", v)}
          placeholder="Empresa"
          options={(options.data?.empresa_comparable ?? []).map((v) => ({ value: v, label: v }))}
        />
        <FilterSelect
          value={filters.fuente_tipo}
          onChange={(v) => setFilter("fuente_tipo", v)}
          placeholder="Tipo fuente"
          options={(options.data?.fuente_tipo ?? []).map((v) => ({ value: v, label: v }))}
        />
        <FilterSelect
          value={filters.comparabilidad}
          onChange={(v) => setFilter("comparabilidad", v)}
          placeholder="Comparabilidad"
          options={(options.data?.comparabilidad ?? []).map((v) => ({ value: v, label: v }))}
        />
        <FilterSelect
          value={filters.decision_final}
          onChange={(v) => setFilter("decision_final", v)}
          placeholder="Decisión"
          options={(options.data?.decision_final ?? []).map((v) => ({ value: v, label: v }))}
        />
        <FilterSelect
          value={filters.tipo_compania}
          onChange={(v) => setFilter("tipo_compania", v)}
          placeholder="Tipo compañía"
          options={(options.data?.tipo_compania ?? []).map((v) => ({ value: v, label: v }))}
        />
        {anyFilter && (
          <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>
            <XIcon className="h-4 w-4" /> Limpiar
          </Button>
        )}
      </div>

      {/* Tabla */}
      <div className="mt-4 overflow-x-auto rounded-md border border-[hsl(var(--border))]">
        <table className="w-full min-w-[1020px] text-sm">
          <thead className="sticky top-0 bg-[hsl(var(--muted))] text-left text-xs uppercase">
            <tr>
              <SortHead label="Indicador" col="indicador" sort={sort} onClick={toggleSort} />
              <SortHead label="Empresa" col="empresa_comparable" sort={sort} onClick={toggleSort} />
              <SortHead label="Tipo" col="tipo_compania" sort={sort} onClick={toggleSort} />
              <th className="px-3 py-2">Fuente</th>
              <SortHead label="Año" col="ano" sort={sort} onClick={toggleSort} className="text-right" />
              <SortHead label="Valor" col="valor_reportado" sort={sort} onClick={toggleSort} className="text-right" />
              <SortHead label="Unidad" col="unidad" sort={sort} onClick={toggleSort} />
              <SortHead label="Comparab." col="comparabilidad" sort={sort} onClick={toggleSort} />
              <SortHead label="Decisión" col="decision_final" sort={sort} onClick={toggleSort} />
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {evidencias.isLoading && (
              <tr><td colSpan={10} className="px-3 py-8 text-center text-[hsl(var(--muted-foreground))]"><Loader2 className="mx-auto h-5 w-5 animate-spin" /> Cargando datos…</td></tr>
            )}
            {!evidencias.isLoading && rows.length === 0 && (
              <tr><td colSpan={10} className="px-3 py-8 text-center text-[hsl(var(--muted-foreground))]">No se encontraron evidencias.</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))]">
                <td className="px-3 py-2">
                  <div>{r.indicador ?? r.codigo_indicador ?? "—"}</div>
                  {r.codigo_indicador && (
                    <div className="font-mono text-xs text-[hsl(var(--muted-foreground))]">{r.codigo_indicador}</div>
                  )}
                </td>
                <td className="px-3 py-2 font-medium">{r.empresa_comparable}</td>
                <td className="px-3 py-2"><TipoCompaniaBadge value={r.tipo_compania} /></td>
                <td className="px-3 py-2">
                  <div>{r.fuente_tipo}</div>
                  <div className="text-xs text-[hsl(var(--muted-foreground))]">{r.fuente_nivel ?? ""}</div>
                </td>
                <td className="px-3 py-2 text-right font-mono">{r.ano ?? "—"}</td>
                <td className="px-3 py-2 text-right font-mono">
                  {r.valor_reportado != null ? r.valor_reportado.toLocaleString("es-ES") : "—"}
                </td>
                <td className="px-3 py-2">{r.unidad ?? "—"}</td>
                <td className="px-3 py-2"><ComparabilidadBadge value={r.comparabilidad} /></td>
                <td className="px-3 py-2"><DecisionBadge value={r.decision_final} /></td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <IconBtn
                      title="Abrir URL"
                      disabled={!r.url_validada}
                      onClick={() => r.url_validada && window.open(r.url_validada, "_blank", "noopener,noreferrer")}
                    >
                      <ExternalLink className="h-4 w-4" />
                    </IconBtn>
                    <IconBtn
                      title="Marcar OK"
                      disabled={r.decision_final === "OK"}
                      onClick={() => markMutation.mutate({ ev: r, decision: "OK" })}
                    >
                      <Check className="h-4 w-4 text-emerald-600" />
                    </IconBtn>
                    <IconBtn
                      title="Descartar"
                      disabled={r.decision_final === "DESCARTAR"}
                      onClick={() => markMutation.mutate({ ev: r, decision: "DESCARTAR" })}
                    >
                      <X className="h-4 w-4 text-red-600" />
                    </IconBtn>
                    <IconBtn title="Editar" onClick={() => { setEditing(r); setFormOpen(true); }}>
                      <Edit2 className="h-4 w-4" />
                    </IconBtn>
                    <IconBtn
                      title="Eliminar"
                      onClick={() => {
                        if (confirm("¿Eliminar evidencia?")) deleteMutation.mutate(r.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </IconBtn>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-[hsl(var(--muted-foreground))]">
        {rows.length} registro{rows.length === 1 ? "" : "s"} encontrado{rows.length === 1 ? "" : "s"}.
      </p>

      {formOpen && (
        <EvidenceFormModal
          projectId={id}
          kpis={kpis.data ?? []}
          editing={editing}
          onClose={() => setFormOpen(false)}
        />
      )}
      {searchOpen && (
        <AgentSearchModal projectId={id} kpis={kpis.data ?? []} onClose={() => setSearchOpen(false)} />
      )}
      {validateOpen && (
        <AgentValidateModal projectId={id} onClose={() => setValidateOpen(false)} />
      )}
    </div>
  );
}

function SortHead({
  label,
  col,
  sort,
  onClick,
  className,
}: {
  label: string;
  col: SortCol;
  sort: { col: SortCol; dir: SortDir } | null;
  onClick: (c: SortCol) => void;
  className?: string;
}) {
  const active = sort?.col === col;
  return (
    <th className={"px-3 py-2 " + (className ?? "")}>
      <button onClick={() => onClick(col)} className="inline-flex items-center gap-1 hover:underline">
        {label}
        <ArrowUpDown className={"h-3 w-3 " + (active ? "text-foreground" : "opacity-40")} />
        {active && <span className="text-[10px]">{sort?.dir === "asc" ? "▲" : "▼"}</span>}
      </button>
    </th>
  );
}

function FilterSelect({
  value,
  onChange,
  placeholder,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 max-w-[180px] rounded-md border border-[hsl(var(--border))] bg-transparent px-2 text-sm"
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

function IconBtn({
  children,
  title,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="rounded p-1 hover:bg-[hsl(var(--background))] disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function ImportPreview({
  importResult,
  uploadMode,
  confirmName,
  setConfirmName,
  projectName,
  onDiscard,
  onCommit,
  committing,
}: {
  importResult: { run: api.EvidenciaImportRun; summary: api.EvidenciaImportRun["summary"] };
  uploadMode: "upsert" | "replace";
  confirmName: string;
  setConfirmName: (v: string) => void;
  projectName: string;
  onDiscard: () => void;
  onCommit: () => void;
  committing: boolean;
}) {
  const t = importResult.summary.totals;
  return (
    <div className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-4">
      <p className="font-medium">Preview de "{importResult.run.filename}"</p>
      <div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
        <MiniStat label="Total filas" value={t.rows_in_file} />
        <MiniStat label="Nuevas" value={t.new} color="text-emerald-600" />
        <MiniStat label="Actualizadas" value={t.updated} color="text-amber-600" />
        <MiniStat label="KPI fuera de catálogo" value={t.kpi_not_in_catalog} color="text-amber-600" />
        <MiniStat label="Errores" value={t.parse_errors} color="text-red-600" />
      </div>
      {t.will_remove_in_replace > 0 && (
        <p className="mt-3 text-sm">⚠️ El modo replace borrará <strong>{t.will_remove_in_replace}</strong> filas.</p>
      )}
      {uploadMode === "replace" && (
        <label className="mt-3 block text-xs">
          Para confirmar replace escribe el nombre exacto del proyecto:
          <input
            value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)}
            className="ml-2 h-7 rounded border border-[hsl(var(--border))] bg-transparent px-2 text-sm"
            placeholder={projectName}
          />
        </label>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onDiscard}>Descartar</Button>
        <Button size="sm" onClick={onCommit} disabled={committing}>
          {committing ? <><Loader2 className="h-4 w-4 animate-spin" /> Aplicando…</> : "Aplicar"}
        </Button>
      </div>
    </div>
  );
}

function MiniStat({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div className="rounded-md border border-[hsl(var(--border))] bg-white p-2 text-center">
      <div className={"text-xl font-semibold " + (color ?? "")}>{value}</div>
      <div className="text-xs text-[hsl(var(--muted-foreground))]">{label}</div>
    </div>
  );
}
