import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  FileText,
  Printer,
  Search,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  CollegeClass,
  CollegeSettings,
  ExamConfig,
  FeeInvoice,
  FeeTransaction,
  Student,
} from '../types/college';
import {
  CLASS_COLOR_STYLES,
  formatDateShort,
  formatMoney,
  getInvoiceDueAmount,
  getInvoiceNetAmount,
} from '../utils/formatters';

interface StudentLookupViewProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  settings: CollegeSettings;
  selectedStudentId: string | null;
  initialSearchQuery?: string;
  getStudentFinancials: (studentId: string) => {
    invoices: FeeInvoice[];
    totalBilled: number;
    totalDiscount: number;
    netBilled: number;
    totalPaid: number;
    totalDue: number;
  };
  getStudentAttendanceStats: (studentId: string) => {
    present: number;
    absent: number;
    late: number;
    totalDays: number;
    rate: number;
  };
  transactions: FeeTransaction[];
  exams?: ExamConfig[];
  attendance?: AttendanceRecord[];
  readOnly?: boolean;
  canGoBack?: boolean;
  onBack?: () => void;
  onSelectStudent: (studentId: string | null) => void;
  onCollectFee: (studentId: string) => void;
  onEditStudent: (student: Student) => void;
  onViewReceipt: (receipt: FeeTransaction) => void;
  onMarkAttendance?: (
    date: string,
    classId: string,
    section: string,
    studentId: string,
    status: AttendanceStatus
  ) => void;
}

type SectionTab = 'all' | 'attendance' | 'results' | 'fees';

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekdayLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { weekday: 'short' });
}

function computeGradeAndGpa(percentage: number): { grade: string; gpa: number } {
  if (percentage >= 80) return { grade: 'A+', gpa: 5.0 };
  if (percentage >= 70) return { grade: 'A', gpa: 4.0 };
  if (percentage >= 60) return { grade: 'A-', gpa: 3.5 };
  if (percentage >= 50) return { grade: 'B', gpa: 3.0 };
  if (percentage >= 40) return { grade: 'C', gpa: 2.0 };
  if (percentage >= 33) return { grade: 'D', gpa: 1.0 };
  return { grade: 'F', gpa: 0.0 };
}

export function StudentLookupView({
  students,
  classes,
  classMap,
  settings,
  selectedStudentId,
  initialSearchQuery = '',
  getStudentFinancials,
  getStudentAttendanceStats,
  transactions,
  exams = [],
  attendance = [],
  readOnly = false,
  canGoBack = false,
  onBack,
  onSelectStudent,
  onCollectFee,
  onEditStudent,
  onViewReceipt,
  onMarkAttendance,
}: StudentLookupViewProps) {
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [classFilter, setClassFilter] = useState<string>('all');
  const [sectionTab, setSectionTab] = useState<SectionTab>('all');
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState<'all' | AttendanceStatus>(
    'all'
  );
  const [attendanceMonthFilter, setAttendanceMonthFilter] = useState<string>('all');

  useEffect(() => {
    if (initialSearchQuery && !selectedStudentId) {
      setSearchQuery(initialSearchQuery);
    }
  }, [initialSearchQuery, selectedStudentId]);

  const matchedStudents = useMemo(() => {
    const raw = searchQuery.trim().toLowerCase();
    const digitsOnly = raw.replace(/\D/g, '');

    return students
      .filter((stu) => {
        if (classFilter !== 'all' && stu.classId !== classFilter) return false;
        if (!raw) return true;
        if (stu.studentCode.toLowerCase().includes(raw)) return true;
        if (stu.name.toLowerCase().includes(raw)) return true;
        if (String(stu.rollNo).includes(raw)) return true;
        if (stu.phone.toLowerCase().includes(raw)) return true;
        if (stu.guardianPhone.toLowerCase().includes(raw)) return true;
        if (digitsOnly.length >= 3) {
          const stuDigits = stu.phone.replace(/\D/g, '');
          const guardDigits = stu.guardianPhone.replace(/\D/g, '');
          if (stuDigits.includes(digitsOnly) || guardDigits.includes(digitsOnly)) {
            return true;
          }
        }
        return false;
      })
      .sort((a, b) => {
        if (raw) {
          const aExact = a.studentCode.toLowerCase() === raw ? 0 : 1;
          const bExact = b.studentCode.toLowerCase() === raw ? 0 : 1;
          if (aExact !== bExact) return aExact - bExact;
        }
        return a.rollNo - b.rollNo;
      });
  }, [students, classFilter, searchQuery]);

  const selectedStudent = useMemo(
    () => (selectedStudentId ? students.find((s) => s.id === selectedStudentId) ?? null : null),
    [students, selectedStudentId]
  );

  const collegeClass = selectedStudent ? classMap.get(selectedStudent.classId) : undefined;
  const financials = useMemo(
    () =>
      selectedStudent
        ? getStudentFinancials(selectedStudent.id)
        : {
            invoices: [],
            totalBilled: 0,
            totalDiscount: 0,
            netBilled: 0,
            totalPaid: 0,
            totalDue: 0,
          },
    [selectedStudent, getStudentFinancials]
  );
  const attendanceStats = useMemo(
    () =>
      selectedStudent
        ? getStudentAttendanceStats(selectedStudent.id)
        : { present: 0, absent: 0, late: 0, totalDays: 0, rate: 0 },
    [selectedStudent, getStudentAttendanceStats]
  );

  const studentExams = useMemo(() => {
    if (!selectedStudent) return [];
    return exams
      .filter((ex) => ex.classIds.length === 0 || ex.classIds.includes(selectedStudent.classId))
      .map((ex) => {
        const stuMarks = ex.marks?.[selectedStudent.id] ?? {};
        let totalObtained = 0;
        let totalFull = 0;
        let enteredCount = 0;
        let failedCount = 0;

        const subjectRows = ex.subjects.map((sub) => {
          const full = sub.fullMarks ?? 100;
          const pass = sub.passMarks ?? 33;
          const raw = stuMarks[sub.id];
          const hasMark = typeof raw === 'number' && !Number.isNaN(raw);
          totalFull += full;
          if (hasMark) {
            enteredCount += 1;
            totalObtained += raw;
            if (raw < pass) failedCount += 1;
          }
          const pct = hasMark && full > 0 ? (raw / full) * 100 : 0;
          const isPass = hasMark && raw >= pass;
          const { grade } = hasMark
            ? isPass
              ? computeGradeAndGpa(pct)
              : { grade: 'F' }
            : { grade: '—' };

          return {
            subject: sub,
            full,
            pass,
            obtained: hasMark ? raw : null,
            isPass,
            grade,
          };
        });

        const percentage = totalFull > 0 ? (totalObtained / totalFull) * 100 : 0;
        const { grade, gpa } =
          enteredCount > 0 && failedCount === 0
            ? computeGradeAndGpa(percentage)
            : { grade: failedCount > 0 ? 'F' : '—', gpa: 0 };

        return {
          exam: ex,
          subjectRows,
          totalObtained,
          totalFull,
          enteredCount,
          failedCount,
          percentage,
          grade,
          gpa,
          overallStatus:
            enteredCount === 0
              ? ('Pending' as const)
              : failedCount === 0 && enteredCount === ex.subjects.length
              ? ('Passed' as const)
              : failedCount > 0
              ? ('Failed' as const)
              : ('Partial' as const),
        };
      });
  }, [exams, selectedStudent]);

  const studentTxns = useMemo(
    () => (selectedStudent ? transactions.filter((t) => t.studentId === selectedStudent.id) : []),
    [transactions, selectedStudent]
  );

  // Date-by-date attendance log for selectedStudent (merges Face Verification + Manual Attendance)
  const studentAttendanceEntries = useMemo(() => {
    if (!selectedStudent) return [];
    const byDate = new Map<
      string,
      { date: string; status: AttendanceStatus; updatedAt: string }
    >();
    for (const rec of attendance) {
      const st = rec.entries?.[selectedStudent.id];
      if (!st) continue;
      const existing = byDate.get(rec.date);
      if (!existing || rec.updatedAt >= existing.updatedAt) {
        byDate.set(rec.date, {
          date: rec.date,
          status: st,
          updatedAt: rec.updatedAt,
        });
      }
    }
    return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [attendance, selectedStudent]);

  const studentAbsentEntries = useMemo(
    () => studentAttendanceEntries.filter((e) => e.status === 'absent'),
    [studentAttendanceEntries]
  );

  const studentAttendanceMonths = useMemo(() => {
    const months = new Set<string>();
    studentAttendanceEntries.forEach((e) => months.add(e.date.slice(0, 7)));
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [studentAttendanceEntries]);

  const filteredStudentAttendance = useMemo(
    () =>
      studentAttendanceEntries.filter((e) => {
        if (attendanceStatusFilter !== 'all' && e.status !== attendanceStatusFilter) return false;
        if (attendanceMonthFilter !== 'all' && !e.date.startsWith(attendanceMonthFilter)) {
          return false;
        }
        return true;
      }),
    [studentAttendanceEntries, attendanceStatusFilter, attendanceMonthFilter]
  );

  const todayStr = getTodayDateString();
  const todayStudentStatus = useMemo(
    () => studentAttendanceEntries.find((e) => e.date === todayStr)?.status ?? null,
    [studentAttendanceEntries, todayStr]
  );

  const latestResultSummary =
    studentExams.find((r) => r.enteredCount > 0) ?? studentExams[0] ?? null;

  const colorStyle = collegeClass
    ? CLASS_COLOR_STYLES[collegeClass.color]
    : CLASS_COLOR_STYLES.blue;

  const showInfoSection = sectionTab === 'all';
  const showAttendanceSection = sectionTab === 'all' || sectionTab === 'attendance';
  const showResultsSection = sectionTab === 'all' || sectionTab === 'results';
  const showFeesSection = sectionTab === 'all' || sectionTab === 'fees';

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (matchedStudents.length > 0) {
      onSelectStudent(matchedStudents[0].id);
      setSectionTab('all');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header & Search Controls (Hidden when printing) */}
      <div className="no-print space-y-4">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            {canGoBack && onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
            )}
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Student Lookup &amp; Complete Profile
              </h1>
              <p className="text-sm text-slate-500">
                Search by Student ID, phone number, roll, or name to inspect full details, exam results, and fee ledger
              </p>
            </div>
          </div>

          {selectedStudent && (
            <button
              type="button"
              onClick={() => onSelectStudent(null)}
              className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:self-auto whitespace-nowrap shrink-0"
            >
              <Users className="h-4 w-4 text-indigo-600" />
              Browse All Students ({students.length})
            </button>
          )}
        </div>

        {/* Dedicated Full-Width Lookup Search Bar */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <form onSubmit={handleSearchSubmit} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Enter Student ID (e.g. 26501), Phone Number, Guardian Phone, Roll, or Name..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-9 pl-10 text-sm text-slate-900 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label="Filter by Class"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Classes ({students.length})</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
            >
              <Search className="h-4 w-4" />
              Lookup Student
            </button>
          </form>

          {/* Show matching student chips when typing OR full directory cards when no student selected */}
          {(searchQuery.trim().length > 0 || !selectedStudent) && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <div className="mb-2.5 flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold text-slate-700">
                  {searchQuery.trim()
                    ? `Matching Students (${matchedStudents.length})`
                    : `Student Directory Quick Select (${matchedStudents.length})`}
                </span>
                <span>Click any student card to inspect full profile &amp; results</span>
              </div>

              {matchedStudents.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500">
                  No student found matching &ldquo;{searchQuery.trim()}&rdquo;. Try another Student ID, phone number, or name.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {matchedStudents.slice(0, selectedStudent ? 8 : 24).map((stu) => {
                    const cls = classMap.get(stu.classId);
                    const fin = getStudentFinancials(stu.id);
                    const isSelected = selectedStudent?.id === stu.id;
                    return (
                      <button
                        key={stu.id}
                        type="button"
                        onClick={() => {
                          onSelectStudent(stu.id);
                          setSectionTab('all');
                        }}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/15'
                            : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {stu.photoUrl ? (
                            <img
                              src={stu.photoUrl}
                              alt={stu.name}
                              className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-display text-xs font-bold text-slate-700">
                              {stu.name
                                .split(' ')
                                .slice(0, 2)
                                .map((p) => p[0])
                                .join('')
                                .toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-slate-900">{stu.name}</p>
                            <p className="font-mono text-[11px] font-semibold text-indigo-700">
                              ID: {stu.studentCode} · Roll {stu.rollNo}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {cls?.code ?? cls?.name ?? '—'} · {stu.phone}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          {fin.totalDue > 0 ? (
                            <span className="block font-mono text-[10px] font-bold text-rose-600">
                              Due {formatMoney(fin.totalDue, settings.currencySymbol)}
                            </span>
                          ) : (
                            <span className="block text-[10px] font-semibold text-emerald-600">
                              Cleared
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              {!selectedStudent && matchedStudents.length > 24 && (
                <p className="mt-2.5 text-center text-xs text-slate-500">
                  Showing first 24 students. Search by Student ID, phone, or roll to narrow down.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Selected Student Full-Screen Profile, Results & Ledger */}
      {selectedStudent && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs print:border-0 print:shadow-none print:rounded-none">
          {/* Student Identity Banner */}
          <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-5">
            <div className="flex items-center gap-4 min-w-0">
              {selectedStudent.photoUrl ? (
                <img
                  src={selectedStudent.photoUrl}
                  alt={selectedStudent.name}
                  className="h-16 w-16 rounded-2xl border border-slate-200 object-cover shrink-0"
                />
              ) : (
                <div
                  className={`flex h-16 w-16 items-center justify-center rounded-2xl font-display text-lg font-bold text-white shrink-0 ${colorStyle.bgSolid}`}
                >
                  {selectedStudent.name
                    .split(' ')
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')
                    .toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-xl font-bold text-slate-900">
                    {selectedStudent.name}
                  </h2>
                  <span
                    className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                      selectedStudent.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700'
                        : selectedStudent.status === 'graduated'
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {selectedStudent.status}
                  </span>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-slate-500">
                  <span className="font-mono font-bold text-indigo-700">
                    ID: {selectedStudent.studentCode}
                  </span>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-medium text-slate-700">
                    {collegeClass?.name ?? 'Unassigned'}
                  </span>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <span>Section {selectedStudent.section}</span>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <span>Roll {selectedStudent.rollNo}</span>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono">{selectedStudent.phone}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Details
              </button>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => onEditStudent(selectedStudent)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit Profile
                </button>
              )}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => onCollectFee(selectedStudent.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  Collect Fee
                </button>
              )}
            </div>
          </div>

          {/* Section Filter Tabs */}
          <div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-6 py-3">
            {(
              [
                { id: 'all', label: 'Full Details, Info & Results', icon: User },
                {
                  id: 'attendance',
                  label: `Attendance (${studentAttendanceEntries.length}d)`,
                  icon: CalendarCheck,
                },
                {
                  id: 'results',
                  label: `Exam Results (${studentExams.length})`,
                  icon: Award,
                },
                {
                  id: 'fees',
                  label: `Fees & Receipts (${financials.invoices.length})`,
                  icon: FileText,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = sectionTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSectionTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Body */}
          <div className="p-6 space-y-6 print:p-0">
            {/* Print Header */}
            <div className="hidden print:block border-b-2 border-slate-800 pb-4 text-center">
              <div className="flex items-center justify-center gap-3">
                {settings.logoUrl && (
                  <img
                    src={settings.logoUrl}
                    alt={settings.collegeName}
                    className="h-12 w-12 rounded-lg border border-slate-200 object-contain p-0.5"
                  />
                )}
                <div>
                  <h1 className="text-xl font-bold text-slate-900">{settings.collegeName}</h1>
                  <p className="text-xs text-slate-600">
                    {[settings.address, settings.phone].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs font-bold tracking-wider text-slate-800 uppercase">
                Student Complete Information, Academic Results &amp; Ledger — Session{' '}
                {selectedStudent.session}
              </p>
              <p className="mt-1 text-xs text-slate-700">
                Name: <strong>{selectedStudent.name}</strong> · ID:{' '}
                <strong className="font-mono">{selectedStudent.studentCode}</strong> · Class:{' '}
                <strong>{collegeClass?.name ?? '—'}</strong> · Sec {selectedStudent.section} · Roll{' '}
                <strong>{selectedStudent.rollNo}</strong>
              </p>
            </div>

            {/* 4-Column Metrics Row */}
            <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-4">
                <p className="text-xs font-medium text-slate-500">Net Billed &amp; Paid</p>
                <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
                  {formatMoney(financials.totalPaid, settings.currencySymbol)}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    / {formatMoney(financials.netBilled, settings.currencySymbol)}
                  </span>
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs font-medium text-slate-500">Current Balance Due</p>
                <p
                  className={`mt-1 font-mono text-base font-bold tabular-nums ${
                    financials.totalDue > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {financials.totalDue > 0
                    ? formatMoney(financials.totalDue, settings.currencySymbol)
                    : 'All Cleared'}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs font-medium text-slate-500">Attendance Rate</p>
                <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
                  {attendanceStats.rate}%{' '}
                  <span className="text-xs font-normal text-slate-500">
                    ({attendanceStats.present}P · {attendanceStats.absent}A · {attendanceStats.late}L)
                  </span>
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs font-medium text-slate-500">Latest Exam Performance</p>
                {latestResultSummary && latestResultSummary.enteredCount > 0 ? (
                  <p className="mt-1 font-mono text-base font-bold text-indigo-700 tabular-nums">
                    {latestResultSummary.percentage.toFixed(1)}%{' '}
                    <span className="text-xs font-semibold text-slate-600">
                      ({latestResultSummary.grade} · GPA {latestResultSummary.gpa.toFixed(2)})
                    </span>
                  </p>
                ) : (
                  <p className="mt-1 text-sm font-semibold text-slate-400">No marks entered</p>
                )}
              </div>
            </div>

            {/* Bio & Academic Grid */}
            {showInfoSection && (
              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Personal &amp; Academic Information
                </h3>
                <div className="grid grid-cols-2 gap-x-6 gap-y-3.5 rounded-xl border border-slate-200 bg-slate-50/40 p-5 text-sm sm:grid-cols-3 lg:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">Student ID</p>
                    <p className="font-mono font-bold text-indigo-700">
                      {selectedStudent.studentCode}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Class / Section / Roll</p>
                    <p className="font-medium text-slate-900">
                      {collegeClass?.name ?? '—'} · Sec {selectedStudent.section} · Roll{' '}
                      {selectedStudent.rollNo}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Department</p>
                    <p className="font-medium text-slate-900">
                      {collegeClass?.department || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Academic Session</p>
                    <p className="font-mono font-medium text-slate-900">
                      {selectedStudent.session}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Father&apos;s Name</p>
                    <p className="font-medium text-slate-900">
                      {selectedStudent.fatherName || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Mother&apos;s Name</p>
                    <p className="font-medium text-slate-900">
                      {selectedStudent.motherName || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Student Phone</p>
                    <p className="font-mono font-medium text-slate-900">
                      {selectedStudent.phone || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Guardian Phone</p>
                    <p className="font-mono font-medium text-slate-900">
                      {selectedStudent.guardianPhone || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Admission Date</p>
                    <p className="font-medium text-slate-900 tabular-nums">
                      {formatDateShort(selectedStudent.admissionDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Date of Birth</p>
                    <p className="font-medium text-slate-900 tabular-nums">
                      {formatDateShort(selectedStudent.dateOfBirth)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Blood Group &amp; Gender</p>
                    <p className="font-medium text-slate-900">
                      {selectedStudent.bloodGroup} · {selectedStudent.gender}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Email</p>
                    <p className="truncate font-medium text-slate-900">
                      {selectedStudent.email || '—'}
                    </p>
                  </div>
                  <div className="col-span-2 lg:col-span-4">
                    <p className="text-xs text-slate-500">Address</p>
                    <p className="font-medium text-slate-900">{selectedStudent.address || '—'}</p>
                  </div>
                  {selectedStudent.notes && (
                    <div className="col-span-2 lg:col-span-4">
                      <p className="text-xs text-slate-500">Remarks / Notes</p>
                      <p className="font-medium text-slate-800">{selectedStudent.notes}</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Attendance Summary, Absent Dates & Date-by-Date History */}
            {showAttendanceSection && (
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <CalendarCheck className="h-4 w-4 text-teal-600" />
                      Attendance History, Total Present &amp; Absent Dates
                    </h3>
                    <p className="text-xs text-slate-500">
                      Automatically synced from Face Verification Attendance and Manual Class Register
                    </p>
                  </div>

                  {!readOnly && onMarkAttendance && (
                    <div className="no-print flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
                      <span className="mr-1 text-[11px] font-semibold text-slate-600">
                        Today ({todayStr}):
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onMarkAttendance(
                            todayStr,
                            selectedStudent.classId,
                            selectedStudent.section,
                            selectedStudent.id,
                            'present'
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                          todayStudentStatus === 'present'
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:text-emerald-700'
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        Present
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onMarkAttendance(
                            todayStr,
                            selectedStudent.classId,
                            selectedStudent.section,
                            selectedStudent.id,
                            'late'
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                          todayStudentStatus === 'late'
                            ? 'bg-amber-500 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:text-amber-700'
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        Late
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onMarkAttendance(
                            todayStr,
                            selectedStudent.classId,
                            selectedStudent.section,
                            selectedStudent.id,
                            'absent'
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                          todayStudentStatus === 'absent'
                            ? 'bg-rose-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:text-rose-700'
                        }`}
                      >
                        <X className="h-3 w-3" />
                        Absent
                      </button>
                    </div>
                  )}
                </div>

                {/* 4 Attendance Summary Boxes */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <p className="text-[11px] font-semibold text-slate-500">Total Recorded Days</p>
                    <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                      {attendanceStats.totalDays}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                    <p className="text-[11px] font-semibold text-emerald-700">Total Days Present</p>
                    <p className="mt-1 font-mono text-xl font-bold text-emerald-700">
                      {attendanceStats.present + attendanceStats.late}
                      {attendanceStats.late > 0 && (
                        <span className="ml-1.5 text-xs font-medium text-amber-700">
                          ({attendanceStats.late} Late)
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5">
                    <p className="text-[11px] font-semibold text-rose-700">Total Days Absent</p>
                    <p className="mt-1 font-mono text-xl font-bold text-rose-600">
                      {attendanceStats.absent}
                    </p>
                  </div>
                  <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5">
                    <p className="text-[11px] font-semibold text-teal-700">Attendance Rate</p>
                    <p className="mt-1 font-mono text-xl font-bold text-teal-700">
                      {attendanceStats.totalDays > 0 ? `${attendanceStats.rate}%` : '—'}
                    </p>
                  </div>
                </div>

                {/* Highlighted Absent Dates Box */}
                <div
                  className={`rounded-xl border px-4 py-3 ${
                    studentAbsentEntries.length > 0
                      ? 'border-rose-200 bg-rose-50/50'
                      : 'border-emerald-200 bg-emerald-50/50'
                  }`}
                >
                  <p
                    className={`text-xs font-bold ${
                      studentAbsentEntries.length > 0 ? 'text-rose-800' : 'text-emerald-800'
                    }`}
                  >
                    {studentAbsentEntries.length > 0
                      ? `Absent Dates (${studentAbsentEntries.length} ${
                          studentAbsentEntries.length === 1 ? 'day' : 'days'
                        }):`
                      : '0 Absent Days — No absences recorded for this student.'}
                  </p>
                  {studentAbsentEntries.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {studentAbsentEntries.map((item) => (
                        <span
                          key={item.date}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-rose-700"
                        >
                          {formatDateShort(item.date)} ({getWeekdayLabel(item.date)})
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Month & Status Filter + Detailed Date-by-Date Table */}
                {studentAttendanceEntries.length > 0 && (
                  <div className="space-y-3">
                    <div className="no-print flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'all', label: `All (${studentAttendanceEntries.length})` },
                            {
                              id: 'present',
                              label: `Present (${
                                studentAttendanceEntries.filter((e) => e.status === 'present')
                                  .length
                              })`,
                            },
                            {
                              id: 'late',
                              label: `Late (${
                                studentAttendanceEntries.filter((e) => e.status === 'late').length
                              })`,
                            },
                            {
                              id: 'absent',
                              label: `Absent (${studentAbsentEntries.length})`,
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAttendanceStatusFilter(opt.id)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              attendanceStatusFilter === opt.id
                                ? 'bg-slate-900 text-white'
                                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {studentAttendanceMonths.length > 1 && (
                        <select
                          value={attendanceMonthFilter}
                          onChange={(e) => setAttendanceMonthFilter(e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          <option value="all">All Months</option>
                          {studentAttendanceMonths.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="max-h-[260px] overflow-y-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-4 py-2 font-semibold">Date</th>
                            <th className="px-4 py-2 font-semibold">Day</th>
                            <th className="px-4 py-2 text-center font-semibold">Status</th>
                            <th className="px-4 py-2 text-right font-semibold">Recorded At</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredStudentAttendance.map((entry) => (
                            <tr key={entry.date} className="hover:bg-slate-50/70">
                              <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                                {formatDateShort(entry.date)}
                              </td>
                              <td className="px-4 py-2 text-slate-600">
                                {getWeekdayLabel(entry.date)}
                              </td>
                              <td className="px-4 py-2 text-center">
                                <span
                                  className={`inline-block rounded px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                    entry.status === 'present'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : entry.status === 'late'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {entry.status}
                                </span>
                              </td>
                              <td className="px-4 py-2 text-right font-mono text-[11px] text-slate-500">
                                {entry.updatedAt
                                  ? new Intl.DateTimeFormat('en-US', {
                                      timeZone: 'Asia/Dhaka',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      hour12: true,
                                    }).format(new Date(entry.updatedAt))
                                  : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Exam Results & Marksheets */}
            {showResultsSection && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Award className="h-4 w-4 text-indigo-600" />
                    Exam Results &amp; Academic Mark Sheets
                  </h3>
                  <span className="text-xs text-slate-500">
                    {studentExams.length} examination(s)
                  </span>
                </div>

                {studentExams.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 px-4 py-6 text-center text-xs text-slate-500">
                    No examinations assigned to {collegeClass?.name ?? 'this class'} yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {studentExams.map((item) => (
                      <div
                        key={item.exam.id}
                        className="overflow-hidden rounded-xl border border-slate-200 bg-white break-inside-avoid"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm font-bold text-slate-900">{item.exam.name}</h4>
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  item.exam.isPublished
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {item.exam.isPublished ? 'Published' : 'Draft'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500">
                              Academic Year: {item.exam.academicYear}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono font-semibold text-slate-800">
                              Total: {item.totalObtained} / {item.totalFull} (
                              {item.percentage.toFixed(1)}%)
                            </span>
                            <span
                              className={`rounded-lg px-2.5 py-1 font-mono font-bold ${
                                item.overallStatus === 'Passed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : item.overallStatus === 'Failed'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {item.overallStatus === 'Passed'
                                ? `PASSED · GPA ${item.gpa.toFixed(2)} (${item.grade})`
                                : item.overallStatus === 'Failed'
                                ? `FAILED (${item.failedCount} sub)`
                                : item.overallStatus}
                            </span>
                          </div>
                        </div>

                        {item.subjectRows.length === 0 ? (
                          <p className="px-4 py-4 text-xs text-slate-500">
                            No subjects configured for this exam.
                          </p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="border-b border-slate-200 bg-white text-slate-500">
                                <tr>
                                  <th className="px-4 py-2 font-semibold">Subject / Paper</th>
                                  <th className="px-3 py-2 text-center font-semibold">Full Marks</th>
                                  <th className="px-3 py-2 text-center font-semibold">Pass Marks</th>
                                  <th className="px-3 py-2 text-center font-semibold">Obtained</th>
                                  <th className="px-3 py-2 text-center font-semibold">Grade</th>
                                  <th className="px-4 py-2 text-right font-semibold">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 font-mono">
                                {item.subjectRows.map((row) => (
                                  <tr key={row.subject.id}>
                                    <td className="px-4 py-2 font-sans font-medium text-slate-900">
                                      {row.subject.subjectName}
                                      {row.subject.subjectCode && (
                                        <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                                          ({row.subject.subjectCode})
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-3 py-2 text-center text-slate-600">
                                      {row.full}
                                    </td>
                                    <td className="px-3 py-2 text-center text-slate-600">
                                      {row.pass}
                                    </td>
                                    <td className="px-3 py-2 text-center font-bold text-slate-900">
                                      {row.obtained !== null ? row.obtained : '—'}
                                    </td>
                                    <td className="px-3 py-2 text-center font-semibold text-slate-800">
                                      {row.grade}
                                    </td>
                                    <td className="px-4 py-2 text-right font-sans">
                                      {row.obtained === null ? (
                                        <span className="text-slate-400">Pending</span>
                                      ) : row.isPass ? (
                                        <span className="font-bold text-emerald-700">PASS</span>
                                      ) : (
                                        <span className="font-bold text-rose-600">FAIL</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Fee Invoices */}
            {showFeesSection && (
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Fee Invoices &amp; Due Ledger
                  </h3>
                  {!readOnly && financials.totalDue > 0 && (
                    <button
                      type="button"
                      onClick={() => onCollectFee(selectedStudent.id)}
                      className="no-print inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Collect Due
                    </button>
                  )}
                </div>

                {financials.invoices.length === 0 ? (
                  <p className="text-sm text-slate-500">No invoices billed yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-2.5">Fee Description</th>
                          <th className="px-4 py-2.5">Due Date</th>
                          <th className="px-4 py-2.5 text-right">Net Fee</th>
                          <th className="px-4 py-2.5 text-right">Paid</th>
                          <th className="px-4 py-2.5 text-right">Due</th>
                          <th className="px-4 py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {financials.invoices.map((inv) => {
                          const net = getInvoiceNetAmount(inv);
                          const due = getInvoiceDueAmount(inv);
                          return (
                            <tr key={inv.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-2.5 font-medium text-slate-900">
                                {inv.title}
                              </td>
                              <td className="px-4 py-2.5 text-xs text-slate-600 tabular-nums">
                                {formatDateShort(inv.dueDate)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                                {formatMoney(net, settings.currencySymbol)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                                {formatMoney(inv.paidAmount, settings.currencySymbol)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono font-semibold text-rose-600 tabular-nums">
                                {formatMoney(due, settings.currencySymbol)}
                              </td>
                              <td className="px-4 py-2.5 text-xs font-medium">
                                {inv.status === 'paid' && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Paid
                                  </span>
                                )}
                                {inv.status === 'partial' && (
                                  <span className="inline-flex items-center gap-1 text-amber-700">
                                    <Clock className="h-3.5 w-3.5" />
                                    Partial
                                  </span>
                                )}
                                {inv.status === 'due' && (
                                  <span className="inline-flex items-center gap-1 text-rose-600">
                                    <AlertCircle className="h-3.5 w-3.5" />
                                    Due
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Payment Receipts History */}
            {showFeesSection && studentTxns.length > 0 && (
              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-900">Payment Receipts</h3>
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                  {studentTxns.map((txn) => (
                    <div
                      key={txn.id}
                      className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-slate-900">{txn.invoiceTitle}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{txn.receiptNo}</span> · {txn.paymentMethod}{' '}
                          · {formatDateShort(txn.paidAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                          {formatMoney(txn.amountPaid, settings.currencySymbol)}
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => onViewReceipt(txn)}
                            className="no-print text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap shrink-0"
                          >
                            Receipt
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
