import { Router } from "express";
import { param } from "../utils/reqParams.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import { getJobs } from "../jobs/index.js";
import { GATHER_QUEUE, VALIDATE_QUEUE } from "../services/agent.service.js";

export const jobsRouter = Router();

jobsRouter.use(requireAuth);

/**
 * Devuelve el estado y, si está completo, el resultado de un job de pg-boss.
 * pg-boss v10 exige el nombre de la cola en `getJobById`; como la ruta es
 * genérica, probamos las colas conocidas (o la pasada en `?queue=`).
 */
jobsRouter.get("/:jobId", async (req, res, next) => {
  try {
    const jobs = getJobs();
    const jobId = param(req, "jobId");
    if (!jobs) {
      return res.json({ id: jobId, name: "unknown", state: "created" });
    }
    const queueHint =
      typeof req.query.queue === "string" ? req.query.queue : undefined;
    const queues = queueHint
      ? [queueHint]
      : [GATHER_QUEUE, VALIDATE_QUEUE];
    let job = null;
    for (const q of queues) {
      job = await jobs.getJobById(q, jobId);
      if (job) break;
    }
    if (!job) {
      return res.status(404).json({
        error: "Job no encontrado",
        code: "EVIDENCE_NOT_FOUND",
      });
    }
    res.json({
      id: job.id,
      name: job.name,
      state: job.state,
      data: job.data,
      result: (job as { output?: unknown }).output ?? null,
      started_on: (job as { startedOn?: Date }).startedOn ?? null,
      completed_on: (job as { completedOn?: Date }).completedOn ?? null,
    });
  } catch (err) {
    next(err);
  }
});
