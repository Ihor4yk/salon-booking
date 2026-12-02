import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildApp } from '../src/app.js';
import { createDatabaseClient } from '../src/db/client.js';
import { masters } from '../src/db/schema/masters.js';
import { salons } from '../src/db/schema/salons.js';

type Database = Awaited<ReturnType<typeof createDatabaseClient>>;

describe('GET /masters', () => {
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let salonId: string;
  let createdSalonIds: string[] = [];

  beforeAll(async () => {
    database = await createDatabaseClient();
    app = buildApp({ database });
    await app.ready();
  });

  beforeEach(async () => {
    createdSalonIds = [];
    salonId = await createSalon();
  });

  afterEach(async () => {
    for (const id of createdSalonIds) {
      await database.db.delete(masters).where(eq(masters.salonId, id));
      await database.db.delete(salons).where(eq(salons.id, id));
    }
  });

  afterAll(async () => {
    await app.close();
  });

  async function createSalon(): Promise<string> {
    const id = randomUUID();
    createdSalonIds.push(id);
    await database.db.insert(salons).values({
      id,
      name: `Masters integration salon ${id}`,
    });
    return id;
  }

  async function createMaster(targetSalonId: string, name: string): Promise<string> {
    const id = randomUUID();
    await database.db.insert(masters).values({
      id,
      salonId: targetSalonId,
      name,
    });
    return id;
  }

  function getMasters(requestSalonId = salonId) {
    return app.inject({
      method: 'GET',
      url: '/masters',
      headers: { 'x-salon-id': requestSalonId },
    });
  }

  it('returns only the requested salon masters as id/name objects, sorted by name', async () => {
    const secondSalonId = await createSalon();
    const zedId = await createMaster(salonId, 'Zed Master');
    const amyId = await createMaster(salonId, 'Amy Master');
    await createMaster(secondSalonId, 'Other Salon Master');

    const response = await getMasters();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([
      { id: amyId, name: 'Amy Master' },
      { id: zedId, name: 'Zed Master' },
    ]);
  });

  it('returns an empty array when the salon has no masters', async () => {
    const response = await getMasters();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it('requires X-Salon-Id', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/masters',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'SALON_ID_REQUIRED' });
  });
});
