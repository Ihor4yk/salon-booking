import {
  invalidApiResponse,
  isRecordValue,
  requestJson,
} from './client';
import type { Master } from '../types/api';

function parseMasters(value: unknown): Master[] {
  if (!Array.isArray(value)) {
    return invalidApiResponse();
  }

  return value.map((item) => {
    if (
      !isRecordValue(item) ||
      typeof item['id'] !== 'string' ||
      typeof item['name'] !== 'string'
    ) {
      return invalidApiResponse();
    }

    return {
      id: item['id'],
      name: item['name'],
    };
  });
}

export async function getMasters(signal?: AbortSignal): Promise<Master[]> {
  const options = signal === undefined ? {} : { signal };
  return parseMasters(await requestJson('/masters', options));
}
