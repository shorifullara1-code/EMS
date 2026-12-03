import { CheckCircle2, Printer, Scissors, X } from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  FeeInvoice,
  FeeTransaction,
  Student,
} from '../types/college';
import {
  formatDateShort,
  formatMoney,
  getInvoiceDueAmount,
} from '../utils/formatters';
import { ReceiptBarcode } from './ReceiptBarcode';

interface ReceiptModalProps {
  receipt: FeeTransaction | null;
  student?: Student;
  collegeClass?: CollegeClass;
  invoice?: FeeInvoice;
  settings: CollegeSettings;
  remainingDue: number;
  onClose: () => void;
}

interface ReceiptSlipProps {
  copyLabel: 'Student Copy' | 'College Copy';
  receipt: FeeTransaction;
  student?: Student;
  collegeClass?: CollegeClass;
  invoice?: FeeInvoice;
  settings: CollegeSettings;
  remainingDue: number;
}

function getInitials(name?: string): string {
  if (!name) return 'ST';
  const parts = name.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function ReceiptSlip({
  copyLabel,
  receipt,
  student,
  collegeClass,
  invoice,
  settings,
  remainingDue,
}: ReceiptSlipProps) {
  const isStudentCopy = copyLabel === 'Student Copy';
  const currency = settings.currencySymbol;

  // Build normalized table rows from lineItems -> feeSnapshot -> invoice fallback
  const rows =
    receipt.lineItems && receipt.lineItems.length > 0
      ? receipt.lineItems.map((item) => ({
          key: item.invoiceId,
          title: item.title,
          category: item.category,
          billingMonth: item.billingMonth,
          grossAmount: item.grossAmount,
          lateFineAdded: item.lateFineAdded,
          discount: item.discountBefore + item.waiverAppliedNow,
          previouslyPaid: item.previouslyPaid,
          paidNow: item.paidNow,
          balanceAfter: item.balanceAfter,
        }))
      : [
          {
            key: receipt.invoiceId || 'item_01',
            title: receipt.invoiceTitle,
            category: receipt.feeSnapshot?.category ?? invoice?.category ?? 'Fee',
            billingMonth: receipt.feeSnapshot?.billingMonth ?? invoice?.billingMonth ?? '—',
            grossAmount:
              receipt.feeSnapshot?.grossAmount ?? invoice?.totalAmount ?? receipt.amountPaid,
            lateFineAdded: 0,
            discount: receipt.feeSnapshot?.discount ?? invoice?.discount ?? 0,
            previouslyPaid:
              receipt.feeSnapshot?.previouslyPaid ??
              (invoice ? Math.max(0, invoice.paidAmount - receipt.amountPaid) : 0),
            paidNow: receipt.amountPaid,
            balanceAfter:
              receipt.feeSnapshot?.balanceAfter ??
              (invoice ? getInvoiceDueAmount(invoice) : 0),
          },
        ];

  const totalGross = rows.reduce((s, r) => s + r.grossAmount + r.lateFineAdded, 0);
  const totalDiscount = rows.reduce((s, r) => s + r.discount, 0);
  const totalPrevPaid = rows.reduce((s, r) => s + r.previouslyPaid, 0);
  const totalBalanceAfter = rows.reduce((s, r) => s + r.balanceAfter, 0);

  const contactLine = [settings.address, settings.phone].filter(Boolean).join(' · ');
  const digitalLine = [settings.email, settings.website].filter(Boolean).join(' · ');

  const compactPrintRows = rows.length > 4;

  return (
    <div className="break-inside-avoid rounded-xl border border-slate-300 bg-white p-4 sm:p-5 print:flex print:h-[133mm] print:max-h-[133mm] print:flex-col print:justify-between print:overflow-hidden print:rounded-lg print:border-slate-400 print:p-3">
      <div>
        {/* Centered Institution Top Header */}
        <div className="border-b border-dashed border-slate-300 pb-2.5 print:pb-1.5">
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center justify-center gap-2.5">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={`${settings.collegeName} logo`}
                  className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1 print:h-8 print:w-8 print:p-0.5"
                />
              ) : (
                <svg
                  viewBox="0 0 36 36"
                  className="h-11 w-11 shrink-0 print:h-8 print:w-8"
                  aria-hidden="true"
                >
                  <rect width="36" height="36" rx="9" fill="#4F46E5" />
                  <path d="M18 8L28 13L18 18L8 13L18 8Z" fill="#FFFFFF" />
                  <path
                    d="M11.5 16.5V22.5C11.5 24.4 14.4 26 18 26C21.6 26 24.5 24.4 24.5 22.5V16.5L18 19.8L11.5 16.5Z"
                    fill="#C7D2FE"
                  />
                </svg>
              )}
              <div className="text-left sm:text-center print:text-center">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <h2 className="text-base font-bold tracking-tight text-slate-900 print:text-[13px] print:leading-tight">
                    {settings.collegeName}
                  </h2>
                  {settings.eiinCode && (
                    <span className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 print:text-[9px] print:py-0">
                      {settings.eiinCode}
                    </span>
                  )}
                </div>
                {settings.collegeSubtitle && (
                  <p className="text-[11px] font-medium text-slate-600 print:text-[9.5px] print:leading-tight">
                    {settings.collegeSubtitle}
                  </p>
                )}
              </div>
            </div>

            {contactLine && (
              <p className="mt-1 text-[11px] text-slate-500 print:mt-0.5 print:text-[9px] print:leading-tight">
                {contactLine}
              </p>
            )}
            {digitalLine && (
              <p className="text-[10px] text-slate-500 print:text-[8.5px] print:leading-tight">
                {digitalLine}
              </p>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-1.5 print:mt-1.5 print:bg-slate-50 print:px-2.5 print:py-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold tracking-widest text-slate-600 uppercase print:text-[9px]">
                Money Receipt
              </span>
              <span className="text-slate-300" aria-hidden="true">
                |
              </span>
              <span className="font-mono text-xs font-bold text-slate-900 print:text-[11px]">
                {receipt.receiptNo}
              </span>
            </div>
            <span
              className={`inline-block rounded-md border px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase print:px-2 print:py-0 print:text-[9px] ${
                isStudentCopy
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800'
              }`}
            >
              {copyLabel}
            </span>
          </div>
        </div>

        {/* Student Photo + Identity & Payment Timestamp Grid */}
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between print:mt-2 print:flex-row print:gap-2">
          <div className="flex min-w-0 items-start gap-3 print:gap-2.5">
            {student?.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={student.name}
                className="h-14 w-12 shrink-0 rounded-lg border border-slate-300 object-cover print:h-11 print:w-9"
              />
            ) : (
              <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-100 font-display text-sm font-bold text-slate-600 print:h-11 print:w-9 print:text-xs">
                {getInitials(student?.name)}
              </div>
            )}

            <div className="min-w-0 space-y-0.5 text-xs print:leading-tight">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold text-slate-900 print:text-[11px]">
                  {student?.name ?? 'Unknown Student'}
                </p>
                {student?.studentCode && (
                  <span className="font-mono text-[11px] font-semibold text-indigo-700 print:text-[10px]">
                    ({student.studentCode})
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-700 print:text-[10px]">
                {collegeClass?.name ?? '—'} · Sec {student?.section ?? '—'} · Roll{' '}
                <span className="font-mono font-bold text-slate-900">{student?.rollNo ?? '—'}</span>
              </p>
              <p className="text-[11px] text-slate-500 print:text-[9.5px]">
                Guardian: {student?.fatherName || '—'} · Ph:{' '}
                <span className="font-mono">{student?.guardianPhone || student?.phone || '—'}</span>
              </p>
            </div>
          </div>

          <div className="grid shrink-0 grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] print:gap-x-3 print:gap-y-0.5 print:bg-slate-50 print:px-2.5 print:py-1 print:text-[9.5px]">
            <div>
              <span className="text-slate-500">Date &amp; Time:</span>
              <p className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatDateShort(receipt.paidAt)} · {receipt.paidTime ?? '—'}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Method:</span>
              <p className="font-semibold text-slate-900">{receipt.paymentMethod}</p>
            </div>
            <div>
              <span className="text-slate-500">Session:</span>
              <p className="font-mono font-medium text-slate-800">
                {student?.session ?? settings.academicSession}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Collected By:</span>
              <p className="font-medium text-slate-800">{receipt.collectedBy}</p>
            </div>
          </div>
        </div>

        {/* Detailed Fee Breakdown Table */}
        <div className="mt-3 overflow-x-auto print:mt-2 print:overflow-visible">
          <table
            className={`w-full border-collapse border border-slate-300 text-left text-[11px] ${
              compactPrintRows ? 'print:text-[9px]' : 'print:text-[9.5px]'
            }`}
          >
            <thead>
              <tr className="bg-slate-100 text-slate-700 print:bg-slate-100">
                <th className="w-8 border border-slate-300 px-2 py-1.5 text-center font-bold print:px-1.5 print:py-1">
                  Sl
                </th>
                <th className="border border-slate-300 px-2.5 py-1.5 font-bold print:px-2 print:py-1">
                  Fee Description
                </th>
                <th className="border border-slate-300 px-2 py-1.5 font-bold print:px-1.5 print:py-1">
                  Category / Month
                </th>
                <th className="border border-slate-300 px-2 py-1.5 text-right font-bold print:px-1.5 print:py-1">
                  Gross (+Fine)
                </th>
                <th className="border border-slate-300 px-2 py-1.5 text-right font-bold print:px-1.5 print:py-1">
                  Waiver
                </th>
                <th className="border border-slate-300 px-2 py-1.5 text-right font-bold print:px-1.5 print:py-1">
                  Prev. Paid
                </th>
                <th className="border border-slate-300 px-2 py-1.5 text-right font-bold text-emerald-800 print:px-1.5 print:py-1">
                  Paid Now
                </th>
                <th className="border border-slate-300 px-2 py-1.5 text-right font-bold print:px-1.5 print:py-1">
                  Balance
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={row.key}>
                  <td
                    className={`border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-600 print:px-1.5 ${
                      compactPrintRows ? 'print:py-0.5' : 'print:py-1'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                <td
                  className={`border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-900 print:px-2 ${
                    compactPrintRows ? 'print:py-0.5' : 'print:py-1'
                  }`}
                >
                  {row.title}
                  {row.lateFineAdded > 0 && (
                    <span className="ml-1.5 font-mono text-[10px] font-medium text-amber-700">
                      (+{formatMoney(row.lateFineAdded, currency)} fine)
                    </span>
                  )}
                </td>
                <td
                  className={`border border-slate-300 px-2 py-1.5 text-slate-700 print:px-1.5 ${
                    compactPrintRows ? 'print:py-0.5' : 'print:py-1'
                  }`}
                >
                  {row.category} · <span className="font-mono">{row.billingMonth}</span>
                </td>
                <td
                  className={`border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-800 tabular-nums print:px-1.5 ${
                    compactPrintRows ? 'print:py-0.5' : 'print:py-1'
                  }`}
                >
                  {formatMoney(row.grossAmount + row.lateFineAdded, currency)}
                </td>
                <td
                  className={`border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-600 tabular-nums print:px-1.5 ${
                    compactPrintRows ? 'print:py-0.5' : 'print:py-1'
                  }`}
                >
                  {row.discount > 0 ? formatMoney(row.discount, currency) : '—'}
                </td>
                <td
                  className={`border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-600 tabular-nums print:px-1.5 ${
                    compactPrintRows ? 'print:py-0.5' : 'print:py-1'
                  }`}
                >
                  {row.previouslyPaid > 0 ? formatMoney(row.previouslyPaid, currency) : '—'}
                </td>
                <td
                  className={`border border-slate-300 bg-emerald-50/50 px-2 py-1.5 text-right font-mono font-bold text-emerald-700 tabular-nums print:px-1.5 ${
                    compactPrintRows ? 'print:py-0.5' : 'print:py-1'
                  }`}
                >
                  {formatMoney(row.paidNow, currency)}
                </td>
                <td
                  className={`border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold tabular-nums print:px-1.5 ${
                    compactPrintRows ? 'print:py-0.5' : 'print:py-1'
                  } ${row.balanceAfter > 0 ? 'text-rose-600' : 'text-emerald-700'}`}
                >
                  {formatMoney(row.balanceAfter, currency)}
                </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-semibold">
                <td
                  colSpan={3}
                  className="border border-slate-300 px-2.5 py-1.5 text-right text-slate-800 print:px-2 print:py-1"
                >
                  Total ({rows.length} {rows.length === 1 ? 'item' : 'items'})
                </td>
                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-800 tabular-nums print:px-1.5 print:py-1">
                  {formatMoney(totalGross, currency)}
                </td>
                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-700 tabular-nums print:px-1.5 print:py-1">
                  {totalDiscount > 0 ? formatMoney(totalDiscount, currency) : '—'}
                </td>
                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-700 tabular-nums print:px-1.5 print:py-1">
                  {totalPrevPaid > 0 ? formatMoney(totalPrevPaid, currency) : '—'}
                </td>
                <td className="border border-slate-300 bg-emerald-50 px-2 py-1.5 text-right font-mono text-xs font-bold text-emerald-700 tabular-nums print:px-1.5 print:py-1 print:text-[10px]">
                  {formatMoney(receipt.amountPaid, currency)}
                </td>
                <td
                  className={`border border-slate-300 px-2 py-1.5 text-right font-mono text-[10px] font-bold tabular-nums print:px-1.5 print:py-1 print:text-[9px] ${
                    totalBalanceAfter > 0 ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {totalBalanceAfter > 0 ? formatMoney(totalBalanceAfter, currency) : 'Paid'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Remarks & Overall Student Account Summary */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] print:mt-1.5 print:text-[9.5px]">
          <p className="text-slate-600">
            {receipt.remarks ? (
              <>
                <span className="font-semibold text-slate-700">Remarks:</span> {receipt.remarks}
              </>
            ) : (
              <span className="text-slate-400">No additional remarks</span>
            )}
          </p>
          <p className="font-medium text-slate-700">
            Total Student Remaining Due:{' '}
            <span
              className={`font-mono font-bold tabular-nums ${
                remainingDue > 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {remainingDue > 0 ? formatMoney(remainingDue, currency) : 'Cleared (0)'}
            </span>
          </p>
        </div>
      </div>

      {/* Bottom Barcode, Signatures & Credit Footer (pinned uniformly at bottom of each half) */}
      <div className="print:mt-auto">
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4 border-t border-slate-200 pt-2.5 text-[10px] text-slate-500 print:mt-1.5 print:pt-1.5 print:text-[9px]">
          <div className="flex flex-wrap items-center gap-3 print:gap-2">
            <ReceiptBarcode value={receipt.receiptNo} className="print:origin-left print:scale-90" />
            <p className="max-w-[230px] leading-relaxed text-slate-500 print:max-w-[210px] print:leading-snug">
              {settings.receiptFooterNote ||
                'Computer-generated official money receipt. Scan barcode to verify.'}
            </p>
          </div>
          <div className="flex items-end gap-8 shrink-0 print:gap-6">
            <div className="text-center">
              <div className="mb-1 w-28 border-b border-slate-400 pt-3 print:w-24 print:pt-2" />
              <p className="font-medium text-slate-700">Student / Guardian</p>
            </div>
            <div className="text-center">
              <div className="mb-1 w-28 border-b border-slate-400 pt-3 print:w-24 print:pt-2" />
              {settings.accountsOfficerName && (
                <p className="text-[10px] font-bold text-slate-900 leading-tight print:text-[9px]">
                  {settings.accountsOfficerName}
                </p>
              )}
              <p className="font-medium text-slate-700">Accounts Officer</p>
            </div>
          </div>
        </div>

        {/* Developer Credit Footer */}
        <div className="mt-2 border-t border-dashed border-slate-200 pt-1.5 text-center text-[10px] font-medium text-slate-500 print:mt-1 print:pt-1 print:text-[8.5px]">
          Software Developed By <span className="font-semibold text-slate-700">Shoriful Islam</span>
        </div>
      </div>
    </div>
  );
}

export function ReceiptModal({
  receipt,
  student,
  collegeClass,
  invoice,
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
                Official Money Receipt (Dual Copy)
              </h3>
              <p className="text-xs text-slate-500">
                Detailed fee breakdown with payment timestamp, student photo &amp; college logo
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
        <div className="overflow-y-auto bg-slate-50/70 p-5 sm:p-6 print:overflow-visible print:bg-white print:p-0">
          <div className="grid grid-cols-1 gap-4 print:flex print:h-[275mm] print:max-h-[275mm] print:flex-col print:justify-between print:gap-0">
            {/* Copy 1: Student Copy (Top Half) */}
            <ReceiptSlip
              copyLabel="Student Copy"
              receipt={receipt}
              student={student}
              collegeClass={collegeClass}
              invoice={invoice}
              settings={settings}
              remainingDue={remainingDue}
            />

            {/* Exact Middle Cut Line */}
            <div className="flex items-center gap-3 py-1 text-slate-400 print:h-[7mm] print:shrink-0 print:py-0 print:text-slate-500">
              <Scissors className="h-4 w-4 shrink-0" />
              <div className="h-px flex-1 border-t border-dashed border-slate-400" />
              <span className="text-[10px] font-semibold uppercase tracking-widest print:text-[9px]">
                Cut Here
              </span>
              <div className="h-px flex-1 border-t border-dashed border-slate-400" />
            </div>

            {/* Copy 2: College Copy (Bottom Half) */}
            <ReceiptSlip
              copyLabel="College Copy"
              receipt={receipt}
              student={student}
              collegeClass={collegeClass}
              invoice={invoice}
              settings={settings}
              remainingDue={remainingDue}
            />
          </div>
        </div>

        {/* Footer actions */}
        <div className="no-print flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
          <p className="text-xs text-slate-500">
            Both copies (Student Copy &amp; College Copy) print together on a single sheet.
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
