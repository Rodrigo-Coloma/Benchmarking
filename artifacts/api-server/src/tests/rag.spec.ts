import { describe, it, expect } from "vitest";
import { chunkText } from "../lib/rag/chunk.js";
import { cosineSimilarity } from "../lib/rag/embed.js";
import { htmlToText } from "../lib/rag/fetchUrl.js";

describe("chunkText", () => {
  it("returns empty for blank input", () => {
    expect(chunkText("   ")).toEqual([]);
  });

  it("keeps short text as a single chunk", () => {
    expect(chunkText("Texto corto")).toEqual(["Texto corto"]);
  });

  it("splits long text into multiple bounded chunks", () => {
    const long = Array.from({ length: 60 }, (_, i) => `Frase número ${i}.`).join(" ");
    const chunks = chunkText(long);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(700);
  });
});

describe("cosineSimilarity", () => {
  it("is 1 for identical vectors", () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 6);
  });
  it("is 0 for orthogonal vectors", () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 6);
  });
  it("handles zero vectors safely", () => {
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });
});

describe("htmlToText", () => {
  it("strips tags, scripts and collapses whitespace", () => {
    const html =
      "<html><head><style>x{}</style></head><body><script>bad()</script>" +
      "<p>Hola   mundo</p><nav>menu</nav></body></html>";
    const text = htmlToText(html);
    expect(text).toBe("Hola mundo");
  });

  it("decodes basic entities", () => {
    expect(htmlToText("<p>A &amp; B &lt;C&gt;</p>")).toBe("A & B <C>");
  });
});
