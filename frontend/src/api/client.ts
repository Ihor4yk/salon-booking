import { config } from '../config/env';

interface ApiErrorDetails {
  code?: string;
  conflictingAppointmentId?: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly conflictingAppointmentId: string | undefined,
  ) {
    super(`API request failed with status ${status}.`);
    this.name = 'ApiError';
  }
}

export class InvalidApiResponseError extends Error {
  constructor() {
    super('The API returned an invalid response.');
    this.name = 'InvalidApiResponseError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readErrorDetails(value: unknown): ApiErrorDetails {
  if (!isRecord(value)) {
    return {};
  }

  const details: ApiErrorDetails = {};

  if (typeof value['code'] === 'string') {
    details.code = value['code'];
  }

  if (typeof value['conflictingAppointmentId'] === 'string') {
    details.conflictingAppointmentId = value['conflictingAppointmentId'];
  }

  return details;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

export async function requestJson(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: string;
    signal?: AbortSignal;
  } = {},
): Promise<unknown> {
  const headers = new Headers({
    Accept: 'application/json',
    'X-Salon-Id': config.salonId,
  });

  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
  };

  if (options.body !== undefined) {
    init.body = options.body;
  }

  if (options.signal !== undefined) {
    init.signal = options.signal;
  }

  const response = await fetch(`/api${path}`, init);
  const payload = await readJson(response);

  if (!response.ok) {
    const details = readErrorDetails(payload);
    throw new ApiError(
      response.status,
      details.code,
      details.conflictingAppointmentId,
    );
  }

  return payload;
}

export function isRecordValue(value: unknown): value is Record<string, unknown> {
  return isRecord(value);
}

export function invalidApiResponse(): never {
  throw new InvalidApiResponseError();
}
