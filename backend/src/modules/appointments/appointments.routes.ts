import { DateTime } from 'luxon';
import type { FastifyPluginAsync } from 'fastify';
import {
  AppointmentDailyLimitExceededError,
  AppointmentMasterNotFoundError,
  AppointmentNotFoundError,
  AppointmentStatusConflictError,
  AppointmentTimeConflictError,
  createAppointment,
  updateAppointmentStatus,
} from './appointments.service.js';

type CreateAppointmentBody = {
  masterId: string;
  startsAt: string;
  endsAt: string;
  priceCents: number;
};

type UpdateAppointmentStatusBody = {
  status: 'done' | 'cancelled';
};

type AppointmentParams = {
  id: string;
};

const createAppointmentBodySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['masterId', 'startsAt', 'endsAt', 'priceCents'],
  properties: {
    masterId: { type: 'string', format: 'uuid' },
    startsAt: { type: 'string', format: 'date-time' },
    endsAt: { type: 'string', format: 'date-time' },
    priceCents: { type: 'integer', minimum: 0 },
  },
} as const;

const createdAppointmentSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'id',
    'salonId',
    'masterId',
    'startsAt',
    'endsAt',
    'priceCents',
    'status',
    'createdAt',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    salonId: { type: 'string', format: 'uuid' },
    masterId: { type: 'string', format: 'uuid' },
    startsAt: { type: 'string', format: 'date-time' },
    endsAt: { type: 'string', format: 'date-time' },
    priceCents: { type: 'integer' },
    status: { type: 'string', enum: ['booked', 'done', 'cancelled'] },
    createdAt: { type: 'string', format: 'date-time' },
  },
} as const;

const updateAppointmentStatusBodySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status'],
  properties: {
    status: { type: 'string', enum: ['done', 'cancelled'] },
  },
} as const;

const appointmentParamsSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['id'],
  properties: {
    id: { type: 'string', format: 'uuid' },
  },
} as const;

function parseIsoDateTime(value: string): Date | undefined {
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    return undefined;
  }

  const dateTime = DateTime.fromISO(value, { setZone: true });

  return dateTime.isValid ? dateTime.toUTC().toJSDate() : undefined;
}

export const appointmentsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post<{ Body: CreateAppointmentBody }>(
    '/appointments',
    {
      schema: {
        body: createAppointmentBodySchema,
        response: {
          201: createdAppointmentSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (
          !request.body ||
          typeof request.body !== 'object' ||
          Array.isArray(request.body)
        ) {
          return;
        }

        const hasUnknownProperty = Object.keys(request.body).some(
          (property) =>
            !Object.hasOwn(createAppointmentBodySchema.properties, property),
        );

        if (hasUnknownProperty) {
          return reply.code(400).send({
            code: 'UNKNOWN_BODY_PROPERTIES',
            message: 'Request body contains unknown properties.',
          });
        }
      },
    },
    async (request, reply) => {
      const db = request.server.db;

      if (!db) {
        return reply.code(500).send({
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database client is not configured.',
        });
      }

      const salonId = request.salonId;

      if (!salonId) {
        return reply.code(400).send({
          code: 'SALON_ID_REQUIRED',
          message: 'X-Salon-Id header is required.',
        });
      }

      const startsAt = parseIsoDateTime(request.body.startsAt);
      const endsAt = parseIsoDateTime(request.body.endsAt);

      if (!startsAt || !endsAt) {
        return reply.code(400).send({
          code: 'INVALID_APPOINTMENT_DATETIME',
          message:
            'startsAt and endsAt must be valid ISO 8601 datetimes with a timezone.',
        });
      }

      if (endsAt.getTime() <= startsAt.getTime()) {
        return reply.code(400).send({
          code: 'INVALID_APPOINTMENT_INTERVAL',
          message: 'endsAt must be later than startsAt.',
        });
      }

      try {
        const appointment = await createAppointment(db, {
          salonId,
          masterId: request.body.masterId,
          startsAt,
          endsAt,
          priceCents: request.body.priceCents,
        });

        return reply.code(201).send(appointment);
      } catch (error) {
        if (error instanceof AppointmentMasterNotFoundError) {
          return reply.code(404).send({
            code: 'MASTER_NOT_FOUND',
            message: 'Master was not found for this salon.',
          });
        }

        if (error instanceof AppointmentTimeConflictError) {
          return reply.code(409).send({
            code: 'APPOINTMENT_TIME_CONFLICT',
            message:
              'This master already has an appointment at the selected time.',
            conflictingAppointmentId: error.conflictingAppointmentId,
          });
        }

        if (error instanceof AppointmentDailyLimitExceededError) {
          return reply.code(409).send({
            code: 'DAILY_LIMIT_EXCEEDED',
            message:
              'The master cannot have more than 8 hours of appointments per day.',
          });
        }

        throw error;
      }
    },
  );

  fastify.patch<{
    Params: AppointmentParams;
    Body: UpdateAppointmentStatusBody;
  }>(
    '/appointments/:id/status',
    {
      schema: {
        params: appointmentParamsSchema,
        body: updateAppointmentStatusBodySchema,
        response: {
          200: createdAppointmentSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (
          !request.body ||
          typeof request.body !== 'object' ||
          Array.isArray(request.body)
        ) {
          return;
        }

        const hasUnknownProperty = Object.keys(request.body).some(
          (property) =>
            !Object.hasOwn(updateAppointmentStatusBodySchema.properties, property),
        );

        if (hasUnknownProperty) {
          return reply.code(400).send({
            code: 'UNKNOWN_BODY_PROPERTIES',
            message: 'Request body contains unknown properties.',
          });
        }
      },
    },
    async (request, reply) => {
      const db = request.server.db;

      if (!db) {
        return reply.code(500).send({
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database client is not configured.',
        });
      }

      const salonId = request.salonId;

      if (!salonId) {
        return reply.code(400).send({
          code: 'SALON_ID_REQUIRED',
          message: 'X-Salon-Id header is required.',
        });
      }

      try {
        const appointment = await updateAppointmentStatus(db, {
          appointmentId: request.params.id,
          salonId,
          status: request.body.status,
        });

        return reply.code(200).send(appointment);
      } catch (error) {
        if (error instanceof AppointmentNotFoundError) {
          return reply.code(404).send({
            code: 'APPOINTMENT_NOT_FOUND',
            message: 'Appointment was not found for this salon.',
          });
        }

        if (error instanceof AppointmentStatusConflictError) {
          return reply.code(409).send({
            code: 'APPOINTMENT_STATUS_CONFLICT',
            message: 'Only booked appointments can change status.',
          });
        }

        throw error;
      }
    },
  );
};
