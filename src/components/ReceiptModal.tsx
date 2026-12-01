import { CheckCircle2, Printer, Scissors, X } from 'lucide-react';
import { CollegeClass, CollegeSettings, FeeTransaction, Student } from '../types/college';
import { formatDateShort, formatMoney } from '../utils/formatters';

interface ReceiptModalProps {
  receipt: FeeTransaction | null;
  student?: Student;
  collegeClass?: CollegeClass;
  settings: CollegeSettings;
  remainingDue: number;
  onClose: () => void;
}

interface ReceiptSlipProps {
  copyLabel: 'Student Copy' | 'College Copy';
  receipt: FeeTransaction;
  student?: Student;
  collegeClass?: CollegeClass;
  settings: CollegeSettings;
  remainingDue: number;
}

function ReceiptSlip({
  copyLabel,
  receipt,
  student,
  collegeClass,
  settings,
  remainingDue,
}: ReceiptSlipProps) {
  const isStudentCopy = copyLabel === 'Student Copy';

  return (
    <div className="break-inside-avoid rounded-xl border border-slate-300 bg-white p-5 print:rounded-lg print:p-4">
      {/* Header with College Name & Copy Stamp */}
      <div className="flex items-start justify-between gap-3 border-b border-dashed border-slate-300 pb-3.5">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-slate-900">
            {settings.collegeName}
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {settings.address} · {settings.phone}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <span
            className={`inline-block rounded-md border px-2.5 py-0.5 text-[11px] font-bold tracking-wide uppercase ${
              isStudentCopy
                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
            }`}
          >
            {copyLabel}
          </span>
          <p className="mt-1 font-mono text-[11px] font-semibold text-slate-700">
            {receipt.receiptNo}
          </p>
        </div>
      </div>

      {/* Student & Payment Metadata */}
      <div className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div>
          <p className="text-[11px] text-slate-500">Student Name</p>
          <p className="font-semibold text-slate-900">{student?.name ?? 'Unknown'}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-slate-500">Payment Date</p>
          <p className="font-medium text-slate-900 tabular-nums">
            {formatDateShort(receipt.paidAt)}
          </p>
        </div>

        <div>
          <p className="text-[11px] text-slate-500">Class & Roll</p>
          <p className="font-medium text-slate-800">
            {collegeClass?.name ?? '—'} · Sec {student?.section ?? '—'} · Roll{' '}
            <span className="font-mono font-semibold">{student?.rollNo ?? '—'}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-slate-500">Payment Method</p>
          <p className="font-medium text-slate-800">{receipt.paymentMethod}</p>
        </div>
      </div>

      {/* Fee Breakdown Box */}
      <div className="mt-3.5 rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 print:bg-slate-50">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700">{receipt.invoiceTitle}</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {formatMoney(receipt.amountPaid, settings.currencySymbol)}
          </span>
        </div>
        {receipt.remarks && (
          <p className="mt-1 text-[11px] text-slate-500">Note: {receipt.remarks}</p>
        )}
        <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5">
          <span className="text-xs font-semibold text-slate-900">Amount Received</span>
          <span className="font-mono text-base font-bold text-emerald-700 tabular-nums">
            {formatMoney(receipt.amountPaid, settings.currencySymbol)}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px]">
          <span className="text-slate-500">Remaining Total Due</span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              remainingDue > 0 ? 'text-rose-600' : 'text-emerald-700'
            }`}
          >
            {remainingDue > 0
              ? formatMoney(remainingDue, settings.currencySymbol)
              : 'Cleared (0)'}
          </span>
        </div>
      </div>

      {/* Signatures & Footer */}
      <div className="mt-5 flex items-end justify-between gap-4 border-t border-slate-200 pt-3 text-[11px] text-slate-500">
        <div>
          <p className="text-slate-700 font-medium">
            Session {student?.session ?? settings.academicSession}
          </p>
          <p className="mt-0.5">Collected by: {receipt.collectedBy}</p>
        </div>
        <div className="text-right">
          <div className="ml-auto mb-1 w-32 border-b border-slate-400 pt-4" />
          <p>Accounts Officer</p>
        </div>
      </div>
    </div>
  );
}

export function ReceiptModal({
  receipt,
  student,
  collegeClass,
  settings,
  remainingDue,
  onClose,
}: ReceiptModalProps) {
  if (!receipt) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="print-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Fee Payment Receipt"
    >
      <div className="print-modal-card flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Top bar */}
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Official Fee Receipt (Dual Copy)
              </h3>
              <p className="text-xs text-slate-500">
                Includes both Student Copy and College Copy on a single print sheet
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close receipt"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable Dual Receipt Body */}
        <div className="overflow-y-auto p-5 sm:p-6 print:overflow-visible print:p-0">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 print:grid-cols-1 print:gap-0">
            {/* Copy 1: Student Copy */}
            <ReceiptSlip
              copyLabel="Student Copy"
              receipt={receipt}
              student={student}
              collegeClass={collegeClass}
              settings={settings}
              remainingDue={remainingDue}
            />

            {/* Cut line visible in print & mobile stack */}
            <div className="hidden print:flex items-center gap-3 py-4 text-slate-400">
              <Scissors className="h-4 w-4 shrink-0" />
              <div className="h-px flex-1 border-t border-dashed border-slate-400" />
              <span className="text-[10px] font-medium uppercase tracking-widest">
                Cut Here
              </span>
              <div className="h-px flex-1 border-t border-dashed border-slate-400" />
            </div>

            {/* Copy 2: College Copy */}
            <ReceiptSlip
              copyLabel="College Copy"
              receipt={receipt}
              student={student}
              collegeClass={collegeClass}
              settings={settings}
              remainingDue={remainingDue}
            />
          </div>
        </div>

        {/* Footer actions */}
        <div className="no-print flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
          <p className="text-xs text-slate-500">
            Both copies (Student Copy & College Copy) will print together.
          </p>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" />
              Print Both Copies
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
