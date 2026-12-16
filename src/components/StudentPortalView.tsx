import { useMemo, useState } from 'react';
import {
  Award,
  CalendarCheck,
  CreditCard,
  Download,
  FileText,
  GraduationCap,
  IdCard,
  Loader2,
  LogOut,
  Menu,
  Printer,
  User,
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
import { formatDateShort, formatMoney, getInvoiceDueAmount } from '../utils/formatters';
import { exportIdCardsPdf, ID_CARD_THEMES, IdCardItem } from '../utils/idCardPdf';
import { computeGroupStudentResults } from '../utils/examResults';
import { AcademicTranscriptCard } from './AcademicTranscriptCard';
import { ExamAdmitCardsPanel } from './ExamAdmitCardsPanel';
import { IdCardPreviewCard } from './IdCardPreviewCard';
import { ScrollingNoticeTicker } from './ScrollingNoticeTicker';

interface StudentPortalViewProps {
  student: Student;
  collegeClass: CollegeClass | undefined;
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  settings: CollegeSettings;
  financials: {
    invoices: FeeInvoice[];
    totalBilled: number;
    totalDiscount: number;
    netBilled: number;
    totalPaid: number;
    totalDue: number;
    pendingInvoiceCount: number;
    overdueCount: number;
  };
  attendanceStats: {
    present: number;
    absent: number;
    late: number;
    totalDays: number;
    rate: number;
  };
  transactions: FeeTransaction[];
  exams: ExamConfig[];
  attendance?: AttendanceRecord[];
  onViewReceipt: (receipt: FeeTransaction) => void;
  onLogout: () => void;
}

type StudentTab = 'profile' | 'fees' | 'admit' | 'results' | 'id-card';

export function StudentPortalView({
  student,
  collegeClass,
  classes,
  classMap,
  settings,
  financials,
  attendanceStats,
  transactions,
  exams,
  attendance = [],
  onViewReceipt,
  onLogout,
}: StudentPortalViewProps) {
  const [activeTab, setActiveTab] = useState<StudentTab>('profile');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState<string>(exams[0]?.id ?? '');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [attendanceFilter, setAttendanceFilter] = useState<'all' | AttendanceStatus>('all');

  const studentTransactions = useMemo(
    () => transactions.filter((t) => t.studentId === student.id),
    [transactions, student.id]
  );

  const studentAttendanceEntries = useMemo(() => {
    const byDate = new Map<
      string,
      { date: string; status: AttendanceStatus; updatedAt: string }
    >();
    for (const rec of attendance) {
      const st = rec.entries?.[student.id];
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
  }, [attendance, student.id]);

  const studentAbsentEntries = useMemo(
    () => studentAttendanceEntries.filter((e) => e.status === 'absent'),
    [studentAttendanceEntries]
  );

  const filteredAttendanceEntries = useMemo(
    () =>
      studentAttendanceEntries.filter((e) =>
        attendanceFilter === 'all' ? true : e.status === attendanceFilter
      ),
    [studentAttendanceEntries, attendanceFilter]
  );

  const studentExams = useMemo(
    () =>
      exams.filter(
        (ex) => ex.classIds.length === 0 || ex.classIds.includes(student.classId)
      ),
    [exams, student.classId]
  );

  const activeExam = useMemo(
    () =>
      studentExams.find((ex) => ex.id === selectedExamId) ?? studentExams[0] ?? null,
    [studentExams, selectedExamId]
  );

  const studentTranscriptData = useMemo(() => {
    if (!activeExam) return null;
    const computed = computeGroupStudentResults(activeExam, [student]);
    return {
      result: computed.results[0],
      highestBySubject: computed.highestBySubject,
    };
  }, [activeExam, student]);

  const studentIdCardItem: IdCardItem = useMemo(
    () => ({
      id: student.id,
      kind: 'student',
      code: student.studentCode,
      name: student.name,
      photoUrl: student.photoUrl,
      badgeLabel: 'STUDENT IDENTITY CARD',
      subtitle: `${collegeClass?.name ?? 'College Student'} · Sec ${student.section}`,
      bloodGroup: student.bloodGroup,
      frontFields: [
        { label: 'ID No', value: student.studentCode },
        { label: 'Roll No', value: String(student.rollNo) },
        {
          label: 'Class',
          value: `${collegeClass?.code ?? collegeClass?.name ?? '—'} (Sec ${student.section})`,
        },
        { label: 'Session', value: student.session },
      ],
      backFields: [
        { label: "Father's Name", value: student.fatherName },
        { label: "Mother's Name", value: student.motherName },
        { label: 'Date of Birth', value: formatDateShort(student.dateOfBirth) },
        { label: 'Student Phone', value: student.phone },
        { label: 'Emergency Tel', value: student.guardianPhone || student.phone },
        { label: 'Address', value: student.address },
      ],
      emergencyPhone: student.guardianPhone || student.phone,
      address: student.address,
    }),
    [student, collegeClass]
  );

  const handleDownloadIdPdf = async () => {
    setExportingPdf(true);
    try {
      await exportIdCardsPdf({
        cards: [studentIdCardItem],
        settings,
        layoutMode: 'paired',
        theme: ID_CARD_THEMES[0],
        validUpto: 'Dec 2027',
        showBarcode: true,
        showCropMarks: true,
        filename: `ID_Card_${student.studentCode}.pdf`,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const portalNavItems = [
    {
      id: 'profile' as const,
      label: 'Profile & Overview',
      icon: User,
      accentClass: 'text-indigo-600 bg-indigo-50',
    },
    {
      id: 'fees' as const,
      label: 'Fees & Receipts',
      icon: CreditCard,
      accentClass: 'text-emerald-600 bg-emerald-50',
    },
    {
      id: 'admit' as const,
      label: 'Exam & Admit Card',
      icon: FileText,
      accentClass: 'text-purple-600 bg-purple-50',
    },
    {
      id: 'results' as const,
      label: 'Exam Results',
      icon: Award,
      accentClass: 'text-amber-600 bg-amber-50',
    },
    {
      id: 'id-card' as const,
      label: 'My ID Card',
      icon: IdCard,
      accentClass: 'text-cyan-600 bg-cyan-50',
    },
  ];

  const activeNavMeta =
    portalNavItems.find((item) => item.id === activeTab) ?? portalNavItems[0];

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Responsive Student Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-xl transition-transform duration-200 lg:w-64 lg:translate-x-0 lg:shadow-none ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Student Portal Sidebar"
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt={settings.collegeName}
                className="h-8 w-8 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
              />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
                <GraduationCap className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight text-slate-900 truncate">
                Student Portal
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {settings.collegeName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Student Sections">
          {portalNavItems.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                    active ? 'bg-white/15 text-white' : tab.accentClass
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 space-y-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="truncate text-xs font-bold text-slate-900">{student.name}</p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              {student.studentCode} · Roll #{student.rollNo}
            </p>
            <p className="mt-1 truncate text-[11px] text-slate-500">
              {collegeClass?.code ?? collegeClass?.name ?? '—'} · Sec {student.section}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5 text-slate-500" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex min-h-screen min-w-0 flex-col lg:pl-64 print:pl-0">
        {/* Top Portal Header */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-3.5 backdrop-blur-xs sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
              aria-label="Open sidebar menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden font-medium text-slate-400 sm:inline whitespace-nowrap">
                {settings.collegeName}
              </span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-semibold text-slate-900">
                {activeNavMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-700 sm:inline-flex">
              {student.studentCode}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 p-3.5 sm:p-6 lg:p-8 print:max-w-none print:p-0">
          <ScrollingNoticeTicker
            notices={settings.notices}
            audience="student"
            className="mb-5"
          />

          {/* TAB 1: PROFILE & ATTENDANCE */}
        {activeTab === 'profile' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <div className="flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {student.photoUrl ? (
                    <img
                      src={student.photoUrl}
                      alt={student.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="font-display text-2xl font-bold text-slate-400">
                      {student.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      {student.name}
                    </h2>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                      {student.studentCode}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {collegeClass?.name ?? '—'} · Section {student.section} · Roll{' '}
                    <span className="font-mono font-bold text-slate-900">
                      #{student.rollNo}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Session: {student.session} · Blood Group: {student.bloodGroup}
                  </p>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <p className="text-slate-400">Father&apos;s Name</p>
                  <p className="mt-0.5 font-semibold text-slate-900">{student.fatherName}</p>
                </div>
                <div>
                  <p className="text-slate-400">Mother&apos;s Name</p>
                  <p className="mt-0.5 font-semibold text-slate-900">{student.motherName}</p>
                </div>
                <div>
                  <p className="text-slate-400">Date of Birth</p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {formatDateShort(student.dateOfBirth)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Student Phone</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900">
                    {student.phone}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Guardian Phone</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900">
                    {student.guardianPhone || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Address</p>
                  <p className="mt-0.5 font-semibold text-slate-900">{student.address || '—'}</p>
                </div>
                {student.email && (
                  <div>
                    <p className="text-slate-400">Email</p>
                    <p className="mt-0.5 font-semibold text-slate-900">{student.email}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Fee Due Status Overview Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Fee &amp; Due Balance Summary
                  </h3>
                  <p className="text-xs text-slate-500">
                    {financials.totalDue > 0
                      ? `You have ${financials.pendingInvoiceCount} pending fee invoice(s)`
                      : 'All your billed fees are currently cleared'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('fees')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  View Full Fees &amp; Receipts
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs text-slate-500">Total Billed (Net)</p>
                  <p className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
                    {formatMoney(financials.netBilled, settings.currencySymbol)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <p className="text-xs text-emerald-700">Total Paid</p>
                  <p className="mt-1 font-display text-xl font-bold text-emerald-700 tabular-nums">
                    {formatMoney(financials.totalPaid, settings.currencySymbol)}
                  </p>
                </div>
                <div
                  className={`rounded-xl border p-4 ${
                    financials.totalDue > 0
                      ? 'border-rose-200 bg-rose-50/60'
                      : 'border-emerald-200 bg-emerald-50/50'
                  }`}
                >
                  <p
                    className={`text-xs font-semibold ${
                      financials.totalDue > 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    Total Fees Due
                  </p>
                  <p
                    className={`mt-1 font-display text-xl font-extrabold tabular-nums ${
                      financials.totalDue > 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(financials.totalDue, settings.currencySymbol)}
                  </p>
                </div>
              </div>

              {financials.totalDue > 0 && (
                <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-rose-100 bg-rose-50/30">
                  {financials.invoices
                    .filter((inv) => getInvoiceDueAmount(inv) > 0)
                    .map((inv) => (
                      <div
                        key={inv.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-slate-900">{inv.title}</span>
                          <span className="ml-2 text-slate-500">
                            Due Date: {formatDateShort(inv.dueDate)}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-rose-600 tabular-nums">
                          Due {formatMoney(getInvoiceDueAmount(inv), settings.currencySymbol)}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Attendance KPI Row */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Attendance Rate</span>
                  <CalendarCheck className="h-4 w-4 text-slate-400" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
                  {attendanceStats.totalDays > 0 ? `${attendanceStats.rate}%` : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs text-slate-500">Total Days Present</p>
                <p className="mt-2 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                  {attendanceStats.present + attendanceStats.late}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs text-slate-500">Days Late</p>
                <p className="mt-2 font-display text-2xl font-bold text-amber-600 tabular-nums">
                  {attendanceStats.late}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs text-slate-500">Total Days Absent</p>
                <p className="mt-2 font-display text-2xl font-bold text-rose-600 tabular-nums">
                  {attendanceStats.absent}
                </p>
              </div>
            </div>

            {/* Absent Dates & Full Date-by-Date Attendance Log */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    My Attendance Record &amp; Absent Dates ({attendanceStats.totalDays} days)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Shows all dates recorded via Face Verification &amp; Class Attendance Register
                  </p>
                </div>

                {studentAttendanceEntries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `All (${studentAttendanceEntries.length})` },
                        {
                          id: 'present',
                          label: `Present (${
                            studentAttendanceEntries.filter((e) => e.status === 'present').length
                          })`,
                        },
                        {
                          id: 'late',
                          label: `Late (${
                            studentAttendanceEntries.filter((e) => e.status === 'late').length
                          })`,
                        },
                        { id: 'absent', label: `Absent (${studentAbsentEntries.length})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAttendanceFilter(opt.id)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          attendanceFilter === opt.id
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Absent Dates Callout */}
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
                    ? `Absent Dates (${studentAbsentEntries.length}):`
                    : 'No absent days recorded.'}
                </p>
                {studentAbsentEntries.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {studentAbsentEntries.map((item) => (
                      <span
                        key={item.date}
                        className="rounded-md border border-rose-200 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-rose-700"
                      >
                        {formatDateShort(item.date)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {filteredAttendanceEntries.length > 0 && (
                <div className="max-h-[260px] overflow-y-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Date</th>
                        <th className="px-4 py-2 font-semibold">Day</th>
                        <th className="px-4 py-2 text-right font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAttendanceEntries.map((entry) => {
                        const dt = new Date(`${entry.date}T00:00:00`);
                        const dayLabel = Number.isNaN(dt.getTime())
                          ? ''
                          : dt.toLocaleDateString('en-US', { weekday: 'short' });
                        return (
                          <tr key={entry.date}>
                            <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                              {formatDateShort(entry.date)}
                            </td>
                            <td className="px-4 py-2 text-slate-600">{dayLabel}</td>
                            <td className="px-4 py-2 text-right">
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
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: FEES & RECEIPTS */}
        {activeTab === 'fees' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs text-slate-500">Net Billed</p>
                <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                  {formatMoney(financials.netBilled, settings.currencySymbol)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs text-slate-500">Total Paid</p>
                <p className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                  {formatMoney(financials.totalPaid, settings.currencySymbol)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs text-slate-500">Current Due Balance</p>
                <p
                  className={`mt-1 font-display text-2xl font-bold tabular-nums ${
                    financials.totalDue > 0 ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {formatMoney(financials.totalDue, settings.currencySymbol)}
                </p>
              </div>
            </div>

            {/* Invoices */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h3 className="text-sm font-bold text-slate-900">Fee Invoices</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Fee Title</th>
                      <th className="px-4 py-2.5 font-semibold">Due Date</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Paid</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Due</th>
                      <th className="px-4 py-2.5 text-center font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {financials.invoices.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          No fee invoices found.
                        </td>
                      </tr>
                    ) : (
                      financials.invoices.map((inv) => {
                        const due = getInvoiceDueAmount(inv);
                        return (
                          <tr key={inv.id}>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">
                              {inv.title}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-600">
                              {formatDateShort(inv.dueDate)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatMoney(inv.totalAmount - inv.discount, settings.currencySymbol)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                              {formatMoney(inv.paidAmount, settings.currencySymbol)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-600 tabular-nums">
                              {formatMoney(due, settings.currencySymbol)}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span
                                className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                  inv.status === 'paid'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : inv.status === 'partial'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {inv.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Receipts */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h3 className="text-sm font-bold text-slate-900">
                  Payment History &amp; Official Money Receipts
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Receipt No</th>
                      <th className="px-4 py-2.5 font-semibold">Date &amp; Time</th>
                      <th className="px-4 py-2.5 font-semibold">Particulars</th>
                      <th className="px-4 py-2.5 font-semibold">Method</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Paid</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          No payment receipts recorded yet.
                        </td>
                      </tr>
                    ) : (
                      studentTransactions.map((txn) => (
                        <tr key={txn.id}>
                          <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                            {txn.receiptNo}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {formatDateShort(txn.paidAt)}
                            {txn.paidTime ? ` · ${txn.paidTime}` : ''}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-800">
                            {txn.invoiceTitle}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{txn.paymentMethod}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700 tabular-nums">
                            {formatMoney(txn.amountPaid, settings.currencySymbol)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => onViewReceipt(txn)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Printer className="h-3 w-3" />
                              Receipt
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: EXAM & ADMIT CARD */}
        {activeTab === 'admit' && (
          <div className="space-y-4">
            {studentExams.length === 0 || !activeExam ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
                No examinations are scheduled for your class yet.
              </div>
            ) : (
              <>
                {studentExams.length > 1 && (
                  <div className="no-print flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
                    <label className="text-xs font-semibold text-slate-700">
                      Select Exam:
                    </label>
                    <select
                      value={activeExam.id}
                      onChange={(e) => setSelectedExamId(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900"
                    >
                      {studentExams.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.name} ({ex.academicYear})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <ExamAdmitCardsPanel
                  exam={activeExam}
                  classes={classes}
                  classMap={classMap}
                  students={[student]}
                  settings={settings}
                  autoGenerate
                  isStudentPortal={true}
                />
              </>
            )}
          </div>
        )}

        {/* TAB 3.5: EXAM RESULTS */}
        {activeTab === 'results' && (
          <div className="space-y-6">
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">My Exam Results &amp; Mark Sheets</h3>
                <p className="text-xs text-slate-500">View published term exam scores, subject pass/fail status, and GPA.</p>
              </div>
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900"
              >
                {studentExams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name} ({ex.isPublished ? 'Published' : 'Draft'})
                  </option>
                ))}
              </select>
            </div>

            {!activeExam ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-xs text-slate-500">
                No examinations found.
              </div>
            ) : !activeExam.isPublished ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center text-amber-800">
                <p className="text-sm font-bold">Results Not Published Yet</p>
                <p className="mt-1 text-xs text-amber-700">Results for &ldquo;{activeExam.name}&rdquo; have not been published by the institution administration yet. Please check back later.</p>
              </div>
            ) : studentTranscriptData?.result ? (
              <div className="space-y-4">
                <div className="no-print flex justify-end">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Printer className="h-4 w-4" /> Print Academic Transcript
                  </button>
                </div>
                <AcademicTranscriptCard
                  result={studentTranscriptData.result}
                  exam={activeExam}
                  classObj={collegeClass}
                  settings={settings}
                  highestBySubject={studentTranscriptData.highestBySubject}
                  attendanceOverride={{
                    held: attendanceStats.totalDays,
                    present: attendanceStats.present + attendanceStats.late,
                    absent: attendanceStats.absent,
                  }}
                />
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 4: MY STUDENT ID CARD */}
        {activeTab === 'id-card' && (
          <div className="space-y-4">
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  My Official Portrait Student ID Card (Front &amp; Back)
                </h3>
                <p className="text-xs text-slate-500">
                  Download as PDF or print directly in standard CR80 portrait size.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-4 w-4" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={handleDownloadIdPdf}
                  disabled={exportingPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-400"
                >
                  {exportingPdf ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Save PDF
                </button>
              </div>
            </div>

            <IdCardPreviewCard
              card={studentIdCardItem}
              settings={settings}
              theme={ID_CARD_THEMES[0]}
              validUpto="Dec 2027"
              showBarcode
              showSide="both"
            />
          </div>
        )}
        </main>
      </div>
    </div>
  );
}
