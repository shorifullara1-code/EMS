import { useEffect, useState } from 'react';
import { Calendar, Clock } from 'lucide-react';

export function LiveCalendarClock() {
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeString = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const dateString = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const year = now.getFullYear();
  const month = now.getMonth();
  const todayDate = now.getDate();

  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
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
    <div className="overflow-hidden rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-900 via-indigo-950 to-slate-900 text-white shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-800/60 bg-indigo-950/70 px-5 py-4 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/30">
            <Clock className="h-5 w-5 animate-pulse" />
          </span>
          <div>
            <p className="font-mono text-xl font-extrabold tracking-wider text-white tabular-nums">
              {timeString}
            </p>
            <p className="text-[11px] font-medium text-indigo-300">
              {dateString}
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 rounded-xl bg-indigo-800/40 px-3 py-1.5 text-xs font-semibold text-indigo-200 ring-1 ring-indigo-700/50">
          <Calendar className="h-3.5 w-3.5 text-indigo-400" />
          <span>Live Academic Calendar</span>
        </div>
      </div>

      <div className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-base font-bold text-white">
            {monthNames[month]} {year}
          </h3>
          <span className="rounded-full bg-indigo-500/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-300 uppercase">
            Today
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-indigo-400 uppercase mb-2">
          {weekdays.map((w, idx) => (
            <span key={w} className={idx === 0 ? 'text-rose-400' : ''}>
              {w}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {calendarCells.map((day, idx) => {
            if (day === null) {
              return <div key={`empty-${idx}`} className="h-7 w-7" />;
            }
            const isToday = day === todayDate;
            return (
              <div
                key={`day-${day}`}
                className={`flex h-7 w-7 items-center justify-center mx-auto rounded-lg font-mono text-xs transition-colors ${
                  isToday
                    ? 'bg-indigo-500 font-extrabold text-white shadow-md ring-2 ring-indigo-300'
                    : 'text-slate-300 hover:bg-indigo-800/50 hover:text-white'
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
