import Fastify, { type FastifyServerOptions } from 'fastify';
import type { DatabaseClient } from './db/client.js';
import { appointmentsRoutes } from './modules/appointments/appointments.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { mastersRoutes } from './modules/masters/masters.routes.js';
import { reportsRoutes } from './modules/reports/reports.routes.js';
import { registerSalonContext } from './plugins/salon-context.plugin.js';

export type BuildAppOptions = FastifyServerOptions & {
  database?: DatabaseClient;
};

export function buildApp(options: BuildAppOptions = {}) {
  const { database, ...fastifyOptions } = options;
  const app = Fastify(fastifyOptions);

  registerSalonContext(app);

  if (database) {
    app.decorate('db', database.db);
    app.addHook('onClose', async () => {
      await database.pool.end();
    });
  }

  app.register(healthRoutes);
  app.register(appointmentsRoutes);
  app.register(mastersRoutes);
  app.register(reportsRoutes);

  return app;
}
