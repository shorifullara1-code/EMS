import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Printer,
} from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  FeeCategory,
  FeeInvoice,
  Student,
} from '../types/college';
import {
  CLASS_COLOR_STYLES,
  exportToCSV,
  formatDateShort,
  formatMoney,
  getInvoiceDueAmount,
  getInvoiceNetAmount,
} from '../utils/formatters';

interface FeeStatusReportPanelProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  invoices: FeeInvoice[];
  settings: CollegeSettings;
  onSelectStudentToCollect: (studentId: string) => void;
}

type PaymentStatusFilter = 'all' | 'paid' | 'due_any' | 'unpaid_only';

export function FeeStatusReportPanel({
  students,
  classes,
  classMap,
  invoices,
  settings,
  onSelectStudentToCollect,
}: FeeStatusReportPanelProps) {
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id ?? 'all');
  const [selectedSection, setSelectedSection] = useState<string>('all');
  const [selectedSession, setSelectedSession] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<'all' | FeeCategory>('all');
  const [selectedFeeTitle, setSelectedFeeTitle] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<PaymentStatusFilter>('all');

  const selectedClass = useMemo(
    () => (selectedClassId === 'all' ? undefined : classMap.get(selectedClassId)),
    [selectedClassId, classMap]
  );

  const availableSections = useMemo(() => {
    if (selectedClass) return selectedClass.sections;
    const set = new Set<string>();
    classes.forEach((c) => c.sections.forEach((sec) => set.add(sec)));
    return Array.from(set).sort();
  }, [selectedClass, classes]);

  const availableSessions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.session) set.add(s.session);
    });
    return Array.from(set).sort();
  }, [students]);

  const availableFeeTitles = useMemo(() => {
    const set = new Set<string>();
    invoices.forEach((inv) => {
      if (selectedClassId !== 'all' && inv.classId !== selectedClassId) return;
      if (selectedCategory !== 'all' && inv.category !== selectedCategory) return;
      if (selectedMonth !== 'all' && inv.billingMonth !== selectedMonth) return;
      set.add(inv.title);
    });
    return Array.from(set).sort();
  }, [invoices, selectedClassId, selectedCategory, selectedMonth]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    invoices.forEach((inv) => {
      if (inv.billingMonth) set.add(inv.billingMonth);
    });
    return Array.from(set).sort().reverse();
  }, [invoices]);

  const reportRows = useMemo(() => {
    const matchingStudents = students
      .filter((stu) => {
        if (stu.status !== 'active') return false;
        if (selectedClassId !== 'all' && stu.classId !== selectedClassId) return false;
        if (selectedSection !== 'all' && stu.section !== selectedSection) return false;
        if (selectedSession !== 'all' && stu.session !== selectedSession) return false;
        return true;
      })
      .sort((a, b) => a.rollNo - b.rollNo);

    const rows = matchingStudents.map((stu) => {
      const cls = classMap.get(stu.classId);
      const matchingInvoices = invoices.filter((inv) => {
        if (inv.studentId !== stu.id) return false;
        if (selectedCategory !== 'all' && inv.category !== selectedCategory) return false;
        if (selectedFeeTitle !== 'all' && inv.title !== selectedFeeTitle) return false;
        if (selectedMonth !== 'all' && inv.billingMonth !== selectedMonth) return false;
        return true;
      });

      const netBilled = matchingInvoices.reduce((s, inv) => s + getInvoiceNetAmount(inv), 0);
      const paidAmount = matchingInvoices.reduce((s, inv) => s + inv.paidAmount, 0);
      const dueAmount = matchingInvoices.reduce((s, inv) => s + getInvoiceDueAmount(inv), 0);

      let rowStatus: 'Paid' | 'Partial' | 'Unpaid' | 'Not Billed' = 'Not Billed';
      if (matchingInvoices.length > 0) {
        if (dueAmount === 0 && netBilled > 0) {
          rowStatus = 'Paid';
        } else if (paidAmount > 0 && dueAmount > 0) {
          rowStatus = 'Partial';
        } else {
          rowStatus = 'Unpaid';
        }
      }

      return {
        student: stu,
        collegeClass: cls,
        matchingInvoices,
        netBilled,
        paidAmount,
        dueAmount,
        rowStatus,
      };
    });

    return rows.filter((row) => {
      if (statusFilter === 'paid') return row.rowStatus === 'Paid';
      if (statusFilter === 'due_any') {
        return row.rowStatus === 'Partial' || row.rowStatus === 'Unpaid';
      }
      if (statusFilter === 'unpaid_only') {
        return row.rowStatus === 'Unpaid' || row.rowStatus === 'Not Billed';
      }
      return true;
    });
  }, [
    students,
    classMap,
    invoices,
    selectedClassId,
    selectedSection,
    selectedSession,
    selectedCategory,
    selectedFeeTitle,
    selectedMonth,
    statusFilter,
  ]);

  const summary = useMemo(() => {
    let paidCount = 0;
    let partialCount = 0;
    let unpaidCount = 0;
    let notBilledCount = 0;
    let totalBilled = 0;
    let totalPaid = 0;
    let totalDue = 0;

    reportRows.forEach((r) => {
      if (r.rowStatus === 'Paid') paidCount += 1;
      else if (r.rowStatus === 'Partial') partialCount += 1;
      else if (r.rowStatus === 'Unpaid') unpaidCount += 1;
      else notBilledCount += 1;

      totalBilled += r.netBilled;
      totalPaid += r.paidAmount;
      totalDue += r.dueAmount;
    });

    return {
      totalStudents: reportRows.length,
      paidCount,
      partialCount,
      unpaidCount,
      notBilledCount,
      totalBilled,
      totalPaid,
      totalDue,
    };
  }, [reportRows]);

  const handlePrintReport = () => {
    window.print();
  };

  const handleExportCSV = () => {
    const headers = [
      'Roll No',
      'Student ID',
      'Student Name',
      'Class',
      'Section',
      'Phone',
      'Fee Items',
      'Net Billed',
      'Paid',
      'Due',
      'Status',
    ];
    const rows = reportRows.map((r) => [
      r.student.rollNo,
      r.student.studentCode,
      r.student.name,
      r.collegeClass?.name ?? '',
      r.student.section,
      r.student.phone,
      r.matchingInvoices.map((i) => i.title).join(' | ') || 'No matching fee',
      r.netBilled,
      r.paidAmount,
      r.dueAmount,
      r.rowStatus,
    ]);
    exportToCSV('class_fee_payment_report.csv', headers, rows);
  };

  const feeScopeLabel = useMemo(() => {
    const parts: string[] = [];
    if (selectedCategory !== 'all') parts.push(selectedCategory);
    if (selectedFeeTitle !== 'all') parts.push(selectedFeeTitle);
    if (selectedMonth !== 'all') parts.push(`Month ${selectedMonth}`);
    return parts.length > 0 ? parts.join(' · ') : 'All Fees';
  }, [selectedCategory, selectedFeeTitle, selectedMonth]);

  return (
    <div className="space-y-5">
      {/* Filter Controls (Hidden in Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <FileSpreadsheet className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Class &amp; Section Fee Payment Report
              </h2>
              <p className="text-xs text-slate-500">
                Check who paid or has unpaid dues for any specific fee, class, or section and print the list
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handlePrintReport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report List
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Class</label>
            <select
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setSelectedSection('all');
                setSelectedFeeTitle('all');
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="all">All Classes</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Section</label>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="all">All Sections</option>
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Fee Category</label>
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value as 'all' | FeeCategory);
                setSelectedFeeTitle('all');
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="all">All Categories</option>
              <option value="Tuition">Tuition</option>
              <option value="Admission">Admission</option>
              <option value="Exam">Exam</option>
              <option value="Lab">Lab</option>
              <option value="Library">Library</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Individual Fee Head
            </label>
            <select
              value={selectedFeeTitle}
              onChange={(e) => setSelectedFeeTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="all">All Fee Heads</option>
              {availableFeeTitles.map((title) => (
                <option key={title} value={title}>
                  {title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Billing Month</label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="all">All Months</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Session / Year</label>
            <select
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="all">All Sessions</option>
              {availableSessions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: 'All Students' },
                { id: 'paid', label: 'Paid Only' },
                { id: 'due_any', label: 'Unpaid / Partial Due' },
                { id: 'unpaid_only', label: 'Unpaid (Zero Paid)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-medium text-emerald-700">
              Paid: <strong className="font-mono">{summary.paidCount}</strong>
            </span>
            <span className="font-medium text-amber-700">
              Partial: <strong className="font-mono">{summary.partialCount}</strong>
            </span>
            <span className="font-medium text-rose-600">
              Unpaid: <strong className="font-mono">{summary.unpaidCount}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Printable Report Sheet */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 print:rounded-none print:border-none print:p-0">
        {/* Institutional Header (Visible on Screen & Print) */}
        <div className="border-b-2 border-slate-800 pb-3.5">
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center justify-center gap-2.5">
              {settings.logoUrl && (
                <img
                  src={settings.logoUrl}
                  alt={settings.collegeName}
                  className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                />
              )}
              <div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <h2 className="text-lg font-bold tracking-tight text-slate-900 print:text-base">
                    {settings.collegeName}
                  </h2>
                  {settings.eiinCode && (
                    <span className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {settings.eiinCode}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600">
                  {settings.address} · {settings.phone}
                </p>
              </div>
            </div>
            <p className="mt-2 font-display text-sm font-extrabold tracking-wider text-slate-900 uppercase">
              Class &amp; Section Fee Payment Status List
            </p>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-xs sm:grid-cols-4 print:bg-transparent">
            <div>
              <span className="text-slate-500">Class:</span>{' '}
              <strong className="text-slate-900">
                {selectedClass?.name ?? 'All Classes'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Section:</span>{' '}
              <strong className="text-slate-900">
                {selectedSection === 'all' ? 'All Sections' : `Section ${selectedSection}`}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Fee Filter:</span>{' '}
              <strong className="text-slate-900">{feeScopeLabel}</strong>
            </div>
            <div>
              <span className="text-slate-500">Report Date:</span>{' '}
              <strong className="font-mono text-slate-900">
                {formatDateShort('2026-12-01')}
              </strong>
            </div>
          </div>
        </div>

        {/* Summary KPI Bar */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 print:bg-transparent">
            <p className="text-[11px] text-slate-500">Total Listed</p>
            <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {summary.totalStudents} Students
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 print:bg-transparent">
            <p className="text-[11px] text-slate-500">Net Billed</p>
            <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {formatMoney(summary.totalBilled, settings.currencySymbol)}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 px-3.5 py-2.5 print:bg-transparent">
            <p className="text-[11px] text-emerald-700">Total Paid ({summary.paidCount} full)</p>
            <p className="font-mono text-base font-bold text-emerald-700 tabular-nums">
              {formatMoney(summary.totalPaid, settings.currencySymbol)}
            </p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/40 px-3.5 py-2.5 print:bg-transparent">
            <p className="text-[11px] text-rose-700">
              Total Unpaid ({summary.unpaidCount + summary.partialCount} due)
            </p>
            <p className="font-mono text-base font-bold text-rose-600 tabular-nums">
              {formatMoney(summary.totalDue, settings.currencySymbol)}
            </p>
          </div>
        </div>

        {/* Report Table */}
        <div className="mt-4 overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse border border-slate-300 text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 print:bg-slate-100">
                <th className="w-12 border border-slate-300 px-2 py-2 text-center font-bold">
                  Roll
                </th>
                <th className="border border-slate-300 px-2.5 py-2 font-bold">Student ID</th>
                <th className="border border-slate-300 px-3 py-2 font-bold">Student Name</th>
                <th className="border border-slate-300 px-2.5 py-2 font-bold">Class &amp; Sec</th>
                <th className="border border-slate-300 px-3 py-2 font-bold">Matching Fee(s)</th>
                <th className="border border-slate-300 px-2.5 py-2 text-right font-bold">
                  Net Billed
                </th>
                <th className="border border-slate-300 px-2.5 py-2 text-right font-bold text-emerald-800">
                  Paid
                </th>
                <th className="border border-slate-300 px-2.5 py-2 text-right font-bold text-rose-700">
                  Due
                </th>
                <th className="border border-slate-300 px-2.5 py-2 text-center font-bold">
                  Status
                </th>
                <th className="no-print border border-slate-300 px-2.5 py-2 text-right font-bold">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {reportRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="border border-slate-300 px-6 py-10 text-center text-sm text-slate-500"
                  >
                    No students match the selected class, section, fee, and status filters.
                  </td>
                </tr>
              ) : (
                reportRows.map((row) => {
                  const style = row.collegeClass
                    ? CLASS_COLOR_STYLES[row.collegeClass.color]
                    : CLASS_COLOR_STYLES.blue;

                  return (
                    <tr key={row.student.id} className="hover:bg-slate-50/70">
                      <td className="border border-slate-300 px-2 py-2 text-center font-mono font-bold text-slate-900 tabular-nums">
                        {row.student.rollNo}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 font-mono text-[11px] font-semibold text-indigo-700">
                        {row.student.studentCode}
                      </td>
                      <td className="border border-slate-300 px-3 py-2">
                        <p className="font-semibold text-slate-900">{row.student.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{row.student.phone}</p>
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                          <span className={`no-print h-2 w-2 rounded-xs ${style.bar}`} />
                          {row.collegeClass?.code ?? '—'} · Sec {row.student.section}
                        </span>
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-[11px] text-slate-700">
                        {row.matchingInvoices.length > 0 ? (
                          row.matchingInvoices.map((inv) => inv.title).join(', ')
                        ) : (
                          <span className="text-slate-400">No matching fee invoice</span>
                        )}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right font-mono text-slate-800 tabular-nums">
                        {formatMoney(row.netBilled, settings.currencySymbol)}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatMoney(row.paidAmount, settings.currencySymbol)}
                      </td>
                      <td
                        className={`border border-slate-300 px-2.5 py-2 text-right font-mono font-bold tabular-nums ${
                          row.dueAmount > 0 ? 'text-rose-600' : 'text-slate-400'
                        }`}
                      >
                        {formatMoney(row.dueAmount, settings.currencySymbol)}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-center">
                        {row.rowStatus === 'Paid' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            Paid
                          </span>
                        )}
                        {row.rowStatus === 'Partial' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            Partial
                          </span>
                        )}
                        {row.rowStatus === 'Unpaid' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            Unpaid
                          </span>
                        )}
                        {row.rowStatus === 'Not Billed' && (
                          <span className="text-[11px] font-medium text-slate-400">
                            Not Billed
                          </span>
                        )}
                      </td>
                      <td className="no-print border border-slate-300 px-2.5 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectStudentToCollect(row.student.id)}
                          className="rounded-md bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
                        >
                          {row.dueAmount > 0 ? 'Collect' : 'View'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {reportRows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 font-bold text-slate-900">
                  <td colSpan={5} className="border border-slate-300 px-3 py-2 text-right">
                    Total ({reportRows.length} students)
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                    {formatMoney(summary.totalBilled, settings.currencySymbol)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right font-mono text-emerald-700 tabular-nums">
                    {formatMoney(summary.totalPaid, settings.currencySymbol)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right font-mono text-rose-600 tabular-nums">
                    {formatMoney(summary.totalDue, settings.currencySymbol)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-center font-mono text-[11px]">
                    {summary.paidCount}P / {summary.unpaidCount + summary.partialCount}D
                  </td>
                  <td className="no-print border border-slate-300" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Print Footer Signatures */}
        <div className="mt-6 flex flex-wrap items-end justify-between gap-6 pt-3 text-xs text-slate-600">
          <p className="text-[11px] text-slate-500">
            Software Developed By <span className="font-semibold text-slate-700">Shoriful Islam</span>
          </p>
          <div className="flex items-end gap-10">
            <div className="text-center">
              <div className="mb-1 h-10 w-32 border-b border-slate-400" />
              {settings.accountsOfficerName && (
                <p className="text-[11px] font-bold text-slate-900">
                  {settings.accountsOfficerName}
                </p>
              )}
              <p className="font-medium text-slate-700">Accounts Officer</p>
            </div>
            <div className="text-center">
              <div className="mb-1 flex h-10 w-36 items-end justify-center border-b border-slate-400 pb-0.5">
                {settings.principalSignatureUrl && (
                  <img
                    src={settings.principalSignatureUrl}
                    alt="Principal Signature"
                    className="max-h-9 max-w-full object-contain"
                  />
                )}
              </div>
              {settings.principalName && (
                <p className="text-[11px] font-bold text-slate-900">{settings.principalName}</p>
              )}
              <p className="font-medium text-slate-700">Principal / Head</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
