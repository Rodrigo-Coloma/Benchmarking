/** Mapas de color de badges, portados de la app original (REBUILD_PROMPT_V2 §16.5). */

function Badge({ value, color }: { value: string; color: string }) {
  return (
    <span className={"rounded-full px-2 py-0.5 text-xs font-medium " + color}>
      {value}
    </span>
  );
}

const NEUTRAL = "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]";

export function DecisionBadge({ value }: { value: string | null }) {
  if (!value) return <span className="text-xs text-[hsl(var(--muted-foreground))]">—</span>;
  const color =
    value === "OK"
      ? "bg-green-100 text-green-800"
      : value === "PREVALIDADO IA"
        ? "bg-emerald-100 text-emerald-800"
        : value === "DESCARTAR"
          ? "bg-red-100 text-red-800"
          : value === "REVISION MANUAL"
            ? "bg-orange-100 text-orange-800"
            : value === "NUEVA"
              ? "bg-blue-100 text-blue-800"
              : value === "Pendiente"
                ? "bg-yellow-100 text-yellow-800"
                : NEUTRAL;
  return <Badge value={value} color={color} />;
}

export function TipoCompaniaBadge({ value }: { value: string | null }) {
  if (!value) return <span className="text-xs text-[hsl(var(--muted-foreground))]">—</span>;
  const color =
    value === "ILUNION"
      ? "bg-rose-100 text-rose-800"
      : value === "ONCE"
        ? "bg-amber-100 text-amber-800"
        : "bg-slate-100 text-slate-700";
  return <Badge value={value} color={color} />;
}

export function ComparabilidadBadge({ value }: { value: string | null }) {
  if (!value) return <span className="text-xs text-[hsl(var(--muted-foreground))]">—</span>;
  const color =
    value === "Alta"
      ? "bg-blue-100 text-blue-800"
      : value === "Media"
        ? "bg-indigo-100 text-indigo-800"
        : value === "Baja"
          ? "bg-slate-100 text-slate-700"
          : NEUTRAL;
  return <Badge value={value} color={color} />;
}
