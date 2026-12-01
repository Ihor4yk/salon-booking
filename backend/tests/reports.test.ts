import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildApp } from '../src/app.js';
import { createDatabaseClient } from '../src/db/client.js';
import { appointments } from '../src/db/schema/appointments.js';
import { masters } from '../src/db/schema/masters.js';
import { salons } from '../src/db/schema/salons.js';

type Database = Awaited<ReturnType<typeof createDatabaseClient>>;
type AppointmentStatus = 'booked' | 'done' | 'cancelled';
type RevenueReportRow = {
  masterId: string;
  masterName: string;
  revenueCents: number;
  completedAppointmentsCount: number;
};
type Tenant = {
  salonId: string;
  masterId: string;
};

describe('GET /reports/revenue', () => {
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

  async function createTenant(masterName = 'Olena Kovalenko'): Promise<Tenant> {
    const tenantSalonId = randomUUID();
    const tenantMasterId = randomUUID();
    createdSalonIds.push(tenantSalonId);

    await database.db.insert(salons).values({
      id: tenantSalonId,
      name: `Revenue report salon ${tenantSalonId}`,
    });
    await database.db.insert(masters).values({
      id: tenantMasterId,
      salonId: tenantSalonId,
      name: masterName,
    });

    return { salonId: tenantSalonId, masterId: tenantMasterId };
  }

  async function createMaster(masterName: string): Promise<string> {
    const id = randomUUID();
    await database.db.insert(masters).values({
      id,
      salonId,
      name: masterName,
    });
    return id;
  }

  async function seedAppointment(input: {
    startsAt: string;
    status?: AppointmentStatus;
    priceCents: number;
    targetSalonId?: string;
    targetMasterId?: string;
  }): Promise<string> {
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
    const [appointment] = await database.db
      .insert(appointments)
      .values({
        salonId: input.targetSalonId ?? salonId,
        masterId: input.targetMasterId ?? masterId,
        startsAt,
        endsAt,
        priceCents: input.priceCents,
        status: input.status ?? 'done',
      })
      .returning({ id: appointments.id });

    if (!appointment) {
      throw new Error('Failed to seed a revenue integration appointment.');
    }

    return appointment.id;
  }

  function getRevenueReport(
    month = '2026-12',
    requestSalonId = salonId,
  ) {
    const query = new URLSearchParams({ month });

    return app.inject({
      method: 'GET',
      url: `/reports/revenue?${query.toString()}`,
      headers: { 'x-salon-id': requestSalonId },
    });
  }

  function findMasterReport(
    rows: RevenueReportRow[],
    requestedMasterId = masterId,
  ): RevenueReportRow | undefined {
    return rows.find((row) => row.masterId === requestedMasterId);
  }

  it('calculates revenue for one master from done appointments', async () => {
    await seedAppointment({ startsAt: '2026-12-05T10:00:00Z', priceCents: 15000 });
    await seedAppointment({ startsAt: '2026-12-12T10:00:00Z', priceCents: 30000 });
    const response = await getRevenueReport();
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(rows).toEqual([
      {
        masterId,
        masterName: 'Olena Kovalenko',
        revenueCents: 45000,
        completedAppointmentsCount: 2,
      },
    ]);
  });

  it('returns the exact count of completed appointments', async () => {
    await seedAppointment({ startsAt: '2026-12-01T10:00:00Z', priceCents: 100 });
    await seedAppointment({ startsAt: '2026-12-02T10:00:00Z', priceCents: 200 });
    await seedAppointment({ startsAt: '2026-12-03T10:00:00Z', priceCents: 300 });
    const response = await getRevenueReport();
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(findMasterReport(rows)?.completedAppointmentsCount).toBe(3);
    expect(findMasterReport(rows)?.revenueCents).toBe(600);
  });

  it('includes multiple masters from the same salon', async () => {
    const secondMasterId = await createMaster('Andrii Shevchenko');
    await seedAppointment({ startsAt: '2026-12-05T10:00:00Z', priceCents: 12500 });
    await seedAppointment({
      startsAt: '2026-12-06T10:00:00Z',
      priceCents: 22500,
      targetMasterId: secondMasterId,
    });
    const response = await getRevenueReport();
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          masterId,
          masterName: 'Olena Kovalenko',
          revenueCents: 12500,
          completedAppointmentsCount: 1,
        }),
        expect.objectContaining({
          masterId: secondMasterId,
          masterName: 'Andrii Shevchenko',
          revenueCents: 22500,
          completedAppointmentsCount: 1,
        }),
      ]),
    );
  });

  it('excludes booked appointments from revenue and completed count', async () => {
    await seedAppointment({ startsAt: '2026-12-05T10:00:00Z', priceCents: 1000 });
    await seedAppointment({
      startsAt: '2026-12-06T10:00:00Z',
      status: 'booked',
      priceCents: 9000,
    });
    const response = await getRevenueReport();
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(findMasterReport(rows)).toMatchObject({
      revenueCents: 1000,
      completedAppointmentsCount: 1,
    });
  });

  it('excludes cancelled appointments from revenue and completed count', async () => {
    await seedAppointment({ startsAt: '2026-12-05T10:00:00Z', priceCents: 1000 });
    await seedAppointment({
      startsAt: '2026-12-06T10:00:00Z',
      status: 'cancelled',
      priceCents: 9000,
    });
    const response = await getRevenueReport();
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(findMasterReport(rows)).toMatchObject({
      revenueCents: 1000,
      completedAppointmentsCount: 1,
    });
  });

  it('includes masters without done appointments with zero revenue and count', async () => {
    const response = await getRevenueReport();
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(rows).toEqual([
      {
        masterId,
        masterName: 'Olena Kovalenko',
        revenueCents: 0,
        completedAppointmentsCount: 0,
      },
    ]);
  });

  it('isolates revenue by salon even when masters have the same name', async () => {
    const otherTenant = await createTenant('Olena Kovalenko');
    await seedAppointment({ startsAt: '2026-12-05T10:00:00Z', priceCents: 1500 });
    await seedAppointment({
      startsAt: '2026-12-06T10:00:00Z',
      priceCents: 85000,
      targetSalonId: otherTenant.salonId,
      targetMasterId: otherTenant.masterId,
    });
    const response = await getRevenueReport('2026-12', salonId);
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(rows).toEqual([
      {
        masterId,
        masterName: 'Olena Kovalenko',
        revenueCents: 1500,
        completedAppointmentsCount: 1,
      },
    ]);
    expect(rows.some((row) => row.masterId === otherTenant.masterId)).toBe(false);
  });

  it('excludes appointments before the selected Kyiv month begins', async () => {
    await seedAppointment({
      startsAt: '2026-11-30T21:59:59Z',
      priceCents: 5000,
    });
    const response = await getRevenueReport();
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(findMasterReport(rows)).toMatchObject({
      revenueCents: 0,
      completedAppointmentsCount: 0,
    });
  });

  it('excludes appointments at the beginning of the next Kyiv month', async () => {
    await seedAppointment({
      startsAt: '2027-01-01T00:00:00+02:00',
      priceCents: 5000,
    });
    const response = await getRevenueReport();
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(findMasterReport(rows)).toMatchObject({
      revenueCents: 0,
      completedAppointmentsCount: 0,
    });
  });

  it('uses Europe/Kyiv month boundaries rather than UTC boundaries', async () => {
    await seedAppointment({
      startsAt: '2026-11-30T21:30:00Z',
      priceCents: 10000,
    });
    await seedAppointment({
      startsAt: '2026-11-30T22:30:00Z',
      priceCents: 1200,
    });
    await seedAppointment({
      startsAt: '2026-12-31T22:30:00Z',
      priceCents: 20000,
    });
    const response = await getRevenueReport();
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(findMasterReport(rows)).toMatchObject({
      revenueCents: 1200,
      completedAppointmentsCount: 1,
    });
  });

  it('handles the month boundaries across the Europe/Kyiv DST transition', async () => {
    await seedAppointment({
      startsAt: '2026-02-28T21:30:00Z',
      priceCents: 10000,
    });
    await seedAppointment({
      startsAt: '2026-02-28T22:30:00Z',
      priceCents: 1500,
    });
    await seedAppointment({
      startsAt: '2026-03-29T04:30:00+03:00',
      priceCents: 2500,
    });
    await seedAppointment({
      startsAt: '2026-03-31T20:30:00Z',
      priceCents: 3000,
    });
    await seedAppointment({
      startsAt: '2026-03-31T21:30:00Z',
      priceCents: 50000,
    });
    const response = await getRevenueReport('2026-03');
    const rows = response.json<RevenueReportRow[]>();

    expect(response.statusCode).toBe(200);
    expect(findMasterReport(rows)).toMatchObject({
      revenueCents: 7000,
      completedAppointmentsCount: 3,
    });
  });

  it.each([
    '2026-2',
    '2026-13',
    '2026-00',
    'abc',
    '2026-02-extra',
  ])('rejects invalid month %s', async (month) => {
    const response = await getRevenueReport(month);

    expect(response.statusCode).toBe(400);
  });

  it('requires the month query parameter', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/reports/revenue',
      headers: { 'x-salon-id': salonId },
    });

    expect(response.statusCode).toBe(400);
  });

  it('rejects unknown query parameters', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/reports/revenue?month=2026-12&status=done',
      headers: { 'x-salon-id': salonId },
    });

    expect(response.statusCode).toBe(400);
  });

  it('requires X-Salon-Id', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/reports/revenue?month=2026-12',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'SALON_ID_REQUIRED' });
  });
});
