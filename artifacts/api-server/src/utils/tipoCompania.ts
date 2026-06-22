import type { CompanyType } from "../lib/agents/frameworkContext.js";
import { EFQM_DEFAULT } from "../lib/agents/frameworkContext.js";

/**
 * Clasificación heurística de `tipo_compania`. Heredada de V1 (ILUNION/ONCE/
 * Externa) pero ahora configurable por proyecto vía `company_types` del
 * `framework_context`.
 *
 * Reglas:
 *  - Se normaliza el nombre (minúsculas, sin acentos).
 *  - Se evalúan los tipos en orden; el primero cuyo patrón (`aliases`, tratados
 *    como regex) haga match gana.
 *  - Un tipo sin `aliases` actúa como catch-all (fallback). Si ninguno hace
 *    match y no hay catch-all, devolvemos la etiqueta del último tipo.
 *
 * Sin `companyTypes` reproduce exactamente el comportamiento EFQM original.
 */
function normalize(s: string): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export function classifyTipoCompania(
  name: string,
  companyTypes: CompanyType[] = EFQM_DEFAULT.company_types,
): string {
  const n = normalize(name);
  let fallback: string | undefined;

  for (const type of companyTypes) {
    if (!type.aliases || type.aliases.length === 0) {
      // catch-all: lo recordamos pero seguimos buscando un match explícito.
      fallback = type.label;
      continue;
    }
    for (const pattern of type.aliases) {
      try {
        if (new RegExp(pattern).test(n)) return type.label;
      } catch {
        // patrón inválido → comparación literal por substring.
        if (n.includes(pattern.toLowerCase())) return type.label;
      }
    }
  }

  if (fallback) return fallback;
  return companyTypes.length
    ? companyTypes[companyTypes.length - 1].label
    : "Externa";
}
