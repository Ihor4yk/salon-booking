import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getDatabasePassword } from '../infrastructure/secrets/secret-provider.js';
import * as schema from './schema/index.js';

export async function createDatabaseClient() {
  const databaseUrl = process.env['DATABASE_URL'];

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to create the database client.');
  }

  let connectionUrl: URL;

  try {
    connectionUrl = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (
    (connectionUrl.protocol !== 'postgres:' &&
      connectionUrl.protocol !== 'postgresql:') ||
    !connectionUrl.hostname
  ) {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  let username: string;
  let database: string;

  try {
    username = decodeURIComponent(connectionUrl.username);
    database = decodeURIComponent(connectionUrl.pathname.slice(1));
  } catch {
    throw new Error('DATABASE_URL must contain valid encoded connection details.');
  }

  if (!username || !database || database.includes('/')) {
    throw new Error(
      'DATABASE_URL must include a hostname, username, and database name.',
    );
  }

  const port = connectionUrl.port === '' ? 5432 : Number(connectionUrl.port);
  const host = connectionUrl.hostname.replace(/^\[|\]$/g, '');

  if (!Number.isInteger(port) || port < 1 || port > 65_535 || !host) {
    throw new Error('DATABASE_URL must contain a valid PostgreSQL host and port.');
  }

  const password = await getDatabasePassword();
  const pool = new Pool({
    host,
    port,
    user: username,
    database,
    password,
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
  const db = drizzle(pool, { schema });

  return { db, pool };
}

export type DatabaseClient = Awaited<ReturnType<typeof createDatabaseClient>>;
