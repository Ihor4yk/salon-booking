import { describe, expect, it } from 'vitest';
import { createDatabaseClient } from '../../src/db/client.js';
import { salons } from '../../src/db/schema/index.js';

describe('database client', () => {
  it(
    'connects to PostgreSQL and queries salons through Drizzle',
    async () => {
      const { db, pool } = await createDatabaseClient();

      try {
        const result = await pool.query<{ current_database: string }>(
          'SELECT current_database()',
        );
        expect(result.rows[0]?.current_database).toBe('salon_booking_test');

        const salonRows = await db
          .select({ id: salons.id })
          .from(salons)
          .limit(1);
        expect(Array.isArray(salonRows)).toBe(true);
      } finally {
        await pool.end();
      }
    },
    15_000,
  );
});
