import { DateTime } from 'luxon';
import type { FastifyPluginAsync } from 'fastify';
import { getMonthlyRevenueReport } from './reports.service.js';

type RevenueReportQuery = {
  month: string;
};

const KYIV_TIME_ZONE = 'Europe/Kyiv';

const revenueReportQuerySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['month'],
  properties: {
    month: {
      type: 'string',
      pattern: '^\\d{4}-(0[1-9]|1[0-2])$',
    },
  },
} as const;

const revenueReportResponseSchema = {
  type: 'array',
  items: {
    type: 'object',
    additionalProperties: false,
    required: [
      'masterId',
      'masterName',
      'revenueCents',
      'completedAppointmentsCount',
    ],
    properties: {
      masterId: { type: 'string', format: 'uuid' },
      masterName: { type: 'string' },
      revenueCents: { type: 'integer', minimum: 0 },
      completedAppointmentsCount: { type: 'integer', minimum: 0 },
    },
  },
} as const;

export const reportsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Querystring: RevenueReportQuery }>(
    '/reports/revenue',
    {
      schema: {
        querystring: revenueReportQuerySchema,
        response: {
          200: revenueReportResponseSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (
          !request.query ||
          typeof request.query !== 'object' ||
          Array.isArray(request.query)
        ) {
          return;
        }

        const hasUnknownProperty = Object.keys(request.query).some(
          (property) =>
            !Object.hasOwn(revenueReportQuerySchema.properties, property),
        );

        if (hasUnknownProperty) {
          return reply.code(400).send({
            code: 'UNKNOWN_QUERY_PARAMETERS',
            message: 'Request contains unknown query parameters.',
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

      const { month } = request.query;
      const parsedMonth = DateTime.fromISO(`${month}-01`, {
        zone: KYIV_TIME_ZONE,
      });

      if (!parsedMonth.isValid || parsedMonth.toFormat('yyyy-MM') !== month) {
        return reply.code(400).send({
          code: 'INVALID_REPORT_MONTH',
          message: 'month must be a valid calendar month in YYYY-MM format.',
        });
      }

      const monthStart = parsedMonth
        .startOf('month')
        .toUTC()
        .toJSDate();
      const nextMonthStart = parsedMonth
        .plus({ months: 1 })
        .startOf('month')
        .toUTC()
        .toJSDate();

      const report = await getMonthlyRevenueReport(db, {
        salonId,
        monthStart,
        nextMonthStart,
      });

      return reply.code(200).send(report);
    },
  );
};
