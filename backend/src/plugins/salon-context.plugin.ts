import type { FastifyInstance } from 'fastify';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function registerSalonContext(app: FastifyInstance): void {
  app.decorateRequest('salonId', null);

  app.addHook('onRequest', async (request, reply) => {
    if (request.method === 'GET' && request.routeOptions.url === '/health') {
      return;
    }

    const salonId = request.headers['x-salon-id'];

    if (salonId === undefined) {
      return reply.code(400).send({
        code: 'SALON_ID_REQUIRED',
        message: 'X-Salon-Id header is required.',
      });
    }

    if (typeof salonId !== 'string' || !uuidPattern.test(salonId)) {
      return reply.code(400).send({
        code: 'INVALID_SALON_ID',
        message: 'X-Salon-Id must be a valid UUID.',
      });
    }

    request.salonId = salonId.toLowerCase();
  });
}
