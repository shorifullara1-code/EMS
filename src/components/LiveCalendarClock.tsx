import { useEffect, useState } from 'react';
import { Calendar, Clock } from 'lucide-react';
import { BD_TIME_ZONE, getBdNow, getBdTodayIsoDate } from '../utils/smsService';

export function LiveCalendarClock() {
  const [now, setNow] = useState<Date>(() => getBdNow());

  useEffect(() => {
    const timer = setInterval(() => setNow(getBdNow()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeString = new Intl.DateTimeFormat('en-US', {
    timeZone: BD_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(now);

  const dateString = new Intl.DateTimeFormat('en-US', {
    timeZone: BD_TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(now);

  const [yearStr, monthStr, dayStr] = getBdTodayIsoDate(now).split('-');
  const year = Number(yearStr);
  const month = Number(monthStr) - 1;
  const todayDate = Number(dayStr);

  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const monthNames = [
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

  const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  const calendarCells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfMonth; i++) {
    calendarCells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push(d);
  }

  return (
    <div className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/25">
            <Clock className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-lg font-bold tracking-wide text-white tabular-nums">
              {timeString}
            </p>
            <p className="truncate text-[11px] font-medium text-indigo-200/80">
              {dateString} · BST
            </p>
          </div>
        </div>

        <Calendar className="h-4 w-4 shrink-0 text-indigo-300/70" aria-hidden="true" />
      </div>

      <div className="px-5 py-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="font-display text-xs font-bold tracking-wide text-indigo-100">
            {monthNames[month]} {year}
          </h3>
          <span className="font-mono text-[11px] font-semibold text-cyan-300 tabular-nums">
            Day {todayDate}
          </span>
        </div>

        <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-indigo-300/75 uppercase">
          {weekdays.map((w, idx) => (
            <span key={w} className={idx === 0 ? 'text-rose-300' : ''}>
              {w}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {calendarCells.map((day, idx) => {
            if (day === null) {
              return <div key={`empty-${idx}`} className="h-6 w-6" />;
            }
            const isToday = day === todayDate;
            return (
              <div
                key={`day-${day}`}
                className={`mx-auto flex h-6 w-6 items-center justify-center rounded-md font-mono text-[11px] tabular-nums transition-colors ${
                  isToday
                    ? 'bg-gradient-to-br from-indigo-500 to-cyan-500 font-bold text-white shadow-sm ring-1 ring-cyan-300/60'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {day}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
