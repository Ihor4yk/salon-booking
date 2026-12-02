import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  createAppointment,
  getAppointments,
  updateAppointmentStatus,
} from './api/appointments';
import { ApiError } from './api/client';
import { getMasters } from './api/masters';
import DatePicker from './components/DatePicker';
import TimeInput from './components/TimeInput';
import {
  createKyivDateTime,
  formatAppointmentTimeRange,
  formatKyivDateLabel,
  getTodayInKyiv,
  isValidKyivDate,
} from './utils/date-time';
import {
  formatPrice,
  formatStatus,
  getErrorPresentation,
  parsePriceCents,
  type ErrorPresentation,
} from './utils/formatting';
import type { Appointment, AppointmentStatus, Master } from './types/api';

type LoadState = 'idle' | 'loading' | 'ready' | 'error';
type AppointmentNotice = {
  tone: 'success' | 'cancelled';
  message: string;
};

interface InitialPageState {
  masterId: string;
  date: string;
  createdAppointmentId: string | null;
  appointmentError: 'APPOINTMENT_TIME_CONFLICT' | null;
  conflictingAppointmentId: string | null;
  hasAppointmentErrorParams: boolean;
}

type AppointmentRedirectOutcome =
  | { kind: 'created'; appointmentId: string }
  | { kind: 'conflict'; conflictingAppointmentId: string | undefined };

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string | null | undefined): value is string {
  return value !== null && value !== undefined && uuidPattern.test(value);
}

function readInitialPageState(): InitialPageState {
  const searchParams = new URLSearchParams(window.location.search);
  const masterId = searchParams.get('masterId');
  const date = searchParams.get('date');
  const rawCreatedAppointmentId = searchParams.get('createdAppointmentId');
  const createdAppointmentId = isUuid(rawCreatedAppointmentId)
    ? rawCreatedAppointmentId
    : null;
  const rawAppointmentError = searchParams.get('appointmentError');
  const appointmentError =
    createdAppointmentId === null &&
    rawAppointmentError === 'APPOINTMENT_TIME_CONFLICT'
      ? rawAppointmentError
      : null;
  const rawConflictingAppointmentId = searchParams.get(
    'conflictingAppointmentId',
  );

  return {
    masterId: isUuid(masterId) ? masterId : '',
    date: date && isValidKyivDate(date) ? date : getTodayInKyiv(),
    createdAppointmentId,
    appointmentError,
    conflictingAppointmentId:
      appointmentError && isUuid(rawConflictingAppointmentId)
        ? rawConflictingAppointmentId
        : null,
    hasAppointmentErrorParams:
      rawAppointmentError !== null || rawConflictingAppointmentId !== null,
  };
}

function redirectToAppointmentPage(
  masterId: string,
  date: string,
  outcome: AppointmentRedirectOutcome,
) {
  const redirectUrl = new URL(window.location.href);
  redirectUrl.searchParams.set('masterId', masterId);
  redirectUrl.searchParams.set('date', date);

  if (outcome.kind === 'created') {
    redirectUrl.searchParams.set(
      'createdAppointmentId',
      outcome.appointmentId,
    );
    redirectUrl.searchParams.delete('appointmentError');
    redirectUrl.searchParams.delete('conflictingAppointmentId');
  } else {
    redirectUrl.searchParams.delete('createdAppointmentId');
    redirectUrl.searchParams.set(
      'appointmentError',
      'APPOINTMENT_TIME_CONFLICT',
    );

    if (outcome.conflictingAppointmentId) {
      redirectUrl.searchParams.set(
        'conflictingAppointmentId',
        outcome.conflictingAppointmentId,
      );
    } else {
      redirectUrl.searchParams.delete('conflictingAppointmentId');
    }
  }

  window.location.assign(redirectUrl.toString());
}

export default function App() {
  const [initialPageState] = useState(readInitialPageState);
  const [masters, setMasters] = useState<Master[]>([]);
  const [selectedMasterId, setSelectedMasterId] = useState(
    initialPageState.masterId,
  );
  const [selectedDate, setSelectedDate] = useState(initialPageState.date);
  const [mastersLoading, setMastersLoading] = useState(true);
  const [mastersError, setMastersError] = useState<ErrorPresentation | null>(
    null,
  );
  const [mastersReload, setMastersReload] = useState(0);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [appointmentsState, setAppointmentsState] =
    useState<LoadState>('idle');
  const [appointmentsError, setAppointmentsError] =
    useState<ErrorPresentation | null>(null);
  const [appointmentsReload, setAppointmentsReload] = useState(0);
  const [appointmentNotice, setAppointmentNotice] =
    useState<AppointmentNotice | null>(null);
  const [actionError, setActionError] = useState<ErrorPresentation | null>(
    null,
  );
  const [pendingAppointmentId, setPendingAppointmentId] = useState<
    string | null
  >(null);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [price, setPrice] = useState('');
  const [formError, setFormError] = useState<ErrorPresentation | null>(() => {
    if (initialPageState.appointmentError !== 'APPOINTMENT_TIME_CONFLICT') {
      return null;
    }

    return getErrorPresentation(
      new ApiError(
        409,
        initialPageState.appointmentError,
        initialPageState.conflictingAppointmentId ?? undefined,
      ),
    );
  });
  const [formNotice, setFormNotice] = useState('');
  const [restoredAppointmentId, setRestoredAppointmentId] = useState(
    initialPageState.createdAppointmentId,
  );
  const [highlightedAppointmentId, setHighlightedAppointmentId] = useState<
    string | null
  >(null);
  const [submitting, setSubmitting] = useState(false);
  const submissionInProgress = useRef(false);

  useEffect(() => {
    if (!initialPageState.hasAppointmentErrorParams) {
      return;
    }

    const restoredUrl = new URL(window.location.href);
    restoredUrl.searchParams.delete('appointmentError');
    restoredUrl.searchParams.delete('conflictingAppointmentId');
    window.history.replaceState(
      window.history.state,
      '',
      `${restoredUrl.pathname}${restoredUrl.search}${restoredUrl.hash}`,
    );
  }, [initialPageState.hasAppointmentErrorParams]);

  useEffect(() => {
    const controller = new AbortController();
    setMastersLoading(true);
    setMastersError(null);

    getMasters(controller.signal)
      .then((loadedMasters) => {
        setMasters(loadedMasters);
        setSelectedMasterId((currentId) => {
          if (loadedMasters.some((master) => master.id === currentId)) {
            return currentId;
          }

          return loadedMasters[0]?.id ?? '';
        });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setMastersError(getErrorPresentation(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMastersLoading(false);
        }
      });

    return () => controller.abort();
  }, [mastersReload]);

  useEffect(() => {
    if (!selectedMasterId || !isValidKyivDate(selectedDate)) {
      setAppointments([]);
      setAppointmentsState('idle');
      setAppointmentsError(null);
      return;
    }

    const controller = new AbortController();
    setAppointmentsState('loading');
    setAppointmentsError(null);

    getAppointments(selectedMasterId, selectedDate, controller.signal)
      .then((loadedAppointments) => {
        setAppointments(loadedAppointments);
        setAppointmentsState('ready');
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setAppointmentsError(getErrorPresentation(error));
          setAppointmentsState('error');
        }
      });

    return () => controller.abort();
  }, [selectedMasterId, selectedDate, appointmentsReload]);

  useEffect(() => {
    if (appointmentsState !== 'ready' || !restoredAppointmentId) {
      return;
    }

    const appointmentExists = appointments.some(
      (appointment) => appointment.id === restoredAppointmentId,
    );

    if (!appointmentExists) {
      setAppointmentsError({
        message:
          'Запис створено, але його не знайдено у завантаженому розкладі. Спробуйте оновити список.',
      });
      setAppointmentsState('error');
      return;
    }

    setHighlightedAppointmentId(restoredAppointmentId);
    setFormNotice('Запис успішно створено.');
    setRestoredAppointmentId(null);

    const restoredUrl = new URL(window.location.href);
    restoredUrl.searchParams.delete('createdAppointmentId');
    restoredUrl.searchParams.delete('appointmentError');
    restoredUrl.searchParams.delete('conflictingAppointmentId');
    window.history.replaceState(
      window.history.state,
      '',
      `${restoredUrl.pathname}${restoredUrl.search}${restoredUrl.hash}`,
    );
  }, [appointments, appointmentsState, restoredAppointmentId]);

  useEffect(() => {
    if (!highlightedAppointmentId) {
      return;
    }

    const timeoutId = window.setTimeout(
      () => setHighlightedAppointmentId(null),
      8000,
    );

    return () => window.clearTimeout(timeoutId);
  }, [highlightedAppointmentId]);

  async function handleCreateAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submissionInProgress.current) {
      return;
    }

    setFormError(null);
    setFormNotice('');

    if (!selectedMasterId) {
      setFormError({ message: 'Спочатку оберіть майстра.' });
      return;
    }

    if (!isValidKyivDate(selectedDate)) {
      setFormError({ message: 'Оберіть коректну дату запису.' });
      return;
    }

    if (!startTime || !endTime || !price.trim()) {
      setFormError({ message: 'Заповніть час початку, завершення та ціну.' });
      return;
    }

    if (price.trim().startsWith('-')) {
      setFormError({ message: 'Ціна не може бути від’ємною.' });
      return;
    }

    const priceCents = parsePriceCents(price);

    if (priceCents === null) {
      setFormError({
        message:
          'Вкажіть ціну цілим числом гривень без копійок.',
      });
      return;
    }

    const startsAt = createKyivDateTime(selectedDate, startTime);
    const endsAt = createKyivDateTime(selectedDate, endTime);

    if (!startsAt || !endsAt) {
      setFormError({
        message:
          'Не вдалося визначити цей час у часовому поясі Києва. Перевірте дату й час.',
      });
      return;
    }

    if (endsAt.toMillis() <= startsAt.toMillis()) {
      setFormError({
        message: 'Час завершення має бути пізніше за час початку.',
      });
      return;
    }

    const startsAtIso = startsAt.toUTC().toISO();
    const endsAtIso = endsAt.toUTC().toISO();

    if (!startsAtIso || !endsAtIso) {
      setFormError({ message: 'Не вдалося підготувати дату й час запису.' });
      return;
    }

    submissionInProgress.current = true;
    setSubmitting(true);

    try {
      const createdAppointment = await createAppointment({
        masterId: selectedMasterId,
        startsAt: startsAtIso,
        endsAt: endsAtIso,
        priceCents,
      });

      if (!isUuid(createdAppointment.id)) {
        throw new Error('The API returned an invalid appointment identifier.');
      }

      redirectToAppointmentPage(selectedMasterId, selectedDate, {
        kind: 'created',
        appointmentId: createdAppointment.id,
      });
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.code === 'APPOINTMENT_TIME_CONFLICT'
      ) {
        redirectToAppointmentPage(selectedMasterId, selectedDate, {
          kind: 'conflict',
          conflictingAppointmentId: isUuid(error.conflictingAppointmentId)
            ? error.conflictingAppointmentId
            : undefined,
        });
        return;
      }

      setFormError(getErrorPresentation(error));
    } finally {
      submissionInProgress.current = false;
      setSubmitting(false);
    }
  }

  async function handleStatusChange(
    appointmentId: string,
    status: Extract<AppointmentStatus, 'done' | 'cancelled'>,
  ) {
    setPendingAppointmentId(appointmentId);
    setAppointmentNotice(null);
    setActionError(null);

    try {
      const updatedAppointment = await updateAppointmentStatus(
        appointmentId,
        status,
      );
      setAppointments((current) =>
        current.map((appointment) =>
          appointment.id === updatedAppointment.id
            ? updatedAppointment
            : appointment,
        ),
      );
      setAppointmentNotice({
        tone: status === 'done' ? 'success' : 'cancelled',
        message:
          status === 'done'
            ? 'Запис позначено як виконаний.'
            : 'Запис скасовано.',
      });
    } catch (error) {
      setActionError(getErrorPresentation(error));
    } finally {
      setPendingAppointmentId(null);
    }
  }

  const selectedMaster = masters.find(
    (master) => master.id === selectedMasterId,
  );
  const canCreateAppointment =
    !mastersLoading && Boolean(selectedMasterId) && isValidKyivDate(selectedDate);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a
          className="brand"
          href="/"
          aria-label="Salon Booking — Appointment Management — головна"
        >
          <span className="brand-mark" aria-hidden="true">
            SB
          </span>
          <span className="brand-copy">
            <span className="brand-name">Salon Booking</span>
            <h1 className="brand-subtitle">Appointment Management</h1>
          </span>
        </a>
        <span className="topbar-label">Панель салону</span>
      </header>

      <main className="page-shell">
        <section className="page-heading">
          <div>
            <p className="eyebrow">Щоденний розклад</p>
            <p className="page-description">
              Переглядайте й оновлюйте записи обраного салону.
            </p>
          </div>
          <div className="salon-indicator">
            <span className="status-dot" aria-hidden="true" />
            <span>Обраний салон</span>
          </div>
        </section>

        <div className="booking-filters">
          <div className="field">
            <label htmlFor="master-select">Майстер</label>
            <div className="select-control">
              <select
                id="master-select"
                value={selectedMasterId}
                onChange={(event) => {
                  setSelectedMasterId(event.target.value);
                  setAppointmentNotice(null);
                  setActionError(null);
                }}
                disabled={mastersLoading || masters.length === 0}
              >
                <option value="">
                  {mastersLoading
                    ? 'Завантаження майстрів…'
                    : 'Оберіть майстра'}
                </option>
                {masters.map((master) => (
                  <option key={master.id} value={master.id}>
                    {master.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="appointment-date">День запису</label>
            <DatePicker
              id="appointment-date"
              onChange={(date) => {
                setSelectedDate(date);
                setAppointmentNotice(null);
                setActionError(null);
              }}
              value={selectedDate}
            />
          </div>

          {mastersError && (
            <div
              className="feedback feedback--error booking-filters__error"
              role="alert"
            >
              <span>{mastersError.message}</span>
              <button
                className="text-button"
                type="button"
                onClick={() => setMastersReload((current) => current + 1)}
              >
                Спробувати ще
              </button>
            </div>
          )}
        </div>

        <div className="content-grid">
          <section className="panel appointments-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Розклад майстра</p>
                <h2>Записи на день</h2>
                <p className="panel-subtitle">
                  {selectedMaster?.name ?? 'Оберіть майстра'}
                  {isValidKyivDate(selectedDate)
                    ? ` · ${formatKyivDateLabel(selectedDate)}`
                    : ''}
                </p>
              </div>
              {appointmentsState === 'ready' && (
                <span className="count-badge">
                  {appointments.length}{' '}
                  {appointments.length === 1 ? 'запис' : 'записів'}
                </span>
              )}
            </div>

            {appointmentNotice && (
              <p
                className={`feedback feedback--${appointmentNotice.tone}`}
                role="status"
              >
                {appointmentNotice.message}
              </p>
            )}

            {actionError && (
              <div className="feedback feedback--error" role="alert">
                <span>{actionError.message}</span>
                <button
                  className="text-button feedback-action"
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setAppointmentsReload((current) => current + 1);
                  }}
                >
                  Оновити список
                </button>
              </div>
            )}

            {appointmentsState === 'loading' && (
              <div className="state-message" role="status">
                <span className="loader" aria-hidden="true" />
                Завантажуємо записи…
              </div>
            )}

            {appointmentsState === 'error' && appointmentsError && (
              <div className="empty-state empty-state--error" role="alert">
                <span className="empty-icon" aria-hidden="true">
                  !
                </span>
                <h3>{appointmentsError.message}</h3>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() =>
                    setAppointmentsReload((current) => current + 1)
                  }
                >
                  Оновити список
                </button>
              </div>
            )}

            {appointmentsState === 'idle' && !mastersError && (
              <div className="empty-state">
                <span className="empty-icon" aria-hidden="true">
                  ◷
                </span>
                <h3>
                  {mastersLoading
                    ? 'Завантажуємо майстрів…'
                    : masters.length === 0
                      ? 'Майстрів поки немає'
                      : 'Оберіть майстра та дату'}
                </h3>
                <p>
                  {masters.length === 0 && !mastersLoading
                    ? 'Щоб переглядати записи, додайте майстра до салону.'
                    : 'Після вибору фільтрів тут з’явиться розклад.'}
                </p>
              </div>
            )}

            {appointmentsState === 'ready' && appointments.length === 0 && (
              <div className="empty-state">
                <span className="empty-icon" aria-hidden="true">
                  ◷
                </span>
                <h3>На цю дату записів немає</h3>
                <p>Створіть новий запис у формі поруч.</p>
              </div>
            )}

            {appointmentsState === 'ready' && appointments.length > 0 && (
              <ul className="appointment-list">
                {appointments.map((appointment) => (
                  <li
                    className={[
                      'appointment-card',
                      appointment.status === 'cancelled' &&
                        'appointment-card--cancelled',
                      appointment.id === highlightedAppointmentId &&
                        'appointment-card--created',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    key={appointment.id}
                  >
                    <div className="appointment-time">
                      {formatAppointmentTimeRange(
                        appointment.startsAt,
                        appointment.endsAt,
                        selectedDate,
                      )}
                    </div>
                    <div className="appointment-details">
                      <span className="appointment-price">
                        {formatPrice(appointment.priceCents)}
                      </span>
                      <span
                        className={`status-pill status-pill--${appointment.status}`}
                      >
                        {formatStatus(appointment.status)}
                      </span>
                    </div>
                    {appointment.status === 'booked' && (
                      <div className="appointment-actions">
                        <button
                          className="complete-button"
                          type="button"
                          disabled={pendingAppointmentId !== null}
                          onClick={() =>
                                                void handleStatusChange(appointment.id, 'done')
                          }
                        >
                          {pendingAppointmentId === appointment.id
                            ? 'Зберігаємо…'
                            : 'Позначити виконаним'}
                        </button>
                        <button
                          className="cancel-button"
                          type="button"
                          disabled={pendingAppointmentId !== null}
                          onClick={() =>
                            void handleStatusChange(
                              appointment.id,
                              'cancelled',
                            )
                          }
                        >
                          Скасувати
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="panel form-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Новий запис</p>
                <h2>Додати до розкладу</h2>
              </div>
            </div>
            <p className="panel-subtitle form-context">
              {selectedMaster
                ? `Майстер: ${selectedMaster.name}`
                : 'Оберіть майстра у фільтрах вище'}
              {isValidKyivDate(selectedDate)
                ? ` · ${formatKyivDateLabel(selectedDate)}`
                : ''}
            </p>

            <form
              className="appointment-form"
              noValidate
              onSubmit={handleCreateAppointment}
            >
              <div className="form-row">
                <div className="field">
                  <label htmlFor="start-time">Початок</label>
                  <TimeInput
                    id="start-time"
                    onChange={setStartTime}
                    disabled={!canCreateAppointment || submitting}
                    pickerLabel="Відкрити вибір часу початку"
                    required
                    value={startTime}
                  />
                </div>
                <div className="field">
                  <label htmlFor="end-time">Завершення</label>
                  <TimeInput
                    id="end-time"
                    onChange={setEndTime}
                    disabled={!canCreateAppointment || submitting}
                    pickerLabel="Відкрити вибір часу завершення"
                    required
                    value={endTime}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="appointment-price">Ціна, грн</label>
                <div className="price-input">
                  <input
                    id="appointment-price"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={price}
                    onChange={(event) => setPrice(event.target.value)}
                    disabled={!canCreateAppointment || submitting}
                    required
                  />
                  <span aria-hidden="true">₴</span>
                </div>
              </div>

              {formError && (
                <div className="feedback feedback--error" role="alert">
                  <span>{formError.message}</span>
                </div>
              )}

              {formNotice && (
                <p className="feedback feedback--success" role="status">
                  {formNotice}
                </p>
              )}

              <button
                className="primary-button"
                type="submit"
                disabled={!canCreateAppointment || submitting}
              >
                {submitting ? (
                  'Створюємо запис…'
                ) : (
                  <>
                    <span aria-hidden="true">+</span>
                    Створити запис
                  </>
                )}
              </button>

              {!mastersLoading && masters.length === 0 && !mastersError && (
                <p className="form-unavailable">
                  Створення запису стане доступним після додавання майстра.
                </p>
              )}
            </form>
          </aside>
        </div>

        <footer className="page-footer">
          Час відображається за часовим поясом Europe/Kyiv
        </footer>
      </main>
    </div>
  );
}
