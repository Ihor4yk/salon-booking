import { DateTime } from 'luxon';
import { and, eq, inArray } from 'drizzle-orm';
import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';
import { createDatabaseClient } from '../src/db/client.js';
import type { DatabaseClient } from '../src/db/client.js';
import { appointments } from '../src/db/schema/appointments.js';
import { masters } from '../src/db/schema/masters.js';
import { salons } from '../src/db/schema/salons.js';

const E2E_SALON_ID = '90000000-0000-4000-8000-000000000001';
const E2E_MASTER_ID = '90000000-0000-4000-8000-000000000002';
const E2E_SALON_NAME = 'E2E Test Salon';
const E2E_MASTER_NAME = 'E2E Test Master';
const KYIV_TIME_ZONE = 'Europe/Kyiv';

type E2eDatabase = {
  client: DatabaseClient;
  createdSalon: boolean;
  createdMaster: boolean;
};

let e2eDatabase: E2eDatabase | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type AppointmentPostResult = {
  payload: unknown;
  status: number;
  requestHeaders: Record<string, string>;
};

type AppointmentPostWaiter = {
  resolve: (result: AppointmentPostResult) => void;
  reject: (error: Error) => void;
};

async function interceptAppointmentPosts(page: Page) {
  const results: AppointmentPostResult[] = [];
  const waiters: AppointmentPostWaiter[] = [];
  let routeError: Error | undefined;

  const routeHandler = async (route: Route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }

    try {
      const requestHeaders = await route.request().allHeaders();
      const response = await route.fetch();
      const payload: unknown = await response.json();
      const result = {
        payload,
        status: response.status(),
        requestHeaders,
      };

      await route.fulfill({ response });

      const waiter = waiters.shift();
      if (waiter) {
        waiter.resolve(result);
      } else {
        results.push(result);
      }
    } catch (error) {
      const normalizedError =
        error instanceof Error
          ? error
          : new Error('Failed to intercept the appointment POST response.');
      routeError = normalizedError;

      for (const waiter of waiters.splice(0)) {
        waiter.reject(normalizedError);
      }

      throw error;
    }
  };

  await page.route('**/api/appointments', routeHandler);

  return {
    next(): Promise<AppointmentPostResult> {
      if (routeError) {
        return Promise.reject(routeError);
      }

      const result = results.shift();
      if (result) {
        return Promise.resolve(result);
      }

      return new Promise<AppointmentPostResult>((resolve, reject) => {
        waiters.push({ resolve, reject });
      });
    },
  };
}

function getTodayInKyiv(): string {
  const date = DateTime.now().setZone(KYIV_TIME_ZONE).toISODate();

  if (!date) {
    throw new Error('Unable to determine today in Europe/Kyiv.');
  }

  return date;
}

function assertE2eDatabaseMutationAllowed(): void {
  if (process.env['E2E_ALLOW_DATABASE_MUTATION'] !== 'true') {
    throw new Error(
      'E2E database access is disabled. Set E2E_ALLOW_DATABASE_MUTATION=true to allow the isolated local test database.',
    );
  }

  const databaseUrl = process.env['DATABASE_URL'];

  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL must target the local salon_booking test database on port 5433.',
    );
  }

  let connectionUrl: URL;

  try {
    connectionUrl = new URL(databaseUrl);
  } catch {
    throw new Error(
      'DATABASE_URL must target the local salon_booking test database on port 5433.',
    );
  }

  let databaseName: string;

  try {
    databaseName = decodeURIComponent(connectionUrl.pathname.slice(1));
  } catch {
    throw new Error(
      'DATABASE_URL must target the local salon_booking test database on port 5433.',
    );
  }

  if (
    (connectionUrl.protocol !== 'postgres:' &&
      connectionUrl.protocol !== 'postgresql:') ||
    (connectionUrl.hostname !== 'localhost' &&
      connectionUrl.hostname !== '127.0.0.1') ||
    connectionUrl.port !== '5433' ||
    databaseName !== 'salon_booking'
  ) {
    throw new Error(
      'DATABASE_URL must target the local salon_booking test database on port 5433.',
    );
  }
}

async function prepareE2eDatabase(): Promise<E2eDatabase> {
  assertE2eDatabaseMutationAllowed();
  const client = await createDatabaseClient();

  try {
    const [salonRows, masterRows, reservedAppointmentRows] = await Promise.all([
      client.db
        .select()
        .from(salons)
        .where(inArray(salons.id, [E2E_SALON_ID, E2E_MASTER_ID])),
      client.db
        .select()
        .from(masters)
        .where(inArray(masters.id, [E2E_SALON_ID, E2E_MASTER_ID])),
      client.db
        .select({ id: appointments.id })
        .from(appointments)
        .where(inArray(appointments.id, [E2E_SALON_ID, E2E_MASTER_ID])),
    ]);

    if (reservedAppointmentRows.length > 0) {
      throw new Error(
        'A reserved E2E UUID is already used by an appointment; no database changes were made.',
      );
    }

    const existingSalon = salonRows.find((row) => row.id === E2E_SALON_ID);
    const existingMaster = masterRows.find((row) => row.id === E2E_MASTER_ID);
    const reservedIdCollision =
      masterRows.some((row) => row.id === E2E_SALON_ID) ||
      salonRows.some((row) => row.id === E2E_MASTER_ID);

    if (reservedIdCollision) {
      throw new Error(
        'A reserved E2E UUID belongs to an unexpected database entity; no database changes were made.',
      );
    }

    if (existingSalon && existingSalon.name !== E2E_SALON_NAME) {
      throw new Error(
        'E2E_SALON_ID exists but does not identify the expected test salon; no database changes were made.',
      );
    }

    if (
      existingMaster &&
      (existingMaster.salonId !== E2E_SALON_ID ||
        existingMaster.name !== E2E_MASTER_NAME)
    ) {
      throw new Error(
        'E2E_MASTER_ID exists but does not identify the expected test master; no database changes were made.',
      );
    }

    if (existingMaster && !existingSalon) {
      throw new Error(
        'The expected E2E master exists without its test salon; no database changes were made.',
      );
    }

    const createdSalon = !existingSalon;
    const createdMaster = !existingMaster;

    await client.db.transaction(async (tx) => {
      if (createdSalon) {
        await tx.insert(salons).values({
          id: E2E_SALON_ID,
          name: E2E_SALON_NAME,
        });
      }

      if (createdMaster) {
        await tx.insert(masters).values({
          id: E2E_MASTER_ID,
          salonId: E2E_SALON_ID,
          name: E2E_MASTER_NAME,
        });
      }

      await tx
        .delete(appointments)
        .where(
          and(
            eq(appointments.salonId, E2E_SALON_ID),
            eq(appointments.masterId, E2E_MASTER_ID),
          ),
        );
    });

    return { client, createdSalon, createdMaster };
  } catch (error) {
    await client.pool.end();
    throw error;
  }
}

test.beforeAll(async () => {
  e2eDatabase = await prepareE2eDatabase();
});

test.afterAll(async () => {
  if (!e2eDatabase) {
    return;
  }

  const { client, createdSalon, createdMaster } = e2eDatabase;

  try {
    await client.db.transaction(async (tx) => {
      await tx
        .delete(appointments)
        .where(
          and(
            eq(appointments.salonId, E2E_SALON_ID),
            eq(appointments.masterId, E2E_MASTER_ID),
          ),
        );

      if (createdMaster) {
        await tx
          .delete(masters)
          .where(
            and(
              eq(masters.id, E2E_MASTER_ID),
              eq(masters.salonId, E2E_SALON_ID),
            ),
          );
      }

      if (createdSalon) {
        await tx.delete(salons).where(eq(salons.id, E2E_SALON_ID));
      }
    });
  } finally {
    await client.pool.end();
  }
});

test('creates an appointment and rejects a duplicate time slot', async ({
  page,
}) => {
  const today = getTodayInKyiv();
  const mastersResponsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === '/api/masters',
  );
  const appointmentsResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());

    return (
      response.request().method() === 'GET' &&
      url.pathname === '/api/appointments' &&
      url.searchParams.get('masterId') === E2E_MASTER_ID &&
      url.searchParams.get('date') === today
    );
  });

  await page.goto('/');

  const mastersResponse = await mastersResponsePromise;
  expect(mastersResponse.status()).toBe(200);
  expect(await mastersResponse.request().headerValue('x-salon-id')).toBe(
    E2E_SALON_ID,
  );

  const mastersPayload: unknown = await mastersResponse.json();
  expect(
    Array.isArray(mastersPayload) &&
      mastersPayload.some(
        (master) =>
          isRecord(master) &&
          master['id'] === E2E_MASTER_ID &&
          master['name'] === E2E_MASTER_NAME,
      ),
  ).toBe(true);

  await page.getByRole('button', { name: /^День запису:/ }).click();
  await page.locator('[aria-current="date"]').click();
  await page.getByRole('combobox', { name: 'Майстер' }).selectOption(E2E_MASTER_ID);

  const appointmentsResponse = await appointmentsResponsePromise;
  expect(appointmentsResponse.status()).toBe(200);
  expect(await appointmentsResponse.json()).toEqual([]);

  async function fillAppointmentForm() {
    await page.locator('#start-time').fill('10:00');
    await page.locator('#end-time').fill('11:00');
    await page.getByLabel('Ціна, грн').fill('500');
  }

  await fillAppointmentForm();
  const appointmentPosts = await interceptAppointmentPosts(page);
  const createdResponsePromise = appointmentPosts.next();
  await page.getByRole('button', { name: 'Створити запис' }).click();

  const createdResponse = await createdResponsePromise;
  const createdPayload: unknown = createdResponse.payload;

  if (!isRecord(createdPayload) || typeof createdPayload['id'] !== 'string') {
    throw new Error('The successful appointment response did not contain an ID.');
  }

  expect(createdResponse.status).toBe(201);
  expect(createdResponse.requestHeaders['x-salon-id']).toBe(E2E_SALON_ID);
  expect(createdPayload['salonId']).toBe(E2E_SALON_ID);
  expect(createdPayload['masterId']).toBe(E2E_MASTER_ID);
  expect(createdPayload['priceCents']).toBe(50_000);

  if (
    typeof createdPayload['startsAt'] !== 'string' ||
    typeof createdPayload['endsAt'] !== 'string'
  ) {
    throw new Error('The successful appointment response did not contain its times.');
  }

  expect(
    DateTime.fromISO(createdPayload['startsAt'])
      .setZone(KYIV_TIME_ZONE)
      .toFormat('HH:mm'),
  ).toBe('10:00');
  expect(
    DateTime.fromISO(createdPayload['endsAt'])
      .setZone(KYIV_TIME_ZONE)
      .toFormat('HH:mm'),
  ).toBe('11:00');

  await expect(page.locator('.form-panel [role="status"]')).toHaveText(
    'Запис успішно створено.',
  );
  await expect(page.locator('.appointment-card')).toHaveCount(1);
  await expect(page.locator('.appointment-time')).toContainText('10:00 — 11:00');

  await fillAppointmentForm();
  const conflictResponsePromise = appointmentPosts.next();
  await page.getByRole('button', { name: 'Створити запис' }).click();

  const conflictResponse = await conflictResponsePromise;
  const conflictPayload: unknown = conflictResponse.payload;
  expect(conflictResponse.status).toBe(409);

  expect(
    isRecord(conflictPayload) ? conflictPayload['code'] : undefined,
  ).toBe('APPOINTMENT_TIME_CONFLICT');
  expect(
    isRecord(conflictPayload)
      ? conflictPayload['conflictingAppointmentId']
      : undefined,
  ).toBe(createdPayload['id']);
  expect(conflictResponse.requestHeaders['x-salon-id']).toBe(E2E_SALON_ID);
  await expect(page.getByRole('alert')).toContainText(
    'Цей час уже зайнятий. Оберіть інший час.',
  );
  await expect(page.locator('.appointment-card')).toHaveCount(1);
});
