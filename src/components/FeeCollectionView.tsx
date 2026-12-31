import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  CreditCard,
  FileBarChart2,
  FileSpreadsheet,
  Loader2,
  Percent,
  Plus,
  Receipt,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { FeeStatusReportPanel } from './FeeStatusReportPanel';
import {
  CollegeClass,
  CollegeSettings,
  CustomFeeHead,
  FeeCategory,
  FeeInvoice,
  FeeRule,
  FeeTransaction,
  PaymentMethod,
  Student,
} from '../types/college';
import {
  calculateLateFineForInvoice,
  formatDateShort,
  formatMoney,
  getInvoiceDueAmount,
  getInvoiceNetAmount,
  resolveFeeRule,
} from '../utils/formatters';
import {
  DEFAULT_DUE_SMS_TEMPLATE,
  formatDueSmsMessage,
  getStudentPreferredPhone,
  sendSMS,
} from '../utils/smsService';

interface FeeCollectionViewProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  studentMap: Map<string, Student>;
  invoices: FeeInvoice[];
  transactions: FeeTransaction[];
  feeRules: FeeRule[];
  customFeeHeads: CustomFeeHead[];
  settings: CollegeSettings;
  preselectedStudentId?: string | null;
  getStudentFinancials: (studentId: string) => {
    invoices: FeeInvoice[];
    netBilled: number;
    totalPaid: number;
    totalDue: number;
  };
  onCollectMultiplePayments: (params: {
    studentId: string;
    items: {
      invoiceId: string;
      waiverAmount: number;
      lateFineAmount: number;
      amountPaid: number;
    }[];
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
  onOpenCollectionReports?: () => void;
  authToken?: string;
  dueTemplate?: string;
  autoFeePaidSmsEnabled?: boolean;
  onToggleAutoFeePaidSms?: () => void;
}

interface DueAdjustment {
  selected: boolean;
  waiverAmount: number;
  lateFineAmount: number;
  amountPaid: number;
}

export function FeeCollectionView({
  students,
  classes,
  classMap,
  studentMap,
  invoices,
  transactions,
  feeRules,
  customFeeHeads,
  settings,
  preselectedStudentId,
  getStudentFinancials,
  onCollectMultiplePayments,
  onCreateFeeAndPay,
  onBulkGenerateMonthlyTuition,
  onViewReceipt,
  onOpenCollectionReports,
  authToken,
  dueTemplate,
  autoFeePaidSmsEnabled = false,
  onToggleAutoFeePaidSms,
}: FeeCollectionViewProps) {
  const [sendingDueSms, setSendingDueSms] = useState(false);
  const [activeSubView, setActiveSubView] = useState<'collect' | 'report'>('collect');
  const [studentQuery, setStudentQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    preselectedStudentId ||
      students.find((s) => getStudentFinancials(s.id).totalDue > 0)?.id ||
      students[0]?.id ||
      ''
  );

  // Payment mode: collect selected dues OR create a new fee invoice
  const [collectorMode, setCollectorMode] = useState<'existing' | 'new'>('existing');
  const [dueAdjustments, setDueAdjustments] = useState<Record<string, DueAdjustment>>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paidAt, setPaidAt] = useState(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });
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

  const matchingStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students
      .filter((s) => {
        if (!q) return true;
        return (
          s.studentCode.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          String(s.rollNo).includes(q) ||
          s.phone.includes(q)
        );
      })
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, studentQuery]);

  // Auto-select student immediately when searching by Student ID / Roll / unique match
  const handleStudentSearchChange = (value: string) => {
    setStudentQuery(value);
    const q = value.trim().toLowerCase();
    if (!q) return;

    const exactCodeMatch = students.find((s) => s.studentCode.toLowerCase() === q);
    if (exactCodeMatch) {
      setSelectedStudentId(exactCodeMatch.id);
      setCollectorMode('existing');
      return;
    }

    const exactRollMatch = students.find((s) => String(s.rollNo) === q);
    if (exactRollMatch) {
      setSelectedStudentId(exactRollMatch.id);
      setCollectorMode('existing');
      return;
    }

    const filtered = students.filter(
      (s) =>
        s.studentCode.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        String(s.rollNo).includes(q) ||
        s.phone.includes(q)
    );
    if (filtered.length === 1) {
      setSelectedStudentId(filtered[0].id);
      setCollectorMode('existing');
    }
  };

  const selectedStudent = studentMap.get(selectedStudentId);
  const selectedClass = selectedStudent ? classMap.get(selectedStudent.classId) : undefined;
  const matchedFeeRule = useMemo(() => {
    if (!selectedStudent) return undefined;
    return resolveFeeRule(
      feeRules,
      selectedStudent.classId,
      selectedStudent.section,
      selectedStudent.session
    );
  }, [feeRules, selectedStudent]);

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

  // Initialize adjustments whenever student, pending invoices, or payment date changes
  useEffect(() => {
    const nextAdj: Record<string, DueAdjustment> = {};
    pendingInvoices.forEach((inv) => {
      const baseDue = getInvoiceDueAmount(inv);
      const { suggestedFine } = calculateLateFineForInvoice(
        inv,
        selectedStudent,
        feeRules,
        settings,
        paidAt
      );
      nextAdj[inv.id] = {
        selected: true,
        waiverAmount: 0,
        lateFineAmount: suggestedFine,
        amountPaid: baseDue + suggestedFine,
      };
    });
    setDueAdjustments(nextAdj);
  }, [selectedStudentId, pendingInvoices.length, paidAt, feeRules]);

  // Sync new fee defaults when student changes (never auto-open ad-hoc billing when dues are 0)
  useEffect(() => {
    setCollectorMode('existing');

    if (selectedClass) {
      const tuitionAmt = matchedFeeRule?.monthlyTuition ?? selectedClass.monthlyTuition;
      setNewTotalAmount(tuitionAmt);
      setNewPayNow(tuitionAmt);
      setNewDiscount(0);
      setNewFeeTitle('December Tuition Fee');
    }
  }, [selectedStudentId, pendingInvoices.length, selectedClass?.id, matchedFeeRule?.id]);

  const toggleInvoiceSelect = (invId: string) => {
    setDueAdjustments((prev) => {
      const cur = prev[invId];
      if (!cur) return prev;
      return {
        ...prev,
        [invId]: { ...cur, selected: !cur.selected },
      };
    });
  };

  const toggleSelectAllInvoices = () => {
    const allSelected =
      pendingInvoices.length > 0 &&
      pendingInvoices.every((inv) => dueAdjustments[inv.id]?.selected);
    setDueAdjustments((prev) => {
      const copy = { ...prev };
      pendingInvoices.forEach((inv) => {
        if (copy[inv.id]) {
          copy[inv.id] = { ...copy[inv.id], selected: !allSelected };
        }
      });
      return copy;
    });
  };

  const updateRowAdjustment = (
    inv: FeeInvoice,
    patch: Partial<{ waiverAmount: number; lateFineAmount: number; amountPaid: number }>
  ) => {
    const baseDue = getInvoiceDueAmount(inv);
    setDueAdjustments((prev) => {
      const cur = prev[inv.id] ?? {
        selected: true,
        waiverAmount: 0,
        lateFineAmount: 0,
        amountPaid: baseDue,
      };

      const nextFine =
        patch.lateFineAmount !== undefined
          ? Math.max(0, patch.lateFineAmount)
          : cur.lateFineAmount;
      const maxWaivable = baseDue + nextFine;
      const nextWaiver =
        patch.waiverAmount !== undefined
          ? Math.max(0, Math.min(patch.waiverAmount, maxWaivable))
          : Math.min(cur.waiverAmount, maxWaivable);

      const maxPayable = Math.max(0, baseDue + nextFine - nextWaiver);
      const nextPaid =
        patch.amountPaid !== undefined
          ? Math.max(0, Math.min(patch.amountPaid, maxPayable))
          : maxPayable;

      return {
        ...prev,
        [inv.id]: {
          ...cur,
          selected: true,
          lateFineAmount: nextFine,
          waiverAmount: nextWaiver,
          amountPaid: nextPaid,
        },
      };
    });
  };

  const applyQuickPercentWaiver = (percent: number) => {
    setDueAdjustments((prev) => {
      const copy = { ...prev };
      pendingInvoices.forEach((inv) => {
        const cur = copy[inv.id];
        if (!cur || !cur.selected) return;
        const baseDue = getInvoiceDueAmount(inv);
        const fine = cur.lateFineAmount;
        const waiver = Math.round(((baseDue + fine) * percent) / 100);
        const payable = Math.max(0, baseDue + fine - waiver);
        copy[inv.id] = {
          ...cur,
          waiverAmount: waiver,
          amountPaid: payable,
        };
      });
      return copy;
    });
  };

  const waiveAllLateFines = () => {
    setDueAdjustments((prev) => {
      const copy = { ...prev };
      pendingInvoices.forEach((inv) => {
        const cur = copy[inv.id];
        if (!cur || !cur.selected) return;
        const baseDue = getInvoiceDueAmount(inv);
        const waiver = Math.min(cur.waiverAmount, baseDue);
        copy[inv.id] = {
          ...cur,
          lateFineAmount: 0,
          waiverAmount: waiver,
          amountPaid: Math.max(0, baseDue - waiver),
        };
      });
      return copy;
    });
  };

  const selectedSummary = useMemo(() => {
    let count = 0;
    let baseDueTotal = 0;
    let totalFine = 0;
    let totalWaiver = 0;
    let totalPayNow = 0;

    pendingInvoices.forEach((inv) => {
      const adj = dueAdjustments[inv.id];
      if (!adj?.selected) return;
      count += 1;
      baseDueTotal += getInvoiceDueAmount(inv);
      totalFine += adj.lateFineAmount;
      totalWaiver += adj.waiverAmount;
      totalPayNow += adj.amountPaid;
    });

    return { count, baseDueTotal, totalFine, totalWaiver, totalPayNow };
  }, [pendingInvoices, dueAdjustments]);

  const handleCollectSelectedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || selectedSummary.count === 0) return;

    const items = pendingInvoices
      .filter((inv) => dueAdjustments[inv.id]?.selected)
      .map((inv) => {
        const adj = dueAdjustments[inv.id];
        return {
          invoiceId: inv.id,
          waiverAmount: Number(adj.waiverAmount) || 0,
          lateFineAmount: Number(adj.lateFineAmount) || 0,
          amountPaid: Number(adj.amountPaid) || 0,
        };
      })
      .filter((i) => i.amountPaid > 0 || i.waiverAmount > 0);

    if (items.length === 0) return;

    const receipt = onCollectMultiplePayments({
      studentId: selectedStudent.id,
      items,
      paymentMethod,
      paidAt,
      remarks,
    });

    if (receipt) {
      setRemarks('');
      onViewReceipt(receipt);
    }
  };

  const handleCategoryPreset = (cat: FeeCategory) => {
    setNewFeeCategory(cat);
    if (!selectedClass) return;
    const tuition = matchedFeeRule?.monthlyTuition ?? selectedClass.monthlyTuition;
    const exam = matchedFeeRule?.examFee ?? selectedClass.examFee;
    const lab = matchedFeeRule?.labFee ?? selectedClass.labFee;
    const adm = matchedFeeRule?.admissionFee ?? selectedClass.admissionFee;
    const lib = matchedFeeRule?.libraryFee ?? 500;

    if (cat === 'Tuition') {
      setNewFeeTitle('Monthly Tuition Fee');
      setNewTotalAmount(tuition);
      setNewPayNow(tuition);
    } else if (cat === 'Exam') {
      setNewFeeTitle('Semester / Term Exam Fee');
      setNewTotalAmount(exam);
      setNewPayNow(exam);
    } else if (cat === 'Lab') {
      setNewFeeTitle('Laboratory Fee');
      setNewTotalAmount(lab);
      setNewPayNow(lab);
    } else if (cat === 'Library') {
      setNewFeeTitle('Library & ID Card Fee');
      setNewTotalAmount(lib);
      setNewPayNow(lib);
    } else if (cat === 'Admission') {
      setNewFeeTitle('Admission Fee');
      setNewTotalAmount(adm);
      setNewPayNow(adm);
    } else {
      setNewFeeTitle('Miscellaneous College Fee');
      setNewTotalAmount(1000);
      setNewPayNow(1000);
    }
  };

  const handleCustomFeePreset = (fee: CustomFeeHead) => {
    setNewFeeCategory(fee.category);
    setNewFeeTitle(fee.name);
    setNewTotalAmount(fee.amount);
    setNewDiscount(0);
    setNewPayNow(fee.amount);
    if (fee.billingMonth) setNewBillingMonth(fee.billingMonth);
    if (fee.dueDate) setNewDueDate(fee.dueDate);
  };

  const filteredTransactions = useMemo(() => {
    const q = receiptSearch.trim().toLowerCase();
    return transactions.filter((txn) => {
      if (methodFilter !== 'All' && txn.paymentMethod !== methodFilter) return false;
      if (q) {
        const stu = studentMap.get(txn.studentId);
        const matchReceipt = txn.receiptNo.toLowerCase().includes(q);
        const matchStudent = stu?.name.toLowerCase().includes(q) ?? false;
        const matchCode = stu?.studentCode.toLowerCase().includes(q) ?? false;
        const matchRoll = stu ? String(stu.rollNo).includes(q) : false;
        return matchReceipt || matchStudent || matchCode || matchRoll;
      }
      return true;
    });
  }, [transactions, methodFilter, receiptSearch, studentMap]);

  const handleCreateNewFeeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !selectedStudent ||
      !selectedClass ||
      pendingInvoices.length === 0 ||
      !newFeeTitle.trim() ||
      newTotalAmount <= 0
    ) {
      return;
    }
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
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Fee Collection &amp; Receipts</h1>
          <p className="text-sm text-slate-500">
            Collect student fees, print dual receipts, or generate class &amp; section paid/unpaid reports
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onToggleAutoFeePaidSms && (
            <button
              type="button"
              role="switch"
              aria-checked={autoFeePaidSmsEnabled}
              onClick={onToggleAutoFeePaidSms}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                autoFeePaidSmsEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
              title="Automatically send receipt SMS with total paid amount when fees are collected"
            >
              <Send className="h-3.5 w-3.5" />
              Auto Fee SMS: {autoFeePaidSmsEnabled ? 'ON' : 'OFF'}
            </button>
          )}
          {onOpenCollectionReports && (
            <button
              type="button"
              onClick={onOpenCollectionReports}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileBarChart2 className="h-4 w-4 text-sky-600" />
              Daily / Monthly / Yearly Reports
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowBulkModal(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700 whitespace-nowrap shrink-0"
          >
            <CalendarPlus className="h-4 w-4" />
            Generate Monthly Tuition
          </button>
        </div>
      </div>

      {/* Sub-view Switcher */}
      <div className="no-print flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 w-fit">
        <button
          type="button"
          onClick={() => setActiveSubView('collect')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeSubView === 'collect'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <CreditCard className="h-3.5 w-3.5" />
          Collect Fees &amp; Receipts
        </button>
        <button
          type="button"
          onClick={() => setActiveSubView('report')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeSubView === 'report'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Paid / Unpaid List (Class &amp; Section)
        </button>
      </div>

      {activeSubView === 'report' ? (
        <FeeStatusReportPanel
          students={students}
          classes={classes}
          classMap={classMap}
          invoices={invoices}
          settings={settings}
          onSelectStudentToCollect={(stuId) => {
            setSelectedStudentId(stuId);
            setActiveSubView('collect');
          }}
        />
      ) : (
        <>
      {/* Prominent Student ID Lookup Bar */}
      <div className="no-print rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <label className="mb-1.5 block text-xs font-bold tracking-wide text-indigo-900 uppercase">
              Quick Student ID / Roll Lookup
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-indigo-500" />
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => handleStudentSearchChange(e.target.value)}
                placeholder="Type Student ID (e.g. CL-2026-103), Roll No (103), Name, or Phone..."
                className="w-full rounded-xl border border-indigo-200 bg-white py-2.5 pr-9 pl-10 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {studentQuery && (
                <button
                  type="button"
                  onClick={() => setStudentQuery('')}
                  className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Clear lookup"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {selectedStudent && (
            <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 shrink-0">
              {selectedStudent.photoUrl ? (
                <img
                  src={selectedStudent.photoUrl}
                  alt={selectedStudent.name}
                  className="h-10 w-10 rounded-lg border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-100 font-display text-xs font-bold text-indigo-700">
                  {selectedStudent.name
                    .split(' ')
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join('')}
                </div>
              )}
              <div>
                <p className="text-xs font-bold text-slate-900">
                  {selectedStudent.name}{' '}
                  <span className="font-mono text-indigo-600">
                    ({selectedStudent.studentCode})
                  </span>
                </p>
                <p className="text-[11px] text-slate-500">
                  {selectedClass?.code} · Sec {selectedStudent.section} ·{' '}
                  <span className="font-mono font-semibold text-rose-600">
                    {pendingInvoices.length} due(s) ·{' '}
                    {formatMoney(studentFin.totalDue, settings.currencySymbol)}
                  </span>
                </p>
              </div>
            </div>
          )}
        </div>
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
          <div className="border-b border-slate-200 px-4 py-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-700">
                Matching Students ({matchingStudents.length})
              </p>
              <span className="text-[11px] text-slate-400">Click to load dues</span>
            </div>
          </div>

          <div className="max-h-[540px] divide-y divide-slate-100 overflow-y-auto">
            {matchingStudents.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                No student matches &ldquo;{studentQuery}&rdquo;.
              </div>
            ) : (
              matchingStudents.map((stu) => {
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
                        <span className="font-mono font-semibold text-indigo-600">
                          {stu.studentCode}
                        </span>{' '}
                        · Roll <span className="font-mono">{stu.rollNo}</span> · {cls?.code ?? '—'}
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
              })
            )}
          </div>
        </div>

        {/* Right: Active Fee Counter */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-8">
          {!selectedStudent ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Search by Student ID above or select a student on the left to collect fees.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Selected Student Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">{selectedStudent.name}</h2>
                    <span className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700">
                      {selectedStudent.studentCode}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {selectedClass?.name ?? '—'} · Sec {selectedStudent.section} · Roll{' '}
                    <span className="font-mono font-semibold text-slate-700">
                      {selectedStudent.rollNo}
                    </span>{' '}
                    · Session {selectedStudent.session}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-right">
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
                  {studentFin.totalDue > 0 && (
                    <button
                      type="button"
                      disabled={sendingDueSms}
                      onClick={() => {
                        setSendingDueSms(true);
                        const msg = formatDueSmsMessage(
                          dueTemplate || DEFAULT_DUE_SMS_TEMPLATE,
                          selectedStudent,
                          studentFin.totalDue,
                          settings.collegeName
                        );
                        void sendSMS(getStudentPreferredPhone(selectedStudent), msg, {
                          type: 'due',
                          recipientName: selectedStudent.name,
                          authToken,
                        }).finally(() => setSendingDueSms(false));
                      }}
                      className="no-print inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      {sendingDueSms ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Send Due SMS
                    </button>
                  )}
                </div>
              </div>

              {/* Mode Switch */}
              {pendingInvoices.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
                    <button
                      type="button"
                      onClick={() => setCollectorMode('existing')}
                      className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        collectorMode === 'existing'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Select &amp; Collect Dues ({pendingInvoices.length})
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
                      Bill &amp; Collect New Fee
                    </button>
                  </div>

                  {collectorMode === 'existing' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                        <Percent className="h-3 w-3" />
                        Quick Waiver:
                      </span>
                      {[10, 25, 50].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => applyQuickPercentWaiver(pct)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                        >
                          {pct}%
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={waiveAllLateFines}
                        className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        Waive Fines
                      </button>
                    </div>
                  )}
                </div>
              )}

              {pendingInvoices.length === 0 ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                  <p className="mt-2 text-sm font-semibold text-emerald-900">
                    All dues are cleared for {selectedStudent.name}!
                  </p>
                  <p className="mt-1 text-xs text-emerald-700">
                    No pending fee invoices remain for this student.
                  </p>
                </div>
              ) : collectorMode === 'existing' ? (
                  <form onSubmit={handleCollectSelectedSubmit} className="space-y-4">
                    {/* Multi-Select Dues Table with Waiver & Late Fine */}
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <tr>
                            <th className="w-10 px-3 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={
                                  pendingInvoices.length > 0 &&
                                  pendingInvoices.every((i) => dueAdjustments[i.id]?.selected)
                                }
                                onChange={toggleSelectAllInvoices}
                                aria-label="Select all dues"
                                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                            </th>
                            <th className="px-3 py-2.5 font-semibold">Due Invoice Details</th>
                            <th className="px-2.5 py-2.5 text-right font-semibold">Due</th>
                            <th className="w-24 px-2.5 py-2.5 text-right font-semibold">
                              Late Fine
                            </th>
                            <th className="w-28 px-2.5 py-2.5 text-right font-semibold">
                              Discount / Waiver
                            </th>
                            <th className="w-28 px-3 py-2.5 text-right font-semibold text-emerald-800">
                              Pay Now
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {pendingInvoices.map((inv) => {
                            const baseDue = getInvoiceDueAmount(inv);
                            const netOriginal = getInvoiceNetAmount(inv);
                            const adj = dueAdjustments[inv.id] ?? {
                              selected: true,
                              waiverAmount: 0,
                              lateFineAmount: 0,
                              amountPaid: baseDue,
                            };
                            const { daysOverdue, policy } = calculateLateFineForInvoice(
                              inv,
                              selectedStudent,
                              feeRules,
                              settings,
                              paidAt
                            );
                            const maxPayable = Math.max(
                              0,
                              baseDue + adj.lateFineAmount - adj.waiverAmount
                            );

                            return (
                              <tr
                                key={inv.id}
                                className={adj.selected ? 'bg-indigo-50/30' : 'bg-white opacity-70'}
                              >
                                <td className="px-3 py-3 text-center">
                                  <input
                                    type="checkbox"
                                    checked={adj.selected}
                                    onChange={() => toggleInvoiceSelect(inv.id)}
                                    aria-label={`Select ${inv.title}`}
                                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                  />
                                </td>
                                <td className="px-3 py-3">
                                  <p className="font-semibold text-slate-900">{inv.title}</p>
                                  <p className="mt-0.5 text-[11px] text-slate-500">
                                    {inv.category} · Due {formatDateShort(inv.dueDate)} · Paid{' '}
                                    {formatMoney(inv.paidAmount, settings.currencySymbol)} /{' '}
                                    {formatMoney(netOriginal, settings.currencySymbol)}
                                  </p>
                                  {daysOverdue > 0 && (
                                    <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                                      <AlertTriangle className="h-3 w-3 shrink-0" />
                                      {daysOverdue}d overdue ({policy.sourceLabel})
                                    </p>
                                  )}
                                </td>
                                <td className="px-2.5 py-3 text-right font-mono font-bold text-rose-600 tabular-nums">
                                  {formatMoney(baseDue, settings.currencySymbol)}
                                </td>
                                <td className="px-2.5 py-3 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    disabled={!adj.selected}
                                    value={adj.lateFineAmount}
                                    onChange={(e) =>
                                      updateRowAdjustment(inv, {
                                        lateFineAmount: Number(e.target.value) || 0,
                                      })
                                    }
                                    aria-label={`Late fine for ${inv.title}`}
                                    className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-amber-700 tabular-nums disabled:bg-slate-100"
                                  />
                                </td>
                                <td className="px-2.5 py-3 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    max={baseDue + adj.lateFineAmount}
                                    disabled={!adj.selected}
                                    value={adj.waiverAmount}
                                    onChange={(e) =>
                                      updateRowAdjustment(inv, {
                                        waiverAmount: Number(e.target.value) || 0,
                                      })
                                    }
                                    aria-label={`Discount or waiver for ${inv.title}`}
                                    className="w-24 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-indigo-700 tabular-nums disabled:bg-slate-100"
                                  />
                                </td>
                                <td className="px-3 py-3 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    max={maxPayable}
                                    disabled={!adj.selected}
                                    value={adj.amountPaid}
                                    onChange={(e) =>
                                      updateRowAdjustment(inv, {
                                        amountPaid: Number(e.target.value) || 0,
                                      })
                                    }
                                    aria-label={`Pay now for ${inv.title}`}
                                    className="w-24 rounded-md border border-emerald-300 bg-emerald-50/40 px-2 py-1 text-right font-mono text-xs font-bold text-emerald-700 tabular-nums disabled:bg-slate-100"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Payment Summary Box */}
                    <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:grid-cols-4">
                      <div>
                        <p className="text-slate-500">Selected Dues ({selectedSummary.count})</p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {formatMoney(selectedSummary.baseDueTotal, settings.currencySymbol)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Late Fine Added</p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-amber-700 tabular-nums">
                          +{formatMoney(selectedSummary.totalFine, settings.currencySymbol)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Discount / Waiver</p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-indigo-700 tabular-nums">
                          -{formatMoney(selectedSummary.totalWaiver, settings.currencySymbol)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Total Receiving Now</p>
                        <p className="mt-0.5 font-mono text-base font-extrabold text-emerald-700 tabular-nums">
                          {formatMoney(selectedSummary.totalPayNow, settings.currencySymbol)}
                        </p>
                      </div>
                    </div>

                    {/* Payment Method, Date & Remarks */}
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
                          Collection Date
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
                          Remarks / Waiver Reason
                        </label>
                        <input
                          type="text"
                          value={remarks}
                          onChange={(e) => setRemarks(e.target.value)}
                          placeholder="e.g. Merit waiver, TrxID..."
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                        {matchedFeeRule
                          ? `Rule active: ${
                              matchedFeeRule.section === 'all'
                                ? 'All Sections'
                                : `Sec ${matchedFeeRule.section}`
                            } · ${matchedFeeRule.academicYear}`
                          : 'Using default class & late fine settings'}
                      </p>
                      <button
                        type="submit"
                        disabled={
                          selectedSummary.count === 0 ||
                          (selectedSummary.totalPayNow === 0 && selectedSummary.totalWaiver === 0)
                        }
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
                      >
                        <CreditCard className="h-4 w-4" />
                        Collect Selected ({selectedSummary.count}) &amp; Print Receipt
                      </button>
                    </div>
                  </form>
              ) : (
                <form onSubmit={handleCreateNewFeeSubmit} className="space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      ['Tuition', 'Exam', 'Lab', 'Library', 'Admission', 'Other'] as FeeCategory[]
                    ).map((cat) => (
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
                    ))}
                  </div>

                  {customFeeHeads.length > 0 && (
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3">
                      <p className="mb-2 text-[11px] font-semibold tracking-wider text-emerald-800 uppercase">
                        Saved Custom Fees (One-Click Select)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {customFeeHeads.map((cf) => {
                          const isSelected = newFeeTitle === cf.name && newTotalAmount === cf.amount;
                          return (
                            <button
                              key={cf.id}
                              type="button"
                              onClick={() => handleCustomFeePreset(cf)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                                isSelected
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50'
                              }`}
                            >
                              <span>{cf.name}</span>
                              <span
                                className={`font-mono text-[11px] tabular-nums ${
                                  isSelected ? 'text-emerald-100' : 'text-emerald-600'
                                }`}
                              >
                                {formatMoney(cf.amount, settings.currencySymbol)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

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
                placeholder="Scan barcode, Receipt #, or student..."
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
                <th className="px-4 py-3">Student &amp; ID</th>
                <th className="px-4 py-3">Fee Description</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Date &amp; Time</th>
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
                          {stu?.studentCode} · {cls?.code ?? '—'} · Roll{' '}
                          <span className="font-mono">{stu?.rollNo}</span>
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
        </>
      )}
    </div>
  );
}
