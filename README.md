# Salon Booking

## 1. Project Overview

Salon Booking is a full-stack appointment booking application for salons. It allows salon staff to manage daily appointments, assign appointments to masters, track appointment statuses, prevent scheduling conflicts, and generate monthly revenue reports.

The backend is built with Fastify, TypeScript, Drizzle ORM, and PostgreSQL. It supports multiple salons and scopes salon data using the `X-Salon-Id` request header.

The frontend is built with React and Vite. The user interface is in Ukrainian, and appointment prices are displayed in Ukrainian hryvnia (UAH).

The project also includes PostgreSQL integration tests using Vitest and browser-based end-to-end tests using Playwright.

## 2. Tech Stack

### Backend

- Node.js 24+
- TypeScript
- Fastify 5
- Drizzle ORM and Drizzle Kit
- PostgreSQL 18.7
- `pg` PostgreSQL driver
- Luxon for time-zone and calendar calculations
- Fastify JSON Schema validation

### Frontend

- React 19
- TypeScript
- Vite
- CSS
- Fetch API for backend communication

### Testing and Development Tools

- Vitest for unit and integration testing
- Playwright for end-to-end browser testing
- Chromium
- pnpm workspaces
- Docker Compose
- Git and GitHub

### Azure Integration

- `@azure/identity`
- `@azure/keyvault-secrets`
- Azure Managed Identity
- Azure Key Vault

## 3. Features

- Create appointments with a selected master, start and end times, and a price.
- Prevent overlapping appointments for the same master.
- Return HTTP `409 Conflict` with the conflicting appointment ID when a time slot is occupied.
- Limit each master's scheduled appointment time to eight hours per `Europe/Kyiv` calendar day.
- Correctly handle appointments crossing midnight and daylight-saving-time transitions.
- Change appointment status from `booked` to `done` or `cancelled`.
- Display daily appointments for a selected master.
- Generate monthly revenue reports grouped by salon master.
- Include only completed (`done`) appointments in revenue calculations.
- Isolate salon data using the `X-Salon-Id` tenant context.
- Validate appointment prices against PostgreSQL `INTEGER` limits.
- Provide a Ukrainian-language booking interface with prices displayed in UAH.
- Retrieve the PostgreSQL password through a separate Secret Provider, supporting local environment configuration and Azure Key Vault with Managed Identity.

## 4. Architecture

The repository is organized as a pnpm monorepo:

The following tree is an abbreviated representation of the repository structure:

```text
salon-booking/
├── backend/
│   ├── src/
│   │   ├── infrastructure/
│   │   │   └── secrets/
│   │   │       └── secret-provider.ts
│   │   ├── modules/
│   │   │   ├── appointments/
│   │   │   ├── masters/
│   │   │   └── reports/
│   │   ├── plugins/
│   │   ├── db/
│   │   │   ├── schema/
│   │   │   ├── client.ts
│   │   │   └── seed.ts
│   │   ├── app.ts
│   │   └── server.ts
│   ├── drizzle/
│   ├── tests/
│   ├── e2e/
│   ├── playwright.config.ts
│   ├── vitest.config.ts
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── config/
│   │   ├── types/
│   │   ├── utils/
│   │   └── App.tsx
│   ├── vite.config.ts
│   └── package.json
├── docker-compose.yml
├── pnpm-workspace.yaml
├── package.json
├── README.md
└── AZURE.md
```

### Main Components

- `backend/src/app.ts` builds the Fastify application, registers plugins, attaches the database client, and registers API routes.
- `backend/src/modules/appointments/` contains appointment creation, lookup, and status update logic.
- `backend/src/modules/masters/` provides salon master information.
- `backend/src/modules/reports/` contains the monthly revenue report implementation.
- `backend/src/plugins/salon-context.plugin.ts` validates `X-Salon-Id` and exposes the tenant context as `request.salonId`.
- `backend/src/db/client.ts` creates the PostgreSQL connection pool and Drizzle client.
- `backend/src/infrastructure/secrets/secret-provider.ts` retrieves the database password from the configured secret source.
- `backend/tests/` contains Vitest tests, including integration tests against a real PostgreSQL database.
- `backend/e2e/` contains Playwright browser tests.
- `backend/playwright.config.ts` configures Playwright and starts the backend and frontend servers automatically.
- `backend/vitest.config.ts` limits Vitest discovery to the backend test directory.
- `frontend/` contains the React/Vite application and the API client.
- `frontend/vite.config.ts` configures the development server and proxies `/api` requests to the backend.

## 5. Database Schema

The database schema is defined using Drizzle ORM in `backend/src/db/schema/`.

The initial SQL migration is located at:

`backend/drizzle/0000_conscious_hercules.sql`

All tables use UUID primary keys and `TIMESTAMPTZ` for timestamp fields.

### `salons`

| Column | Definition |
| --- | --- |
| `id` | UUID primary key, defaults to `gen_random_uuid()` |
| `name` | `VARCHAR(120) NOT NULL` |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

### `masters`

| Column | Definition |
| --- | --- |
| `id` | UUID primary key, defaults to `gen_random_uuid()` |
| `salon_id` | UUID, not null, foreign key to `salons.id` |
| `name` | `VARCHAR(120) NOT NULL` |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

The composite unique constraint `masters_salon_id_id_unique` covers `(salon_id, id)`. It provides the referenced key for the appointments composite foreign key.

### `appointments`

| Column | Definition |
| --- | --- |
| `id` | UUID primary key, defaults to `gen_random_uuid()` |
| `salon_id` | UUID, not null |
| `master_id` | UUID, not null |
| `starts_at` | `TIMESTAMPTZ NOT NULL` |
| `ends_at` | `TIMESTAMPTZ NOT NULL` |
| `price_cents` | `INTEGER NOT NULL` |
| `status` | `appointment_status NOT NULL DEFAULT 'booked'` |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

The `appointment_status` enum contains:

- `booked`
- `done`
- `cancelled`

### Constraints and Indexes

- `appointments_salon_master_fk`: composite foreign key `(salon_id, master_id)` referencing `masters` `(salon_id, id)`.
- `appointments_ends_after_starts_check`: requires `ends_at > starts_at`.
- `appointments_price_cents_nonnegative_check`: requires `price_cents >= 0`.
- `appointments_salon_master_starts_at_idx`: B-tree index on `(salon_id, master_id, starts_at)`.
- `appointments_salon_status_idx`: B-tree index on `(salon_id, status)`.

The master-to-salon foreign key references `salons.id` through `masters.salon_id`.

## 6. API Documentation

All endpoints except `GET /health` require the following header:

```http
X-Salon-Id: 10000000-0000-4000-8000-000000000001
```

The examples use illustrative UUIDs.

### `POST /appointments`

Creates a booked appointment.

**Request body**

```json
{
  "masterId": "20000000-0000-4000-8000-000000000001",
  "startsAt": "2026-12-03T10:00:00+02:00",
  "endsAt": "2026-12-03T11:00:00+02:00",
  "priceCents": 15000
}
```

**Success — `201 Created`**

```json
{
  "id": "30000000-0000-4000-8000-000000000001",
  "salonId": "10000000-0000-4000-8000-000000000001",
  "masterId": "20000000-0000-4000-8000-000000000001",
  "startsAt": "2026-12-03T08:00:00.000Z",
  "endsAt": "2026-12-03T09:00:00.000Z",
  "priceCents": 15000,
  "status": "booked",
  "createdAt": "2026-12-03T08:00:00.000Z"
}
```

**Possible status codes:**

- `201` — appointment created.
- `400` — invalid header, request body, date/time, or price.
- `404` — master does not exist or does not belong to the selected salon.
- `409` — time conflict or daily limit exceeded.
- `500` — database client is not configured.

**Time conflict — `409 Conflict`**

```json
{
  "code": "APPOINTMENT_TIME_CONFLICT",
  "message": "This master already has an appointment at the selected time.",
  "conflictingAppointmentId": "30000000-0000-4000-8000-000000000002"
}
```

Daily limit conflicts return `409` with code `DAILY_LIMIT_EXCEEDED`.

The API accepts `priceCents` as a nonnegative integer up to `2,147,483,647`, matching the PostgreSQL `INTEGER` maximum.

The frontend accepts whole UAH amounts and converts them to integer cents before sending the request.

### `PATCH /appointments/:id/status`

Changes a booked appointment's status.

**Request**

```http
PATCH /appointments/30000000-0000-4000-8000-000000000001/status
X-Salon-Id: 10000000-0000-4000-8000-000000000001
Content-Type: application/json
```

```json
{
  "status": "done"
}
```

The only allowed transitions are:

- `booked → done`
- `booked → cancelled`

**Success:** `200 OK`, with the updated appointment object.

**Possible status codes:**

- `200` — status updated.
- `400` — invalid UUID, status, body, or salon header.
- `404` — appointment does not exist or belongs to another salon.
- `409` — appointment is no longer in the `booked` status.
- `500` — database client is not configured.

### `GET /appointments`

Lists appointments for a master that overlap a selected calendar day in `Europe/Kyiv`.

```http
GET /appointments?masterId=20000000-0000-4000-8000-000000000001&date=2026-12-03
X-Salon-Id: 10000000-0000-4000-8000-000000000001
```

The response is `200 OK` with an array of appointment objects.

It includes `booked`, `done`, and `cancelled` appointments. Appointments that start before the selected day are included if they overlap it.

**Possible status codes:**

- `200` — appointments returned.
- `400` — invalid or missing query parameters, or invalid salon header.
- `404` — master does not exist or does not belong to the salon.
- `500` — database client is not configured.

### `GET /masters`

Lists masters belonging to the selected salon, ordered by name and then ID.

```http
GET /masters
X-Salon-Id: 10000000-0000-4000-8000-000000000001
```

**Example response — `200 OK`**

```json
[
  {
    "id": "20000000-0000-4000-8000-000000000001",
    "name": "Олена Коваленко"
  }
]
```

**Possible status codes:**

- `200` — masters returned.
- `400` — missing or invalid `X-Salon-Id`.
- `500` — database client is not configured.

### `GET /reports/revenue`

Returns monthly revenue and completed appointment counts for each master in the salon.

```http
GET /reports/revenue?month=2026-12
X-Salon-Id: 10000000-0000-4000-8000-000000000001
```

**Example response — `200 OK`**

```json
[
  {
    "masterId": "20000000-0000-4000-8000-000000000001",
    "masterName": "Олена Коваленко",
    "revenueCents": 450000,
    "completedAppointmentsCount": 12
  }
]
```

Only appointments with status `done` are included in the revenue and count.

Masters without completed appointments are included with both values set to `0`.

Revenue is expressed in cents.

The requested month is interpreted using the `Europe/Kyiv` time zone.

**Possible status codes:**

- `200` — report returned.
- `400` — missing or invalid month, unknown query parameter, or invalid salon header.
- `500` — database client is not configured.

### `GET /health`

The health check is the only endpoint exempt from `X-Salon-Id`.

```http
GET /health
```

**Response — `200 OK`**

```json
{
  "status": "ok"
}
```

## 7. Business Rules

- Appointment intervals are half-open: `[start, end)`. Appointments that meet exactly at an end/start boundary are allowed.
- A new appointment conflicts if a non-cancelled appointment for the same salon and master overlaps it.
- `cancelled` appointments do not block time.
- `booked` and `done` appointments count toward conflicts and the daily limit.
- A master's appointment duration is limited to eight hours per `Europe/Kyiv` calendar day. Exactly eight hours is allowed.
- Appointments crossing midnight contribute only their overlapping duration to each corresponding calendar day.
- Calendar-day boundaries use the `Europe/Kyiv` IANA time zone, including daylight-saving-time changes.
- Appointment prices and report revenue are stored and returned as integer cents.
- Appointment prices are nonnegative and cannot exceed PostgreSQL `INTEGER`'s maximum value of `2,147,483,647`.
- Revenue is attributed to the month of `starts_at` in `Europe/Kyiv`, not to `created_at`, and includes only `done` appointments.
- Appointment creation runs in a PostgreSQL transaction at `READ COMMITTED` isolation and locks the relevant master row using `SELECT FOR UPDATE` before checking conflicts and the daily limit.
- Status changes also run in a `READ COMMITTED` transaction and lock the appointment row with `SELECT FOR UPDATE`.

These locks serialize the corresponding operations that use the application service layer. Direct database writes that bypass the application logic are outside this protection.

## 8. Multi-tenancy

`X-Salon-Id` supplies the tenant context.

The Salon Context plugin validates the header as a UUID and makes the normalized value available to routes as `request.salonId`.

- Every request except `GET /health` requires a valid `X-Salon-Id`.
- Database operations on salon-owned data include the current `salonId`.
- Master lookups are scoped by both master ID and salon ID.
- Appointment lookups and updates are scoped by appointment ID and salon ID.
- The database composite foreign key prevents an appointment from referencing a master in another salon.
- Requests cannot retrieve or modify another salon's data through the implemented endpoints.

**Security limitation:** `X-Salon-Id` is a tenant context, not user authentication or authorization. The current backend does not establish a user's identity or prove that the caller is entitled to select a salon. Authentication and authorization would be required for a production multi-tenant deployment.

## 9. Getting Started

### Requirements

- Node.js `>=24.0.0`
- pnpm `12.16.1` (the version pinned by the root `package.json`)
- Docker Compose
- Chromium for Playwright E2E tests

Enable Corepack, activate the pinned pnpm version, and install workspace dependencies:

```sh
corepack enable
corepack prepare pnpm@12.16.1 --activate
pnpm install
```

### Environment Configuration

Create a local backend environment file from the example. Do not commit `.env` files.

PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
```

Git Bash / POSIX shell:

```sh
cp backend/.env.example backend/.env
```

Edit `backend/.env` locally to configure:

- `DATABASE_URL`
- `POSTGRES_DB`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`

`DATABASE_URL` should point to the local PostgreSQL instance on port `5433`.

`PORT` is optional. The backend defaults to port `3001`.

The frontend reads `VITE_SALON_ID` from `frontend/.env` if configured. Otherwise, it uses the demo salon ID from source.

To override the frontend tenant ID, create the frontend environment file:

```sh
cp frontend/.env.example frontend/.env
```

Set `VITE_SALON_ID` to a salon ID that exists in the database.

### Starting the Applications

First, start and initialize PostgreSQL as described in the next section.

Run the backend and frontend in separate terminals from the repository root.

Backend:

```sh
pnpm dev:backend
```

Frontend:

```sh
pnpm dev:frontend
```

The development URLs are:

| Service | URL |
| --- | --- |
| Frontend | `http://localhost:3000` |
| Backend | `http://localhost:3001` |
| PostgreSQL | `localhost:5433` |

Vite proxies frontend `/api/*` requests to the backend.

## 10. Database Setup

Docker Compose starts PostgreSQL 18.7 Alpine as `salon-booking-postgres`.

It reads database settings from `backend/.env`, binds PostgreSQL to `127.0.0.1:5433`, and configures a health check.

The named `postgres_data` volume persists database files.

From the repository root:

```sh
docker compose up -d postgres
docker compose ps postgres
```

Before applying migrations or running the seed script, ensure that `DATABASE_URL` in `backend/.env` points to the main `salon_booking` database, not `salon_booking_test`.

Apply Drizzle migrations:

```sh
pnpm --filter @salon-booking/backend db:migrate
```

Insert demo data:

```sh
pnpm --filter @salon-booking/backend db:seed
```

These commands initialize the main `salon_booking` database. Vitest uses a separate `salon_booking_test` database, configured in the Running Tests section.

Drizzle Kit applies migrations from `backend/drizzle/`.

The seed script inserts the demo salon and three demo masters. It uses conflict-safe inserts so it can be run again.

Database integration tests require the migrated schema. Seeding demo data is optional for the integration tests.

To open a PostgreSQL prompt inside the container:

```sh
docker exec -it salon-booking-postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

## 11. Running Tests

### Vitest — Backend Unit and Integration Tests

Vitest has a dedicated configuration at `backend/vitest.config.ts`.

It includes only tests matching `backend/tests/**/*.test.ts` and excludes the Playwright E2E directory.

Vitest uses a real PostgreSQL database, not a mock. Its database guard loads `backend/.env` and validates `DATABASE_URL` before any test files run. The guard allows only `salon_booking_test` on `localhost` or `127.0.0.1`, port `5433`; a different database URL stops the test run before test files execute.

Set up the dedicated test database from the repository root, in this order:

1. Start PostgreSQL:

   ```sh
   docker compose up -d postgres
   ```

2. Create `salon_booking_test` once. For the standard values in `backend/.env.example`, run:

   ```sh
   docker exec salon-booking-postgres psql -U salon_booking -d salon_booking -c "CREATE DATABASE salon_booking_test OWNER salon_booking;"
   ```

   Run this command only once. If the test database already exists, do not create it again. If you use different `POSTGRES_USER` or `POSTGRES_DB` values, adapt the command accordingly. `salon_booking_test` is a separate logical database in the same PostgreSQL container and volume.

3. In `backend/.env`, temporarily change only the database name in `DATABASE_URL` from `/salon_booking` to `/salon_booking_test`. Keep the host, port, username, and password unchanged. Clear any process-level `DATABASE_URL` override so the application and Vitest read the expected value from `backend/.env`:

   Git Bash / POSIX:

   ```sh
   unset DATABASE_URL
   ```

   PowerShell:

   ```powershell
   Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
   ```

4. Apply migrations to `salon_booking_test`:

   ```sh
   pnpm --filter @salon-booking/backend db:migrate
   ```

   Each PostgreSQL database has its own migration state, so the new test database must be migrated separately. Vitest does not require seed data.

5. Run the tests:

   ```sh
   pnpm --filter @salon-booking/backend test
   ```

These tests create and delete test records. Run them only against this isolated local test database; never use production or a shared database containing important data.

Other available checks:

```sh
pnpm --filter @salon-booking/backend typecheck
pnpm --filter @salon-booking/backend build
pnpm --filter @salon-booking/frontend typecheck
pnpm --filter @salon-booking/frontend build
pnpm build
```

Test coverage includes:

- API request validation and response behavior.
- Appointment time conflicts and half-open intervals.
- The eight-hour daily limit.
- Cross-midnight appointments.
- `Europe/Kyiv` daylight-saving-time boundaries.
- Concurrent appointment creation.
- Concurrent appointment status transitions.
- Appointment status transition rules.
- Salon tenant isolation.
- Revenue aggregation and month-boundary behavior.
- Database lifecycle and connection pool cleanup.
- Price limits matching PostgreSQL `INTEGER`.

### Playwright — End-to-End Testing

Playwright has a separate configuration at `backend/playwright.config.ts`.

Install Chromium once:

```sh
pnpm --filter @salon-booking/backend exec playwright install chromium
```

Before running E2E, switch back to the main local database. In `backend/.env`, change only the database name in `DATABASE_URL` from `/salon_booking_test` back to `/salon_booking`. Keep the host, port, username, and password unchanged. Clear any process-level `DATABASE_URL` override:

Git Bash / POSIX:

```sh
unset DATABASE_URL
```

PowerShell:

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
```

Confirm that `DATABASE_URL` points to `salon_booking` on `localhost` or `127.0.0.1`, port `5433`. The main database must already have its current schema; do not reapply migrations if it is up to date. The E2E suite refuses fixture database mutations unless `E2E_ALLOW_DATABASE_MUTATION=true` is explicitly set and validates that its database URL points to this local `salon_booking` database.

**Git Bash / POSIX shell:**

```sh
E2E_ALLOW_DATABASE_MUTATION=true pnpm --filter @salon-booking/backend test:e2e
```

**PowerShell:**

```powershell
$env:E2E_ALLOW_DATABASE_MUTATION = 'true'
pnpm --filter @salon-booking/backend test:e2e
```

Playwright automatically starts:

- Backend on `127.0.0.1:3001`.
- Frontend on `127.0.0.1:3000`.

Do not start those servers manually when running the E2E command.

The E2E test uses reserved salon and master IDs as a dedicated tenant inside the main local database:

- Salon: `90000000-0000-4000-8000-000000000001`
- Master: `90000000-0000-4000-8000-000000000002`

This is a reserved tenant, not a separate PostgreSQL database. The fixture removes appointments for this salon/master pair before and after the test. Do not keep user or other important data in this tenant.

Before writing, the fixture checks for reserved ID collisions and verifies the expected entity names and relationships. The salon and master are removed only if they were created by the current test run.

**Database safety note:** This fixture guard is not full process-level isolation: Playwright starts the backend web server before the fixture guard runs, and the backend independently loads its own `backend/.env` configuration. Verify that `backend/.env` points to the intended local `salon_booking` database before starting E2E tests.

## 12. Azure Key Vault and Managed Identity

The database client obtains its password through:

`backend/src/infrastructure/secrets/secret-provider.ts`

The provider supports two modes:

- **Local development:** When `KEY_VAULT_URL` is not configured, the provider reads `POSTGRES_PASSWORD` from `backend/.env`.
- **Azure:** When `KEY_VAULT_URL` is configured, the provider uses `ManagedIdentityCredential` from `@azure/identity` and `SecretClient` from `@azure/keyvault-secrets` to retrieve the `DATABASE_PASSWORD` secret.

The database client receives the password separately from the database connection URL when creating the PostgreSQL pool.

The password is not embedded in source code and is not sent to the frontend.

Azure Managed Identity and Key Vault integration has been implemented in code but has not been verified against a deployed Azure environment.

Azure resource provisioning, Managed Identity permissions, network access, PostgreSQL TLS configuration, and secret rotation require deployment-specific setup.

See [AZURE.md](AZURE.md) for the Azure configuration flow, permissions, rotation behavior, and current limitations.

## 13. AI-Assisted Development and Problem Solving

AI tools supported an iterative development workflow. ChatGPT helped with planning and technical review, while GitHub Copilot Agent worked directly with the repository. The developer remained responsible for technical decisions and verification.

### AI Tools and Their Roles

**ChatGPT — Planning and Technical Review**

ChatGPT helped plan implementation steps, discuss backend architecture and technical trade-offs, analyze errors, and review code and proposed changes.

**GitHub Copilot Agent — Implementation Assistance**

GitHub Copilot Agent worked directly with the repository to implement and refine application code, tests, configuration, and documentation, and to address implementation issues.

**Developer Responsibilities**

The developer made technical decisions, reviewed implementation results, ran commands, and verified the outcomes. AI-generated code and suggestions were treated as assistance and reviewed before acceptance.

### Development Issues and Their Resolutions

The following examples describe implementation and testing issues encountered during development and the changes made to address them.

**1. Drizzle Composite Foreign Key Generation**

The initial Drizzle approach used a unique index for `(salon_id, id)`:

`uniqueIndex().on(table.salonId, table.id)`

The final schema uses a table-level composite unique constraint:

`unique().on(table.salonId, table.id)`

The generated migration explicitly creates this composite unique constraint before adding the composite foreign key. This describes the final migration order without implying that PostgreSQL cannot use a valid unique index as a referenced key.

**2. Playwright Backend Startup Timeout**

The initial Playwright `webServer` configuration started the backend with `pnpm dev`, which ran `tsx watch src/server.ts`. Playwright's readiness check repeatedly received `ECONNREFUSED` and timed out after 120 seconds.

The configuration was changed to start the backend directly:

`pnpm exec tsx src/server.ts`

The backend and frontend readiness URLs were standardized on `127.0.0.1`, and backend stdout was piped into Playwright logs for diagnostics. The exact underlying cause of the original readiness problem was not conclusively established.

**3. Ambiguous Playwright Locator**

The locator:

`getByLabel('Завершення')`

matched both the end-time input and its time-picker button.

Playwright raised a strict-mode violation because the locator matched two elements. The test now targets the time inputs directly:

- `#start-time`
- `#end-time`

**4. Response Body Unavailable After Frontend Navigation**

The E2E test needed to inspect appointment response status and JSON while the frontend navigates after submission. An initial approach used `page.waitForResponse()`, but did not reliably provide the response data for the assertions; the exact cause was not conclusively established.

The final solution intercepts the request with `page.route()`, sends it to the real backend with `route.fetch()`, reads the response, and forwards that same response with `route.fulfill({ response })`. The API response is not mocked, and the POST request is not sent twice.

**5. Vitest Discovered a Playwright Test**

During an actual test run, Vitest discovered the Playwright file:

`backend/e2e/appointment-flow.spec.ts`

This AI-assisted implementation error was identified from the Vitest run: it attempted to execute Playwright lifecycle hooks and reported `Playwright Test did not expect test.beforeAll()`. The two runners use different execution environments.

A dedicated `backend/vitest.config.ts` now includes only:

`tests/**/*.test.ts`

It excludes `e2e/**`, while Playwright continues to use its own configuration and command.

**6. PostgreSQL Integer Price Boundary**

The initial API validation accepted nonnegative integer prices but did not enforce the maximum supported by PostgreSQL `INTEGER`.

The request schema now sets `maximum: 2,147,483,647` cents.

Tests cover zero, the maximum valid value, and an overflowing value.

The frontend also validates the conversion from whole UAH to cents before sending the request.

### Verification

Local verification results:

- Vitest: 7 test files passed; 90 tests passed using `salon_booking_test`.
- Playwright: 1 E2E test passed using `salon_booking`.
- Backend typecheck: passed.
- Frontend typecheck and build: passed in an earlier local verification.
- `git diff --check`: passed.

The Playwright E2E test uses the real local PostgreSQL database and backend API. Appointment creation and conflict responses are not mocked. After the run, the reserved E2E tenant was checked and its test appointments were cleaned up.

## 14. Technologies and Learning Experience

Technologies used or explored during implementation include:

- TypeScript and strict TypeScript configuration.
- Fastify and backend API development.
- Drizzle ORM and database migrations.
- PostgreSQL transactions, row locking, and integration testing.
- Time-zone handling with Luxon and `Europe/Kyiv`.
- React and Vite.
- Vitest and Playwright.
- Docker Compose.
- Azure Managed Identity and Azure Key Vault.

## Learning Experience

| Technology | Previous Experience | Learning Time |
|---|---|---:|
| Fastify | New technology | 3 hours |
| Drizzle ORM | New technology | 4 hours |
| Vitest | Basic knowledge | 2 hours |
| Playwright | New technology | 3 hours |
| Azure Key Vault / Managed Identity | New topic | 4 hours |

Key learning areas included understanding Fastify request validation and how Drizzle ORM handles database queries and migrations.

## 15. Project Status

### Completed

- Backend `POST /appointments`.
- Backend `PATCH /appointments/:id/status`.
- Backend `GET /appointments`.
- Backend `GET /masters`.
- Backend `GET /reports/revenue`.
- Salon tenant context and data isolation at the API layer.
- Appointment conflict prevention and daily scheduling limit.
- PostgreSQL schema, initial migration, and seed script.
- Ukrainian React/Vite frontend with UAH price display.
- PostgreSQL integration tests for backend endpoints and business rules.
- Local PostgreSQL startup through Docker Compose.
- Secret Provider for local password configuration and Azure Key Vault/Managed Identity integration code.
- Vitest and Playwright configurations.
- Playwright E2E test with automatic backend/frontend startup.
- README and Azure setup documentation.
