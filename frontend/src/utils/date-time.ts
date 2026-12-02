import { DateTime } from 'luxon';

export const KYIV_TIME_ZONE = 'Europe/Kyiv';

export function getTodayInKyiv(): string {
  const today = DateTime.now().setZone(KYIV_TIME_ZONE);
  const date = today.toISODate();

  if (!today.isValid || !date) {
    throw new Error('Unable to determine today in Europe/Kyiv.');
  }

  return date;
}

export function isValidKyivDate(value: string): boolean {
  const date = DateTime.fromISO(value, { zone: KYIV_TIME_ZONE });
  return date.isValid && date.toISODate() === value;
}

export function createKyivDateTime(date: string, time: string): DateTime | null {
  if (!isValidKyivDate(date) || !/^\d{2}:\d{2}$/.test(time)) {
    return null;
  }

  const dateTime = DateTime.fromISO(`${date}T${time}`, {
    zone: KYIV_TIME_ZONE,
  });

  if (
    !dateTime.isValid ||
    dateTime.toISODate() !== date ||
    dateTime.toFormat('HH:mm') !== time
  ) {
    return null;
  }

  return dateTime;
}

export function formatAppointmentTimeRange(
  startsAt: string,
  endsAt: string,
  selectedDate: string,
): string {
  const start = DateTime.fromISO(startsAt, { setZone: true }).setZone(
    KYIV_TIME_ZONE,
  );
  const end = DateTime.fromISO(endsAt, { setZone: true }).setZone(
    KYIV_TIME_ZONE,
  );

  if (!start.isValid || !end.isValid) {
    return 'Час не визначено';
  }

  const localeStart = start.setLocale('uk');
  const localeEnd = end.setLocale('uk');
  const startDate = start.toISODate();
  const endDate = end.toISODate();
  const startSuffix =
    startDate !== selectedDate ? `, ${localeStart.toFormat('d MMM')}` : '';
  const endSuffix =
    endDate !== startDate ? `, ${localeEnd.toFormat('d MMM')}` : '';

  return `${localeStart.toFormat('HH:mm')}${startSuffix} — ${localeEnd.toFormat('HH:mm')}${endSuffix}`;
}

export function formatKyivDateLabel(value: string): string {
  const date = DateTime.fromISO(value, { zone: KYIV_TIME_ZONE });

  return date.isValid
    ? date.setLocale('uk').toFormat('d MMMM yyyy')
    : value;
}
