/**
 * Motor de estandarización de unidades (port fiel de REBUILD_PROMPT_V2 §13).
 *
 * Diferencia respecto a la app original: el "target" (unidad estandarizada
 * objetivo) ya no se lee de un catálogo global `id_data → unidad`, sino del
 * `standard_unit` del KPI del proyecto. La lógica de conversión por unidad es
 * idéntica — los factores y patrones son intencionadamente específicos y se
 * reproducen tal cual.
 */

/**
 * Unidades crudas que NO representan magnitudes convertibles: si la unidad
 * declarada contiene alguno de estos patrones, no estandarizamos el valor.
 */
const SKIP_PATTERNS = [
  "no publicada",
  "no aplica",
  "no reportado",
  "cualitativo",
  "sin datos",
  "sin cifra",
  "compromiso",
  "certificación",
  "objetivo",
  "política",
  "acuerdo",
  "registro",
  "neutral",
  "no calculado",
  "no especificado",
  "sin tráfico",
  "no se publica",
  "en proceso",
  "not ",
];

/**
 * Devuelve `[factor, ok]`. `ok=false` significa "no convertible a este target"
 * (el valor estandarizado quedará en null aunque sí se fije la unidad objetivo).
 */
export function conversionFactor(
  rawUnit: string | null | undefined,
  target: string | null | undefined,
): [number, boolean] {
  if (!rawUnit || !target) return [1, false];
  const u = rawUnit.toLowerCase().trim();
  if (SKIP_PATTERNS.some((p) => u.includes(p))) return [1, false];

  if (target === "M€") {
    if (
      [
        "millones eur",
        "millones de euros",
        "m€",
        "eur m",
        "eur millones",
        "€ millones",
        "millones €",
        "mn€",
      ].some((x) => u.includes(x))
    )
      return [1, true];
    if (
      [
        "millones usd",
        "millones de dólares",
        "usd m",
        "m$",
        "ingresos en m$",
        "millones de usd",
      ].some((x) => u.includes(x))
    )
      return [0.93, true];
    if (["millones gbp", "millones de libras"].some((x) => u.includes(x)))
      return [1.17, true];
    if (u.includes("sek")) return [0.088, true];
    if (u.includes("dkk")) return [0.134, true];
    if (["eur bn", "miles millones eur"].some((x) => u.includes(x)))
      return [1000, true];
    if (u.includes("miles millones usd")) return [930, true];
    if (["miles de euros", "miles eur", "miles euros"].some((x) => u.includes(x)))
      return [0.001, true];
    if (["eur", "euros", "€"].includes(u)) return [1e-6, true];
    return [1, false];
  }

  if (target === "EUR") {
    if (["eur", "euros", "€"].includes(u)) return [1, true];
    if (["millones eur", "millones de euros", "m€"].some((x) => u.includes(x)))
      return [1e6, true];
    if (["miles de euros", "miles eur"].some((x) => u.includes(x)))
      return [1e3, true];
    return [1, false];
  }

  if (target === "Personas") {
    const personaTerms = [
      "personas",
      "empleados",
      "employees",
      "trabajadores",
      "efectivos",
      "puestos",
      "inserciones",
      "plazas",
      "contrataciones",
      "nº",
      "número",
      "empleados pcd",
      "personas con discapacidad",
      "personas atendidas",
      "personas en riesgo",
      "personas pcd",
      "empleados con discapacidad",
      "personas vulnerables",
      "personas integradas",
      "inserciones laborales",
      "total plantilla",
      "personas con discapacidad en plantilla",
    ];
    if (personaTerms.some((x) => u.includes(x))) return [1, true];
    return [1, false];
  }

  if (target === "%") {
    if (
      [
        "%",
        "porcentaje",
        "tasa",
        "tasa crecimiento",
        "tasa porcentual",
        "% reducción",
        "% crecimiento",
      ].some((x) => u === x || u.startsWith(x))
    )
      return [1, true];
    return [1, false];
  }

  if (target === "tCO2e") {
    if (
      ["tco2e", "tco2eq", "tco2 eq", "tco2"].some((x) => u.includes(x)) &&
      !u.includes("ktco2") &&
      !u.includes("mt co2") &&
      !u.includes("/") &&
      !u.includes("kwh")
    )
      return [1, true];
    if (["ktco2e", "kt co2"].some((x) => u.includes(x))) return [1000, true];
    if (["mt co2e", "mt co2", "mton"].some((x) => u.includes(x)))
      return [1e6, true];
    return [1, false]; // intensidades no comparables
  }

  if (target === "horas/persona") {
    if (
      [
        "horas por persona",
        "horas/persona",
        "horas medias",
        "horas/persona/año",
        "horas/estudiante",
      ].some((x) => u.includes(x))
    )
      return [1, true];
    return [1, false];
  }

  if (target === "horas") {
    if (
      [
        "horas totales",
        "horas de formación totales",
        "horas totales/año",
        "horas",
      ].some((x) => u.includes(x))
    )
      return [1, true];
    return [1, false];
  }

  if (target === "veces") {
    if (
      ["veces", "x (ratio)", "veces (x)"].some((x) => u.includes(x)) ||
      u === "x"
    )
      return [1, true];
    return [1, false];
  }

  if (target === "Seguidores") {
    if (["seguidor", "seguidores", "likes", "fans"].some((x) => u.includes(x)))
      return [1, true];
    return [1, false];
  }

  if (target === "Puntos NPS") {
    if (
      ["puntos nps", "puntos enps", "puntos"].some((x) => u.includes(x)) ||
      u.includes("pp nps") ||
      u.includes("puntos hcs")
    )
      return [1, true];
    return [1, false];
  }

  if (target === "Puntos/100") {
    if (
      [
        "puntos sobre 100",
        "puntos/100",
        "puntos bsi",
        "puntos csa",
        "/100",
      ].some((x) => u.includes(x))
    )
      return [1, true];
    return [1, false];
  }

  return [1, true]; // catch-all: Nº, ratio, Visitas, Posición…
}

export interface StdValue {
  unidad_estandarizada: string | null;
  valor_estandarizado: number | null;
}

/**
 * Calcula la unidad y el valor estandarizados de una evidencia, dado el target
 * (`standard_unit` del KPI). Invariante preservada de la app original:
 * devolvemos `unidad_estandarizada` aunque el valor no sea convertible (en cuyo
 * caso `valor_estandarizado = null`).
 */
export function computeStdValue(
  targetUnit: string | null | undefined,
  valorReportado: number | string | null | undefined,
  unidad: string | null | undefined,
): StdValue {
  const target = targetUnit && targetUnit.trim() ? targetUnit.trim() : null;
  if (!target) return { unidad_estandarizada: null, valor_estandarizado: null };

  const numVal =
    valorReportado == null || valorReportado === ""
      ? null
      : Number(valorReportado);
  if (numVal == null || Number.isNaN(numVal)) {
    return { unidad_estandarizada: target, valor_estandarizado: null };
  }

  const [factor, ok] = conversionFactor(unidad, target);
  return {
    unidad_estandarizada: target,
    valor_estandarizado: ok ? Math.round(numVal * factor * 1e6) / 1e6 : null,
  };
}
