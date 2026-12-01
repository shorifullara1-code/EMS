import { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  CreditCard,
  Plus,
  Receipt,
  Search,
  X,
} from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  FeeCategory,
  FeeInvoice,
  FeeTransaction,
  PaymentMethod,
  Student,
} from '../types/college';
import {
  formatDateShort,
  formatMoney,
  getInvoiceDueAmount,
  getInvoiceNetAmount,
} from '../utils/formatters';

interface FeeCollectionViewProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  studentMap: Map<string, Student>;
  invoices: FeeInvoice[];
  transactions: FeeTransaction[];
  settings: CollegeSettings;
  preselectedStudentId?: string | null;
  getStudentFinancials: (studentId: string) => {
    invoices: FeeInvoice[];
    netBilled: number;
    totalPaid: number;
    totalDue: number;
  };
  onCollectPayment: (params: {
    studentId: string;
    invoiceId: string;
    amountPaid: number;
    paymentMethod: PaymentMethod;
    paidAt: string;
    remarks?: string;
  }) => FeeTransaction | null;
  onCreateFeeAndPay: (params: {
    studentId: string;
    classId: string;
    title: string;
    category: FeeCategory;
    billingMonth: string;
    totalAmount: number;
    discount: number;
    dueDate: string;
    payNowAmount: number;
    paymentMethod: PaymentMethod;
    paidAt: string;
    remarks?: string;
  }) => { invoice: FeeInvoice; receipt: FeeTransaction | null };
  onBulkGenerateMonthlyTuition: (
    classId: string,
    billingMonth: string,
    dueDate: string,
    includeLab: boolean
  ) => number;
  onViewReceipt: (receipt: FeeTransaction) => void;
}

export function FeeCollectionView({
  students,
  classes,
  classMap,
  studentMap,
  transactions,
  settings,
  preselectedStudentId,
  getStudentFinancials,
  onCollectPayment,
  onCreateFeeAndPay,
  onBulkGenerateMonthlyTuition,
  onViewReceipt,
}: FeeCollectionViewProps) {
  const [studentQuery, setStudentQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    preselectedStudentId || students.find((s) => getStudentFinancials(s.id).totalDue > 0)?.id || students[0]?.id || ''
  );

  // Payment mode: settle an existing due invoice OR create a new fee invoice
  const [collectorMode, setCollectorMode] = useState<'existing' | 'new'>('existing');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [amountToPay, setAmountToPay] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paidAt, setPaidAt] = useState('2026-11-28');
  const [remarks, setRemarks] = useState('');

  // New Fee fields
  const [newFeeCategory, setNewFeeCategory] = useState<FeeCategory>('Tuition');
  const [newFeeTitle, setNewFeeTitle] = useState('December Tuition Fee');
  const [newBillingMonth, setNewBillingMonth] = useState('2026-12');
  const [newTotalAmount, setNewTotalAmount] = useState<number>(0);
  const [newDiscount, setNewDiscount] = useState<number>(0);
  const [newDueDate, setNewDueDate] = useState('2026-12-10');
  const [newPayNow, setNewPayNow] = useState<number>(0);

  // Bulk Monthly Billing modal
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkClassId, setBulkClassId] = useState(classes[0]?.id ?? '');
  const [bulkMonth, setBulkMonth] = useState('2026-12');
  const [bulkDueDate, setBulkDueDate] = useState('2026-12-10');
  const [bulkIncludeLab, setBulkIncludeLab] = useState(true);
  const [toastMsg, setToastMsg] = useState('');

  // Receipt filter
  const [receiptSearch, setReceiptSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'All' | PaymentMethod>('All');

  useEffect(() => {
    if (preselectedStudentId) {
      setSelectedStudentId(preselectedStudentId);
      setCollectorMode('existing');
    }
  }, [preselectedStudentId]);

  const selectedStudent = studentMap.get(selectedStudentId);
  const selectedClass = selectedStudent ? classMap.get(selectedStudent.classId) : undefined;
  const studentFin = useMemo(
    () =>
      selectedStudentId
        ? getStudentFinancials(selectedStudentId)
        : { invoices: [], netBilled: 0, totalPaid: 0, totalDue: 0 },
    [selectedStudentId, getStudentFinancials]
  );

  const pendingInvoices = useMemo(
    () => studentFin.invoices.filter((inv) => getInvoiceDueAmount(inv) > 0),
    [studentFin.invoices]
  );

  // Sync default invoice & new fee defaults when student changes
  useEffect(() => {
    if (pendingInvoices.length > 0) {
      const firstInv = pendingInvoices[0];
      setSelectedInvoiceId(firstInv.id);
      setAmountToPay(getInvoiceDueAmount(firstInv));
      setCollectorMode('existing');
    } else {
      setSelectedInvoiceId('');
      setAmountToPay(0);
      setCollectorMode('new');
    }

    if (selectedClass) {
      setNewTotalAmount(selectedClass.monthlyTuition);
      setNewPayNow(selectedClass.monthlyTuition);
      setNewDiscount(0);
      setNewFeeTitle('December Tuition Fee');
    }
  }, [selectedStudentId, pendingInvoices.length, selectedClass?.id]);

  const handleSelectInvoice = (invId: string) => {
    setSelectedInvoiceId(invId);
    const inv = pendingInvoices.find((i) => i.id === invId);
    if (inv) {
      setAmountToPay(getInvoiceDueAmount(inv));
    }
  };

  const handleCategoryPreset = (cat: FeeCategory) => {
    setNewFeeCategory(cat);
    if (!selectedClass) return;
    if (cat === 'Tuition') {
      setNewFeeTitle('Monthly Tuition Fee');
      setNewTotalAmount(selectedClass.monthlyTuition);
      setNewPayNow(selectedClass.monthlyTuition);
    } else if (cat === 'Exam') {
      setNewFeeTitle('Semester / Term Exam Fee');
      setNewTotalAmount(selectedClass.examFee);
      setNewPayNow(selectedClass.examFee);
    } else if (cat === 'Lab') {
      setNewFeeTitle('Laboratory Fee');
      setNewTotalAmount(selectedClass.labFee);
      setNewPayNow(selectedClass.labFee);
    } else if (cat === 'Library') {
      setNewFeeTitle('Library & ID Card Fee');
      setNewTotalAmount(500);
      setNewPayNow(500);
    } else if (cat === 'Admission') {
      setNewFeeTitle('Admission Fee');
      setNewTotalAmount(selectedClass.admissionFee);
      setNewPayNow(selectedClass.admissionFee);
    } else {
      setNewFeeTitle('Miscellaneous College Fee');
      setNewTotalAmount(1000);
      setNewPayNow(1000);
    }
  };

  const matchingStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students
      .filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          String(s.rollNo).includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.phone.includes(q)
        );
      })
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, studentQuery]);

  const filteredTransactions = useMemo(() => {
    const q = receiptSearch.trim().toLowerCase();
    return transactions.filter((txn) => {
      if (methodFilter !== 'All' && txn.paymentMethod !== methodFilter) return false;
      if (q) {
        const stu = studentMap.get(txn.studentId);
        const matchReceipt = txn.receiptNo.toLowerCase().includes(q);
        const matchStudent = stu?.name.toLowerCase().includes(q) ?? false;
        const matchRoll = stu ? String(stu.rollNo).includes(q) : false;
        return matchReceipt || matchStudent || matchRoll;
      }
      return true;
    });
  }, [transactions, methodFilter, receiptSearch, studentMap]);

  const handlePayExistingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || !selectedInvoiceId || amountToPay <= 0) return;
    const receipt = onCollectPayment({
      studentId: selectedStudent.id,
      invoiceId: selectedInvoiceId,
      amountPaid: Number(amountToPay),
      paymentMethod,
      paidAt,
      remarks,
    });
    if (receipt) {
      setRemarks('');
      onViewReceipt(receipt);
    }
  };

  const handleCreateNewFeeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || !selectedClass || !newFeeTitle.trim() || newTotalAmount <= 0) return;
    const { receipt } = onCreateFeeAndPay({
      studentId: selectedStudent.id,
      classId: selectedClass.id,
      title: newFeeTitle,
      category: newFeeCategory,
      billingMonth: newBillingMonth,
      totalAmount: Number(newTotalAmount),
      discount: Number(newDiscount) || 0,
      dueDate: newDueDate,
      payNowAmount: Number(newPayNow) || 0,
      paymentMethod,
      paidAt,
      remarks,
    });
    setRemarks('');
    if (receipt) {
      onViewReceipt(receipt);
    } else {
      setToastMsg(`Created fee invoice "${newFeeTitle}" and added to Due Tracker.`);
      setTimeout(() => setToastMsg(''), 3500);
    }
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const count = onBulkGenerateMonthlyTuition(
      bulkClassId,
      bulkMonth,
      bulkDueDate,
      bulkIncludeLab
    );
    setShowBulkModal(false);
    setToastMsg(
      count > 0
        ? `Generated ${count} monthly tuition invoice(s) for ${bulkMonth}.`
        : `All active students in this class are already billed for ${bulkMonth}.`
    );
    setTimeout(() => setToastMsg(''), 4000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Fee Collection & Receipts</h1>
          <p className="text-sm text-slate-500">
            Collect pending dues, bill monthly tuition, and generate official printable receipts
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowBulkModal(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700 whitespace-nowrap shrink-0"
        >
          <CalendarPlus className="h-4 w-4" />
          Generate Monthly Tuition
        </button>
      </div>

      {toastMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {toastMsg}
        </div>
      )}

      {/* Split Collector Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Student Selector List */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white lg:col-span-4">
          <div className="border-b border-slate-200 p-4">
            <label className="mb-2 block text-xs font-semibold text-slate-700">
              Select Student
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Search name or roll..."
                className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto">
            {matchingStudents.map((stu) => {
              const cls = classMap.get(stu.classId);
              const fin = getStudentFinancials(stu.id);
              const isSelected = stu.id === selectedStudentId;

              return (
                <button
                  key={stu.id}
                  type="button"
                  onClick={() => setSelectedStudentId(stu.id)}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                    isSelected ? 'bg-indigo-50/90' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <p
                      className={`truncate text-sm font-semibold ${
                        isSelected ? 'text-indigo-900' : 'text-slate-900'
                      }`}
                    >
                      {stu.name}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      Roll <span className="font-mono">{stu.rollNo}</span> · {cls?.code ?? '—'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    {fin.totalDue > 0 ? (
                      <span className="font-mono text-xs font-bold text-rose-600 tabular-nums">
                        Due {formatMoney(fin.totalDue, settings.currencySymbol)}
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-emerald-700">Cleared</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Active Fee Counter */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-8">
          {!selectedStudent ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Select a student on the left to collect fees.
            </div>
          ) : (
            <div className="space-y-6">
              {/* Selected Student Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{selectedStudent.name}</h2>
                  <p className="text-xs text-slate-500">
                    {selectedClass?.name ?? '—'} · Section {selectedStudent.section} · Roll{' '}
                    <span className="font-mono font-semibold text-slate-700">
                      {selectedStudent.rollNo}
                    </span>{' '}
                    · {selectedStudent.phone}
                  </p>
                </div>
                <div className="flex items-center gap-6 text-right">
                  <div>
                    <p className="text-xs text-slate-500">Total Paid</p>
                    <p className="font-mono text-base font-bold text-emerald-700 tabular-nums">
                      {formatMoney(studentFin.totalPaid, settings.currencySymbol)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Balance Due</p>
                    <p
                      className={`font-mono text-base font-bold tabular-nums ${
                        studentFin.totalDue > 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatMoney(studentFin.totalDue, settings.currencySymbol)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Mode Switch */}
              <div className="flex items-center gap-1 self-start rounded-lg bg-slate-100 p-1 w-fit">
                <button
                  type="button"
                  onClick={() => setCollectorMode('existing')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    collectorMode === 'existing'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Collect Pending Dues ({pendingInvoices.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCollectorMode('new')}
                  className={`inline-flex items-center gap-1 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    collectorMode === 'new'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Bill & Collect New Fee
                </button>
              </div>

              {collectorMode === 'existing' ? (
                pendingInvoices.length === 0 ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 text-center">
                    <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                    <p className="mt-2 text-sm font-semibold text-emerald-900">
                      All invoices are cleared for {selectedStudent.name}!
                    </p>
                    <p className="mt-1 text-xs text-emerald-700">
                      Need to charge a new monthly, exam, or lab fee?
                    </p>
                    <button
                      type="button"
                      onClick={() => setCollectorMode('new')}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Bill New Fee
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handlePayExistingSubmit} className="space-y-5">
                    {/* Select which pending invoice to pay */}
                    <div>
                      <label className="mb-2 block text-xs font-semibold text-slate-700">
                        Select Pending Invoice
                      </label>
                      <div className="space-y-2">
                        {pendingInvoices.map((inv) => {
                          const due = getInvoiceDueAmount(inv);
                          const net = getInvoiceNetAmount(inv);
                          const isChecked = inv.id === selectedInvoiceId;

                          return (
                            <label
                              key={inv.id}
                              className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-3.5 transition-colors ${
                                isChecked
                                  ? 'border-indigo-500 bg-indigo-50/60'
                                  : 'border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-center gap-3">
                                <input
                                  type="radio"
                                  name="pendingInvoice"
                                  checked={isChecked}
                                  onChange={() => handleSelectInvoice(inv.id)}
                                  className="h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                                />
                                <div>
                                  <p className="text-sm font-semibold text-slate-900">
                                    {inv.title}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {inv.category} · Due {formatDateShort(inv.dueDate)} · Paid{' '}
                                    {formatMoney(inv.paidAmount, settings.currencySymbol)} of{' '}
                                    {formatMoney(net, settings.currencySymbol)}
                                  </p>
                                </div>
                              </div>
                              <span className="font-mono text-sm font-bold text-rose-600 tabular-nums shrink-0">
                                Due {formatMoney(due, settings.currencySymbol)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Payment inputs */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700">
                          Amount Receiving ({settings.currencySymbol}) *
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={
                            getInvoiceDueAmount(
                              pendingInvoices.find((i) => i.id === selectedInvoiceId) ??
                                pendingInvoices[0]
                            ) || undefined
                          }
                          required
                          value={amountToPay}
                          onChange={(e) => setAmountToPay(Number(e.target.value))}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-bold text-emerald-700 tabular-nums focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700">
                          Payment Method
                        </label>
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="Cash">Cash</option>
                          <option value="bKash">bKash</option>
                          <option value="Nagad">Nagad</option>
                          <option value="Bank Transfer">Bank Transfer</option>
                          <option value="Card">Card</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700">
                          Collection Date
                        </label>
                        <input
                          type="date"
                          value={paidAt}
                          onChange={(e) => setPaidAt(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Remarks (Optional)
                      </label>
                      <input
                        type="text"
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder="e.g. Partial payment, bKash TrxID..."
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-end">
                      <button
                        type="submit"
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
                      >
                        <CreditCard className="h-4 w-4" />
                        Record Payment & Generate Receipt
                      </button>
                    </div>
                  </form>
                )
              ) : (
                <form onSubmit={handleCreateNewFeeSubmit} className="space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    {(['Tuition', 'Exam', 'Lab', 'Library', 'Admission', 'Other'] as FeeCategory[]).map(
                      (cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleCategoryPreset(cat)}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            newFeeCategory === cat
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {cat}
                        </button>
                      )
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Fee Description *
                      </label>
                      <input
                        type="text"
                        required
                        value={newFeeTitle}
                        onChange={(e) => setNewFeeTitle(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Billing Month
                      </label>
                      <input
                        type="month"
                        value={newBillingMonth}
                        onChange={(e) => setNewBillingMonth(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Fee Amount ({settings.currencySymbol}) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={newTotalAmount}
                        onChange={(e) => setNewTotalAmount(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Discount / Waiver
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={newTotalAmount}
                        value={newDiscount}
                        onChange={(e) => setNewDiscount(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Pay Now ({settings.currencySymbol})
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={Math.max(0, newTotalAmount - newDiscount)}
                        value={newPayNow}
                        onChange={(e) => setNewPayNow(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-bold text-emerald-700 tabular-nums focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Due Date
                      </label>
                      <input
                        type="date"
                        value={newDueDate}
                        onChange={(e) => setNewDueDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Payment Method
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="Cash">Cash</option>
                        <option value="bKash">bKash</option>
                        <option value="Nagad">Nagad</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Card">Card</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Payment Date
                      </label>
                      <input
                        type="date"
                        value={paidAt}
                        onChange={(e) => setPaidAt(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Remarks
                      </label>
                      <input
                        type="text"
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder="Optional note"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
                    <p className="text-xs text-slate-600">
                      Balance added to Due Tracker:{' '}
                      <strong className="font-mono text-rose-600 tabular-nums">
                        {formatMoney(
                          Math.max(0, newTotalAmount - newDiscount - newPayNow),
                          settings.currencySymbol
                        )}
                      </strong>
                    </p>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
                    >
                      <CreditCard className="h-4 w-4" />
                      {newPayNow > 0 ? 'Save Fee & Print Receipt' : 'Create Due Invoice'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Payment Receipts Ledger */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Payment Receipts Ledger</h2>
            <p className="text-xs text-slate-500">
              Complete history of collected fees ({filteredTransactions.length} receipts)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={receiptSearch}
                onChange={(e) => setReceiptSearch(e.target.value)}
                placeholder="Receipt # or student..."
                className="rounded-lg border border-slate-200 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'All' | PaymentMethod)}
              aria-label="Filter payment method"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="All">All Methods</option>
              <option value="Cash">Cash</option>
              <option value="bKash">bKash</option>
              <option value="Nagad">Nagad</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Card">Card</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-6 py-3">Receipt No</th>
                <th className="px-4 py-3">Student & Roll</th>
                <th className="px-4 py-3">Fee Description</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Amount Paid</th>
                <th className="px-6 py-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">
                    No receipts found matching your filter.
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((txn) => {
                  const stu = studentMap.get(txn.studentId);
                  const cls = stu ? classMap.get(stu.classId) : undefined;
                  return (
                    <tr key={txn.id} className="hover:bg-slate-50/80">
                      <td className="px-6 py-3 font-mono text-xs font-semibold text-indigo-700">
                        {txn.receiptNo}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{stu?.name ?? 'Unknown'}</p>
                        <p className="text-xs text-slate-500">
                          {cls?.code ?? '—'} · Roll <span className="font-mono">{stu?.rollNo}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{txn.invoiceTitle}</td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-600">
                        {txn.paymentMethod}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                        <p>{formatDateShort(txn.paidAt)}</p>
                        {txn.paidTime && (
                          <p className="font-mono text-[11px] text-slate-400">{txn.paidTime}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                        {formatMoney(txn.amountPaid, settings.currencySymbol)}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onViewReceipt(txn)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          View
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

      {/* Bulk Monthly Tuition Generator Modal */}
      {showBulkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Generate Monthly Tuition Invoices"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">
                Generate Monthly Tuition Bills
              </h3>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleBulkSubmit} className="p-6 space-y-4">
              <p className="text-xs text-slate-500">
                Automatically bills all active students in the selected class who have not been billed for this month yet.
              </p>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Class</label>
                <select
                  value={bulkClassId}
                  onChange={(e) => setBulkClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({formatMoney(cls.monthlyTuition, settings.currencySymbol)}/mo)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Billing Month
                  </label>
                  <input
                    type="month"
                    value={bulkMonth}
                    onChange={(e) => setBulkMonth(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Due Date</label>
                  <input
                    type="date"
                    value={bulkDueDate}
                    onChange={(e) => setBulkDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={bulkIncludeLab}
                  onChange={(e) => setBulkIncludeLab(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                <span>Include class Lab Fee in monthly bill</span>
              </label>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
                >
                  Generate Invoices
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
