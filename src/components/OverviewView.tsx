import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  CalendarCheck2,
  CreditCard,
  GraduationCap,
  Receipt,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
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

const PAYMENT_METHOD_COLORS: Record<PaymentMethod, { bar: string; dot: string }> = {
  Cash: { bar: 'bg-emerald-500', dot: 'bg-emerald-500' },
  bKash: { bar: 'bg-pink-500', dot: 'bg-pink-500' },
  Nagad: { bar: 'bg-orange-500', dot: 'bg-orange-500' },
  'Bank Transfer': { bar: 'bg-blue-500', dot: 'bg-blue-500' },
  Card: { bar: 'bg-violet-500', dot: 'bg-violet-500' },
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
  const { settings, classes, students, invoices, transactions, attendance } = state;
  const [chartTab, setChartTab] = useState<'finance' | 'enrollment'>('finance');
  const [feedTab, setFeedTab] = useState<'receipts' | 'admissions'>('receipts');

  const activeStudents = useMemo(() => students.filter((s) => s.status === 'active'), [students]);
  const totalSeatCapacity = useMemo(
    () => classes.reduce((sum, cls) => sum + cls.seatCapacity, 0),
    [classes]
  );

  const genderStats = useMemo(() => {
    let boys = 0;
    let girls = 0;
    let other = 0;
    const bloodCounts = new Map<string, number>();

    for (const stu of activeStudents) {
      if (stu.gender === 'Male') boys += 1;
      else if (stu.gender === 'Female') girls += 1;
      else other += 1;

      if (stu.bloodGroup) {
        bloodCounts.set(stu.bloodGroup, (bloodCounts.get(stu.bloodGroup) ?? 0) + 1);
      }
    }

    const total = activeStudents.length;
    const boysPct = total > 0 ? Math.round((boys / total) * 100) : 0;
    const girlsPct = total > 0 ? Math.round((girls / total) * 100) : 0;
    const totalSections = classes.reduce((sum, c) => sum + c.sections.length, 0);
    const bloodSummary = [...bloodCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      total,
      boys,
      girls,
      other,
      boysPct,
      girlsPct,
      totalSections,
      bloodSummary,
    };
  }, [activeStudents, classes]);

  const financialTotals = useMemo(() => {
    let totalNetBilled = 0;
    let totalCollected = 0;
    let totalDue = 0;
    let overdueAmount = 0;

    for (const inv of invoices) {
      const net = getInvoiceNetAmount(inv);
      const due = getInvoiceDueAmount(inv);
      totalNetBilled += net;
      totalCollected += inv.paidAmount;
      totalDue += due;
      if (due > 0 && inv.dueDate < '2026-11-28') {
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

  // Latest attendance summary across classes
  const attendanceOverview = useMemo(() => {
    const latestDate = attendance.reduce(
      (max, rec) => (rec.date > max ? rec.date : max),
      '2026-11-27'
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

  // Class-wise breakdown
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

      // Latest day attendance for this class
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

  // Payment Method Mix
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

  // Priority Due Students
  const topDueStudents = useMemo(() => {
    return activeStudents
      .map((stu) => ({
        student: stu,
        fin: getStudentFinancials(stu.id),
      }))
      .filter((item) => item.fin.totalDue > 0)
      .sort((a, b) => b.fin.totalDue - a.fin.totalDue)
      .slice(0, 6);
  }, [activeStudents, getStudentFinancials]);

  // Recent Admissions
  const recentAdmissions = useMemo(() => {
    return [...activeStudents]
      .sort((a, b) => (a.admissionDate < b.admissionDate ? 1 : -1))
      .slice(0, 5);
  }, [activeStudents]);

  const maxClassBilled = Math.max(...classBreakdown.map((c) => c.billed), 1);
  const seatOccupancyRate =
    totalSeatCapacity > 0 ? Math.round((activeStudents.length / totalSeatCapacity) * 100) : 0;

  // Donut chart stroke math
  const donutRadius = 48;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const collectedStroke = (financialTotals.collectionRate / 100) * donutCircumference;

  return (
    <div className="space-y-6">
      {/* Hero Campus Operations Banner with Geometric Visual Accent */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-700 via-blue-600 to-teal-600 p-6 text-white sm:p-7">
        {/* Clean geometric background pattern */}
        <svg
          className="pointer-events-none absolute -top-10 -right-10 h-64 w-64 text-white/10"
          viewBox="0 0 200 200"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="120" cy="80" r="90" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="120" cy="80" r="62" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="120" cy="80" r="34" stroke="currentColor" strokeWidth="1.5" />
        </svg>

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-indigo-100">
              {settings.collegeName} · Academic Session {settings.academicSession}
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Campus Operations & Fee Overview
            </h1>
            <p className="mt-1.5 text-sm text-indigo-100/90">
              Monitor student admissions, daily class-wise attendance registers, fee collections, and pending dues in real time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAdmission}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-50 whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-4 w-4" />
              New Admission
            </button>
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/25 whitespace-nowrap shrink-0"
            >
              <CreditCard className="h-4 w-4" />
              Collect Fee
            </button>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/25 whitespace-nowrap shrink-0"
            >
              <BookOpenCheck className="h-4 w-4" />
              Take Attendance
            </button>
          </div>
        </div>
      </div>

      {/* 4-Column Vibrant KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Students */}
        <button
          type="button"
          onClick={() => onNavigate('admissions')}
          className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all hover:border-blue-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Enrolled Students</span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {activeStudents.length}
            </p>
            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600">
              {seatOccupancyRate}% capacity
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300"
              style={{ width: `${Math.min(100, seatOccupancyRate)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            Boys: <strong className="text-blue-700">{genderStats.boys}</strong> · Girls:{' '}
            <strong className="text-rose-600">{genderStats.girls}</strong> · {classes.length} classes
          </p>
        </button>

        {/* KPI 2: Fees Collected */}
        <button
          type="button"
          onClick={() => onNavigate('fees')}
          className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all hover:border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Fees Collected</span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Wallet className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {formatMoney(financialTotals.totalCollected, settings.currencySymbol)}
            </p>
            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600">
              {financialTotals.collectionRate}%
              <TrendingUp className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${financialTotals.collectionRate}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {transactions.length} receipts · Net billed{' '}
            {formatMoney(financialTotals.totalNetBilled, settings.currencySymbol)}
          </p>
        </button>

        {/* KPI 3: Outstanding Dues */}
        <button
          type="button"
          onClick={() => onNavigate('dues')}
          className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all hover:border-rose-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Outstanding Dues</span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white">
              <AlertTriangle className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <p className="font-mono text-2xl font-bold text-rose-600 tabular-nums">
              {formatMoney(financialTotals.totalDue, settings.currencySymbol)}
            </p>
            <span className="text-xs font-semibold text-rose-600 tabular-nums">
              {topDueStudents.length} students
            </span>
          </div>
          <div className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-amber-100">
            <div
              className="h-full rounded-full bg-rose-600 transition-all duration-300"
              style={{ width: `${financialTotals.overdueShare}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {formatMoney(financialTotals.overdueAmount, settings.currencySymbol)} past due deadline
          </p>
        </button>

        {/* KPI 4: Attendance */}
        <button
          type="button"
          onClick={() => onNavigate('register')}
          className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all hover:border-violet-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Register Attendance</span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white">
              <CalendarCheck2 className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {attendanceOverview.rate}%
            </p>
            <span className="text-xs font-semibold text-violet-700 tabular-nums">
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
              className="h-full bg-amber-400"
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
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {attendanceOverview.present} Present · {attendanceOverview.late} Late ·{' '}
            {attendanceOverview.absent} Absent
          </p>
        </button>
      </div>

      {/* Colorful Class Register Quick-Launch Strip */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Quick Class Registers</h2>
            <p className="text-xs text-slate-500">
              Jump directly into any class register for attendance or fee checks
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('setup')}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap shrink-0"
          >
            Manage Classes
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {classBreakdown.map(({ cls, studentCount, boys, girls, due, attRate }) => {
            const style = CLASS_COLOR_STYLES[cls.color];
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => onSelectClassRegister(cls.id)}
                className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:shadow-sm ${style.bgSoft} ${style.border}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg font-mono text-xs font-bold text-white ${style.bgSolid}`}
                  >
                    {cls.code.slice(0, 3)}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                    {attRate}% att.
                  </span>
                </div>
                <div className="mt-3">
                  <p className={`truncate text-sm font-bold ${style.text}`}>{cls.name}</p>
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      {studentCount} ({boys}B · {girls}G)
                    </span>
                    <span className={due > 0 ? 'font-mono font-semibold text-rose-600' : 'text-emerald-700 font-medium'}>
                      {due > 0 ? `Due ${formatMoney(due, settings.currencySymbol)}` : 'Cleared'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Student Demographics: Boys vs Girls Breakdown & Campus Information */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Boys vs Girls Breakdown by Class */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Students Overview · Boys & Girls Ratio
              </h2>
              <p className="text-xs text-slate-500">
                Total {genderStats.total} active students enrolled across {classes.length} classes
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-blue-700">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
                Boys: {genderStats.boys} ({genderStats.boysPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-600">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
                Girls: {genderStats.girls} ({genderStats.girlsPct}%)
              </span>
            </div>
          </div>

          {/* Overall Boys vs Girls Visual Bar */}
          <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${genderStats.boysPct}%` }}
              title={`Boys: ${genderStats.boys} (${genderStats.boysPct}%)`}
            />
            <div
              className="h-full bg-rose-500 transition-all duration-300"
              style={{ width: `${genderStats.girlsPct}%` }}
              title={`Girls: ${genderStats.girls} (${genderStats.girlsPct}%)`}
            />
          </div>

          {/* Class-by-class Boys & Girls table */}
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="pb-2.5 font-semibold">Class</th>
                  <th className="pb-2.5 text-right font-semibold">Total</th>
                  <th className="pb-2.5 text-right font-semibold text-blue-700">Boys</th>
                  <th className="pb-2.5 text-right font-semibold text-rose-600">Girls</th>
                  <th className="pb-2.5 pl-4 font-semibold">Ratio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classBreakdown.map(({ cls, studentCount, boys, girls }) => {
                  const bPct = studentCount > 0 ? Math.round((boys / studentCount) * 100) : 0;
                  const gPct = studentCount > 0 ? 100 - bPct : 0;
                  const style = CLASS_COLOR_STYLES[cls.color];

                  return (
                    <tr
                      key={cls.id}
                      onClick={() => onSelectClassRegister(cls.id)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-2 font-semibold text-slate-900">
                          <span className={`h-2 w-2 rounded-xs ${style.bar}`} />
                          {cls.name}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {studentCount}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-blue-700 tabular-nums">
                        {boys}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-rose-600 tabular-nums">
                        {girls}
                      </td>
                      <td className="py-2.5 pl-4 w-32">
                        <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full bg-blue-600" style={{ width: `${bPct}%` }} />
                          <div className="h-full bg-rose-500" style={{ width: `${gPct}%` }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Campus Information & Student Stats Snapshot */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Campus Information Summary</h2>
            <p className="text-xs text-slate-500">
              Live enrollment, seat availability, fee standing, and student profile data
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5">
                <p className="text-xs text-blue-700 font-medium">Boys Enrolled</p>
                <p className="mt-1 font-mono text-xl font-bold text-blue-800 tabular-nums">
                  {genderStats.boys}{' '}
                  <span className="text-xs font-normal text-blue-600">
                    ({genderStats.boysPct}%)
                  </span>
                </p>
              </div>
              <div className="rounded-xl border border-rose-100 bg-rose-50/50 p-3.5">
                <p className="text-xs text-rose-700 font-medium">Girls Enrolled</p>
                <p className="mt-1 font-mono text-xl font-bold text-rose-700 tabular-nums">
                  {genderStats.girls}{' '}
                  <span className="text-xs font-normal text-rose-500">
                    ({genderStats.girlsPct}%)
                  </span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="text-xs text-slate-500">Seats Available</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                  {Math.max(0, totalSeatCapacity - genderStats.total)}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    / {totalSeatCapacity}
                  </span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="text-xs text-slate-500">Classes & Sections</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                  {classes.length}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    classes · {genderStats.totalSections} sec
                  </span>
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2.5 border-t border-slate-200 pt-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Fee Standing</span>
              <span className="font-mono font-semibold tabular-nums">
                <span className="text-emerald-700">
                  {genderStats.total - topDueStudents.length} Cleared
                </span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span className="text-rose-600">{topDueStudents.length} With Due</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 shrink-0">Blood Groups</span>
              <span className="truncate font-mono text-slate-700 tabular-nums">
                {genderStats.bloodSummary
                  .map(([group, count]) => `${group}: ${count}`)
                  .join(' · ') || '—'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Analytics Row: Class Breakdown Chart + Fee Collection Donut & Payment Mix */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Interactive Class Finance / Enrollment Chart */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Class-Wise Performance
              </h2>
              <p className="text-xs text-slate-500">
                Compare fee collections, dues, and seat enrollment across departments
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setChartTab('finance')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  chartTab === 'finance'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Fees & Dues
              </button>
              <button
                type="button"
                onClick={() => setChartTab('enrollment')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  chartTab === 'enrollment'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Seat Occupancy
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-3.5">
            {classBreakdown.map(
              ({ cls, studentCount, collected, due, collectionPct, seatPct }) => {
                const style = CLASS_COLOR_STYLES[cls.color];
                const collectedWidth = maxClassBilled > 0 ? (collected / maxClassBilled) * 100 : 0;
                const dueWidth = maxClassBilled > 0 ? (due / maxClassBilled) * 100 : 0;

                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => onSelectClassRegister(cls.id)}
                    className="block w-full rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-left transition-colors hover:border-slate-300 hover:bg-slate-50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className={`h-3 w-3 rounded-sm ${style.bar}`} />
                        <span className="text-sm font-semibold text-slate-900">{cls.name}</span>
                        <span className="text-xs text-slate-500">
                          · {studentCount} students
                        </span>
                      </div>
                      {chartTab === 'finance' ? (
                        <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums">
                          <span className="font-semibold text-emerald-700">
                            {formatMoney(collected, settings.currencySymbol)}
                          </span>
                          <span className="text-slate-300">/</span>
                          <span className={due > 0 ? 'font-semibold text-rose-600' : 'text-slate-400'}>
                            Due {formatMoney(due, settings.currencySymbol)}
                          </span>
                          <span className="text-slate-500">({collectionPct}%)</span>
                        </div>
                      ) : (
                        <div className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                          {studentCount} / {cls.seatCapacity} seats ({seatPct}%)
                        </div>
                      )}
                    </div>

                    {chartTab === 'finance' ? (
                      <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                        <div
                          className="h-full bg-emerald-500 transition-all duration-300"
                          style={{ width: `${collectedWidth}%` }}
                        />
                        <div
                          className="h-full bg-rose-400 transition-all duration-300"
                          style={{ width: `${dueWidth}%` }}
                        />
                      </div>
                    ) : (
                      <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                        <div
                          className={`h-full transition-all duration-300 ${style.bar}`}
                          style={{ width: `${Math.min(100, seatPct)}%` }}
                        />
                      </div>
                    )}
                  </button>
                );
              }
            )}
          </div>
        </div>

        {/* Right: Fee Recovery Donut Chart + Payment Method Mix */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Collection & Payment Mix</h2>
            <p className="text-xs text-slate-500">
              Overall fee recovery ratio and channel breakdown
            </p>

            {/* Donut + Summary Side-by-Side */}
            <div className="mt-5 flex items-center gap-6">
              <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
                <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120">
                  <circle
                    cx="60"
                    cy="60"
                    r={donutRadius}
                    fill="none"
                    stroke="#FFE4E6"
                    strokeWidth="14"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={donutRadius}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="14"
                    strokeDasharray={`${collectedStroke} ${donutCircumference}`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                    {financialTotals.collectionRate}%
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">Collected</span>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                    Collected
                  </span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    {formatMoney(financialTotals.totalCollected, settings.currencySymbol)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-xs bg-rose-400" />
                    Pending Due
                  </span>
                  <span className="font-mono font-bold text-rose-600 tabular-nums">
                    {formatMoney(financialTotals.totalDue, settings.currencySymbol)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                  <span className="text-slate-500">Total Billed</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatMoney(financialTotals.totalNetBilled, settings.currencySymbol)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Payment Method Distribution */}
          <div className="mt-6 border-t border-slate-200 pt-5">
            <p className="mb-3 text-xs font-semibold text-slate-700">
              Collections by Payment Channel
            </p>
            <div className="space-y-2.5">
              {paymentMethodMix.map(({ method, amount, pct }) => {
                const style = PAYMENT_METHOD_COLORS[method];
                return (
                  <div key={method} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                        <span className={`h-2 w-2 rounded-xs ${style.dot}`} />
                        {method}
                      </span>
                      <span className="font-mono text-slate-700 tabular-nums">
                        {formatMoney(amount, settings.currencySymbol)}{' '}
                        <span className="text-slate-400">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full ${style.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Split: Priority Student Dues (7 cols) + Recent Activity Feed (5 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Priority Student Dues Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Priority Student Dues</h2>
              <p className="text-xs text-slate-500">
                Highest unpaid fee balances requiring follow-up
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('dues')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 whitespace-nowrap shrink-0"
            >
              Due Tracker
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3">Roll</th>
                  <th className="px-4 py-3">Student & Class</th>
                  <th className="px-4 py-3 text-right">Due Balance</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {topDueStudents.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-sm text-slate-500">
                      All student fees are cleared!
                    </td>
                  </tr>
                ) : (
                  topDueStudents.map(({ student, fin }) => {
                    const cls = classMap.get(student.classId);
                    return (
                      <tr key={student.id} className="hover:bg-slate-50/80">
                        <td className="px-5 py-3 font-mono text-xs font-bold text-slate-700 tabular-nums">
                          {student.rollNo}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onViewStudent(student)}
                            className="font-semibold text-slate-900 hover:text-indigo-600"
                          >
                            {student.name}
                          </button>
                          <p className="text-xs text-slate-500">
                            {cls?.code ?? '—'} · Sec {student.section} · {student.guardianPhone || student.phone}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-rose-600 tabular-nums">
                          {formatMoney(fin.totalDue, settings.currencySymbol)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onCollectFeeForStudent(student.id)}
                            className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 whitespace-nowrap shrink-0"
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

        {/* Recent Receipts & Recent Admissions Switchable Feed */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setFeedTab('receipts')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  feedTab === 'receipts'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Recent Receipts
              </button>
              <button
                type="button"
                onClick={() => setFeedTab('admissions')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  feedTab === 'admissions'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                New Admissions
              </button>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(feedTab === 'receipts' ? 'fees' : 'admissions')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap shrink-0"
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {feedTab === 'receipts' ? (
            <div className="mt-3 divide-y divide-slate-200">
              {transactions.slice(0, 5).map((txn) => {
                const stu = studentMap.get(txn.studentId);
                const cls = stu ? classMap.get(stu.classId) : undefined;
                const style = cls ? CLASS_COLOR_STYLES[cls.color] : CLASS_COLOR_STYLES.blue;

                return (
                  <div
                    key={txn.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-xl font-display text-xs font-bold text-white shrink-0 ${style.bgSolid}`}
                      >
                        {(stu?.name ?? 'ST')
                          .split(' ')
                          .slice(0, 2)
                          .map((p) => p[0])
                          .join('')
                          .toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {stu?.name ?? 'Student'}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {cls?.code ?? '—'} · {txn.paymentMethod} · {formatDateShort(txn.paidAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                        +{formatMoney(txn.amountPaid, settings.currencySymbol)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onViewReceipt(txn)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-slate-50 hover:text-indigo-600"
                        title="Print Dual Receipt"
                        aria-label={`View receipt ${txn.receiptNo}`}
                      >
                        <Receipt className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-3 divide-y divide-slate-200">
              {recentAdmissions.map((stu) => {
                const cls = classMap.get(stu.classId);
                const style = cls ? CLASS_COLOR_STYLES[cls.color] : CLASS_COLOR_STYLES.blue;
                return (
                  <button
                    key={stu.id}
                    type="button"
                    onClick={() => onViewStudent(stu)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-slate-50/70 first:pt-1 last:pb-1"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-xl font-display text-xs font-bold text-white shrink-0 ${style.bgSolid}`}
                      >
                        {stu.name
                          .split(' ')
                          .slice(0, 2)
                          .map((p) => p[0])
                          .join('')
                          .toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{stu.name}</p>
                        <p className="truncate text-xs text-slate-500">
                          {cls?.name ?? '—'} · Roll <span className="font-mono">{stu.rollNo}</span>
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                      {formatDateShort(stu.admissionDate)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
