import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '../../.env'),
});

function rejectDatabaseUrl(reason: string): never {
  throw new Error(`Vitest database safety check failed: ${reason}`);
}

const databaseUrl = process.env['DATABASE_URL'];

if (!databaseUrl) {
  rejectDatabaseUrl(
    'DATABASE_URL is required and must target the local salon_booking_test database on port 5433.',
  );
}

let connectionUrl: URL;

try {
  connectionUrl = new URL(databaseUrl);
} catch {
  rejectDatabaseUrl(
    'DATABASE_URL must be a valid PostgreSQL URL targeting salon_booking_test on port 5433.',
  );
}

if (
  connectionUrl.protocol !== 'postgres:' &&
  connectionUrl.protocol !== 'postgresql:'
) {
  rejectDatabaseUrl('DATABASE_URL must use the postgres or postgresql protocol.');
}

if (
  connectionUrl.hostname !== 'localhost' &&
  connectionUrl.hostname !== '127.0.0.1'
) {
  rejectDatabaseUrl(
    'DATABASE_URL hostname must be localhost or 127.0.0.1.',
  );
}

if (connectionUrl.port !== '5433') {
  rejectDatabaseUrl('DATABASE_URL port must be 5433.');
}

let databaseName: string;

try {
  databaseName = decodeURIComponent(connectionUrl.pathname.slice(1));
} catch {
  rejectDatabaseUrl('DATABASE_URL must contain the database name salon_booking_test.');
}

if (databaseName !== 'salon_booking_test') {
  rejectDatabaseUrl(
    'DATABASE_URL database name must be exactly salon_booking_test.',
  );
}
