import { DateTime } from 'luxon';
import {
  invalidApiResponse,
  isRecordValue,
  requestJson,
} from './client';
import type {
  Appointment,
  AppointmentStatus,
  CreateAppointmentInput,
} from '../types/api';

function isStatus(value: unknown): value is AppointmentStatus {
  return value === 'booked' || value === 'done' || value === 'cancelled';
}

function isDateTimeString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.includes('T') &&
    DateTime.fromISO(value, { setZone: true }).isValid
  );
}

function parseAppointment(value: unknown): Appointment {
  if (
    !isRecordValue(value) ||
    typeof value['id'] !== 'string' ||
    typeof value['salonId'] !== 'string' ||
    typeof value['masterId'] !== 'string' ||
    !isDateTimeString(value['startsAt']) ||
    !isDateTimeString(value['endsAt']) ||
    typeof value['priceCents'] !== 'number' ||
    !Number.isInteger(value['priceCents']) ||
    value['priceCents'] < 0 ||
    !isStatus(value['status']) ||
    !isDateTimeString(value['createdAt'])
  ) {
    return invalidApiResponse();
  }

  return {
    id: value['id'],
    salonId: value['salonId'],
    masterId: value['masterId'],
    startsAt: value['startsAt'],
    endsAt: value['endsAt'],
    priceCents: value['priceCents'],
    status: value['status'],
    createdAt: value['createdAt'],
  };
}

function parseAppointments(value: unknown): Appointment[] {
  if (!Array.isArray(value)) {
    return invalidApiResponse();
  }

  return value.map(parseAppointment);
}

export async function getAppointments(
  masterId: string,
  date: string,
  signal?: AbortSignal,
): Promise<Appointment[]> {
  const query = new URLSearchParams({ masterId, date });
  const options = signal === undefined ? {} : { signal };
  return parseAppointments(
    await requestJson(`/appointments?${query.toString()}`, options),
  );
}

export async function createAppointment(
  input: CreateAppointmentInput,
): Promise<Appointment> {
  const payload: CreateAppointmentInput = {
    masterId: input.masterId,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    priceCents: input.priceCents,
  };

  return parseAppointment(
    await requestJson('/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  );
}

export async function updateAppointmentStatus(
  appointmentId: string,
  status: 'done' | 'cancelled',
): Promise<Appointment> {
  return parseAppointment(
    await requestJson(
      `/appointments/${encodeURIComponent(appointmentId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
    ),
  );
}
