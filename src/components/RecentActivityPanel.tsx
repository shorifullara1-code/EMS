import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarCheck2,
  Clock,
  CreditCard,
  GraduationCap,
  Receipt,
  UserPlus,
} from 'lucide-react';
import {
  AttendanceRecord,
  CollegeClass,
  ExamConfig,
  FeeTransaction,
  NavTab,
  Student,
} from '../types/college';
import { formatDateShort, formatMoney } from '../utils/formatters';

export type ActivityCategory = 'all' | 'admission' | 'fee' | 'exam' | 'attendance';

interface RecentActivityItem {
  id: string;
  category: Exclude<ActivityCategory, 'all'>;
  timestampMs: number;
  dateLabel: string;
  timeLabel?: string;
  title: string;
  subtitle: string;
  categoryLabel: string;
  amountText?: string;
  actionLabel: string;
  onAction: () => void;
}

interface RecentActivityPanelProps {
  students: Student[];
  transactions: FeeTransaction[];
  exams: ExamConfig[];
  attendance: AttendanceRecord[];
  classMap: Map<string, CollegeClass>;
  studentMap: Map<string, Student>;
  currencySymbol: string;
  onNavigate: (tab: NavTab) => void;
  onOpenAdmission: () => void;
  onViewReceipt: (receipt: FeeTransaction) => void;
  onViewStudent: (student: Student) => void;
  onSelectClassRegister: (classId: string) => void;
}

const FILTER_OPTIONS: { id: ActivityCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'admission', label: 'Admissions' },
  { id: 'fee', label: 'Fees' },
  { id: 'exam', label: 'Exams' },
  { id: 'attendance', label: 'Attendance' },
];

function extractTimestampFromGeneratedId(id: string): number | null {
  const parts = id.split('_');
  if (parts.length < 2) return null;
  const parsed = Number.parseInt(parts[1], 36);
  if (!Number.isFinite(parsed)) return null;
  // Valid epoch ms between 2017 and 2050
  if (parsed >= 1_500_000_000_000 && parsed <= 2_500_000_000_000) {
    return parsed;
  }
  return null;
}

function parseDateAndTimeToMs(
  dateOrIso: string,
  timeStr?: string,
  fallbackId?: string
): { ms: number; dateStr: string; formattedTime?: string } {
  if (!dateOrIso) {
    const idMs = fallbackId ? extractTimestampFromGeneratedId(fallbackId) : null;
    const d = idMs ? new Date(idMs) : new Date(0);
    return {
      ms: idMs ?? 0,
      dateStr: idMs ? d.toISOString().slice(0, 10) : '',
    };
  }

  if (dateOrIso.includes('T')) {
    const parsedMs = Date.parse(dateOrIso);
    if (!Number.isNaN(parsedMs)) {
      const d = new Date(parsedMs);
      return {
        ms: parsedMs,
        dateStr: new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Dhaka',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(d),
        formattedTime: new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Dhaka',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }).format(d),
      };
    }
  }

  const dateOnly = dateOrIso.slice(0, 10);

  if (timeStr) {
    const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if (match) {
      let hours = Number.parseInt(match[1], 10);
      const minutes = Number.parseInt(match[2], 10);
      const meridiem = match[3]?.toUpperCase();
      if (meridiem === 'PM' && hours < 12) hours += 12;
      if (meridiem === 'AM' && hours === 12) hours = 0;
      const paddedH = String(hours).padStart(2, '0');
      const paddedM = String(minutes).padStart(2, '0');
      const ms = Date.parse(`${dateOnly}T${paddedH}:${paddedM}:00+06:00`);
      if (!Number.isNaN(ms)) {
        return { ms, dateStr: dateOnly, formattedTime: timeStr.trim() };
      }
    }
  }

  if (fallbackId) {
    const idMs = extractTimestampFromGeneratedId(fallbackId);
    if (idMs !== null) {
      const idDateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(idMs));
      if (idDateStr === dateOnly) {
        return {
          ms: idMs,
          dateStr: dateOnly,
          formattedTime: new Intl.DateTimeFormat('en-US', {
            timeZone: 'Asia/Dhaka',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          }).format(new Date(idMs)),
        };
      }
    }
  }

  const middayMs = Date.parse(`${dateOnly}T12:00:00`);
  return {
    ms: Number.isNaN(middayMs) ? 0 : middayMs,
    dateStr: dateOnly,
  };
}

function getCategoryIcon(category: Exclude<ActivityCategory, 'all'>) {
  switch (category) {
    case 'admission':
      return {
        Icon: UserPlus,
        containerClass: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100',
        labelClass: 'text-indigo-700',
      };
    case 'fee':
      return {
        Icon: CreditCard,
        containerClass: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100',
        labelClass: 'text-emerald-700',
      };
    case 'exam':
      return {
        Icon: GraduationCap,
        containerClass: 'bg-violet-50 text-violet-600 ring-1 ring-violet-100',
        labelClass: 'text-violet-700',
      };
    case 'attendance':
      return {
        Icon: CalendarCheck2,
        containerClass: 'bg-amber-50 text-amber-700 ring-1 ring-amber-100',
        labelClass: 'text-amber-700',
      };
  }
}

export function RecentActivityPanel({
  students,
  transactions,
  exams,
  attendance,
  classMap,
  studentMap,
  currencySymbol,
  onNavigate,
  onOpenAdmission,
  onViewReceipt,
  onViewStudent,
  onSelectClassRegister,
}: RecentActivityPanelProps) {
  const [activeFilter, setActiveFilter] = useState<ActivityCategory>('all');
  const [showAll, setShowAll] = useState(false);

  const timelineItems = useMemo(() => {
    const items: RecentActivityItem[] = [];

    for (const stu of students) {
      const cls = classMap.get(stu.classId);
      const parsed = parseDateAndTimeToMs(stu.admissionDate, undefined, stu.id);
      items.push({
        id: `adm-${stu.id}`,
        category: 'admission',
        timestampMs: parsed.ms,
        dateLabel: formatDateShort(parsed.dateStr),
        timeLabel: parsed.formattedTime,
        title: stu.name,
        subtitle: `ID ${stu.studentCode} · ${cls?.code ?? cls?.name ?? 'Class'} · Sec ${stu.section} · Roll ${stu.rollNo}`,
        categoryLabel: 'New Admission',
        actionLabel: 'Profile',
        onAction: () => onViewStudent(stu),
      });
    }

    for (const txn of transactions) {
      const stu = studentMap.get(txn.studentId);
      const cls = stu ? classMap.get(stu.classId) : undefined;
      const parsed = parseDateAndTimeToMs(txn.paidAt, txn.paidTime, txn.id);
      items.push({
        id: `fee-${txn.id}`,
        category: 'fee',
        timestampMs: parsed.ms,
        dateLabel: formatDateShort(parsed.dateStr),
        timeLabel: parsed.formattedTime,
        title: stu?.name ?? 'Student',
        subtitle: `${txn.invoiceTitle} · ${txn.paymentMethod} · #${txn.receiptNo}${
          cls ? ` · ${cls.code}` : ''
        }`,
        categoryLabel: 'Fee Collected',
        amountText: `+${formatMoney(txn.amountPaid, currencySymbol)}`,
        actionLabel: 'Receipt',
        onAction: () => onViewReceipt(txn),
      });
    }

    for (const ex of exams) {
      const seatedCount = ex.rooms.reduce((sum, r) => sum + r.allocations.length, 0);
      const isPublished = Boolean(ex.isPublished && ex.publishedAt);
      const targetIso = isPublished && ex.publishedAt ? ex.publishedAt : ex.createdAt;
      const parsed = parseDateAndTimeToMs(targetIso, undefined, ex.id);

      items.push({
        id: `ex-${ex.id}`,
        category: 'exam',
        timestampMs: parsed.ms,
        dateLabel: formatDateShort(parsed.dateStr),
        timeLabel: parsed.formattedTime,
        title: ex.name,
        subtitle: `${ex.academicYear} · ${ex.subjects.length} subjects · ${ex.rooms.length} rooms · ${seatedCount} seated`,
        categoryLabel: isPublished ? 'Results Published' : 'Exam Updated',
        actionLabel: 'Open',
        onAction: () => onNavigate('exams'),
      });
    }

    for (const rec of attendance) {
      const cls = classMap.get(rec.classId);
      const values = Object.values(rec.entries);
      if (values.length === 0) continue;
      const presentCount = values.filter((v) => v === 'present' || v === 'late').length;
      const parsed = parseDateAndTimeToMs(rec.updatedAt || rec.date);
      items.push({
        id: `att-${rec.id}`,
        category: 'attendance',
        timestampMs: parsed.ms,
        dateLabel: formatDateShort(rec.date),
        timeLabel: parsed.formattedTime,
        title: `${cls?.name ?? 'Class'} · Section ${rec.section}`,
        subtitle: `${presentCount} of ${values.length} marked present or late`,
        categoryLabel: 'Attendance Taken',
        actionLabel: 'Register',
        onAction: () => onSelectClassRegister(rec.classId),
      });
    }

    return items.sort((a, b) => b.timestampMs - a.timestampMs);
  }, [
    students,
    transactions,
    exams,
    attendance,
    classMap,
    studentMap,
    currencySymbol,
    onViewStudent,
    onViewReceipt,
    onNavigate,
    onSelectClassRegister,
  ]);

  const filteredItems = useMemo(() => {
    if (activeFilter === 'all') return timelineItems;
    return timelineItems.filter((item) => item.category === activeFilter);
  }, [timelineItems, activeFilter]);

  const visibleLimit = showAll ? 15 : 6;
  const visibleItems = filteredItems.slice(0, visibleLimit);

  const viewAllTarget: NavTab =
    activeFilter === 'fee'
      ? 'fees'
      : activeFilter === 'admission'
      ? 'admissions'
      : activeFilter === 'exam'
      ? 'exams'
      : activeFilter === 'attendance'
      ? 'register'
      : 'fees';

  const viewAllLabel =
    activeFilter === 'fee'
      ? 'Fee Ledger'
      : activeFilter === 'admission'
      ? 'Admissions'
      : activeFilter === 'exam'
      ? 'Exam Desk'
      : activeFilter === 'attendance'
      ? 'Class Register'
      : 'Fee Ledger';

  return (
    <section
      className="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs lg:col-span-5"
      aria-label="Recent Activity"
    >
      {/* Header & Filter Controls */}
      <div className="border-b border-slate-200 bg-gradient-to-r from-indigo-50/50 via-white to-sky-50/40 px-6 py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Recent Activity
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Latest admissions, fee receipts, exams, and attendance updates
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(viewAllTarget)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 transition-colors hover:text-indigo-800 whitespace-nowrap shrink-0"
          >
            {viewAllLabel}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div
          className="mt-3 flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1"
          role="tablist"
          aria-label="Filter recent activity"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = activeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveFilter(opt.id);
                  setShowAll(false);
                }}
                className={`flex-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chronological Timeline List */}
      <div className="flex-1 px-6">
        {visibleItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Clock className="h-7 w-7 text-slate-300" />
            <p className="mt-2.5 text-sm font-semibold text-slate-800">
              No recent activity recorded yet
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              {activeFilter === 'admission'
                ? 'Admit a student to see enrollment updates appear here.'
                : activeFilter === 'fee'
                ? 'Collect a student fee to view recent receipts chronologically.'
                : activeFilter === 'exam'
                ? 'Create or publish an exam schedule to track exam updates.'
                : activeFilter === 'attendance'
                ? 'Save daily class attendance to log register updates.'
                : 'New admissions, fee payments, exams, and attendance updates will appear here in chronological order.'}
            </p>
            <button
              type="button"
              onClick={() => {
                if (activeFilter === 'admission' || activeFilter === 'all') {
                  onOpenAdmission();
                } else {
                  onNavigate(viewAllTarget);
                }
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              {activeFilter === 'fee'
                ? 'Collect Fee'
                : activeFilter === 'exam'
                ? 'Schedule Exam'
                : activeFilter === 'attendance'
                ? 'Open Register'
                : 'New Admission'}
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibleItems.map((item) => {
              const { Icon, containerClass, labelClass } = getCategoryIcon(item.category);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={item.onAction}
                    className="group flex w-full items-start justify-between gap-3 py-3.5 text-left transition-colors hover:bg-indigo-50/40 -mx-2 px-2 rounded-lg"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${containerClass}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] font-medium text-slate-500">
                          <span className={`font-semibold ${labelClass}`}>
                            {item.categoryLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {item.dateLabel}
                            {item.timeLabel ? `, ${item.timeLabel}` : ''}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs font-semibold text-slate-900 group-hover:text-indigo-700">
                          {item.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end justify-center gap-1 pt-0.5">
                      {item.amountText && (
                        <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
                          {item.amountText}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 transition-colors group-hover:text-indigo-600 whitespace-nowrap">
                        {item.category === 'fee' && <Receipt className="h-3 w-3" />}
                        {item.actionLabel}
                        <ArrowUpRight className="h-3 w-3" />
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer Toggle when more history exists */}
      {filteredItems.length > 6 && (
        <div className="flex items-center justify-between border-t border-slate-100 px-6 py-3 text-xs text-slate-500">
          <span className="font-mono tabular-nums">
            Showing {visibleItems.length} of {filteredItems.length}
          </span>
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="font-semibold text-indigo-600 transition-colors hover:text-indigo-800 whitespace-nowrap"
          >
            {showAll ? 'Show Less' : 'Show More'}
          </button>
        </div>
      )}
    </section>
  );
}
