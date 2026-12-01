import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { buildApp } from '../src/app.js';
import { createDatabaseClient } from '../src/db/client.js';
import { appointments } from '../src/db/schema/appointments.js';
import { masters } from '../src/db/schema/masters.js';
import { salons } from '../src/db/schema/salons.js';

type Database = Awaited<ReturnType<typeof createDatabaseClient>>;
type AppointmentStatus = 'booked' | 'done' | 'cancelled';
type AppointmentBody = {
  masterId: string;
  startsAt: string;
  endsAt: string;
  priceCents: number;
};

describe('POST /appointments', () => {
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let salonId: string;
  let masterId: string;
  let createdSalonIds: string[] = [];

  beforeAll(async () => {
    database = await createDatabaseClient();
    app = buildApp({ database });
    await app.ready();
  });

  beforeEach(async () => {
    createdSalonIds = [];
    const tenant = await createTenant();
    salonId = tenant.salonId;
    masterId = tenant.masterId;
  });

  afterEach(async () => {
    for (const id of createdSalonIds) {
      await database.db.delete(appointments).where(eq(appointments.salonId, id));
      await database.db.delete(masters).where(eq(masters.salonId, id));
      await database.db.delete(salons).where(eq(salons.id, id));
    }
  });

  afterAll(async () => {
    await app.close();
  });

  async function createTenant(): Promise<{ salonId: string; masterId: string }> {
    const tenantSalonId = randomUUID();
    const tenantMasterId = randomUUID();
    createdSalonIds.push(tenantSalonId);

    await database.db.insert(salons).values({
      id: tenantSalonId,
      name: `Integration salon ${tenantSalonId}`,
    });
    await database.db.insert(masters).values({
      id: tenantMasterId,
      salonId: tenantSalonId,
      name: 'Integration master',
    });

    return { salonId: tenantSalonId, masterId: tenantMasterId };
  }

  function makeBody(overrides: Partial<AppointmentBody> = {}): AppointmentBody {
    return {
      masterId,
      startsAt: '2026-01-15T10:00:00Z',
      endsAt: '2026-01-15T11:00:00Z',
      priceCents: 15000,
      ...overrides,
    };
  }

  function post(
    payload: string | Buffer | object,
    requestSalonId = salonId,
  ) {
    return app.inject({
      method: 'POST',
      url: '/appointments',
      headers: { 'x-salon-id': requestSalonId },
      payload,
    });
  }

  function patchStatus(
    appointmentId: string,
    status: string,
    requestSalonId = salonId,
  ) {
    return app.inject({
      method: 'PATCH',
      url: `/appointments/${appointmentId}/status`,
      headers: { 'x-salon-id': requestSalonId },
      payload: { status },
    });
  }

  async function seedAppointment(
    startsAt: string,
    endsAt: string,
    status: AppointmentStatus = 'booked',
  ): Promise<string> {
    const [appointment] = await database.db
      .insert(appointments)
      .values({
        salonId,
        masterId,
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
        priceCents: 15000,
        status,
      })
      .returning({ id: appointments.id });

    if (!appointment) {
      throw new Error('Failed to seed an integration appointment.');
    }

    return appointment.id;
  }

  async function seedStatusAppointment(
    status: AppointmentStatus,
    targetSalonId = salonId,
    targetMasterId = masterId,
  ): Promise<string> {
    const [appointment] = await database.db
      .insert(appointments)
      .values({
        salonId: targetSalonId,
        masterId: targetMasterId,
        startsAt: new Date('2026-01-15T10:00:00Z'),
        endsAt: new Date('2026-01-15T11:00:00Z'),
        priceCents: 15000,
        status,
      })
      .returning({ id: appointments.id });

    if (!appointment) {
      throw new Error('Failed to seed a status integration appointment.');
    }

    return appointment.id;
  }

  async function readAppointmentStatus(
    appointmentId: string,
    targetSalonId = salonId,
  ): Promise<AppointmentStatus | undefined> {
    const [appointment] = await database.db
      .select({ status: appointments.status })
      .from(appointments)
      .where(
        and(
          eq(appointments.id, appointmentId),
          eq(appointments.salonId, targetSalonId),
        ),
      )
      .limit(1);

    return appointment?.status;
  }

  it('creates an appointment and returns 201', async () => {
    const response = await post(makeBody());
    const body = response.json<{
      id: string;
      salonId: string;
      masterId: string;
      status: string;
      priceCents: number;
    }>();

    expect(response.statusCode).toBe(201);
    expect(body).toMatchObject({
      salonId,
      masterId,
      status: 'booked',
      priceCents: 15000,
    });
    expect(body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it.each(['unexpected', 'toString'])(
    'rejects unknown body property %s',
    async (property) => {
      const response = await post({ ...makeBody(), [property]: true });

      expect(response.statusCode).toBe(400);
    },
  );

  it.each([
    'not-a-date',
    '2026-02-30T10:00:00Z',
    '2026-01-15T10:00:00',
  ])('rejects invalid or timezone-free datetime %s', async (startsAt) => {
    const response = await post(makeBody({ startsAt }));

    expect(response.statusCode).toBe(400);
  });

  it.each([
    ['2026-01-15T10:00:00Z', '2026-01-15T10:00:00Z'],
    ['2026-01-15T11:00:00Z', '2026-01-15T10:00:00Z'],
  ])('rejects endsAt %s when it is not later than startsAt', async (startsAt, endsAt) => {
    const response = await post(makeBody({ startsAt, endsAt }));

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: 'INVALID_APPOINTMENT_INTERVAL',
    });
  });

  it('rejects a negative price', async () => {
    const response = await post(makeBody({ priceCents: -1 }));

    expect(response.statusCode).toBe(400);
  });

  it('rejects a malformed master UUID', async () => {
    const response = await post(makeBody({ masterId: 'not-a-uuid' }));

    expect(response.statusCode).toBe(400);
  });

  it('returns 404 when the master does not exist', async () => {
    const response = await post(makeBody({ masterId: randomUUID() }));

    expect(response.statusCode).toBe(404);
  });

  it('does not allow a master from another salon', async () => {
    const otherTenant = await createTenant();
    const response = await post(makeBody({ masterId: otherTenant.masterId }));

    expect(response.statusCode).toBe(404);
  });

  it('returns the conflicting appointment id for a booked appointment', async () => {
    const conflictingAppointmentId = await seedAppointment(
      '2026-01-15T10:00:00Z',
      '2026-01-15T11:00:00Z',
      'booked',
    );
    const response = await post(
      makeBody({
        startsAt: '2026-01-15T10:30:00Z',
        endsAt: '2026-01-15T11:30:00Z',
      }),
    );

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      code: 'APPOINTMENT_TIME_CONFLICT',
      message: 'This master already has an appointment at the selected time.',
      conflictingAppointmentId,
    });
  });

  it('treats done appointments as occupied', async () => {
    await seedAppointment(
      '2026-01-15T10:00:00Z',
      '2026-01-15T11:00:00Z',
      'done',
    );
    const response = await post(makeBody());

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      code: 'APPOINTMENT_TIME_CONFLICT',
    });
  });

  it('does not treat cancelled appointments as occupied', async () => {
    await seedAppointment(
      '2026-01-15T10:00:00Z',
      '2026-01-15T11:00:00Z',
      'cancelled',
    );
    const response = await post(makeBody());

    expect(response.statusCode).toBe(201);
  });

  it('excludes cancelled appointments from the daily limit', async () => {
    await seedAppointment(
      '2026-01-15T08:00:00Z',
      '2026-01-15T16:00:00Z',
      'cancelled',
    );
    const response = await post(
      makeBody({
        startsAt: '2026-01-15T16:00:00Z',
        endsAt: '2026-01-15T17:00:00Z',
      }),
    );

    expect(response.statusCode).toBe(201);
  });

  it('allows appointments placed one after another', async () => {
    await seedAppointment(
      '2026-01-15T10:00:00Z',
      '2026-01-15T11:00:00Z',
    );
    const response = await post(
      makeBody({
        startsAt: '2026-01-15T11:00:00Z',
        endsAt: '2026-01-15T12:00:00Z',
      }),
    );

    expect(response.statusCode).toBe(201);
  });

  it('allows exactly 8 hours of appointments in a Kyiv calendar day', async () => {
    await seedAppointment(
      '2026-01-15T08:00:00Z',
      '2026-01-15T12:00:00Z',
    );
    const response = await post(
      makeBody({
        startsAt: '2026-01-15T12:00:00Z',
        endsAt: '2026-01-15T16:00:00Z',
      }),
    );

    expect(response.statusCode).toBe(201);
  });

  it('returns 409 when appointments exceed 8 hours in a day', async () => {
    await seedAppointment(
      '2026-01-15T08:00:00Z',
      '2026-01-15T13:00:00Z',
    );
    const response = await post(
      makeBody({
        startsAt: '2026-01-15T14:00:00Z',
        endsAt: '2026-01-15T18:00:00Z',
      }),
    );

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      code: 'DAILY_LIMIT_EXCEEDED',
      message: 'The master cannot have more than 8 hours of appointments per day.',
    });
  });

  it('splits a cross-midnight appointment across both Kyiv calendar days', async () => {
    await seedAppointment(
      '2026-01-16T01:00:00+02:00',
      '2026-01-16T08:30:00+02:00',
    );
    const response = await post(
      makeBody({
        startsAt: '2026-01-15T23:00:00+02:00',
        endsAt: '2026-01-16T01:00:00+02:00',
      }),
    );

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      code: 'DAILY_LIMIT_EXCEEDED',
    });
  });

  it('distributes a cross-midnight appointment duration between both calendar days', async () => {
    await seedAppointment(
      '2026-01-15T10:00:00+02:00',
      '2026-01-15T17:00:00+02:00',
    );
    await seedAppointment(
      '2026-01-16T01:00:00+02:00',
      '2026-01-16T08:00:00+02:00',
    );
    const response = await post(
      makeBody({
        startsAt: '2026-01-15T23:00:00+02:00',
        endsAt: '2026-01-16T01:00:00+02:00',
      }),
    );

    expect(response.statusCode).toBe(201);
  });

  it('uses the 23-hour Kyiv calendar day boundary on DST spring forward', async () => {
    await seedAppointment(
      '2026-03-29T04:00:00+03:00',
      '2026-03-29T11:00:00+03:00',
    );
    await seedAppointment(
      '2026-03-30T00:00:00+03:00',
      '2026-03-30T01:00:00+03:00',
    );
    const response = await post(
      makeBody({
        startsAt: '2026-03-29T11:00:00+03:00',
        endsAt: '2026-03-29T12:00:00+03:00',
      }),
    );

    expect(response.statusCode).toBe(201);
  });

  it('counts the final hour of the 25-hour Kyiv calendar day on DST fall back', async () => {
    await seedAppointment(
      '2026-10-25T10:00:00+02:00',
      '2026-10-25T17:00:00+02:00',
    );
    await seedAppointment(
      '2026-10-25T23:00:00+02:00',
      '2026-10-26T00:00:00+02:00',
    );
    const response = await post(
      makeBody({
        startsAt: '2026-10-25T17:00:00+02:00',
        endsAt: '2026-10-25T18:00:00+02:00',
      }),
    );

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      code: 'DAILY_LIMIT_EXCEEDED',
    });
  });

  it.each([
    [
      'spring forward',
      '2026-03-29T00:00:00+02:00',
      '2026-03-29T09:00:00+03:00',
    ],
    [
      'fall back',
      '2026-10-25T00:00:00+03:00',
      '2026-10-25T07:00:00+02:00',
    ],
  ])('uses Kyiv local-day boundaries during DST %s', async (_label, startsAt, endsAt) => {
    const response = await post(makeBody({ startsAt, endsAt }));

    expect(response.statusCode).toBe(201);
  });

  it('allows only one simultaneous appointment for conflicting times', async () => {
    const [first, second] = await Promise.all([
      post(makeBody()),
      post(makeBody()),
    ]);

    expect([first.statusCode, second.statusCode].sort()).toEqual([201, 409]);
  });

  it('serializes simultaneous non-overlapping appointments against the daily limit', async () => {
    const [first, second] = await Promise.all([
      post(
        makeBody({
          startsAt: '2026-01-15T08:00:00Z',
          endsAt: '2026-01-15T13:00:00Z',
        }),
      ),
      post(
        makeBody({
          startsAt: '2026-01-15T13:00:00Z',
          endsAt: '2026-01-15T18:00:00Z',
        }),
      ),
    ]);

    expect([first.statusCode, second.statusCode].sort()).toEqual([201, 409]);
    expect(
      [first, second]
        .map((response) => response.json<{ code?: string }>().code)
        .filter((code) => code === 'DAILY_LIMIT_EXCEEDED'),
    ).toHaveLength(1);
  });

  it('updates booked appointments to done and persists the status', async () => {
    const appointmentId = await seedStatusAppointment('booked');
    const response = await patchStatus(appointmentId, 'done');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: appointmentId, status: 'done' });
    expect(await readAppointmentStatus(appointmentId)).toBe('done');
  });

  it('updates booked appointments to cancelled and persists the status', async () => {
    const appointmentId = await seedStatusAppointment('booked');
    const response = await patchStatus(appointmentId, 'cancelled');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: appointmentId,
      status: 'cancelled',
    });
    expect(await readAppointmentStatus(appointmentId)).toBe('cancelled');
  });

  it.each([
    ['done', 'cancelled'],
    ['cancelled', 'done'],
    ['done', 'done'],
  ] as const)(
    'rejects status transition %s to %s',
    async (initialStatus, requestedStatus) => {
      const appointmentId = await seedStatusAppointment(initialStatus);
      const response = await patchStatus(appointmentId, requestedStatus);

      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({
        code: 'APPOINTMENT_STATUS_CONFLICT',
      });
      expect(await readAppointmentStatus(appointmentId)).toBe(initialStatus);
    },
  );

  it('rejects a malformed appointment UUID and leaves the appointment unchanged', async () => {
    const appointmentId = await seedStatusAppointment('booked');
    const response = await patchStatus('not-a-uuid', 'done');

    expect(response.statusCode).toBe(400);
    expect(await readAppointmentStatus(appointmentId)).toBe('booked');
  });

  it('rejects a status other than done or cancelled', async () => {
    const appointmentId = await seedStatusAppointment('booked');
    const response = await patchStatus(appointmentId, 'booked');

    expect(response.statusCode).toBe(400);
    expect(await readAppointmentStatus(appointmentId)).toBe('booked');
  });

  it('rejects unknown status body properties', async () => {
    const appointmentId = await seedStatusAppointment('booked');
    const response = await app.inject({
      method: 'PATCH',
      url: `/appointments/${appointmentId}/status`,
      headers: { 'x-salon-id': salonId },
      payload: { status: 'done', unexpected: true },
    });

    expect(response.statusCode).toBe(400);
    expect(await readAppointmentStatus(appointmentId)).toBe('booked');
  });

  it('returns 404 for a nonexistent appointment', async () => {
    const appointmentId = randomUUID();
    const response = await patchStatus(appointmentId, 'done');

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ code: 'APPOINTMENT_NOT_FOUND' });
    expect(await readAppointmentStatus(appointmentId)).toBeUndefined();
  });

  it('returns 404 and does not change an appointment from another salon', async () => {
    const otherTenant = await createTenant();
    const appointmentId = await seedStatusAppointment(
      'booked',
      otherTenant.salonId,
      otherTenant.masterId,
    );
    const response = await patchStatus(appointmentId, 'done');

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ code: 'APPOINTMENT_NOT_FOUND' });
    expect(
      await readAppointmentStatus(appointmentId, otherTenant.salonId),
    ).toBe('booked');
  });

  it('rejects a missing X-Salon-Id and leaves the appointment unchanged', async () => {
    const appointmentId = await seedStatusAppointment('booked');
    const response = await app.inject({
      method: 'PATCH',
      url: `/appointments/${appointmentId}/status`,
      payload: { status: 'done' },
    });

    expect(response.statusCode).toBe(400);
    expect(await readAppointmentStatus(appointmentId)).toBe('booked');
  });

  it('allows only one concurrent status transition and persists the winner', async () => {
    const appointmentId = await seedStatusAppointment('booked');
    const [doneResponse, cancelledResponse] = await Promise.all([
      patchStatus(appointmentId, 'done'),
      patchStatus(appointmentId, 'cancelled'),
    ]);

    expect([doneResponse.statusCode, cancelledResponse.statusCode].sort()).toEqual([
      200,
      409,
    ]);

    const persistedStatus = await readAppointmentStatus(appointmentId);
    const successfulResponse =
      doneResponse.statusCode === 200 ? doneResponse : cancelledResponse;

    expect(persistedStatus).toBe(
      successfulResponse.json<{ status: string }>().status,
    );
    expect(['done', 'cancelled']).toContain(persistedStatus);
  });
});
