import { ApiError, InvalidApiResponseError } from '../api/client';
import type { AppointmentStatus } from '../types/api';

const currencyFormatter = new Intl.NumberFormat('uk-UA', {
  style: 'currency',
  currency: 'UAH',
});

const statusLabels: Record<AppointmentStatus, string> = {
  booked: 'Заплановано',
  done: 'Виконано',
  cancelled: 'Скасовано',
};

const businessErrorMessages: Record<string, string> = {
  APPOINTMENT_TIME_CONFLICT: 'Цей час уже зайнятий. Оберіть інший час.',
  DAILY_LIMIT_EXCEEDED:
    'Для цього майстра вже використано денний ліміт 8 годин.',
  MASTER_NOT_FOUND: 'Майстра не знайдено.',
  APPOINTMENT_STATUS_CONFLICT:
    'Статус цього запису вже змінився. Оновіть список.',
};

export function formatPrice(priceCents: number): string {
  return currencyFormatter.format(priceCents / 100);
}

export function formatStatus(status: AppointmentStatus): string {
  return statusLabels[status];
}

export interface ErrorPresentation {
  message: string;
}

export function getErrorPresentation(error: unknown): ErrorPresentation {
  if (error instanceof ApiError) {
    const message = error.code
      ? businessErrorMessages[error.code]
      : undefined;
    return {
      message: message ?? 'Не вдалося виконати запит. Спробуйте ще раз.',
    };
  }

  if (error instanceof InvalidApiResponseError) {
    return {
      message: 'Сервер повернув некоректну відповідь. Спробуйте пізніше.',
    };
  }

  return {
    message: 'Не вдалося зв’язатися із сервером. Перевірте з’єднання та спробуйте ще раз.',
  };
}

export function parsePriceCents(value: string): number | null {
  const match = /^(\d+)$/.exec(value.trim());

  if (!match) {
    return null;
  }

  const wholeHryvnias = match[1];

  if (!wholeHryvnias) {
    return null;
  }

  const priceInCents = BigInt(wholeHryvnias) * 100n;

  if (priceInCents > 2_147_483_647n) {
    return null;
  }

  return Number(priceInCents);
}
