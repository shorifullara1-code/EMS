import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  CalendarCheck2,
  CreditCard,
  GraduationCap,
  Receipt,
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

const PAYMENT_CHANNEL_BAR: Record<PaymentMethod, string> = {
  Cash: 'bg-emerald-600',
  bKash: 'bg-rose-500',
  Nagad: 'bg-amber-500',
  'Bank Transfer': 'bg-indigo-600',
  Card: 'bg-slate-700',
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
  const [feedTab, setFeedTab] = useState<'receipts' | 'admissions' | 'exams'>('receipts');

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

  const recentAdmissions = useMemo(() => {
    return [...activeStudents]
      .sort((a, b) => (a.admissionDate < b.admissionDate ? 1 : -1))
      .slice(0, 5);
  }, [activeStudents]);

  const seatOccupancyRate =
    totalSeatCapacity > 0 ? Math.round((activeStudents.length / totalSeatCapacity) * 100) : 0;

  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const collectedStroke = (financialTotals.collectionRate / 100) * donutCircumference;

  return (
    <div className="space-y-6">
      {/* Executive Header Strip */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {settings.collegeName}
            <span className="mx-1.5 text-slate-300">·</span>
            Session {settings.academicSession}
            <span className="mx-1.5 text-slate-300">·</span>
            {classes.length} Classes, {genderStats.totalSections} Sections
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            Campus Operations Overview
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <BookOpenCheck className="h-3.5 w-3.5 text-slate-500" />
            Attendance
          </button>
          <button
            type="button"
            onClick={() => onNavigate('exams')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <GraduationCap className="h-3.5 w-3.5 text-slate-500" />
            Exam &amp; Admit
          </button>
          <button
            type="button"
            onClick={() => onNavigate('fees')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <CreditCard className="h-3.5 w-3.5 text-slate-500" />
            Collect Fee
          </button>
          <button
            type="button"
            onClick={onOpenAdmission}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" />
            New Admission
          </button>
        </div>
      </div>

      {/* 4-Column Clean Architectural KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Enrolled Students */}
        <button
          type="button"
          onClick={() => onNavigate('admissions')}
          className="group rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-slate-300"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Enrolled Students</span>
            <Users className="h-4 w-4 text-slate-400 transition-colors group-hover:text-indigo-600" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {activeStudents.length}
            </span>
            <span className="inline-flex items-center gap-0.5 font-mono text-xs font-medium text-slate-600 tabular-nums">
              {seatOccupancyRate}% filled
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
            </span>
          </div>
          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-indigo-600"
              style={{ width: `${Math.min(100, seatOccupancyRate)}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500 tabular-nums">
            Boys <strong className="font-semibold text-slate-800">{genderStats.boys}</strong>
            <span className="mx-1.5 text-slate-300">·</span>
            Girls <strong className="font-semibold text-slate-800">{genderStats.girls}</strong>
            <span className="mx-1.5 text-slate-300">·</span>
            {Math.max(0, totalSeatCapacity - genderStats.total)} seats open
          </p>
        </button>

        {/* KPI 2: Fees Collected */}
        <button
          type="button"
          onClick={() => onNavigate('fees')}
          className="group rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-slate-300"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Fees Collected</span>
            <Wallet className="h-4 w-4 text-slate-400 transition-colors group-hover:text-emerald-600" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatMoney(financialTotals.totalCollected, settings.currencySymbol)}
            </span>
            <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
              {financialTotals.collectionRate}% rate
            </span>
          </div>
          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-emerald-600"
              style={{ width: `${financialTotals.collectionRate}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500 tabular-nums">
            {transactions.length} receipts
            <span className="mx-1.5 text-slate-300">·</span>
            Billed {formatMoney(financialTotals.totalNetBilled, settings.currencySymbol)}
          </p>
        </button>

        {/* KPI 3: Outstanding Dues */}
        <button
          type="button"
          onClick={() => onNavigate('dues')}
          className="group rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-slate-300"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Outstanding Dues</span>
            <AlertCircle className="h-4 w-4 text-slate-400 transition-colors group-hover:text-rose-600" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-rose-600 tabular-nums">
              {formatMoney(financialTotals.totalDue, settings.currencySymbol)}
            </span>
            <span className="font-mono text-xs font-medium text-slate-600 tabular-nums">
              {dueStudentsSummary.totalWithDue} students
            </span>
          </div>
          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-rose-500"
              style={{ width: `${financialTotals.overdueShare}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500 tabular-nums">
            {formatMoney(financialTotals.overdueAmount, settings.currencySymbol)} overdue past deadline
          </p>
        </button>

        {/* KPI 4: Register Attendance */}
        <button
          type="button"
          onClick={() => onNavigate('register')}
          className="group rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-slate-300"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Latest Attendance</span>
            <CalendarCheck2 className="h-4 w-4 text-slate-400 transition-colors group-hover:text-indigo-600" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {attendanceOverview.rate}%
            </span>
            <span className="font-mono text-xs font-medium text-slate-500 tabular-nums">
              {formatDateShort(attendanceOverview.latestDate)}
            </span>
          </div>
          <div className="mt-3 flex h-1 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-emerald-600"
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
            {attendanceOverview.present} Present
            <span className="mx-1.5 text-slate-300">·</span>
            {attendanceOverview.late} Late
            <span className="mx-1.5 text-slate-300">·</span>
            {attendanceOverview.absent} Absent
          </p>
        </button>
      </div>

      {/* Main Analytics Split: Class Ledger (7 cols) + Collection & Channel Mix (5 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Unified Class Performance & Demographics Ledger */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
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
                    ? 'bg-white text-slate-900 shadow-xs'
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
                    ? 'bg-white text-slate-900 shadow-xs'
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
                <thead className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600">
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
                      return (
                        <tr
                          key={cls.id}
                          onClick={() => onSelectClassRegister(cls.id)}
                          className="cursor-pointer transition-colors hover:bg-slate-50"
                        >
                          <td className="px-6 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <span className={`h-2 w-2 rounded-xs shrink-0 ${style.bar}`} />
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
                          <td className="px-3 py-3.5 text-right font-mono text-slate-700 tabular-nums">
                            {attRate}%
                          </td>
                          <td className="px-3 py-3.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                            {formatMoney(collected, settings.currencySymbol)}
                          </td>
                          <td
                            className={`px-3 py-3.5 text-right font-mono font-semibold tabular-nums ${
                              due > 0 ? 'text-rose-600' : 'text-slate-400'
                            }`}
                          >
                            {due > 0 ? formatMoney(due, settings.currencySymbol) : 'Cleared'}
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full bg-emerald-600"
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
                <div className="border-b border-slate-100 px-6 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700">
                      Campus Gender Distribution ({genderStats.total} active students)
                    </span>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="text-indigo-700 font-semibold">
                        Boys {genderStats.boys} ({genderStats.boysPct}%)
                      </span>
                      <span className="text-rose-600 font-semibold">
                        Girls {genderStats.girls} ({genderStats.girlsPct}%)
                      </span>
                    </div>
                  </div>
                  <div className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-indigo-600"
                      style={{ width: `${genderStats.boysPct}%` }}
                    />
                    <div
                      className="h-full bg-rose-500"
                      style={{ width: `${genderStats.girlsPct}%` }}
                    />
                  </div>
                </div>

                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600">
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
                          className="cursor-pointer transition-colors hover:bg-slate-50"
                        >
                          <td className="px-6 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <span className={`h-2 w-2 rounded-xs shrink-0 ${style.bar}`} />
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
                            <div className="ml-auto flex h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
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

          <div className="flex items-center justify-between border-t border-slate-100 px-6 py-3 text-xs text-slate-500">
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
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Collection &amp; Payment Mix
            </h2>
            <p className="text-xs text-slate-500">
              Fee recovery rate across payment channels
            </p>

            {/* Refined Donut & Ledger Summary */}
            <div className="mt-5 flex items-center gap-6">
              <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
                <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112">
                  <circle
                    cx="56"
                    cy="56"
                    r={donutRadius}
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth="10"
                  />
                  <circle
                    cx="56"
                    cy="56"
                    r={donutRadius}
                    fill="none"
                    stroke="#059669"
                    strokeWidth="10"
                    strokeDasharray={`${collectedStroke} ${donutCircumference}`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {financialTotals.collectionRate}%
                  </span>
                  <span className="text-[11px] text-slate-500">Recovered</span>
                </div>
              </div>

              <div className="flex-1 divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between py-2 first:pt-0">
                  <span className="text-slate-600">Collected</span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    {formatMoney(financialTotals.totalCollected, settings.currencySymbol)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-slate-600">Pending Due</span>
                  <span className="font-mono font-bold text-rose-600 tabular-nums">
                    {formatMoney(financialTotals.totalDue, settings.currencySymbol)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 last:pb-0">
                  <span className="text-slate-500">Total Net Billed</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatMoney(financialTotals.totalNetBilled, settings.currencySymbol)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Payment Method Distribution */}
          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="mb-3 text-xs font-semibold text-slate-700">
              Collections by Channel
            </p>
            <div className="space-y-3">
              {paymentMethodMix.map(({ method, amount, pct }) => (
                <div key={method} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{method}</span>
                    <span className="font-mono text-slate-800 tabular-nums">
                      {formatMoney(amount, settings.currencySymbol)}{' '}
                      <span className="text-slate-400">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full ${PAYMENT_CHANNEL_BAR[method]}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Split: Priority Student Dues (7 cols) + Recent Activity Feed (5 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Priority Student Dues Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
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
              <thead className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600">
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
                    return (
                      <tr key={student.id} className="hover:bg-slate-50/80">
                        <td className="px-6 py-3 font-mono font-semibold text-slate-700 tabular-nums">
                          {student.rollNo}
                        </td>
                        <td className="px-3 py-3">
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
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-rose-600 tabular-nums">
                          {formatMoney(fin.totalDue, settings.currencySymbol)}
                        </td>
                        <td className="px-6 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onCollectFeeForStudent(student.id)}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap shrink-0"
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

        {/* Switchable Activity Feed: Receipts / Admissions / Exams */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setFeedTab('receipts')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  feedTab === 'receipts'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Receipts
              </button>
              <button
                type="button"
                onClick={() => setFeedTab('admissions')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  feedTab === 'admissions'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Admissions
              </button>
              <button
                type="button"
                onClick={() => setFeedTab('exams')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  feedTab === 'exams'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Exams
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onNavigate(
                  feedTab === 'receipts'
                    ? 'fees'
                    : feedTab === 'admissions'
                    ? 'admissions'
                    : 'exams'
                )
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap shrink-0"
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1">
            {feedTab === 'receipts' ? (
              <div className="mt-2 divide-y divide-slate-100">
                {transactions.slice(0, 5).map((txn) => {
                  const stu = studentMap.get(txn.studentId);
                  const cls = stu ? classMap.get(stu.classId) : undefined;
                  return (
                    <div
                      key={txn.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-2 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {stu?.name ?? 'Student'}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {cls?.code ?? '—'} · {txn.paymentMethod} ·{' '}
                          {formatDateShort(txn.paidAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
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
            ) : feedTab === 'admissions' ? (
              <div className="mt-2 divide-y divide-slate-100">
                {recentAdmissions.map((stu) => {
                  const cls = classMap.get(stu.classId);
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() => onViewStudent(stu)}
                      className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-slate-50/70 first:pt-2 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {stu.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {cls?.name ?? '—'} · Roll{' '}
                          <span className="font-mono">{stu.rollNo}</span>
                        </p>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                        {formatDateShort(stu.admissionDate)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mt-2 divide-y divide-slate-100">
                {exams.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    No exams scheduled yet.
                  </p>
                ) : (
                  exams.slice(0, 4).map((ex) => {
                    const seated = ex.rooms.reduce(
                      (sum, r) => sum + r.allocations.length,
                      0
                    );
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => onNavigate('exams')}
                        className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-slate-50/70 first:pt-2 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {ex.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {ex.subjects.length} subjects · {ex.rooms.length} rooms ·{' '}
                            {seated} seated
                          </p>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-indigo-600 shrink-0">
                          {ex.academicYear}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
