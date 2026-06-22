import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { X, Loader2 } from "lucide-react";
import * as api from "../lib/api";
import { Button } from "./Button";

interface FormValues {
  kpi_id: string;
  codigo_indicador: string;
  empresa_comparable: string;
  entidad_fuente: string;
  ano: string;
  valor_reportado: string;
  unidad: string;
  fuente_tipo: string;
  fuente_nivel: string;
  fuente_titulo: string;
  url_validada: string;
  texto_evidencia: string;
  comparabilidad: string;
  encaje_indicador: string;
  decision_final: string;
  tipo_compania: string;
}

const EMPTY: FormValues = {
  kpi_id: "",
  codigo_indicador: "",
  empresa_comparable: "",
  entidad_fuente: "",
  ano: "",
  valor_reportado: "",
  unidad: "",
  fuente_tipo: "",
  fuente_nivel: "",
  fuente_titulo: "",
  url_validada: "",
  texto_evidencia: "",
  comparabilidad: "",
  encaje_indicador: "",
  decision_final: "",
  tipo_compania: "",
};

function toInput(e: api.Evidencia): FormValues {
  return {
    kpi_id: e.kpi_id ?? "",
    codigo_indicador: e.codigo_indicador ?? "",
    empresa_comparable: e.empresa_comparable ?? "",
    entidad_fuente: e.entidad_fuente ?? "",
    ano: e.ano != null ? String(e.ano) : "",
    valor_reportado: e.valor_reportado != null ? String(e.valor_reportado) : "",
    unidad: e.unidad ?? "",
    fuente_tipo: e.fuente_tipo ?? "",
    fuente_nivel: e.fuente_nivel ?? "",
    fuente_titulo: e.fuente_titulo ?? "",
    url_validada: e.url_validada ?? "",
    texto_evidencia: e.texto_evidencia ?? "",
    comparabilidad: e.comparabilidad ?? "",
    encaje_indicador: e.encaje_indicador ?? "",
    decision_final: e.decision_final ?? "",
    tipo_compania: e.tipo_compania ?? "",
  };
}

function buildPayload(v: FormValues): api.EvidenciaInput {
  const orNull = (s: string) => (s.trim() ? s.trim() : null);
  return {
    kpi_id: orNull(v.kpi_id),
    codigo_indicador: orNull(v.codigo_indicador),
    empresa_comparable: v.empresa_comparable.trim(),
    entidad_fuente: orNull(v.entidad_fuente),
    ano: v.ano.trim() ? Number(v.ano) : null,
    valor_reportado: v.valor_reportado.trim() ? Number(v.valor_reportado) : null,
    unidad: orNull(v.unidad),
    fuente_tipo: v.fuente_tipo.trim() || "Sin especificar",
    fuente_nivel: orNull(v.fuente_nivel),
    fuente_titulo: orNull(v.fuente_titulo),
    url_validada: orNull(v.url_validada),
    texto_evidencia: orNull(v.texto_evidencia),
    comparabilidad: orNull(v.comparabilidad),
    encaje_indicador: orNull(v.encaje_indicador),
    decision_final: orNull(v.decision_final),
    tipo_compania: orNull(v.tipo_compania),
  };
}

export function EvidenceFormModal({
  projectId,
  kpis,
  editing,
  onClose,
}: {
  projectId: string;
  kpis: api.Kpi[];
  editing: api.Evidencia | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(editing);
  const { register, handleSubmit, reset, formState } = useForm<FormValues>({
    defaultValues: EMPTY,
  });

  useEffect(() => {
    reset(editing ? toInput(editing) : EMPTY);
  }, [editing, reset]);

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: ["projects", projectId, "evidencias"],
    });
  };

  const mutation = useMutation({
    mutationFn: (v: FormValues) =>
      isEdit
        ? api.updateEvidencia(projectId, editing!.id, buildPayload(v))
        : api.createEvidencia(projectId, buildPayload(v)),
    onSuccess: () => {
      invalidate();
      toast.success(isEdit ? "Evidencia actualizada" : "Evidencia añadida");
      onClose();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Error"),
  });

  return (
    <Overlay onClose={onClose}>
      <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-5 py-3">
        <h2 className="text-lg font-semibold">
          {isEdit ? "Editar evidencia" : "Añadir evidencia"}
        </h2>
        <button onClick={onClose} aria-label="Cerrar">
          <X className="h-5 w-5" />
        </button>
      </div>

      <form
        onSubmit={handleSubmit((v) => mutation.mutate(v))}
        className="grid max-h-[70vh] grid-cols-1 gap-3 overflow-y-auto px-5 py-4 sm:grid-cols-2"
      >
        <Field label="KPI">
          <select {...register("kpi_id")} className={inputCls}>
            <option value="">— Sin KPI —</option>
            {kpis.map((k) => (
              <option key={k.id} value={k.id}>
                {k.external_code} — {k.name.slice(0, 40)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Código indicador">
          <input {...register("codigo_indicador")} className={inputCls} />
        </Field>
        <Field label="Empresa comparable *">
          <input
            {...register("empresa_comparable", { required: true })}
            className={inputCls}
          />
        </Field>
        <Field label="Entidad fuente">
          <input {...register("entidad_fuente")} className={inputCls} />
        </Field>
        <Field label="Año">
          <input type="number" {...register("ano")} className={inputCls} />
        </Field>
        <Field label="Valor reportado">
          <input type="number" step="any" {...register("valor_reportado")} className={inputCls} />
        </Field>
        <Field label="Unidad">
          <input {...register("unidad")} className={inputCls} />
        </Field>
        <Field label="Tipo de fuente *">
          <input {...register("fuente_tipo", { required: true })} className={inputCls} />
        </Field>
        <Field label="Nivel de fuente">
          <select {...register("fuente_nivel")} className={inputCls}>
            <option value="">—</option>
            {["Nivel 1", "Nivel 2", "Nivel 3", "Nivel 4", "Nivel 5"].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </Field>
        <Field label="Título de fuente">
          <input {...register("fuente_titulo")} className={inputCls} />
        </Field>
        <Field label="Comparabilidad">
          <select {...register("comparabilidad")} className={inputCls}>
            <option value="">—</option>
            {["Alta", "Media", "Baja", "No comparable"].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Encaje indicador">
          <select {...register("encaje_indicador")} className={inputCls}>
            <option value="">—</option>
            {["Exacto", "Aproximado", "Parcial"].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Decisión">
          <select {...register("decision_final")} className={inputCls}>
            <option value="">—</option>
            {["NUEVA", "PREVALIDADO IA", "DESCARTAR", "REVISION MANUAL", "OK", "No aplica", "Pendiente"].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Tipo compañía">
          <input {...register("tipo_compania")} placeholder="Auto (según empresa)" className={inputCls} />
        </Field>
        <Field label="URL validada" full>
          <input {...register("url_validada")} className={inputCls} />
        </Field>
        <Field label="Texto evidencia" full>
          <textarea {...register("texto_evidencia")} rows={3} className={inputCls} />
        </Field>

        <div className="col-span-full mt-2 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={mutation.isPending || formState.isSubmitting}>
            {mutation.isPending ? (
              <><Loader2 className="h-4 w-4 animate-spin" /> Guardando…</>
            ) : isEdit ? "Guardar cambios" : "Añadir"}
          </Button>
        </div>
      </form>
    </Overlay>
  );
}

const inputCls =
  "h-9 w-full rounded-md border border-[hsl(var(--border))] bg-transparent px-2 text-sm";

function Field({
  label,
  children,
  full,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <label className={"block text-xs " + (full ? "sm:col-span-2" : "")}>
      <span className="text-[hsl(var(--muted-foreground))]">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

export function Overlay({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-lg bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
