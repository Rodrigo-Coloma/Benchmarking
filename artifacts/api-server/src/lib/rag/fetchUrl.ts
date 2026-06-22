/**
 * Descarga de URLs y extracción de texto plano. Port ligero (Node-native) del
 * `fetch_url_text` del microservicio Python original (REBUILD_PROMPT_V2 §14),
 * sin Playwright/crawl4ai: usamos `fetch` global de Node 22 + un stripper de
 * HTML. Los PDFs se reconocen pero no se parsean (devolvemos un stub para que
 * el agente caiga al fallback de búsqueda web).
 */

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
};

/** Patrones que delatan un soft-404 / página de error. */
const DEAD_PATTERNS = [
  "404 not found",
  "página no encontrada",
  "page not found",
  "error 404",
  "no existe",
  "contenido no disponible",
];

/** Patrones de anti-bot / paywall / login que invalidan el texto recuperado. */
const BLOCKED_PATTERNS = [
  "enable javascript",
  "captcha",
  "are you a robot",
  "acceso restringido",
  "inicia sesión",
  "please sign in",
  "subscribe to continue",
  "suscríbete para continuar",
];

const MAX_TEXT = 15_000;

export interface FetchResult {
  success: boolean;
  content: string;
  error?: string;
}

/** Convierte HTML a texto: elimina scripts/estilos/nav y colapsa espacios. */
export function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|nav|footer|header|svg|iframe|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchUrlText(
  url: string,
  timeoutMs = 20_000,
): Promise<FetchResult> {
  if (/\.pdf($|\?)/i.test(url)) {
    return {
      success: false,
      content: "",
      error: "PDF no parseable sin extractor; usar fallback de búsqueda web",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: BROWSER_HEADERS,
      redirect: "follow",
      signal: controller.signal,
    });

    if (resp.status === 404 || resp.status === 410) {
      return { success: false, content: "", error: `HTTP ${resp.status}` };
    }
    if (resp.status >= 400) {
      return { success: false, content: "", error: `HTTP ${resp.status}` };
    }

    const ctype = resp.headers.get("content-type") ?? "";
    if (ctype.includes("application/pdf")) {
      return {
        success: false,
        content: "",
        error: "Contenido PDF; usar fallback de búsqueda web",
      };
    }

    const raw = await resp.text();
    const text = htmlToText(raw);
    const lower = text.toLowerCase();

    if (text.length < 200 && DEAD_PATTERNS.some((p) => lower.includes(p))) {
      return { success: false, content: "", error: "Soft-404 detectado" };
    }
    if (BLOCKED_PATTERNS.some((p) => lower.includes(p)) && text.length < 800) {
      return { success: false, content: "", error: "Bloqueado (anti-bot/paywall)" };
    }
    if (!text) {
      return { success: false, content: "", error: "Sin texto extraíble" };
    }

    return { success: true, content: text.slice(0, MAX_TEXT) };
  } catch (err) {
    const msg = (err as Error).name === "AbortError" ? "timeout" : (err as Error).message;
    return { success: false, content: "", error: `fetch falló: ${msg}` };
  } finally {
    clearTimeout(timer);
  }
}
