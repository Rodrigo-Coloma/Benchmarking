/**
 * Cliente de embeddings (OpenAI text-embedding-3-large, 3072 dims) vía REST con
 * `fetch` — sin SDK, para no añadir dependencias. Si `OPENAI_API_KEY` no está
 * configurada, `embeddingsAvailable()` devuelve false y el agente VALIDATE
 * degrada a búsqueda web (sin RAG).
 */
import { loadEnv } from "../../env.js";

const MODEL = "text-embedding-3-large";
const DIMENSIONS = 3072;

export function embeddingsAvailable(): boolean {
  return Boolean(loadEnv().OPENAI_API_KEY);
}

function baseUrl(): string {
  // Permite apuntar a un proxy compatible vía OPENAI_BASE_URL (opcional).
  return process.env.OPENAI_BASE_URL?.replace(/\/$/, "") ?? "https://api.openai.com/v1";
}

export async function embed(texts: string[]): Promise<number[][]> {
  const env = loadEnv();
  if (!env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY no configurada — embeddings no disponibles");
  }
  if (texts.length === 0) return [];

  const resp = await fetch(`${baseUrl()}/embeddings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({ model: MODEL, input: texts, dimensions: DIMENSIONS }),
  });

  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    throw new Error(`Embeddings API ${resp.status}: ${detail.slice(0, 300)}`);
  }

  const json = (await resp.json()) as {
    data: { embedding: number[]; index: number }[];
  };
  return json.data
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding);
}

export async function embedOne(text: string): Promise<number[]> {
  const [v] = await embed([text]);
  return v;
}

/** Similitud coseno entre dos vectores de igual longitud. */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
