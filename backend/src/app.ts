import Fastify, { type FastifyServerOptions } from 'fastify';
import type { DatabaseClient } from './db/client.js';
import { healthRoutes } from './modules/health/health.routes.js';

export type BuildAppOptions = FastifyServerOptions & {
  database?: DatabaseClient;
};

export function buildApp(options: BuildAppOptions = {}) {
  const { database, ...fastifyOptions } = options;
  const app = Fastify(fastifyOptions);

  if (database) {
    app.decorate('db', database.db);
    app.addHook('onClose', async () => {
      await database.pool.end();
    });
  }

  app.register(healthRoutes);

  return app;
}
