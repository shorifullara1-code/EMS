import { AlertCircle, CheckCircle2, Clock, CreditCard, Printer, X } from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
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
  onClose: () => void;
  onCollectFee: (studentId: string) => void;
  onEditStudent: (student: Student) => void;
  onViewReceipt: (receipt: FeeTransaction) => void;
}

export function StudentProfileModal({
  student,
  collegeClass,
  settings,
  financials,
  attendanceStats,
  transactions,
  onClose,
  onCollectFee,
  onEditStudent,
  onViewReceipt,
}: StudentProfileModalProps) {
  if (!student) return null;

  const colorStyle = collegeClass
    ? CLASS_COLOR_STYLES[collegeClass.color]
    : CLASS_COLOR_STYLES.blue;

  const studentTxns = transactions.filter((t) => t.studentId === student.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Student Profile: ${student.name}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Top Bar */}
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            {student.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={student.name}
                className="h-11 w-11 rounded-xl border border-slate-200 object-cover shrink-0"
              />
            ) : (
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl font-display text-sm font-bold text-white shrink-0 ${colorStyle.bgSolid}`}
              >
                {student.name
                  .split(' ')
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase()}
              </div>
            )}
            <div>
              <h2 className="text-lg font-bold text-slate-900">{student.name}</h2>
              <p className="text-xs text-slate-500">
                <span className="font-mono font-medium text-slate-700">{student.studentCode}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{collegeClass?.name ?? 'Unassigned'}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>Section {student.section}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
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
              Print Card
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

        {/* Body */}
        <div className="overflow-y-auto p-6 space-y-6">
          {/* Print Header */}
          <div className="hidden print:block border-b border-slate-300 pb-4 text-center">
            <h1 className="text-xl font-bold text-slate-900">{settings.collegeName}</h1>
            <p className="text-xs text-slate-600">
              Student Admission Record · Session {student.session}
            </p>
          </div>

          {/* 3-Column Metrics Row */}
          <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">Net Billed & Paid</p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {formatMoney(financials.totalPaid, settings.currencySymbol)}{' '}
                <span className="text-xs font-normal text-slate-500">
                  / {formatMoney(financials.netBilled, settings.currencySymbol)}
                </span>
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">Current Balance Due</p>
              <p
                className={`mt-1 font-mono text-lg font-bold tabular-nums ${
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
              <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {attendanceStats.rate}%{' '}
                <span className="text-xs font-normal text-slate-500">
                  ({attendanceStats.present}P · {attendanceStats.absent}A · {attendanceStats.late}L)
                </span>
              </p>
            </div>
          </div>

          {/* Bio & Academic Grid */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-b border-slate-200 pb-5 text-sm sm:grid-cols-3">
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
              <p className="font-mono font-medium text-slate-900">{student.phone}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Guardian Phone</p>
              <p className="font-mono font-medium text-slate-900">
                {student.guardianPhone || '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Blood Group & Gender</p>
              <p className="font-medium text-slate-900">
                {student.bloodGroup} · {student.gender}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-3">
              <p className="text-xs text-slate-500">Address</p>
              <p className="font-medium text-slate-900">{student.address || '—'}</p>
            </div>
          </div>

          {/* Fee Invoices */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Fee Invoices & Due Ledger</h3>
              {financials.totalDue > 0 && (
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

          {/* Payment Receipts History */}
          {studentTxns.length > 0 && (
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
                      <button
                        type="button"
                        onClick={() => onViewReceipt(txn)}
                        className="no-print text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap shrink-0"
                      >
                        Receipt
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="no-print flex items-center justify-between border-t border-slate-200 px-6 py-4">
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
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Close
            </button>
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
          </div>
        </div>
      </div>
    </div>
  );
}
