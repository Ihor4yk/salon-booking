import { asc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { masters } from '../../db/schema/masters.js';

const mastersResponseSchema = {
  type: 'array',
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'name'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      name: { type: 'string' },
    },
  },
} as const;

const errorResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['code', 'message'],
  properties: {
    code: { type: 'string' },
    message: { type: 'string' },
  },
} as const;

export const mastersRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/masters',
    {
      schema: {
        response: {
          200: mastersResponseSchema,
          400: errorResponseSchema,
          500: errorResponseSchema,
        },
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

      return db
        .select({ id: masters.id, name: masters.name })
        .from(masters)
        .where(eq(masters.salonId, salonId))
        .orderBy(asc(masters.name), asc(masters.id));
    },
  );
};
