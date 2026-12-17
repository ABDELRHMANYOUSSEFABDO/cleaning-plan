import { createContainer } from './container.js';
import { buildApp } from './http/app.js';
import { loadEnv } from './infrastructure/config/env.js';

const env = loadEnv();
const container = createContainer(env);
const app = await buildApp(container.appDeps);

// Overdue push job: once a minute, never overlapping itself.
let timer: NodeJS.Timeout | undefined;
if (env.OVERDUE_JOB && env.NODE_ENV !== 'test') {
  const notifier = container.notifier((msg, err) => app.log.warn({ err }, msg));
  let running = false;
  timer = setInterval(() => {
    if (running) return;
    running = true;
    notifier
      .tick()
      .then((sent) => sent > 0 && app.log.info({ sent }, 'overdue notifications sent'))
      .catch((err: unknown) => app.log.error({ err }, 'overdue job failed'))
      .finally(() => (running = false));
  }, 60_000);
  timer.unref();
}

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  clearInterval(timer);
  await app.close();
  await container.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (error) {
  app.log.fatal(error);
  await container.close();
  process.exit(1);
}
