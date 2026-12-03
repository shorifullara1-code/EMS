import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Printer,
  User,
  X,
} from 'lucide-react';
import {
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

interface StudentProfileModalProps {
  student: Student | null;
  collegeClass?: CollegeClass;
  settings: CollegeSettings;
  financials: {
    invoices: FeeInvoice[];
    totalBilled: number;
    totalDiscount: number;
    netBilled: number;
    totalPaid: number;
    totalDue: number;
  };
  attendanceStats: {
    present: number;
    absent: number;
    late: number;
    totalDays: number;
    rate: number;
  };
  transactions: FeeTransaction[];
  exams?: ExamConfig[];
  readOnly?: boolean;
  onClose: () => void;
  onCollectFee: (studentId: string) => void;
  onEditStudent: (student: Student) => void;
  onViewReceipt: (receipt: FeeTransaction) => void;
}

type ModalSectionTab = 'all' | 'results' | 'fees';

function computeGradeAndGpa(percentage: number): { grade: string; gpa: number } {
  if (percentage >= 80) return { grade: 'A+', gpa: 5.0 };
  if (percentage >= 70) return { grade: 'A', gpa: 4.0 };
  if (percentage >= 60) return { grade: 'A-', gpa: 3.5 };
  if (percentage >= 50) return { grade: 'B', gpa: 3.0 };
  if (percentage >= 40) return { grade: 'C', gpa: 2.0 };
  if (percentage >= 33) return { grade: 'D', gpa: 1.0 };
  return { grade: 'F', gpa: 0.0 };
}

export function StudentProfileModal({
  student,
  collegeClass,
  settings,
  financials,
  attendanceStats,
  transactions,
  exams = [],
  readOnly = false,
  onClose,
  onCollectFee,
  onEditStudent,
  onViewReceipt,
}: StudentProfileModalProps) {
  const [sectionTab, setSectionTab] = useState<ModalSectionTab>('all');

  const studentExams = useMemo(() => {
    if (!student) return [];
    return exams
      .filter((ex) => ex.classIds.length === 0 || ex.classIds.includes(student.classId))
      .map((ex) => {
        const stuMarks = ex.marks?.[student.id] ?? {};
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
  }, [exams, student]);

  if (!student) return null;

  const colorStyle = collegeClass
    ? CLASS_COLOR_STYLES[collegeClass.color]
    : CLASS_COLOR_STYLES.blue;

  const studentTxns = transactions.filter((t) => t.studentId === student.id);

  const showInfoSection = sectionTab === 'all';
  const showResultsSection = sectionTab === 'all' || sectionTab === 'results';
  const showFeesSection = sectionTab === 'all' || sectionTab === 'fees';

  const latestResultSummary =
    studentExams.find((r) => r.enteredCount > 0) ?? studentExams[0] ?? null;

  return (
    <div
      className="print-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Student Profile: ${student.name}`}
    >
      <div className="print-modal-card flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Top Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            {student.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={student.name}
                className="h-12 w-12 rounded-xl border border-slate-200 object-cover shrink-0"
              />
            ) : (
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-xl font-display text-sm font-bold text-white shrink-0 ${colorStyle.bgSolid}`}
              >
                {student.name
                  .split(' ')
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-slate-900">{student.name}</h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                    student.status === 'active'
                      ? 'bg-emerald-50 text-emerald-700'
                      : student.status === 'graduated'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {student.status}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                <span className="font-mono font-semibold text-indigo-700">
                  ID: {student.studentCode}
                </span>
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                <span>{collegeClass?.name ?? 'Unassigned'}</span>
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                <span>Section {student.section}</span>
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                <span>Roll {student.rollNo}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Details
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close profile"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Section Filter Tabs */}
        <div className="no-print flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50/70 px-6 py-2.5">
          {(
            [
              { id: 'all', label: 'Full Details, Info & Results', icon: User },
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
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
        <div className="overflow-y-auto p-6 space-y-6 print:overflow-visible">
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
              Student Complete Information, Academic Results &amp; Ledger — Session {student.session}
            </p>
            <p className="mt-1 text-xs text-slate-700">
              Name: <strong>{student.name}</strong> · ID:{' '}
              <strong className="font-mono">{student.studentCode}</strong> · Class:{' '}
              <strong>{collegeClass?.name ?? '—'}</strong> · Sec {student.section} · Roll{' '}
              <strong>{student.rollNo}</strong>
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
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-slate-50/40 p-4 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-xs text-slate-500">Student ID</p>
                  <p className="font-mono font-bold text-indigo-700">{student.studentCode}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Class / Section / Roll</p>
                  <p className="font-medium text-slate-900">
                    {collegeClass?.name ?? '—'} · Sec {student.section} · Roll {student.rollNo}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Academic Session</p>
                  <p className="font-mono font-medium text-slate-900">{student.session}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Father&apos;s Name</p>
                  <p className="font-medium text-slate-900">{student.fatherName || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Mother&apos;s Name</p>
                  <p className="font-medium text-slate-900">{student.motherName || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Admission Date</p>
                  <p className="font-medium text-slate-900 tabular-nums">
                    {formatDateShort(student.admissionDate)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Student Phone</p>
                  <p className="font-mono font-medium text-slate-900">{student.phone || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Guardian Phone</p>
                  <p className="font-mono font-medium text-slate-900">
                    {student.guardianPhone || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Email</p>
                  <p className="truncate font-medium text-slate-900">{student.email || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Date of Birth</p>
                  <p className="font-medium text-slate-900 tabular-nums">
                    {formatDateShort(student.dateOfBirth)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Blood Group &amp; Gender</p>
                  <p className="font-medium text-slate-900">
                    {student.bloodGroup} · {student.gender}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Department</p>
                  <p className="font-medium text-slate-900">
                    {collegeClass?.department || '—'}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <p className="text-xs text-slate-500">Address</p>
                  <p className="font-medium text-slate-900">{student.address || '—'}</p>
                </div>
                {student.notes && (
                  <div className="col-span-2 sm:col-span-3">
                    <p className="text-xs text-slate-500">Remarks / Notes</p>
                    <p className="font-medium text-slate-800">{student.notes}</p>
                  </div>
                )}
              </div>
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
                    onClick={() => {
                      onClose();
                      onCollectFee(student.id);
                    }}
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
                            <td className="px-4 py-2.5 font-medium text-slate-900">{inv.title}</td>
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
                        <span className="font-mono">{txn.receiptNo}</span> · {txn.paymentMethod} ·{' '}
                        {formatDateShort(txn.paidAt)}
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

        {/* Footer */}
        <div className="no-print flex items-center justify-between border-t border-slate-200 px-6 py-4">
          <div>
            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditStudent(student);
                }}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Edit Profile
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Close
            </button>
            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCollectFee(student.id);
                }}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
              >
                Collect Fee
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
