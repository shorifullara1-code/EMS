import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  CalendarCheck2,
  CreditCard,
  GraduationCap,
  ScanFace,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { RecentActivityPanel } from './RecentActivityPanel';
import { LiveCalendarClock } from './LiveCalendarClock';
import {
  CollegeClass,
  CollegeState,
  FeeTransaction,
  NavTab,
  PaymentMethod,
  Student,
} from '../types/college';
import {
  CLASS_COLOR_STYLES,
  formatDateShort,
  formatMoney,
  getInvoiceDueAmount,
  getInvoiceNetAmount,
} from '../utils/formatters';

interface OverviewViewProps {
  state: CollegeState;
  classMap: Map<string, CollegeClass>;
  studentMap: Map<string, Student>;
  getStudentFinancials: (studentId: string) => {
    totalBilled: number;
    netBilled: number;
    totalPaid: number;
    totalDue: number;
    overdueCount: number;
  };
  onNavigate: (tab: NavTab) => void;
  onOpenAdmission: () => void;
  onCollectFeeForStudent: (studentId: string) => void;
  onViewReceipt: (receipt: FeeTransaction) => void;
  onViewStudent: (student: Student) => void;
  onSelectClassRegister: (classId: string) => void;
}

const PAYMENT_CHANNEL_STYLE: Record<
  PaymentMethod,
  { bar: string; dot: string; text: string }
> = {
  Cash: {
    bar: 'bg-gradient-to-r from-emerald-500 to-teal-500',
    dot: 'bg-emerald-500',
    text: 'text-emerald-700',
  },
  bKash: {
    bar: 'bg-gradient-to-r from-rose-500 to-pink-500',
    dot: 'bg-rose-500',
    text: 'text-rose-700',
  },
  Nagad: {
    bar: 'bg-gradient-to-r from-amber-500 to-orange-500',
    dot: 'bg-amber-500',
    text: 'text-amber-700',
  },
  'Bank Transfer': {
    bar: 'bg-gradient-to-r from-indigo-500 to-blue-500',
    dot: 'bg-indigo-500',
    text: 'text-indigo-700',
  },
  Card: {
    bar: 'bg-gradient-to-r from-sky-500 to-cyan-500',
    dot: 'bg-sky-500',
    text: 'text-sky-700',
  },
};

export function OverviewView({
  state,
  classMap,
  studentMap,
  getStudentFinancials,
  onNavigate,
  onOpenAdmission,
  onCollectFeeForStudent,
  onViewReceipt,
  onViewStudent,
  onSelectClassRegister,
}: OverviewViewProps) {
  const { settings, classes, students, invoices, transactions, attendance, exams } = state;
  const [classViewMode, setClassViewMode] = useState<'finance' | 'demographics'>('finance');

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'active'),
    [students]
  );

  const totalSeatCapacity = useMemo(
    () => classes.reduce((sum, cls) => sum + cls.seatCapacity, 0),
    [classes]
  );

  const genderStats = useMemo(() => {
    let boys = 0;
    let girls = 0;
    let other = 0;
    for (const stu of activeStudents) {
      if (stu.gender === 'Male') boys += 1;
      else if (stu.gender === 'Female') girls += 1;
      else other += 1;
    }
    const total = activeStudents.length;
    const boysPct = total > 0 ? Math.round((boys / total) * 100) : 0;
    const girlsPct = total > 0 ? Math.round((girls / total) * 100) : 0;
    const totalSections = classes.reduce((sum, c) => sum + c.sections.length, 0);

    return { total, boys, girls, other, boysPct, girlsPct, totalSections };
  }, [activeStudents, classes]);

  const financialTotals = useMemo(() => {
    let totalNetBilled = 0;
    let totalCollected = 0;
    let totalDue = 0;
    let overdueAmount = 0;
    const todayStr = new Date().toISOString().slice(0, 10);

    for (const inv of invoices) {
      const net = getInvoiceNetAmount(inv);
      const due = getInvoiceDueAmount(inv);
      totalNetBilled += net;
      totalCollected += inv.paidAmount;
      totalDue += due;
      if (due > 0 && inv.dueDate < todayStr) {
        overdueAmount += due;
      }
    }

    const collectionRate =
      totalNetBilled > 0 ? Math.round((totalCollected / totalNetBilled) * 100) : 100;
    const overdueShare = totalDue > 0 ? Math.round((overdueAmount / totalDue) * 100) : 0;

    return {
      totalNetBilled,
      totalCollected,
      totalDue,
      overdueAmount,
      collectionRate,
      overdueShare,
    };
  }, [invoices]);

  const attendanceOverview = useMemo(() => {
    const latestDate = attendance.reduce(
      (max, rec) => (rec.date > max ? rec.date : max),
      new Date().toISOString().slice(0, 10)
    );
    const dayRecords = attendance.filter((r) => r.date === latestDate);
    let present = 0;
    let absent = 0;
    let late = 0;
    dayRecords.forEach((rec) => {
      Object.values(rec.entries).forEach((val) => {
        if (val === 'present') present += 1;
        else if (val === 'absent') absent += 1;
        else if (val === 'late') late += 1;
      });
    });
    const total = present + absent + late;
    const rate = total > 0 ? Math.round(((present + late * 0.5) / total) * 100) : 0;
    return { latestDate, present, absent, late, total, rate };
  }, [attendance]);

  const classBreakdown = useMemo(() => {
    return classes.map((cls) => {
      const clsStudents = activeStudents.filter((s) => s.classId === cls.id);
      const boys = clsStudents.filter((s) => s.gender === 'Male').length;
      const girls = clsStudents.filter((s) => s.gender === 'Female').length;
      const clsInvoices = invoices.filter((inv) => inv.classId === cls.id);
      const collected = clsInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0);
      const due = clsInvoices.reduce((sum, inv) => sum + getInvoiceDueAmount(inv), 0);
      const billed = collected + due;
      const collectionPct = billed > 0 ? Math.round((collected / billed) * 100) : 100;
      const seatPct =
        cls.seatCapacity > 0 ? Math.round((clsStudents.length / cls.seatCapacity) * 100) : 0;

      const latestRecs = attendance
        .filter((r) => r.classId === cls.id)
        .sort((a, b) => (a.date < b.date ? 1 : -1));
      let attRate = 100;
      if (latestRecs.length > 0) {
        const latestDay = latestRecs[0].date;
        const dayEntries = latestRecs
          .filter((r) => r.date === latestDay)
          .flatMap((r) => Object.values(r.entries));
        if (dayEntries.length > 0) {
          const p = dayEntries.filter((e) => e === 'present' || e === 'late').length;
          attRate = Math.round((p / dayEntries.length) * 100);
        }
      }

      return {
        cls,
        studentCount: clsStudents.length,
        boys,
        girls,
        collected,
        due,
        billed,
        collectionPct,
        seatPct,
        attRate,
      };
    });
  }, [classes, activeStudents, invoices, attendance]);

  const paymentMethodMix = useMemo(() => {
    const totals = new Map<PaymentMethod, number>();
    let grandTotal = 0;
    for (const txn of transactions) {
      totals.set(txn.paymentMethod, (totals.get(txn.paymentMethod) ?? 0) + txn.amountPaid);
      grandTotal += txn.amountPaid;
    }
    const methods: PaymentMethod[] = ['Cash', 'bKash', 'Nagad', 'Bank Transfer', 'Card'];
    return methods
      .map((method) => {
        const amount = totals.get(method) ?? 0;
        const pct = grandTotal > 0 ? Math.round((amount / grandTotal) * 100) : 0;
        return { method, amount, pct };
      })
      .filter((m) => m.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [transactions]);

  const dueStudentsSummary = useMemo(() => {
    const list = activeStudents
      .map((stu) => ({
        student: stu,
        fin: getStudentFinancials(stu.id),
      }))
      .filter((item) => item.fin.totalDue > 0)
      .sort((a, b) => b.fin.totalDue - a.fin.totalDue);

    return {
      totalWithDue: list.length,
      topList: list.slice(0, 6),
    };
  }, [activeStudents, getStudentFinancials]);

  const seatOccupancyRate =
    totalSeatCapacity > 0 ? Math.round((activeStudents.length / totalSeatCapacity) * 100) : 0;

  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const collectedStroke = (financialTotals.collectionRate / 100) * donutCircumference;
  const pendingStroke = Math.max(0, donutCircumference - collectedStroke);

  return (
    <div className="space-y-6">
      {/* 12-Column Executive Operations Hero + Live Calendar Split */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-indigo-900/40 bg-gradient-to-br from-indigo-950 via-indigo-900 to-sky-900 p-6 text-white shadow-sm lg:col-span-8">
          {/* Subtle Architectural Geometric Accent */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 h-64 w-64 text-cyan-400/10"
            viewBox="0 0 200 200"
            fill="none"
          >
            <circle cx="100" cy="100" r="88" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="100" cy="100" r="62" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="100" cy="100" r="36" stroke="currentColor" strokeWidth="1.5" />
          </svg>

          <div className="relative z-10 flex flex-col justify-between gap-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div>
                <p className="text-xs font-medium tracking-wide text-cyan-200/90">
                  {settings.collegeName}
                  <span className="mx-2 text-indigo-400">·</span>
                  Session {settings.academicSession}
                  <span className="mx-2 text-indigo-400">·</span>
                  {classes.length} Classes, {genderStats.totalSections} Sections
                </p>
                <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Campus Operations Overview
                </h1>
              </div>

              <button
                type="button"
                onClick={onOpenAdmission}
                className="inline-flex items-center gap-2 self-start rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm transition-all hover:from-emerald-300 hover:to-cyan-300 whitespace-nowrap shrink-0"
              >
                <UserPlus className="h-4 w-4" />
                New Admission
              </button>
            </div>

            {/* Single-Line Quick Operations Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('face-attendance')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/25 bg-cyan-400/15 px-3.5 py-2 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-400/25 whitespace-nowrap shrink-0"
              >
                <ScanFace className="h-3.5 w-3.5 text-cyan-300" />
                Face Attendance
              </button>
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
              >
                <BookOpenCheck className="h-3.5 w-3.5 text-indigo-200" />
                Class Register
              </button>
              <button
                type="button"
                onClick={() => onNavigate('fees')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
              >
                <CreditCard className="h-3.5 w-3.5 text-emerald-300" />
                Collect Fee
              </button>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
              >
                <GraduationCap className="h-3.5 w-3.5 text-violet-200" />
                Exam &amp; Admit
              </button>
            </div>
          </div>

          {/* Clean 3-Metric Operations Snapshot Strip */}
          <div className="relative z-10 mt-6 grid grid-cols-3 gap-4 border-t border-white/15 pt-4">
            <div>
              <p className="text-[11px] font-medium text-indigo-200/80">Active Students</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-white tabular-nums sm:text-xl">
                {activeStudents.length}
                <span className="ml-1.5 text-xs font-medium text-cyan-300">
                  ({seatOccupancyRate}% seats)
                </span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-indigo-200/80">Fee Recovery</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-emerald-300 tabular-nums sm:text-xl">
                {financialTotals.collectionRate}%
                <span className="ml-1.5 text-xs font-medium text-indigo-200/80">
                  of {formatMoney(financialTotals.totalNetBilled, settings.currencySymbol)}
                </span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-indigo-200/80">Latest Attendance</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-sky-300 tabular-nums sm:text-xl">
                {attendanceOverview.rate}%
                <span className="ml-1.5 text-xs font-medium text-indigo-200/80">
                  ({attendanceOverview.present} present)
                </span>
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4">
          <LiveCalendarClock />
        </div>
      </div>

      {/* 4-Column Color-Accented KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Enrolled Students */}
        <button
          type="button"
          onClick={() => onNavigate('admissions')}
          className="group relative overflow-hidden rounded-xl border border-slate-200/90 bg-white p-5 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-500 to-blue-500" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Enrolled Students</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 transition-colors group-hover:bg-indigo-600 group-hover:text-white">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {activeStudents.length}
            </span>
            <span className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold text-indigo-600 tabular-nums">
              {seatOccupancyRate}% filled
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-indigo-50">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-blue-500"
              style={{ width: `${Math.min(100, seatOccupancyRate)}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500 tabular-nums">
            Boys <strong className="font-semibold text-indigo-700">{genderStats.boys}</strong>
            <span className="mx-1.5 text-slate-300">·</span>
            Girls <strong className="font-semibold text-rose-600">{genderStats.girls}</strong>
            <span className="mx-1.5 text-slate-300">·</span>
            {Math.max(0, totalSeatCapacity - genderStats.total)} open
          </p>
        </button>

        {/* KPI 2: Fees Collected */}
        <button
          type="button"
          onClick={() => onNavigate('fees')}
          className="group relative overflow-hidden rounded-xl border border-slate-200/90 bg-white p-5 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Fees Collected</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100 transition-colors group-hover:bg-emerald-600 group-hover:text-white">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatMoney(financialTotals.totalCollected, settings.currencySymbol)}
            </span>
            <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
              {financialTotals.collectionRate}% rate
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-emerald-50">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500"
              style={{ width: `${financialTotals.collectionRate}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500 tabular-nums">
            <strong className="font-semibold text-slate-800">{transactions.length}</strong> receipts
            <span className="mx-1.5 text-slate-300">·</span>
            Billed {formatMoney(financialTotals.totalNetBilled, settings.currencySymbol)}
          </p>
        </button>

        {/* KPI 3: Outstanding Dues */}
        <button
          type="button"
          onClick={() => onNavigate('dues')}
          className="group relative overflow-hidden rounded-xl border border-slate-200/90 bg-white p-5 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-rose-300 hover:shadow-md"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-rose-500 to-orange-500" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Outstanding Dues</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-rose-100 transition-colors group-hover:bg-rose-600 group-hover:text-white">
              <AlertCircle className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-rose-600 tabular-nums">
              {formatMoney(financialTotals.totalDue, settings.currencySymbol)}
            </span>
            <span className="font-mono text-xs font-semibold text-rose-600 tabular-nums">
              {dueStudentsSummary.totalWithDue} students
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-rose-50">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-500"
              style={{ width: `${financialTotals.overdueShare}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500 tabular-nums">
            <strong className="font-semibold text-rose-700">
              {formatMoney(financialTotals.overdueAmount, settings.currencySymbol)}
            </strong>{' '}
            overdue past deadline
          </p>
        </button>

        {/* KPI 4: Register Attendance */}
        <button
          type="button"
          onClick={() => onNavigate('register')}
          className="group relative overflow-hidden rounded-xl border border-slate-200/90 bg-white p-5 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-500 to-violet-500" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Latest Attendance</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600 ring-1 ring-sky-100 transition-colors group-hover:bg-sky-600 group-hover:text-white">
              <CalendarCheck2 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {attendanceOverview.rate}%
            </span>
            <span className="font-mono text-xs font-semibold text-sky-700 tabular-nums">
              {formatDateShort(attendanceOverview.latestDate)}
            </span>
          </div>
          <div className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-emerald-500"
              style={{
                width: `${
                  attendanceOverview.total > 0
                    ? (attendanceOverview.present / attendanceOverview.total) * 100
                    : 0
                }%`,
              }}
            />
            <div
              className="h-full bg-amber-500"
              style={{
                width: `${
                  attendanceOverview.total > 0
                    ? (attendanceOverview.late / attendanceOverview.total) * 100
                    : 0
                }%`,
              }}
            />
            <div
              className="h-full bg-rose-500"
              style={{
                width: `${
                  attendanceOverview.total > 0
                    ? (attendanceOverview.absent / attendanceOverview.total) * 100
                    : 0
                }%`,
              }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500 tabular-nums">
            <strong className="font-semibold text-emerald-700">{attendanceOverview.present}</strong>{' '}
            Present
            <span className="mx-1.5 text-slate-300">·</span>
            <strong className="font-semibold text-amber-700">{attendanceOverview.late}</strong> Late
            <span className="mx-1.5 text-slate-300">·</span>
            <strong className="font-semibold text-rose-600">{attendanceOverview.absent}</strong>{' '}
            Absent
          </p>
        </button>
      </div>

      {/* Main Analytics Split: Class Ledger (7 cols) + Collection & Channel Mix (5 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Unified Class Performance & Demographics Ledger */}
        <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-slate-50 via-white to-indigo-50/40 px-6 py-4">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Department &amp; Class Ledger
              </h2>
              <p className="text-xs text-slate-500">
                Click any class row to open its attendance and student register
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setClassViewMode('finance')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  classViewMode === 'finance'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Fees &amp; Attendance
              </button>
              <button
                type="button"
                onClick={() => setClassViewMode('demographics')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  classViewMode === 'demographics'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Boys &amp; Girls Ratio
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto">
            {classViewMode === 'finance' ? (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600">
                  <tr>
                    <th className="px-6 py-3">Class</th>
                    <th className="px-3 py-3 text-right">Students</th>
                    <th className="px-3 py-3 text-right">Attendance</th>
                    <th className="px-3 py-3 text-right">Collected</th>
                    <th className="px-3 py-3 text-right">Due</th>
                    <th className="px-6 py-3 text-right">Recovery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classBreakdown.map(
                    ({ cls, studentCount, collected, due, collectionPct, attRate }) => {
                      const style = CLASS_COLOR_STYLES[cls.color];
                      const recoveryBarClass =
                        collectionPct >= 80
                          ? 'bg-emerald-500'
                          : collectionPct >= 50
                          ? 'bg-amber-500'
                          : 'bg-rose-500';
                      const attTextClass =
                        attRate >= 85
                          ? 'text-emerald-700'
                          : attRate >= 65
                          ? 'text-amber-700'
                          : 'text-rose-600';

                      return (
                        <tr
                          key={cls.id}
                          onClick={() => onSelectClassRegister(cls.id)}
                          className="cursor-pointer transition-colors hover:bg-indigo-50/40"
                        >
                          <td className="px-6 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white ${style.bar}`}
                              >
                                {cls.code.slice(0, 2).toUpperCase()}
                              </span>
                              <div>
                                <p className="font-semibold text-slate-900">{cls.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {cls.code} · {cls.sections.length} sec
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                            {studentCount}/{cls.seatCapacity}
                          </td>
                          <td
                            className={`px-3 py-3.5 text-right font-mono font-semibold tabular-nums ${attTextClass}`}
                          >
                            {attRate}%
                          </td>
                          <td className="px-3 py-3.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                            {formatMoney(collected, settings.currencySymbol)}
                          </td>
                          <td
                            className={`px-3 py-3.5 text-right font-mono font-semibold tabular-nums ${
                              due > 0 ? 'text-rose-600' : 'text-emerald-600'
                            }`}
                          >
                            {due > 0 ? formatMoney(due, settings.currencySymbol) : 'Cleared'}
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className={`h-full rounded-full ${recoveryBarClass}`}
                                  style={{ width: `${collectionPct}%` }}
                                />
                              </div>
                              <span className="w-8 font-mono font-semibold text-slate-700 tabular-nums">
                                {collectionPct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            ) : (
              <div>
                {/* Campus Overall Ratio Bar */}
                <div className="border-b border-slate-100 bg-slate-50/40 px-6 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700">
                      Campus Gender Distribution ({genderStats.total} active students)
                    </span>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="font-semibold text-indigo-700">
                        Boys {genderStats.boys} ({genderStats.boysPct}%)
                      </span>
                      <span className="font-semibold text-rose-600">
                        Girls {genderStats.girls} ({genderStats.girlsPct}%)
                      </span>
                    </div>
                  </div>
                  <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-blue-500"
                      style={{ width: `${genderStats.boysPct}%` }}
                    />
                    <div
                      className="h-full bg-gradient-to-r from-rose-500 to-pink-500"
                      style={{ width: `${genderStats.girlsPct}%` }}
                    />
                  </div>
                </div>

                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Class</th>
                      <th className="px-3 py-3 text-right">Total</th>
                      <th className="px-3 py-3 text-right">Boys</th>
                      <th className="px-3 py-3 text-right">Girls</th>
                      <th className="px-3 py-3 text-right">Seats Free</th>
                      <th className="px-6 py-3 text-right">Split</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classBreakdown.map(({ cls, studentCount, boys, girls }) => {
                      const bPct =
                        studentCount > 0 ? Math.round((boys / studentCount) * 100) : 0;
                      const gPct = studentCount > 0 ? 100 - bPct : 0;
                      const style = CLASS_COLOR_STYLES[cls.color];
                      return (
                        <tr
                          key={cls.id}
                          onClick={() => onSelectClassRegister(cls.id)}
                          className="cursor-pointer transition-colors hover:bg-indigo-50/40"
                        >
                          <td className="px-6 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white ${style.bar}`}
                              >
                                {cls.code.slice(0, 2).toUpperCase()}
                              </span>
                              <span className="font-semibold text-slate-900">{cls.name}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3.5 text-right font-mono font-bold text-slate-900 tabular-nums">
                            {studentCount}
                          </td>
                          <td className="px-3 py-3.5 text-right font-mono font-semibold text-indigo-700 tabular-nums">
                            {boys}
                          </td>
                          <td className="px-3 py-3.5 text-right font-mono font-semibold text-rose-600 tabular-nums">
                            {girls}
                          </td>
                          <td className="px-3 py-3.5 text-right font-mono text-slate-600 tabular-nums">
                            {Math.max(0, cls.seatCapacity - studentCount)}
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <div className="ml-auto flex h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full bg-indigo-600"
                                style={{ width: `${bPct}%` }}
                              />
                              <div
                                className="h-full bg-rose-500"
                                style={{ width: `${gPct}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-6 py-3 text-xs text-slate-500">
            <span>{classes.length} active departments</span>
            <button
              type="button"
              onClick={() => onNavigate('setup')}
              className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
            >
              Manage Classes
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Fee Recovery Donut + Channel Breakdown */}
        <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs lg:col-span-5">
          <div className="border-b border-slate-200 bg-gradient-to-r from-emerald-50/60 via-white to-teal-50/50 px-6 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Collection &amp; Payment Mix
                </h2>
                <p className="text-xs text-slate-500">
                  Fee recovery rate across payment channels
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('fee-reports')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 whitespace-nowrap shrink-0"
              >
                Full Report
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between p-6">
            {/* Dual-Tone Donut & Ledger Summary */}
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-6">
              <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
                <svg className="h-32 w-32 -rotate-90" viewBox="0 0 112 112">
                  <circle
                    cx="56"
                    cy="56"
                    r={donutRadius}
                    fill="none"
                    stroke="#FFE4E6"
                    strokeWidth="11"
                  />
                  {pendingStroke > 0 && (
                    <circle
                      cx="56"
                      cy="56"
                      r={donutRadius}
                      fill="none"
                      stroke="#F43F5E"
                      strokeWidth="11"
                      strokeDasharray={`${pendingStroke} ${donutCircumference}`}
                      strokeDashoffset={-collectedStroke}
                    />
                  )}
                  <circle
                    cx="56"
                    cy="56"
                    r={donutRadius}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="11"
                    strokeDasharray={`${collectedStroke} ${donutCircumference}`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                    {financialTotals.collectionRate}%
                  </span>
                  <span className="text-[11px] font-medium text-emerald-700">Recovered</span>
                </div>
              </div>

              <div className="w-full flex-1 divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between py-2.5 first:pt-0">
                  <span className="inline-flex items-center gap-2 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                    Collected
                  </span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    {formatMoney(financialTotals.totalCollected, settings.currencySymbol)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="inline-flex items-center gap-2 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
                    Pending Due
                  </span>
                  <span className="font-mono font-bold text-rose-600 tabular-nums">
                    {formatMoney(financialTotals.totalDue, settings.currencySymbol)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5 last:pb-0">
                  <span className="inline-flex items-center gap-2 text-slate-500">
                    <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500" />
                    Total Net Billed
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatMoney(financialTotals.totalNetBilled, settings.currencySymbol)}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Method Distribution */}
            <div className="mt-6 border-t border-slate-100 pt-5">
              <p className="mb-3.5 text-xs font-semibold text-slate-700">
                Collections by Channel
              </p>
              {paymentMethodMix.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No fee payments collected yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {paymentMethodMix.map(({ method, amount, pct }) => {
                    const style = PAYMENT_CHANNEL_STYLE[method];
                    return (
                      <div key={method} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                            <span className={`h-2 w-2 rounded-xs ${style.dot}`} />
                            {method}
                          </span>
                          <span className="font-mono font-semibold text-slate-800 tabular-nums">
                            {formatMoney(amount, settings.currencySymbol)}{' '}
                            <span className={`text-[11px] ${style.text}`}>({pct}%)</span>
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${style.bar}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Split: Priority Student Dues (7 cols) + Recent Activity Feed (5 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Priority Student Dues Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-rose-50/60 via-white to-orange-50/40 px-6 py-4">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Priority Student Dues
              </h2>
              <p className="text-xs text-slate-500">
                Highest unpaid fee balances requiring follow-up
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('dues')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-800 whitespace-nowrap shrink-0"
            >
              Open Due Tracker
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600">
                <tr>
                  <th className="px-6 py-3">Roll</th>
                  <th className="px-3 py-3">Student &amp; Class</th>
                  <th className="px-3 py-3 text-right">Due Balance</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dueStudentsSummary.topList.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center text-sm text-slate-500">
                      All student fees are cleared.
                    </td>
                  </tr>
                ) : (
                  dueStudentsSummary.topList.map(({ student, fin }) => {
                    const cls = classMap.get(student.classId);
                    const initials = student.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part[0]?.toUpperCase() ?? '')
                      .join('');
                    return (
                      <tr key={student.id} className="transition-colors hover:bg-rose-50/30">
                        <td className="px-6 py-3 font-mono font-semibold text-slate-700 tabular-nums">
                          {student.rollNo}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-50 font-mono text-[11px] font-bold text-rose-700 ring-1 ring-rose-100">
                              {initials || 'ST'}
                            </span>
                            <div>
                              <button
                                type="button"
                                onClick={() => onViewStudent(student)}
                                className="font-semibold text-slate-900 hover:text-indigo-600"
                              >
                                {student.name}
                              </button>
                              <p className="text-[11px] text-slate-500">
                                {cls?.code ?? '—'} · Sec {student.section} ·{' '}
                                {student.guardianPhone || student.phone}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-rose-600 tabular-nums">
                          {formatMoney(fin.totalDue, settings.currencySymbol)}
                        </td>
                        <td className="px-6 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onCollectFeeForStudent(student.id)}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
                          >
                            Collect Due
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Chronological Recent Activity Timeline */}
        <RecentActivityPanel
          students={students}
          transactions={transactions}
          exams={exams}
          attendance={attendance}
          classMap={classMap}
          studentMap={studentMap}
          currencySymbol={settings.currencySymbol}
          onNavigate={onNavigate}
          onOpenAdmission={onOpenAdmission}
          onViewReceipt={onViewReceipt}
          onViewStudent={onViewStudent}
          onSelectClassRegister={onSelectClassRegister}
        />
      </div>
    </div>
  );
}
