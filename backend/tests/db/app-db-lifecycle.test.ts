import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createDatabaseClient } from '../../src/db/client.js';

describe('Fastify database lifecycle', () => {
  it(
    'closes the PostgreSQL pool when the app closes',
    async () => {
      const database = await createDatabaseClient();
      const app = buildApp({ database });
      let appClosed = false;

      try {
        const result = await database.pool.query<{ current_database: string }>(
          'SELECT current_database()',
        );
        expect(result.rows[0]?.current_database).toBe('salon_booking_test');

        await app.close();
        appClosed = true;

        await expect(database.pool.query('SELECT 1')).rejects.toThrow();
      } finally {
        if (!appClosed) {
          await app.close();
        }
      }
    },
    15_000,
  );
});
