import { createDatabaseClient } from './client.js';
import { masters } from './schema/masters.js';
import { salons } from './schema/salons.js';

const demoSalon = {
  id: '10000000-0000-4000-8000-000000000001',
  name: 'Demo Salon',
};

const demoMasters = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    name: 'Olena Kovalenko',
    salonId: demoSalon.id,
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    name: 'Andrii Shevchenko',
    salonId: demoSalon.id,
  },
  {
    id: '20000000-0000-4000-8000-000000000003',
    name: 'Maria Bondar',
    salonId: demoSalon.id,
  },
];

const database = await createDatabaseClient().catch((error: unknown) => {
  const errorName = error instanceof Error ? error.name : 'UnknownError';
  console.error(`Database seed failed (${errorName}).`);
  process.exitCode = 1;
  return undefined;
});

if (database) {
  try {
    await database.db.transaction(async (transaction) => {
      await transaction
        .insert(salons)
        .values(demoSalon)
        .onConflictDoNothing({ target: salons.id });

      await transaction
        .insert(masters)
        .values(demoMasters)
        .onConflictDoNothing({
          target: [masters.salonId, masters.id],
        });
    });

    console.log(`Seeded salon: ${demoSalon.id} (${demoSalon.name})`);
    for (const master of demoMasters) {
      console.log(`Seeded master: ${master.id} (${master.name})`);
    }
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    console.error(`Database seed failed (${errorName}).`);
    process.exitCode = 1;
  } finally {
    try {
      await database.pool.end();
    } catch (error) {
      const errorName = error instanceof Error ? error.name : 'UnknownError';
      console.error(`Failed to close database pool (${errorName}).`);
      process.exitCode = 1;
    }
  }
}
