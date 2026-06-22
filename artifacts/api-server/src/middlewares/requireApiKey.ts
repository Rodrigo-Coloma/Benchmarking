import type { RequestHandler } from "express";
import { param } from "../utils/reqParams.js";
import { getDb } from "@workspace/db";
import * as apiKeysRepo from "../repositories/apiKeys.repo.js";
import { sha256 } from "../lib/hashing.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      apiKeyProjectId?: string;
      apiKeyScopes?: string[];
    }
  }
}

/**
 * Autenticación por API key para los feeds de lectura (equivalente al feed
 * Power BI de la app original). El token llega por `?apikey=` o por la cabecera
 * `Authorization: Bearer <token>`. La key debe pertenecer al proyecto de la
 * ruta, no estar revocada, y poseer al menos uno de los `requiredScopes`
 * (o el comodín `*`).
 */
export function requireApiKey(requiredScopes: string[] = []): RequestHandler {
  return async (req, res, next) => {
    try {
      const fromQuery =
        typeof req.query.apikey === "string" ? req.query.apikey : "";
      const fromHeader = (req.headers.authorization ?? "").replace(
        /^Bearer\s+/i,
        "",
      );
      const token = fromQuery || fromHeader;
      if (!token) {
        return res
          .status(401)
          .json({ error: "API key inválida o ausente", code: "API_KEY_INVALID" });
      }

      const db = getDb();
      const key = await apiKeysRepo.findByHash(db, sha256(token));
      if (!key || key.project_id !== param(req, "projectId")) {
        return res
          .status(401)
          .json({ error: "API key inválida o ausente", code: "API_KEY_INVALID" });
      }

      const scopes = key.scopes ?? [];
      const ok =
        requiredScopes.length === 0 ||
        scopes.includes("*") ||
        requiredScopes.some((s) => scopes.includes(s));
      if (!ok) {
        return res.status(403).json({
          error: `API key sin permiso (requiere ${requiredScopes.join("|")})`,
          code: "API_KEY_INVALID",
        });
      }

      // best-effort: marcar uso sin bloquear la respuesta.
      void apiKeysRepo.touchLastUsed(db, key.id).catch(() => undefined);

      req.apiKeyProjectId = key.project_id;
      req.apiKeyScopes = scopes;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
