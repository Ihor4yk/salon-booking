import { DateTime } from 'luxon';
import { and, asc, eq, gt, lt, ne } from 'drizzle-orm';
import type { DatabaseClient } from '../../db/client.js';
import { appointments } from '../../db/schema/appointments.js';
import { masters } from '../../db/schema/masters.js';

const KYIV_TIME_ZONE = 'Europe/Kyiv';
const DAILY_LIMIT_MILLISECONDS = 8 * 60 * 60 * 1000;

export type CreateAppointmentInput = {
  salonId: string;
  masterId: string;
  startsAt: Date;
  endsAt: Date;
  priceCents: number;
};

export type AppointmentStatusUpdate = 'done' | 'cancelled';

export class AppointmentMasterNotFoundError extends Error {
  constructor() {
    super('Master was not found for the requested salon.');
    this.name = 'AppointmentMasterNotFoundError';
  }
}

export class AppointmentTimeConflictError extends Error {
  constructor(readonly conflictingAppointmentId: string) {
    super('The master already has an appointment at the selected time.');
    this.name = 'AppointmentTimeConflictError';
  }
}

export class AppointmentDailyLimitExceededError extends Error {
  constructor() {
    super('The master cannot have more than 8 hours of appointments per day.');
    this.name = 'AppointmentDailyLimitExceededError';
  }
}

export class AppointmentNotFoundError extends Error {
  constructor() {
    super('Appointment was not found for the requested salon.');
    this.name = 'AppointmentNotFoundError';
  }
}

export class AppointmentStatusConflictError extends Error {
  constructor() {
    super('Only booked appointments can change status.');
    this.name = 'AppointmentStatusConflictError';
  }
}

type CalendarDay = {
  startsAt: Date;
  endsAt: Date;
};

function getKyivCalendarDays(startsAt: Date, endsAt: Date): CalendarDay[] {
  let currentDay = DateTime.fromJSDate(startsAt, { zone: 'utc' })
    .setZone(KYIV_TIME_ZONE)
    .startOf('day');
  const lastDay = DateTime.fromJSDate(new Date(endsAt.getTime() - 1), {
    zone: 'utc',
  })
    .setZone(KYIV_TIME_ZONE)
    .startOf('day');
  const days: CalendarDay[] = [];

  while (currentDay.toMillis() <= lastDay.toMillis()) {
    const nextDay = currentDay.plus({ days: 1 }).startOf('day');
    days.push({
      startsAt: currentDay.toJSDate(),
      endsAt: nextDay.toJSDate(),
    });
    currentDay = nextDay;
  }

  return days;
}

function getOverlapDuration(
  appointmentStartsAt: Date,
  appointmentEndsAt: Date,
  day: CalendarDay,
): number {
  const overlapStartsAt = Math.max(
    appointmentStartsAt.getTime(),
    day.startsAt.getTime(),
  );
  const overlapEndsAt = Math.min(
    appointmentEndsAt.getTime(),
    day.endsAt.getTime(),
  );

  return Math.max(0, overlapEndsAt - overlapStartsAt);
}

export async function createAppointment(
  db: DatabaseClient['db'],
  input: CreateAppointmentInput,
) {
  return db.transaction(
    async (tx) => {
      const lockedMaster = await tx
        .select({ id: masters.id })
        .from(masters)
        .where(
          and(
            eq(masters.id, input.masterId),
            eq(masters.salonId, input.salonId),
          ),
        )
        .for('update');

      if (lockedMaster.length === 0) {
        throw new AppointmentMasterNotFoundError();
      }

      const [conflictingAppointment] = await tx
        .select({ id: appointments.id })
        .from(appointments)
        .where(
          and(
            eq(appointments.salonId, input.salonId),
            eq(appointments.masterId, input.masterId),
            ne(appointments.status, 'cancelled'),
            lt(appointments.startsAt, input.endsAt),
            gt(appointments.endsAt, input.startsAt),
          ),
        )
        .orderBy(asc(appointments.startsAt), asc(appointments.id))
        .limit(1);

      if (conflictingAppointment) {
        throw new AppointmentTimeConflictError(conflictingAppointment.id);
      }

      const calendarDays = getKyivCalendarDays(input.startsAt, input.endsAt);
      const firstDay = calendarDays[0];
      const lastDay = calendarDays[calendarDays.length - 1];

      if (!firstDay || !lastDay) {
        throw new Error('Unable to determine the appointment calendar days.');
      }

      const appointmentsInCalendarRange = await tx
        .select({
          startsAt: appointments.startsAt,
          endsAt: appointments.endsAt,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.salonId, input.salonId),
            eq(appointments.masterId, input.masterId),
            ne(appointments.status, 'cancelled'),
            lt(appointments.startsAt, lastDay.endsAt),
            gt(appointments.endsAt, firstDay.startsAt),
          ),
        );

      for (const day of calendarDays) {
        const requestedDuration = getOverlapDuration(
          input.startsAt,
          input.endsAt,
          day,
        );
        const existingDuration = appointmentsInCalendarRange.reduce(
          (total, appointment) =>
            total +
            getOverlapDuration(appointment.startsAt, appointment.endsAt, day),
          0,
        );

        if (
          requestedDuration + existingDuration >
          DAILY_LIMIT_MILLISECONDS
        ) {
          throw new AppointmentDailyLimitExceededError();
        }
      }

      const [appointment] = await tx
        .insert(appointments)
        .values({
          salonId: input.salonId,
          masterId: input.masterId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          priceCents: input.priceCents,
        })
        .returning();

      if (!appointment) {
        throw new Error('Appointment insert did not return a created row.');
      }

      return appointment;
    },
    { isolationLevel: 'read committed' },
  );
}

export async function updateAppointmentStatus(
  db: DatabaseClient['db'],
  input: {
    appointmentId: string;
    salonId: string;
    status: AppointmentStatusUpdate;
  },
) {
  return db.transaction(
    async (tx) => {
      const [appointment] = await tx
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.id, input.appointmentId),
            eq(appointments.salonId, input.salonId),
          ),
        )
        .for('update');

      if (!appointment) {
        throw new AppointmentNotFoundError();
      }

      if (appointment.status !== 'booked') {
        throw new AppointmentStatusConflictError();
      }

      const [updatedAppointment] = await tx
        .update(appointments)
        .set({ status: input.status })
        .where(
          and(
            eq(appointments.id, input.appointmentId),
            eq(appointments.salonId, input.salonId),
          ),
        )
        .returning();

      if (!updatedAppointment) {
        throw new AppointmentNotFoundError();
      }

      return updatedAppointment;
    },
    { isolationLevel: 'read committed' },
  );
}

export async function getAppointmentsForDay(
  db: DatabaseClient['db'],
  input: {
    salonId: string;
    masterId: string;
    dayStart: Date;
    dayEnd: Date;
  },
) {
  const [master] = await db
    .select({ id: masters.id })
    .from(masters)
    .where(
      and(
        eq(masters.id, input.masterId),
        eq(masters.salonId, input.salonId),
      ),
    )
    .limit(1);

  if (!master) {
    throw new AppointmentMasterNotFoundError();
  }

  return db
    .select()
    .from(appointments)
    .where(
      and(
        eq(appointments.salonId, input.salonId),
        eq(appointments.masterId, input.masterId),
        lt(appointments.startsAt, input.dayEnd),
        gt(appointments.endsAt, input.dayStart),
      ),
    )
    .orderBy(asc(appointments.startsAt));
}
