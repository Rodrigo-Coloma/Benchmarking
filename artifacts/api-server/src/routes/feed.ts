import { Router, type Router as ExpressRouter } from "express";
import { param } from "../utils/reqParams.js";
import { asc } from "drizzle-orm";
import { eq } from "drizzle-orm";
import { getDb, evidencias } from "@workspace/db";
import { requireApiKey } from "../middlewares/requireApiKey.js";

/**
 * Feed de lectura protegido por API key (equivalente al feed Power BI de la
 * app original). Devuelve todas las evidencias del proyecto como array JSON
 * plano, apto para conectores BI. No usa sesión: se autentica con `?apikey=` o
 * `Authorization: Bearer`.
 */
export const feedRouter: ExpressRouter = Router({ mergeParams: true });

feedRouter.get(
  "/evidencias",
  requireApiKey(["read:evidencias"]),
  async (req, res, next) => {
    try {
      const rows = await getDb()
        .select()
        .from(evidencias)
        .where(eq(evidencias.project_id, param(req, "projectId")))
        .orderBy(asc(evidencias.id));
      res.json(rows);
    } catch (err) {
      next(err);
    }
  },
);
