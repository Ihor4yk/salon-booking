import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';

describe('Salon context', () => {
  let app: ReturnType<typeof buildApp>;
  let handlerCalled: boolean;

  beforeEach(() => {
    app = buildApp();
    handlerCalled = false;

    app.register(async (api) => {
      api.get('/api/test', async (request) => {
        handlerCalled = true;
        return { salonId: request.salonId };
      });

      api.get('/api/other', async (request) => {
        handlerCalled = true;
        return { salonId: request.salonId };
      });
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('rejects a request without X-Salon-Id', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/test',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      code: 'SALON_ID_REQUIRED',
      message: 'X-Salon-Id header is required.',
    });
    expect(handlerCalled).toBe(false);
  });

  it('rejects an invalid UUID', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/test',
      headers: { 'x-salon-id': 'not-a-uuid' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      code: 'INVALID_SALON_ID',
      message: 'X-Salon-Id must be a valid UUID.',
    });
    expect(handlerCalled).toBe(false);
  });

  it('makes a validated UUID available on the request', async () => {
    const salonId = '01890f3e-7b00-7cc2-98c4-3c0c0731fabc';
    const response = await app.inject({
      method: 'GET',
      url: '/api/test',
      headers: { 'x-salon-id': salonId },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ salonId });
  });

  it('normalizes an uppercase UUID to lowercase', async () => {
    const salonId = '01890F3E-7B00-7CC2-98C4-3C0C0731FABC';
    const response = await app.inject({
      method: 'GET',
      url: '/api/test',
      headers: { 'x-salon-id': salonId },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      salonId: salonId.toLowerCase(),
    });
  });

  it('allows the health endpoint without X-Salon-Id', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('requires X-Salon-Id for POST /health', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/health',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: 'SALON_ID_REQUIRED',
    });
  });

  it('requires X-Salon-Id on other API routes', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/other',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: 'SALON_ID_REQUIRED',
    });
    expect(handlerCalled).toBe(false);
  });
});
