import { Router, type Router as ExpressRouter } from "express";
import { param } from "../utils/reqParams.js";
import { z } from "zod";
import { requireAuth } from "../middlewares/requireAuth.js";
import { requireProjectMembership } from "../middlewares/requireProjectMembership.js";
import * as agent from "../services/agent.service.js";

export const agentRouter: ExpressRouter = Router({ mergeParams: true });

agentRouter.use(requireAuth);

const gatherSchema = z.object({
  kpi_id: z.string().uuid(),
  extra_instructions: z.string().max(2000).optional(),
});

/** Encola una recopilación IA (GATHER) para un KPI. Devuelve el jobId. */
agentRouter.post(
  "/gather",
  requireProjectMembership(["owner", "editor"]),
  async (req, res, next) => {
    try {
      const body = gatherSchema.parse(req.body);
      const jobId = await agent.enqueueGather({
        projectId: param(req, "projectId"),
        kpiId: body.kpi_id,
        extraInstructions: body.extra_instructions,
      });
      res.status(202).json({ jobId, queue: agent.GATHER_QUEUE });
    } catch (err) {
      next(err);
    }
  },
);

const validateSchema = z.object({
  id: z.number().int().positive(),
});

/** Encola la prevalidación IA (VALIDATE) de una evidencia. Devuelve el jobId. */
agentRouter.post(
  "/validate",
  requireProjectMembership(["owner", "editor"]),
  async (req, res, next) => {
    try {
      const body = validateSchema.parse(req.body);
      const jobId = await agent.enqueueValidate({
        projectId: param(req, "projectId"),
        evidenciaId: body.id,
      });
      res.status(202).json({ jobId, queue: agent.VALIDATE_QUEUE });
    } catch (err) {
      next(err);
    }
  },
);
