import { useMemo, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { zhCN } from 'react-day-picker/locale/zh-CN';
import 'react-day-picker/style.css';
import { FloatingPopover } from './floating.jsx';
import { Icon } from '../icons.jsx';

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

function subDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() - days);
  return startOfDay(next);
}

function formatCompactDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return `${m}/${d}`;
}

function dayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function DateRangeFilter({ range, onChange, label = '导入日期' }) {
  const [open, setOpen] = useState(false);

  const activeText = useMemo(() => {
    if (!range?.from) return label;
    const fromText = formatCompactDate(range.from);
    if (!range.to) return `${fromText} 起`;
    const toText = formatCompactDate(range.to);
    return fromText === toText ? fromText : `${fromText} – ${toText}`;
  }, [range, label]);

  const hasRange = Boolean(range?.from);

  function applyPreset(preset) {
    const today = new Date();
    if (preset === '7d') {
      onChange?.({ from: subDays(today, 6), to: endOfDay(today) });
    } else if (preset === '30d') {
      onChange?.({ from: subDays(today, 29), to: endOfDay(today) });
    } else if (preset === 'year') {
      onChange?.({ from: new Date(today.getFullYear(), 0, 1, 0, 0, 0, 0), to: endOfDay(today) });
    } else {
      onChange?.(undefined);
    }
    setOpen(false);
  }

  const trigger = (
    <button
      type="button"
      className="quiet icon-label ss-date-filter-trigger"
      aria-pressed={hasRange}
      data-active={hasRange || undefined}
      title={label}
    >
      <Icon name="calendar" />
      <span>{activeText}</span>
    </button>
  );

  return (
    <FloatingPopover
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      placement="bottom-start"
      className="ss-daypicker-popover"
    >
      <div className="ss-daypicker-wrap">
        <div className="ss-date-presets" role="group" aria-label="快捷时间范围">
          <button type="button" className="quiet" onClick={() => applyPreset('7d')}>近7天</button>
          <button type="button" className="quiet" onClick={() => applyPreset('30d')}>近30天</button>
          <button type="button" className="quiet" onClick={() => applyPreset('year')}>今年</button>
          <button type="button" className="quiet" onClick={() => applyPreset('clear')}>清除</button>
        </div>
        <DayPicker
          mode="range"
          locale={zhCN}
          selected={range}
          onSelect={next => onChange?.(next)}
          showOutsideDays
        />
      </div>
    </FloatingPopover>
  );
}

export function ReviewCalendar({ dueDates = [], selectedDate, onSelectDate }) {
  const validDates = useMemo(
    () =>
      dueDates
        .map(d => (d instanceof Date ? d : new Date(d)))
        .filter(d => !Number.isNaN(d.getTime())),
    [dueDates],
  );

  const countByDay = useMemo(() => {
    const map = new Map();
    for (const d of validDates) {
      const k = dayKey(d);
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [validDates]);

  const selectedCount = selectedDate instanceof Date && !Number.isNaN(selectedDate.getTime())
    ? countByDay.get(dayKey(selectedDate)) || 0
    : null;

  return (
    <div className="ss-daypicker-wrap ss-review-calendar">
      <DayPicker
        mode="single"
        locale={zhCN}
        selected={selectedDate}
        onSelect={onSelectDate}
        modifiers={{ hasDue: validDates }}
        modifiersClassNames={{ hasDue: 'ss-day-has-due' }}
        showOutsideDays
      />
      <div className="ss-review-calendar-foot muted">
        <span>待复习总计 {validDates.length} 项</span>
        {selectedCount !== null && <span> · 当日 {selectedCount} 项</span>}
      </div>
    </div>
  );
}
