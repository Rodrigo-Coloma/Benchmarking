/**
 * Splitter recursivo de texto. Reproduce los parámetros del
 * RecursiveCharacterTextSplitter del servicio Python original
 * (chunk_size=500, chunk_overlap=80, separadores en cascada).
 */

const SEPARATORS = ["\n\n", "\n", ". ", "! ", "? ", " ", ""];
const CHUNK_SIZE = 500;
const CHUNK_OVERLAP = 80;

function splitBySeparators(text: string, separators: string[]): string[] {
  if (text.length <= CHUNK_SIZE) return text.trim() ? [text] : [];

  const [sep, ...rest] = separators;
  if (sep === undefined) {
    // Sin más separadores: corte duro por tamaño.
    const out: string[] = [];
    for (let i = 0; i < text.length; i += CHUNK_SIZE) {
      out.push(text.slice(i, i + CHUNK_SIZE));
    }
    return out;
  }

  const parts = sep === "" ? text.split("") : text.split(sep);
  const pieces: string[] = [];
  for (const part of parts) {
    if (part.length > CHUNK_SIZE) {
      pieces.push(...splitBySeparators(part, rest));
    } else {
      pieces.push(part + (sep && sep !== "" ? sep : ""));
    }
  }
  return pieces;
}

/** Une piezas pequeñas en chunks de ~CHUNK_SIZE con solape CHUNK_OVERLAP. */
export function chunkText(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];

  const pieces = splitBySeparators(clean, SEPARATORS);
  const chunks: string[] = [];
  let current = "";

  for (const piece of pieces) {
    if ((current + piece).length > CHUNK_SIZE && current) {
      chunks.push(current.trim());
      // solape: arrastramos el final del chunk anterior.
      current = current.slice(-CHUNK_OVERLAP) + piece;
    } else {
      current += piece;
    }
  }
  if (current.trim()) chunks.push(current.trim());

  return chunks.filter((c) => c.length > 0);
}
