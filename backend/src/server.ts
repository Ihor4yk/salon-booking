import { buildApp } from './app.js';
import { createDatabaseClient } from './db/client.js';
import type { DatabaseClient } from './db/client.js';

let database: DatabaseClient | undefined;
let app: ReturnType<typeof buildApp> | undefined;

try {
  database = await createDatabaseClient();
  app = buildApp({ logger: true, database });
  const port = Number(process.env['PORT'] ?? 3001);

  await app.listen({ port, host: '0.0.0.0' });
} catch (error) {
  const errorName = error instanceof Error ? error.name : 'UnknownError';

  if (app) {
    app.log.error({ errorName }, 'Failed to start server');
  } else {
    console.error(`Failed to start server (${errorName}).`);
  }

  try {
    if (app) {
      await app.close();
    } else if (database) {
      await database.pool.end();
    }
  } catch (closeError) {
    const closeErrorName =
      closeError instanceof Error ? closeError.name : 'UnknownError';

    if (app) {
      app.log.error(
        { errorName: closeErrorName },
        'Failed to close application resources after startup failure',
      );
    } else {
      console.error(`Failed to close database pool (${closeErrorName}).`);
    }
  }

  process.exitCode = 1;
}
