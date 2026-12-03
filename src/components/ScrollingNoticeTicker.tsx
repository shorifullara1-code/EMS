import type { CSSProperties } from 'react';
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  ChevronDown,
  ChevronUp,
  Megaphone,
} from 'lucide-react';
import type { NoticePriority, ScrollingNotice } from '../types/college';
import { formatDateShort } from '../utils/formatters';

interface ScrollingNoticeTickerProps {
  notices: ScrollingNotice[] | undefined;
  audience: 'teacher' | 'student';
  className?: string;
}

const PRIORITY_RANK: Record<NoticePriority, number> = {
  urgent: 0,
  important: 1,
  normal: 2,
};

function getPriorityChipClasses(priority: NoticePriority): string {
  switch (priority) {
    case 'urgent':
      return 'bg-rose-600 text-white';
    case 'important':
      return 'bg-amber-500 text-white';
    default:
      return 'bg-indigo-600 text-white';
  }
}

function getPriorityLabel(priority: NoticePriority): string {
  switch (priority) {
    case 'urgent':
      return 'URGENT';
    case 'important':
      return 'IMPORTANT';
    default:
      return 'NOTICE';
  }
}

export function ScrollingNoticeTicker({
  notices,
  audience,
  className = '',
}: ScrollingNoticeTickerProps) {
  const [expanded, setExpanded] = useState(false);

  const activeNotices = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return (notices ?? [])
      .filter((item) => {
        if (!item || !item.isActive) return false;
        if (item.expiresAt && item.expiresAt < today) return false;
        return item.target === audience || item.target === 'both';
      })
      .sort((a, b) => {
        const rankDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (rankDiff !== 0) return rankDiff;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [notices, audience]);

  const durationSec = useMemo(() => {
    const totalChars = activeNotices.reduce(
      (sum, item) => sum + item.title.length + item.message.length + 18,
      0
    );
    return Math.max(20, Math.min(80, Math.round(totalChars * 0.24)));
  }, [activeNotices]);

  if (activeNotices.length === 0) {
    return null;
  }

  const hasUrgent = activeNotices.some((n) => n.priority === 'urgent');
  const hasImportant = !hasUrgent && activeNotices.some((n) => n.priority === 'important');

  const containerStyle = hasUrgent
    ? 'border-rose-200 bg-rose-50/95 text-rose-950'
    : hasImportant
    ? 'border-amber-200 bg-amber-50/95 text-amber-950'
    : 'border-indigo-200 bg-indigo-50/95 text-slate-900';

  const leadBadgeStyle = hasUrgent
    ? 'bg-rose-600 text-white'
    : hasImportant
    ? 'bg-amber-600 text-white'
    : 'bg-indigo-600 text-white';

  const renderNoticeSequence = (copyKey: string) => (
    <div
      key={copyKey}
      className="flex min-w-[680px] sm:min-w-[920px] shrink-0 items-center gap-10 pr-10"
      aria-hidden={copyKey === 'copy-b'}
    >
      {activeNotices.map((item) => (
        <span key={`${copyKey}-${item.id}`} className="inline-flex items-center gap-2.5 whitespace-nowrap">
          <span
            className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ${getPriorityChipClasses(
              item.priority
            )}`}
          >
            {getPriorityLabel(item.priority)}
          </span>
          {item.title && (
            <span className="text-xs font-bold text-slate-900">
              {item.title}:
            </span>
          )}
          <span className="text-xs font-medium text-slate-800">{item.message}</span>
          <span className="text-[11px] text-slate-400">
            ({formatDateShort(item.updatedAt.slice(0, 10))})
          </span>
          <span className="text-slate-300" aria-hidden="true">
            •
          </span>
        </span>
      ))}
    </div>
  );

  return (
    <section className={`no-print ${className}`} aria-label="Campus scrolling notifications">
      <div
        className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 shadow-xs ${containerStyle}`}
      >
        <div
          className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase ${leadBadgeStyle}`}
        >
          {hasUrgent ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Megaphone className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>Notice</span>
        </div>

        <div className="campus-marquee-wrapper relative min-w-0 flex-1 overflow-hidden py-0.5">
          <div
            className="campus-marquee-track"
            style={{ '--marquee-duration': `${durationSec}s` } as CSSProperties}
          >
            {renderNoticeSequence('copy-a')}
            {renderNoticeSequence('copy-b')}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-white"
        >
          <BellRing className="h-3 w-3 text-indigo-600" />
          <span>{expanded ? 'Hide' : `All (${activeNotices.length})`}</span>
          {expanded ? (
            <ChevronUp className="h-3 w-3 text-slate-400" />
          ) : (
            <ChevronDown className="h-3 w-3 text-slate-400" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <p className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Active Notice Board ({activeNotices.length})
            </p>
            <span className="text-[11px] text-slate-500">
              {audience === 'teacher' ? 'Teacher & General Notices' : 'Student & General Notices'}
            </span>
          </div>
          <div className="space-y-2.5">
            {activeNotices.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${getPriorityChipClasses(
                        item.priority
                      )}`}
                    >
                      {getPriorityLabel(item.priority)}
                    </span>
                    <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      {item.target === 'both'
                        ? 'Teachers & Students'
                        : item.target === 'teacher'
                        ? 'Teachers Only'
                        : 'Students Only'}
                    </span>
                    {item.title && (
                      <h4 className="text-xs font-bold text-slate-900">{item.title}</h4>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Updated {formatDateShort(item.updatedAt.slice(0, 10))}
                    {item.expiresAt ? ` · Valid until ${formatDateShort(item.expiresAt)}` : ''}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">{item.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
