import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { DateTime } from 'luxon';
import { KYIV_TIME_ZONE, formatKyivDateLabel, getTodayInKyiv, isValidKyivDate } from '../utils/date-time';

interface DatePickerProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
}

const weekdays = [
  { short: 'Пн', full: 'Понеділок' },
  { short: 'Вт', full: 'Вівторок' },
  { short: 'Ср', full: 'Середа' },
  { short: 'Чт', full: 'Четвер' },
  { short: 'Пт', full: 'П’ятниця' },
  { short: 'Сб', full: 'Субота' },
  { short: 'Нд', full: 'Неділя' },
];

function getAnchorDate(value: string): DateTime {
  if (isValidKyivDate(value)) {
    return DateTime.fromISO(value, { zone: KYIV_TIME_ZONE });
  }

  return DateTime.now().setZone(KYIV_TIME_ZONE);
}

export default function DatePicker({ id, value, onChange }: DatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() =>
    getAnchorDate(value).startOf('month'),
  );
  const [focusedDate, setFocusedDate] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dayButtons = useRef(new Map<string, HTMLButtonElement>());

  const today = DateTime.now().setZone(KYIV_TIME_ZONE).toISODate() ?? '';
  const monthStart = visibleMonth.startOf('month');
  const calendarStart = monthStart.minus({ days: monthStart.weekday - 1 });
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const date = calendarStart.plus({ days: index });

    return {
      date,
      value: date.toISODate() ?? '',
    };
  });

  useEffect(() => {
    if (isOpen && focusedDate) {
      dayButtons.current.get(focusedDate)?.focus();
    }
  }, [focusedDate, isOpen, visibleMonth]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;

      if (
        target instanceof Node &&
        containerRef.current &&
        !containerRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  function openCalendar() {
    const anchorDate = getAnchorDate(value);
    const date = anchorDate.toISODate() ?? getTodayInKyiv();

    setVisibleMonth(anchorDate.startOf('month'));
    setFocusedDate(date);
    setIsOpen(true);
  }

  function moveFocus(date: DateTime) {
    const dateValue = date.toISODate();

    if (!dateValue) {
      return;
    }

    setFocusedDate(dateValue);

    if (
      date.month !== visibleMonth.month ||
      date.year !== visibleMonth.year
    ) {
      setVisibleMonth(date.startOf('month'));
    }
  }

  function handleDayKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    date: DateTime,
  ) {
    let nextDate: DateTime | undefined;

    switch (event.key) {
      case 'ArrowLeft':
        nextDate = date.minus({ days: 1 });
        break;
      case 'ArrowRight':
        nextDate = date.plus({ days: 1 });
        break;
      case 'ArrowUp':
        nextDate = date.minus({ days: 7 });
        break;
      case 'ArrowDown':
        nextDate = date.plus({ days: 7 });
        break;
      case 'Home':
        nextDate = date.minus({ days: date.weekday - 1 });
        break;
      case 'End':
        nextDate = date.plus({ days: 7 - date.weekday });
        break;
      case 'PageUp':
        nextDate = date.minus({ months: 1 });
        break;
      case 'PageDown':
        nextDate = date.plus({ months: 1 });
        break;
      default:
        return;
    }

    event.preventDefault();
    moveFocus(nextDate);
  }

  function selectDate(date: DateTime, dateValue: string) {
    if (!dateValue) {
      return;
    }

    onChange(dateValue);
    setIsOpen(false);
    triggerRef.current?.focus();
    setFocusedDate(date.toISODate() ?? dateValue);
  }

  const monthLabel = visibleMonth.setLocale('uk').toFormat('LLLL yyyy');
  const displayLabel = isValidKyivDate(value)
    ? formatKyivDateLabel(value)
    : 'Оберіть дату';

  return (
    <div
      className={`date-picker-control${isOpen ? ' date-picker-control--open' : ''}`}
      ref={containerRef}
    >
      <button
        aria-label={`День запису: ${displayLabel}`}
        aria-controls={`${id}-calendar`}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="date-picker-trigger"
        id={id}
        onClick={() => {
          if (isOpen) {
            setIsOpen(false);
          } else {
            openCalendar();
          }
        }}
        ref={triggerRef}
        type="button"
      >
        <span>{displayLabel}</span>
        <svg
          aria-hidden="true"
          className="calendar-icon"
          fill="none"
          viewBox="0 0 20 20"
        >
          <rect
            height="14"
            rx="2.2"
            stroke="currentColor"
            strokeWidth="1.5"
            width="15"
            x="2.5"
            y="4"
          />
          <path
            d="M6.5 2.75v2.5M13.5 2.75v2.5M2.75 8h14.5"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.5"
          />
        </svg>
      </button>

      {isOpen && (
        <div
          aria-label="Вибір дня запису"
          className="calendar-popover"
          id={`${id}-calendar`}
          role="dialog"
        >
          <div className="calendar-heading">
            <h3>{monthLabel}</h3>
            <div className="calendar-navigation">
              <button
                aria-label="Попередній місяць"
                className="calendar-nav-button"
                onClick={() => {
                  const previousMonth = visibleMonth.minus({ months: 1 });
                  setVisibleMonth(previousMonth);
                  setFocusedDate(previousMonth.startOf('month').toISODate() ?? '');
                }}
                type="button"
              >
                <svg aria-hidden="true" fill="none" viewBox="0 0 20 20">
                  <path
                    d="m12 4-6 6 6 6"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                  />
                </svg>
              </button>
              <button
                aria-label="Наступний місяць"
                className="calendar-nav-button"
                onClick={() => {
                  const nextMonth = visibleMonth.plus({ months: 1 });
                  setVisibleMonth(nextMonth);
                  setFocusedDate(nextMonth.startOf('month').toISODate() ?? '');
                }}
                type="button"
              >
                <svg aria-hidden="true" fill="none" viewBox="0 0 20 20">
                  <path
                    d="m8 4 6 6-6 6"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                  />
                </svg>
              </button>
            </div>
          </div>

          <div aria-hidden="true" className="calendar-weekdays">
            {weekdays.map((weekday) => (
              <span key={weekday.short} title={weekday.full}>
                {weekday.short}
              </span>
            ))}
          </div>

          <div
            aria-label="Дні місяця"
            className="calendar-grid"
            role="grid"
          >
            {Array.from({ length: 6 }, (_, weekIndex) => (
              <div className="calendar-week" key={weekIndex} role="row">
                {calendarDays
                  .slice(weekIndex * 7, weekIndex * 7 + 7)
                  .map(({ date, value: dateValue }) => {
                    const isSelected = dateValue === value;
                    const isToday = dateValue === today;
                    const isCurrentMonth =
                      date.month === visibleMonth.month &&
                      date.year === visibleMonth.year;
                    const dateLabel = date
                      .setLocale('uk')
                      .toFormat('EEEE, d MMMM yyyy');

                    return (
                      <div
                        aria-selected={isSelected}
                        key={dateValue}
                        role="gridcell"
                      >
                        <button
                          aria-current={isToday ? 'date' : undefined}
                          aria-label={dateLabel}
                          className={[
                            'calendar-day',
                            !isCurrentMonth && 'calendar-day--adjacent',
                            isToday && 'calendar-day--today',
                            isSelected && 'calendar-day--selected',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => selectDate(date, dateValue)}
                          onFocus={() => setFocusedDate(dateValue)}
                          onKeyDown={(event) => handleDayKeyDown(event, date)}
                          ref={(element) => {
                            if (element) {
                              dayButtons.current.set(dateValue, element);
                            } else {
                              dayButtons.current.delete(dateValue);
                            }
                          }}
                          tabIndex={dateValue === focusedDate ? 0 : -1}
                          type="button"
                        >
                          {date.day}
                        </button>
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
