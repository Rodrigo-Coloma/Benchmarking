/**
 * Contexto de framework por proyecto.
 *
 * La app original (LUNION EFQM) tenía la taxonomía EFQM/ILUNION hardcodeada en
 * los prompts de los agentes. En esta versión multi-proyecto, cada proyecto
 * lleva su propio contexto en `projects.framework_context` (jsonb). Aquí
 * definimos la forma de ese contexto, un *default* EFQM que reproduce
 * fielmente la app original, y un builder que mezcla el contexto del proyecto
 * sobre el default y expone helpers para construir prompts.
 *
 * Decisión clave (confirmada con el usuario): los prompts de GATHER/VALIDATE se
 * construyen dinámicamente desde este contexto, de modo que EFQM pasa a ser
 * "un proyecto más" en lugar de estar incrustado en el código.
 */

export interface SourceLevel {
  /** Etiqueta corta, p.ej. "Nivel 1". */
  nivel: string;
  /** Descripción de qué fuentes caen en este nivel. */
  desc: string;
}

export interface CompanyType {
  /** Etiqueta del tipo, p.ej. "ILUNION", "ONCE", "Externa". */
  label: string;
  /**
   * Alias/regex (en minúsculas, sin acentos) que, si aparecen en el nombre de
   * la empresa, la clasifican en este tipo. El primer tipo cuyo patrón haga
   * match gana. Un tipo sin `aliases` actúa como "catch-all" (fallback).
   */
  aliases?: string[];
}

export interface FrameworkContext {
  /** Párrafo de contexto que encabeza el system prompt de los agentes. */
  context: string;
  /** Taxonomía de niveles de fuente (`fuente_nivel`). */
  source_levels: SourceLevel[];
  /** Escala de comparabilidad (`comparabilidad`). Primero = mejor. */
  comparability_scale: string[];
  /** Escala de encaje del indicador (`encaje_indicador`). */
  fit_scale: string[];
  /** Valores posibles de `decision_final`. */
  decisions: string[];
  /**
   * Tipos de compañía para `tipo_compania`. El último suele ser el catch-all
   * (sin aliases).
   */
  company_types: CompanyType[];
  /** Años objetivo para la búsqueda de evidencias. */
  target_years: number[];
}

/**
 * Default EFQM/ILUNION — reproduce byte-a-byte la taxonomía de la app original
 * (REBUILD_PROMPT_V2 §1 y §11.3). Se aplica cuando el proyecto declara
 * `framework === "EFQM"` o no aporta `framework_context`.
 */
export const EFQM_DEFAULT: FrameworkContext = {
  context:
    "CONTEXTO EFQM 2025: ILUNION = Grupo Social ONCE (hotelería, lavanderías, " +
    "limpieza, contact center, consultoría, accesibilidad, sociosanitario, " +
    "seguros, energía). Peers: Top Employers, EFQM, GPTW, ESG Leaders, o " +
    "comparables del sector (ej. Meliá, ISS, Clece, Mapfre, Repsol, Sacyr). " +
    "Fuentes: N1=EINF/memorias; N2=web corporativa; N3=certificaciones; " +
    "N4=prensa; N5=estimaciones. Comparabilidad: Alta=misma def; Media=similar; " +
    "Baja=distinto alcance; No comparable.",
  source_levels: [
    { nivel: "Nivel 1", desc: "EINF / memorias anuales y de sostenibilidad" },
    { nivel: "Nivel 2", desc: "Web corporativa" },
    { nivel: "Nivel 3", desc: "Certificaciones" },
    { nivel: "Nivel 4", desc: "Prensa" },
    { nivel: "Nivel 5", desc: "Estimaciones" },
  ],
  comparability_scale: ["Alta", "Media", "Baja", "No comparable"],
  fit_scale: ["Exacto", "Aproximado", "Parcial"],
  decisions: [
    "NUEVA",
    "PREVALIDADO IA",
    "DESCARTAR",
    "REVISION MANUAL",
    "OK",
    "No aplica",
    "Pendiente",
  ],
  company_types: [
    { label: "ILUNION", aliases: ["\\bilunion\\b"] },
    {
      label: "ONCE",
      aliases: [
        "\\bonce\\b",
        "\\bfundosa\\b",
        "grupo social once",
        "fundacion once",
      ],
    },
    { label: "Externa" }, // catch-all
  ],
  target_years: [2022, 2023, 2024, 2025],
};

/**
 * Default genérico para proyectos que no son EFQM y no aportan contexto.
 * Mantiene una taxonomía neutra pero funcional, de modo que los agentes
 * siguen produciendo evidencias consistentes.
 */
export const GENERIC_DEFAULT: FrameworkContext = {
  context:
    "Proyecto de benchmarking de indicadores. Busca evidencias numéricas " +
    "verificables de empresas/organizaciones comparables, priorizando fuentes " +
    "oficiales (informes anuales, memorias de sostenibilidad, webs corporativas).",
  source_levels: [
    { nivel: "Nivel 1", desc: "Informes oficiales / memorias" },
    { nivel: "Nivel 2", desc: "Web corporativa" },
    { nivel: "Nivel 3", desc: "Certificaciones / terceros" },
    { nivel: "Nivel 4", desc: "Prensa" },
    { nivel: "Nivel 5", desc: "Estimaciones" },
  ],
  comparability_scale: ["Alta", "Media", "Baja", "No comparable"],
  fit_scale: ["Exacto", "Aproximado", "Parcial"],
  decisions: [
    "NUEVA",
    "PREVALIDADO IA",
    "DESCARTAR",
    "REVISION MANUAL",
    "OK",
    "No aplica",
    "Pendiente",
  ],
  company_types: [{ label: "Externa" }],
  target_years: [2022, 2023, 2024, 2025],
};

export interface ProjectLike {
  framework?: string | null;
  framework_context?: unknown;
}

/**
 * Construye el `FrameworkContext` efectivo de un proyecto. Mezcla (shallow) el
 * `framework_context` del proyecto sobre el default elegido según `framework`.
 * Campos ausentes o vacíos caen al default; así un proyecto puede sobrescribir
 * sólo el párrafo de contexto y heredar el resto.
 */
export function buildFrameworkContext(project: ProjectLike): FrameworkContext {
  const base =
    !project.framework || /efqm/i.test(project.framework)
      ? EFQM_DEFAULT
      : GENERIC_DEFAULT;

  const override =
    project.framework_context && typeof project.framework_context === "object"
      ? (project.framework_context as Partial<FrameworkContext>)
      : {};

  const pick = <K extends keyof FrameworkContext>(
    key: K,
  ): FrameworkContext[K] => {
    const v = override[key];
    if (v == null) return base[key];
    if (Array.isArray(v) && v.length === 0) return base[key];
    if (typeof v === "string" && v.trim() === "") return base[key];
    return v as FrameworkContext[K];
  };

  return {
    context: pick("context"),
    source_levels: pick("source_levels"),
    comparability_scale: pick("comparability_scale"),
    fit_scale: pick("fit_scale"),
    decisions: pick("decisions"),
    company_types: pick("company_types"),
    target_years: pick("target_years"),
  };
}

/** Render compacto de la taxonomía de niveles para inyectar en un prompt. */
export function renderSourceLevels(ctx: FrameworkContext): string {
  return ctx.source_levels.map((l) => `${l.nivel}=${l.desc}`).join("; ");
}
