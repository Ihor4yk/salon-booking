import { pgTable, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { salons } from './salons.js';

export const masters = pgTable(
  'masters',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    salonId: uuid('salon_id')
      .notNull()
      .references(() => salons.id),
    name: varchar('name', { length: 120 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('masters_salon_id_id_unique').on(table.salonId, table.id),
  ],
);
