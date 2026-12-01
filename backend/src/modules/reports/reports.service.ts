import { and, asc, eq, gte, lt, sql } from 'drizzle-orm';
import type { DatabaseClient } from '../../db/client.js';
import { appointments } from '../../db/schema/appointments.js';
import { masters } from '../../db/schema/masters.js';

function parseSafeInteger(value: string, field: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`PostgreSQL returned an invalid ${field} aggregate.`);
  }

  const exactValue = BigInt(value);

  if (exactValue > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(`${field} exceeds the safe integer range.`);
  }

  return Number(exactValue);
}

export async function getMonthlyRevenueReport(
  db: DatabaseClient['db'],
  input: {
    salonId: string;
    monthStart: Date;
    nextMonthStart: Date;
  },
) {
  const rows = await db
    .select({
      masterId: masters.id,
      masterName: masters.name,
      revenueCents: sql<string>`COALESCE(SUM(${appointments.priceCents}), 0)::text`,
      completedAppointmentsCount: sql<string>`COALESCE(COUNT(${appointments.id}), 0)::text`,
    })
    .from(masters)
    .leftJoin(
      appointments,
      and(
        eq(appointments.salonId, input.salonId),
        eq(appointments.masterId, masters.id),
        eq(appointments.status, 'done'),
        gte(appointments.startsAt, input.monthStart),
        lt(appointments.startsAt, input.nextMonthStart),
      ),
    )
    .where(eq(masters.salonId, input.salonId))
    .groupBy(masters.id, masters.name)
    .orderBy(asc(masters.name), asc(masters.id));

  return rows.map((row) => ({
    masterId: row.masterId,
    masterName: row.masterName,
    revenueCents: parseSafeInteger(row.revenueCents, 'revenueCents'),
    completedAppointmentsCount: parseSafeInteger(
      row.completedAppointmentsCount,
      'completedAppointmentsCount',
    ),
  }));
}
