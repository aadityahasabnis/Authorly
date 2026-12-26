/**
 * Shared Compact Time Picker Form
 * Eliminates the ~190-line duplicate TimePicker JSX inside Toolbar.tsx.
 */
import React from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Circle } from 'lucide-react';

export interface TimePickerValue {
  hour: number;
  minute: number;
  period: 'AM' | 'PM';
  timezone: string;
}

export interface TimePickerFormProps {
  value: TimePickerValue;
  onChange: (next: TimePickerValue) => void;
  onSubmit: () => void;
  submitLabel: string;
}

const TIMEZONES = [
  { value: 'IST', label: 'IST - India' },
  { value: 'UTC', label: 'UTC - Universal' },
  { value: 'EST', label: 'EST - Eastern' },
  { value: 'PST', label: 'PST - Pacific' },
  { value: 'CST', label: 'CST - Central' },
  { value: 'JST', label: 'JST - Japan' },
] as const;

export const TimePickerForm: React.FC<TimePickerFormProps> = ({
  value,
  onChange,
  onSubmit,
  submitLabel,
}) => {
  const stepHour = (delta: number) => {
    const nextHour =
      delta > 0 ? (value.hour === 12 ? 1 : value.hour + 1) : value.hour === 1 ? 12 : value.hour - 1;
    onChange({ ...value, hour: nextHour });
  };

  const stepMinute = (delta: number) => {
    onChange({ ...value, minute: (value.minute + delta + 60) % 60 });
  };

  const handleSetNow = () => {
    const now = new Date();
    const rawHour = now.getHours();
    onChange({
      ...value,
      hour: rawHour % 12 || 12,
      minute: now.getMinutes(),
      period: rawHour >= 12 ? 'PM' : 'AM',
    });
  };

  return (
    <div className="cb-time-picker-compact">
      <div className="cb-time-input-group-compact">
        <div className="cb-time-input-box-compact">
          <input
            type="text"
            inputMode="numeric"
            maxLength={2}
            aria-label="Hour"
            value={String(value.hour).padStart(2, '0')}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/\D/g, '');
              const num = parseInt(cleaned, 10);
              if (cleaned === '') onChange({ ...value, hour: 12 });
              else if (num >= 1 && num <= 12) onChange({ ...value, hour: num });
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                stepHour(1);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                stepHour(-1);
              }
            }}
            onFocus={(e) => e.target.select()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="cb-time-input-compact"
          />
          <div className="cb-time-arrows-compact">
            <button
              type="button"
              onClick={() => stepHour(1)}
              className="cb-time-arrow-compact"
              aria-label="Increment hour"
            >
              <ChevronUp size={10} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => stepHour(-1)}
              className="cb-time-arrow-compact"
              aria-label="Decrement hour"
            >
              <ChevronDown size={10} aria-hidden="true" />
            </button>
          </div>
        </div>

        <span className="cb-time-colon-compact">:</span>

        <div className="cb-time-input-box-compact">
          <input
            type="text"
            inputMode="numeric"
            maxLength={2}
            aria-label="Minute"
            value={String(value.minute).padStart(2, '0')}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/\D/g, '');
              const num = parseInt(cleaned, 10);
              if (cleaned === '') onChange({ ...value, minute: 0 });
              else if (num >= 0 && num <= 59) onChange({ ...value, minute: num });
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                stepMinute(1);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                stepMinute(-1);
              }
            }}
            onFocus={(e) => e.target.select()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="cb-time-input-compact"
          />
          <div className="cb-time-arrows-compact">
            <button
              type="button"
              onClick={() => stepMinute(1)}
              className="cb-time-arrow-compact"
              aria-label="Increment minute"
            >
              <ChevronUp size={10} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => stepMinute(-1)}
              className="cb-time-arrow-compact"
              aria-label="Decrement minute"
            >
              <ChevronDown size={10} aria-hidden="true" />
            </button>
          </div>
        </div>

        <button
          type="button"
          className="cb-time-period-compact"
          onClick={() => onChange({ ...value, period: value.period === 'AM' ? 'PM' : 'AM' })}
          aria-label="Toggle AM or PM"
        >
          {value.period}
        </button>

        <button
          type="button"
          className="cb-time-now-icon-compact"
          onClick={handleSetNow}
          title="Set current time"
          aria-label="Set current time"
        >
          <Circle size={6} fill="currentColor" className="cb-pulse-dot" aria-hidden="true" />
        </button>
      </div>

      <div className="cb-time-bottom-row">
        <select
          className="cb-time-zone-compact"
          aria-label="Timezone"
          value={value.timezone}
          onChange={(e) => onChange({ ...value, timezone: e.target.value })}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {TIMEZONES.map((tz) => (
            <option key={tz.value} value={tz.value}>
              {tz.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="cb-time-insert-icon-compact"
          onClick={onSubmit}
          title={submitLabel}
          aria-label={submitLabel}
        >
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
