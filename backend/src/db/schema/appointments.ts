import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { masters } from './masters.js';

export const appointmentStatusEnum = pgEnum('appointment_status', [
  'booked',
  'done',
  'cancelled',
]);

export const appointments = pgTable(
  'appointments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    salonId: uuid('salon_id').notNull(),
    masterId: uuid('master_id').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    priceCents: integer('price_cents').notNull(),
    status: appointmentStatusEnum('status').notNull().default('booked'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'appointments_salon_master_fk',
      columns: [table.salonId, table.masterId],
      foreignColumns: [masters.salonId, masters.id],
    }),
    check('appointments_ends_after_starts_check', sql`${table.endsAt} > ${table.startsAt}`),
    check('appointments_price_cents_nonnegative_check', sql`${table.priceCents} >= 0`),
    index('appointments_salon_master_starts_at_idx').on(
      table.salonId,
      table.masterId,
      table.startsAt,
    ),
    index('appointments_salon_status_idx').on(table.salonId, table.status),
  ],
);
