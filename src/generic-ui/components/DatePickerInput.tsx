import React, { useState, useRef, useEffect } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface DatePickerInputProps {
  value?: string;
  onChange?: (val: string) => void;
  disabled?: boolean;
  error?: string;
  placeholder?: string;
  minYear?: number;
  maxYear?: number;
  accentColor?: string;
}

const CURRENT_YEAR = new Date().getFullYear();

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseIsoDate(val?: string): { year: number; month: number; day: number } | null {
  if (!val || typeof val !== 'string') return null;
  const match = val.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const check = new Date(year, month, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatIsoDate(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export const DatePickerInput: React.FC<DatePickerInputProps> = ({
  value,
  onChange,
  disabled = false,
  error,
  placeholder = 'YYYY-MM-DD',
  minYear = 1930,
  maxYear = CURRENT_YEAR + 15,
  accentColor = '#4f46e5',
}) => {
  const parsed = parseIsoDate(value);
  const now = new Date();
  const [isOpen, setIsOpen] = useState(false);
  const [viewYear, setViewYear] = useState<number>(parsed?.year ?? now.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(parsed?.month ?? now.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [value]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const years = [];
  for (let y = maxYear; y >= minYear; y--) {
    years.push(y);
  }

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      if (viewYear > minYear) {
        setViewMonth(11);
        setViewYear(viewYear - 1);
      }
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      if (viewYear < maxYear) {
        setViewMonth(0);
        setViewYear(viewYear + 1);
      }
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    onChange?.(formatIsoDate(viewYear, viewMonth, day));
    setIsOpen(false);
  };

  const displayFormatted = parsed
    ? new Date(parsed.year, parsed.month, parsed.day).toLocaleDateString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '';

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-2">
        {/* Direct type / display input */}
        <div className="relative flex-1">
          <input
            type="text"
            inputMode="numeric"
            value={value || ''}
            disabled={disabled}
            placeholder={`${placeholder} (or pick from calendar)`}
            onFocus={() => !disabled && setIsOpen(true)}
            onChange={(e) => {
              const nextVal = e.target.value;
              onChange?.(nextVal);
              const nextParsed = parseIsoDate(nextVal);
              if (nextParsed) {
                setViewYear(nextParsed.year);
                setViewMonth(nextParsed.month);
              }
            }}
            className={`w-full pl-10 pr-9 sm:pr-32 py-2.5 text-sm bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => !disabled && setIsOpen((prev) => !prev)}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
            title="Open Calendar"
            aria-label="Open Calendar"
          >
            <CalendarIcon className="w-4 h-4" />
          </button>

          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {displayFormatted && (
              <span
                className="hidden sm:inline text-[11px] font-semibold px-2 py-0.5 rounded-md border"
                style={{
                  color: accentColor,
                  backgroundColor: `${accentColor}12`,
                  borderColor: `${accentColor}30`,
                }}
              >
                {displayFormatted}
              </span>
            )}
            {value && !disabled && (
              <button
                type="button"
                onClick={() => onChange?.('')}
                className="p-1 text-slate-400 hover:text-rose-600 rounded-md hover:bg-slate-100 cursor-pointer"
                title="Clear date"
                aria-label="Clear date"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Calendar Popover with Instant Month & Year Dropdown Jump */}
      {isOpen && !disabled && (
        <div className="absolute left-0 mt-2 z-50 w-[min(20rem,calc(100vw-2.5rem))] bg-white border border-slate-200 rounded-2xl shadow-xl p-3 sm:p-3.5 animate-fade-in">
          {/* Quick Year + Month Controls */}
          <div className="flex items-center justify-between gap-1.5 mb-3">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                aria-label="Select month"
                className="flex-1 min-w-0 px-2 py-1.5 text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>

              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                aria-label="Select year"
                className="w-[74px] sm:w-20 shrink-0 px-1.5 sm:px-2 py-1.5 text-xs font-bold rounded-lg border focus:outline-none cursor-pointer"
                style={{
                  color: accentColor,
                  backgroundColor: `${accentColor}12`,
                  borderColor: `${accentColor}40`,
                }}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center mb-1">
            {WEEKDAYS.map((wd) => (
              <span key={wd} className="text-[10px] font-bold uppercase text-slate-400 py-1">
                {wd}
              </span>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {Array.from({ length: firstWeekday }).map((_, idx) => (
              <div key={`empty-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const isSelected =
                parsed?.year === viewYear &&
                parsed?.month === viewMonth &&
                parsed?.day === day;
              const isToday =
                now.getFullYear() === viewYear &&
                now.getMonth() === viewMonth &&
                now.getDate() === day;

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`h-8 w-full rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? 'text-white shadow-xs'
                      : isToday
                      ? 'border hover:opacity-90'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                  style={
                    isSelected
                      ? { backgroundColor: accentColor }
                      : isToday
                      ? { backgroundColor: `${accentColor}12`, color: accentColor, borderColor: `${accentColor}40` }
                      : undefined
                  }
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer Shortcuts */}
          <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-slate-100 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setViewYear(now.getFullYear());
                setViewMonth(now.getMonth());
                handleSelectDay(now.getDate());
              }}
              className="font-bold cursor-pointer hover:underline"
              style={{ color: accentColor }}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-slate-500 hover:text-slate-700 font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
