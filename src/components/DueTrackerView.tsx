import { Fragment, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Loader2,
  MessageSquareText,
  Phone,
  Printer,
  Search,
  Send,
  X,
} from 'lucide-react';
import { CollegeClass, CollegeSettings, FeeInvoice, Student } from '../types/college';
import {
  CLASS_COLOR_STYLES,
  exportToCSV,
  formatDateShort,
  formatMoney,
  getInvoiceDueAmount,
  getInvoiceNetAmount,
  isInvoiceOverdue,
} from '../utils/formatters';
import {
  DEFAULT_DUE_SMS_TEMPLATE,
  formatDueSmsMessage,
  getStudentPreferredPhone,
  sendSMS,
  sendSMSCampaign,
} from '../utils/smsService';

interface DueTrackerViewProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  invoices: FeeInvoice[];
  settings: CollegeSettings;
  getStudentFinancials: (studentId: string) => {
    invoices: FeeInvoice[];
    netBilled: number;
    totalPaid: number;
    totalDue: number;
    pendingInvoiceCount: number;
    overdueCount: number;
  };
  onCollectFee: (studentId: string) => void;
  onViewStudent: (student: Student) => void;
  authToken?: string;
  dueTemplate?: string;
}

export function DueTrackerView({
  students,
  classes,
  classMap,
  invoices,
  settings,
  getStudentFinancials,
  onCollectFee,
  onViewStudent,
  authToken,
  dueTemplate,
}: DueTrackerViewProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'overdue' | 'partial'>('all');
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [sendingStudentId, setSendingStudentId] = useState<string | null>(null);
  const [sentStudentIds, setSentStudentIds] = useState<Record<string, boolean>>({});
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [sendingBulk, setSendingBulk] = useState(false);
  const [bulkBanner, setBulkBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const dueSummary = useMemo(() => {
    let totalOutstanding = 0;
    let totalOverdue = 0;
    let totalBilled = 0;
    let totalCollected = 0;

    for (const inv of invoices) {
      totalBilled += getInvoiceNetAmount(inv);
      totalCollected += inv.paidAmount;
      const due = getInvoiceDueAmount(inv);
      totalOutstanding += due;
      if (isInvoiceOverdue(inv)) {
        totalOverdue += due;
      }
    }

    const studentsWithDue = students.filter(
      (s) => s.status === 'active' && getStudentFinancials(s.id).totalDue > 0
    ).length;

    const avgDue = studentsWithDue > 0 ? Math.round(totalOutstanding / studentsWithDue) : 0;
    const recoveryRate =
      totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 100;

    return { totalOutstanding, totalOverdue, studentsWithDue, avgDue, recoveryRate };
  }, [invoices, students, getStudentFinancials]);

  const classDueBreakdown = useMemo(() => {
    return classes.map((cls) => {
      const clsInvoices = invoices.filter((inv) => inv.classId === cls.id);
      const due = clsInvoices.reduce((sum, inv) => sum + getInvoiceDueAmount(inv), 0);
      const overdue = clsInvoices.reduce(
        (sum, inv) => sum + (isInvoiceOverdue(inv) ? getInvoiceDueAmount(inv) : 0),
        0
      );
      return { cls, due, overdue };
    });
  }, [classes, invoices]);

  const maxClassDue = Math.max(...classDueBreakdown.map((c) => c.due), 1);

  const dueRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((stu) => stu.status === 'active')
      .map((stu) => {
        const fin = getStudentFinancials(stu.id);
        const pendingInvs = fin.invoices.filter((inv) => getInvoiceDueAmount(inv) > 0);
        const earliestDueDate =
          pendingInvs.length > 0
            ? pendingInvs.reduce(
                (min, inv) => (inv.dueDate < min ? inv.dueDate : min),
                pendingInvs[0].dueDate
              )
            : '';
        return {
          student: stu,
          fin,
          pendingInvs,
          earliestDueDate,
        };
      })
      .filter(({ student, fin, pendingInvs }) => {
        if (fin.totalDue <= 0) return false;
        if (classFilter !== 'all' && student.classId !== classFilter) return false;
        if (statusFilter === 'overdue' && fin.overdueCount === 0) return false;
        if (
          statusFilter === 'partial' &&
          !pendingInvs.some((inv) => inv.status === 'partial')
        ) {
          return false;
        }
        if (q) {
          return (
            student.name.toLowerCase().includes(q) ||
            String(student.rollNo).includes(q) ||
            student.phone.includes(q) ||
            student.guardianPhone.includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.fin.totalDue - a.fin.totalDue);
  }, [students, classFilter, statusFilter, search, getStudentFinancials]);

  const handleExportDues = () => {
    const headers = [
      'Roll No',
      'Student Name',
      'Class',
      'Section',
      'Phone',
      'Guardian Phone',
      'Pending Invoices',
      'Total Billed',
      'Paid So Far',
      'Balance Due',
      'Earliest Due Date',
    ];
    const rows = dueRows.map(({ student, fin, earliestDueDate }) => {
      const cls = classMap.get(student.classId);
      return [
        student.rollNo,
        student.name,
        cls?.name ?? '',
        student.section,
        student.phone,
        student.guardianPhone,
        fin.pendingInvoiceCount,
        fin.netBilled,
        fin.totalPaid,
        fin.totalDue,
        earliestDueDate,
      ];
    });
    exportToCSV('college_due_tracker_report.csv', headers, rows);
  };

  const handleSendSingleDueSms = async (student: Student, dueAmount: number) => {
    const phone = getStudentPreferredPhone(student);
    const message = formatDueSmsMessage(
      dueTemplate || DEFAULT_DUE_SMS_TEMPLATE,
      student,
      dueAmount,
      settings.collegeName
    );
    setSendingStudentId(student.id);
    const res = await sendSMS(phone, message, {
      type: 'due',
      recipientName: student.name,
      authToken,
    });
    setSendingStudentId(null);
    if (res.ok) {
      setSentStudentIds((prev) => ({ ...prev, [student.id]: true }));
    }
  };

  const handleConfirmBulkDueSms = async () => {
    if (dueRows.length === 0) return;
    setSendingBulk(true);
    setBulkBanner(null);

    const recipients = dueRows
      .map(({ student, fin }) => ({
        to: getStudentPreferredPhone(student),
        name: student.name,
        message: formatDueSmsMessage(
          dueTemplate || DEFAULT_DUE_SMS_TEMPLATE,
          student,
          fin.totalDue,
          settings.collegeName
        ),
      }))
      .filter((r) => r.to.replace(/\D/g, '').length >= 6);

    const res = await sendSMSCampaign(
      {
        title: `Fee Due Alert (${new Date().toLocaleDateString('en-GB')})`,
        message: dueTemplate || DEFAULT_DUE_SMS_TEMPLATE,
        type: 'due',
        recipients,
      },
      authToken
    );

    setSendingBulk(false);
    setConfirmBulkOpen(false);
    setBulkBanner({
      ok: res.ok,
      text: res.ok
        ? `Bulk Due SMS completed: ${res.sent} sent, ${res.failed} failed out of ${res.total}.`
        : res.error || `Bulk Due SMS failed (${res.failed} failed).`,
    });
    if (res.ok) {
      const nextSent: Record<string, boolean> = {};
      dueRows.forEach(({ student }) => {
        nextSent[student.id] = true;
      });
      setSentStudentIds((prev) => ({ ...prev, ...nextSent }));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Due & Arrears Tracker</h1>
          <p className="text-sm text-slate-500">
            Track pending student fees, overdue deadlines, and partial payment balances by class
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={dueRows.length === 0 || sendingBulk}
            onClick={() => setConfirmBulkOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-600 to-amber-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:from-rose-700 hover:to-amber-700 disabled:from-slate-300 disabled:to-slate-300 whitespace-nowrap shrink-0"
          >
            {sendingBulk ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <MessageSquareText className="h-4 w-4" />
            )}
            Send Bulk Due SMS ({dueRows.length})
          </button>
          <button
            type="button"
            onClick={handleExportDues}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            Export Due CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" />
            Print Due List
          </button>
        </div>
      </div>

      {bulkBanner && (
        <div
          className={`no-print flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
            bulkBanner.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{bulkBanner.text}</span>
          <button
            type="button"
            onClick={() => setBulkBanner(null)}
            className="rounded p-1 hover:bg-black/5"
            aria-label="Dismiss SMS summary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4 Due KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-5">
          <p className="text-xs font-medium text-rose-700">Total Outstanding Dues</p>
          <p className="mt-2 font-mono text-2xl font-bold text-rose-700 tabular-nums">
            {formatMoney(dueSummary.totalOutstanding, settings.currencySymbol)}
          </p>
          <p className="mt-1 text-xs text-rose-600/90">Across all active classes</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
          <p className="text-xs font-medium text-amber-800">Past Due Date (Overdue)</p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-800 tabular-nums">
            {formatMoney(dueSummary.totalOverdue, settings.currencySymbol)}
          </p>
          <p className="mt-1 text-xs text-amber-700">Requires immediate follow-up</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Students With Dues</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {dueSummary.studentsWithDue}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Avg. {formatMoney(dueSummary.avgDue, settings.currencySymbol)} per student
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
          <p className="text-xs font-medium text-emerald-800">Overall Recovery Rate</p>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {dueSummary.recoveryRate}%
          </p>
          <p className="mt-1 text-xs text-emerald-700">Of total billed fees collected</p>
        </div>
      </div>

      {/* Colorful Class-wise Due Breakdown */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Class-Wise Pending Dues</h2>
            <p className="text-xs text-slate-500">Click any class bar to filter the due ledger below</p>
          </div>
          {classFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setClassFilter('all')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              Show All Classes
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          {classDueBreakdown.map(({ cls, due, overdue }) => {
            const style = CLASS_COLOR_STYLES[cls.color];
            const widthPct = maxClassDue > 0 ? Math.round((due / maxClassDue) * 100) : 0;
            const isSelected = classFilter === cls.id;

            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setClassFilter(isSelected ? 'all' : cls.id)}
                className={`rounded-xl border p-3.5 text-left transition-all ${
                  isSelected
                    ? `${style.bgSoft} ${style.border}`
                    : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-slate-800">{cls.code}</span>
                  <span className="font-mono text-sm font-bold text-rose-600 tabular-nums">
                    {formatMoney(due, settings.currencySymbol)}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className={`h-full ${style.bar}`} style={{ width: `${widthPct}%` }} />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                  Overdue: {formatMoney(overdue, settings.currencySymbol)}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters */}
      <div className="no-print flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, roll, or phone..."
              className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by class"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Classes</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 self-start rounded-lg bg-slate-100 p-1 lg:self-auto">
          {(
            [
              { id: 'all', label: 'All Dues' },
              { id: 'overdue', label: 'Overdue Only' },
              { id: 'partial', label: 'Partial Paid' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Due Ledger Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3.5">Roll</th>
                <th className="px-4 py-3.5">Student & Class</th>
                <th className="px-4 py-3.5">Guardian Phone</th>
                <th className="px-4 py-3.5">Due Deadline</th>
                <th className="px-4 py-3.5 text-right">Paid</th>
                <th className="px-4 py-3.5 text-right">Due Balance</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {dueRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                    <p className="mt-2 text-sm font-semibold text-slate-800">
                      No pending dues match this filter
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Every student in this view has cleared their balances.
                    </p>
                  </td>
                </tr>
              ) : (
                dueRows.map(({ student, fin, pendingInvs, earliestDueDate }) => {
                  const cls = classMap.get(student.classId);
                  const isExpanded = expandedStudentId === student.id;
                  const hasOverdue = fin.overdueCount > 0;

                  return (
                    <Fragment key={student.id}>
                      <tr className="hover:bg-slate-50/80">
                        <td className="px-5 py-3.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {student.rollNo}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => onViewStudent(student)}
                            className="font-semibold text-slate-900 hover:text-indigo-600"
                          >
                            {student.name}
                          </button>
                          <p className="text-xs text-slate-500">
                            {cls?.name ?? '—'} · Sec {student.section} ·{' '}
                            {fin.pendingInvoiceCount} invoice(s)
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <a
                            href={`tel:${student.guardianPhone || student.phone}`}
                            className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-700 hover:text-indigo-600"
                          >
                            <Phone className="h-3.5 w-3.5 text-slate-400" />
                            {student.guardianPhone || student.phone}
                          </a>
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          {hasOverdue ? (
                            <span className="inline-flex items-center gap-1 font-medium text-rose-600 tabular-nums">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                              Overdue ({formatDateShort(earliestDueDate)})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700 tabular-nums">
                              <Clock className="h-3.5 w-3.5 shrink-0" />
                              Due {formatDateShort(earliestDueDate)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-emerald-700 tabular-nums">
                          {formatMoney(fin.totalPaid, settings.currencySymbol)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-base font-bold text-rose-600 tabular-nums">
                          {formatMoney(fin.totalDue, settings.currencySymbol)}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedStudentId(isExpanded ? null : student.id)
                              }
                              className="no-print inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0"
                            >
                              Details
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={sendingStudentId === student.id}
                              onClick={() => void handleSendSingleDueSms(student, fin.totalDue)}
                              className={`no-print inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                sentStudentIds[student.id]
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                              }`}
                              title="Send Fee Due Reminder SMS"
                            >
                              {sendingStudentId === student.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              {sentStudentIds[student.id] ? 'SMS Sent' : 'Send Due SMS'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onCollectFee(student.id)}
                              className="no-print rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
                            >
                              Collect Due
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={7} className="px-6 py-4">
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-slate-700">
                                Pending Fee Breakdown for {student.name}
                              </p>
                              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                                {pendingInvs.map((inv) => (
                                  <div
                                    key={inv.id}
                                    className="flex flex-wrap items-center justify-between gap-4 px-4 py-2.5 text-xs"
                                  >
                                    <div>
                                      <span className="font-semibold text-slate-900">
                                        {inv.title}
                                      </span>
                                      <span className="mx-1.5 text-slate-300">·</span>
                                      <span className="text-slate-500">
                                        Due {formatDateShort(inv.dueDate)}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-4 font-mono tabular-nums">
                                      <span className="text-slate-500">
                                        Net: {formatMoney(getInvoiceNetAmount(inv), settings.currencySymbol)}
                                      </span>
                                      <span className="text-emerald-700">
                                        Paid: {formatMoney(inv.paidAmount, settings.currencySymbol)}
                                      </span>
                                      <span className="font-bold text-rose-600">
                                        Due: {formatMoney(getInvoiceDueAmount(inv), settings.currencySymbol)}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* In-App Bulk Due SMS Confirmation Modal */}
      {confirmBulkOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                  <MessageSquareText className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Send Bulk Due SMS?</h3>
                  <p className="text-xs text-slate-500">
                    Alert {dueRows.length} student(s) currently shown in this list
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmBulkOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
              <p className="font-semibold text-slate-900 mb-1">Preview Template:</p>
              <p className="leading-relaxed">
                {dueTemplate || DEFAULT_DUE_SMS_TEMPLATE}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={sendingBulk}
                onClick={() => setConfirmBulkOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingBulk}
                onClick={() => void handleConfirmBulkDueSms()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-600 to-amber-600 px-4 py-2 text-xs font-bold text-white hover:from-rose-700 hover:to-amber-700 disabled:opacity-60"
              >
                {sendingBulk ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {sendingBulk ? 'Sending...' : `Send to ${dueRows.length} Student(s)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
