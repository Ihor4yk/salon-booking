import type { FastifyPluginAsync } from 'fastify';

const healthResponseSchema = {
  type: 'object',
  properties: {
    status: { type: 'string', const: 'ok' },
  },
  required: ['status'],
  additionalProperties: false,
} as const;

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/health',
    {
      schema: {
        response: {
          200: healthResponseSchema,
        },
      },
    },
    async (_request, reply) => reply.code(200).send({ status: 'ok' }),
  );
};
