import type { Request } from "express";

/**
 * Lee un parámetro de ruta como string. En Express 5 los tipos de
 * `req.params[k]` son `string | string[]` (permite params repetidos/wildcards),
 * pero en nuestras rutas todos los params son escalares. Este helper centraliza
 * la normalización y evita castings dispersos por todos los handlers.
 */
export function param(req: Request, key: string): string {
  const v = req.params[key];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}
