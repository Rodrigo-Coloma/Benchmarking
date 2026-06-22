import PgBoss from "pg-boss";
import { loadEnv } from "../env.js";
import { logger } from "../logger.js";

let _boss: PgBoss | undefined;

export async function startJobs(opts: {
  registerWorkers: boolean;
}): Promise<PgBoss> {
  if (_boss) return _boss;
  const env = loadEnv();
  const boss = new PgBoss({
    connectionString: env.DATABASE_URL,
    archiveCompletedAfterSeconds: 7 * 24 * 60 * 60,
    deleteAfterDays: 30,
  });

  boss.on("error", (err) =>
    logger.error({ err }, "pg-boss error"),
  );

  await boss.start();
  logger.info("pg-boss iniciado");

  // pg-boss v10 exige crear las colas antes de send()/work(). Las creamos
  // siempre (también en rol `api`, que encola pero no procesa).
  const agent = await import("../services/agent.service.js");
  await boss.createQueue("noop");
  await boss.createQueue(agent.GATHER_QUEUE);
  await boss.createQueue(agent.VALIDATE_QUEUE);

  if (opts.registerWorkers) {
    await boss.work("noop", async (jobs) => {
      logger.info({ count: jobs.length }, "noop jobs procesados");
    });

    await boss.work(
      agent.GATHER_QUEUE,
      { batchSize: 1, teamSize: env.JOB_CONCURRENCY_GATHER },
      async ([job]) => {
        const data = job.data as import("../services/agent.service.js").GatherJobData;
        logger.info({ jobId: job.id, ...data }, "GATHER job iniciado");
        return agent.runGather(
          data.projectId,
          data.kpiId,
          data.extraInstructions,
        );
      },
    );

    await boss.work(
      agent.VALIDATE_QUEUE,
      { batchSize: 1, teamSize: env.JOB_CONCURRENCY_VALIDATE },
      async ([job]) => {
        const data = job.data as import("../services/agent.service.js").ValidateJobData;
        logger.info({ jobId: job.id, ...data }, "VALIDATE job iniciado");
        return agent.runValidate(data.projectId, data.evidenciaId);
      },
    );

    logger.info("Workers agent.gather / agent.validate registrados");
  }

  _boss = boss;
  return boss;
}

export function getJobs(): PgBoss | undefined {
  return _boss;
}

export async function stopJobs(): Promise<void> {
  if (_boss) {
    await _boss.stop({ graceful: true });
    _boss = undefined;
  }
}
