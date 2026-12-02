import { useRef, type MouseEvent } from 'react';

interface TimeInputProps {
  id: string;
  value: string;
  pickerLabel: string;
  disabled: boolean;
  required: boolean;
  onChange: (value: string) => void;
}

function openTimePicker(input: HTMLInputElement | null) {
  if (!input) {
    return;
  }

  if (typeof input.showPicker === 'function') {
    try {
      input.showPicker();
      return;
    } catch {
      input.focus();
      return;
    }
  }

  input.focus();
}

export default function TimeInput({
  id,
  value,
  pickerLabel,
  disabled,
  required,
  onChange,
}: TimeInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function handleInputClick(event: MouseEvent<HTMLInputElement>) {
    if (typeof event.currentTarget.showPicker === 'function') {
      event.preventDefault();
      openTimePicker(event.currentTarget);
    }
  }

  return (
    <div className="time-input-control">
      <input
        id={id}
        onChange={(event) => onChange(event.target.value)}
        onClick={handleInputClick}
        ref={inputRef}
        required={required}
        type="time"
        value={value}
        disabled={disabled}
      />
      <button
        aria-label={pickerLabel}
        className="time-picker-button"
        disabled={disabled}
        onClick={() => openTimePicker(inputRef.current)}
        type="button"
      >
        <svg aria-hidden="true" fill="none" viewBox="0 0 20 20">
          <circle
            cx="10"
            cy="10"
            r="7"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M10 6v4l2.5 1.5"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
          />
        </svg>
      </button>
    </div>
  );
}
