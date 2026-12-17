import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  CalendarDays,
  CalendarRange,
  Download,
  FileBarChart2,
  Layers,
  Printer,
  RotateCcw,
  Search,
  Wallet,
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
import { exportToCSV, formatDateShort, formatMoney } from '../utils/formatters';

interface FeeCollectionReportsViewProps {
  transactions: FeeTransaction[];
  invoices: FeeInvoice[];
  students: Student[];
  studentMap: Map<string, Student>;
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  settings: CollegeSettings;
  onViewReceipt: (receipt: FeeTransaction) => void;
}

type ReportPeriodMode = 'all' | 'daily' | 'monthly' | 'yearly' | 'range';

interface ReportLedgerItem {
  txn: FeeTransaction;
  paidDate: string;
  isReconciledFromInvoice?: boolean;
}

interface CategoryPart {
  category: FeeCategory;
  amount: number;
  title: string;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'bKash',
  'Nagad',
  'Bank Transfer',
  'Card',
];

const FEE_CATEGORIES: FeeCategory[] = [
  'Admission',
  'Tuition',
  'Exam',
  'Lab',
  'Library',
  'Other',
];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayIso(): string {
  return formatLocalIso(new Date());
}

function shiftDaysIso(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  if (!y || !m || !d) return baseIso;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalIso(dt);
}

function getMonthRangeIso(year: number, monthIndex: number): { start: string; end: string } {
  const start = formatLocalIso(new Date(year, monthIndex, 1));
  const end = formatLocalIso(new Date(year, monthIndex + 1, 0));
  return { start, end };
}

function countInclusiveDays(startIso: string, endIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso) || !/^\d{4}-\d{2}-\d{2}$/.test(endIso)) {
    return null;
  }
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (endMs < startMs) return null;
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

function normalizeDateOnly(value?: string | null): string {
  if (!value) return '';
  const trimmed = String(value).trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function formatMonthLabel(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const monthIdx = Number(mStr) - 1;
  if (!yStr || Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return ym;
  return `${MONTH_NAMES[monthIdx]} ${yStr}`;
}

export function FeeCollectionReportsView({
  transactions,
  invoices,
  studentMap,
  classes,
  classMap,
  settings,
  onViewReceipt,
}: FeeCollectionReportsViewProps) {
  const todayIso = useMemo(() => getTodayIso(), []);

  const invoiceMap = useMemo(() => {
    const map = new Map<string, FeeInvoice>();
    invoices.forEach((inv) => map.set(inv.id, inv));
    return map;
  }, [invoices]);

  // Combine all FeeTransactions + any paid invoice balances missing from transactions
  const { allLedgerItems, reconciledGapCount, reconciledGapAmount } = useMemo(() => {
    const coveredByInvoiceId = new Map<string, number>();

    for (const txn of transactions) {
      if (Array.isArray(txn.lineItems) && txn.lineItems.length > 0) {
        let lineSum = 0;
        for (const item of txn.lineItems) {
          const paid = Math.max(0, Number(item.paidNow) || 0);
          lineSum += paid;
          if (item.invoiceId && paid > 0) {
            coveredByInvoiceId.set(
              item.invoiceId,
              (coveredByInvoiceId.get(item.invoiceId) ?? 0) + paid
            );
          }
        }
        const totalTxn = Math.max(0, Number(txn.amountPaid) || 0);
        if (totalTxn > lineSum && txn.invoiceId) {
          coveredByInvoiceId.set(
            txn.invoiceId,
            (coveredByInvoiceId.get(txn.invoiceId) ?? 0) + (totalTxn - lineSum)
          );
        }
      } else if (txn.invoiceId) {
        const paid = Math.max(0, Number(txn.amountPaid) || 0);
        coveredByInvoiceId.set(
          txn.invoiceId,
          (coveredByInvoiceId.get(txn.invoiceId) ?? 0) + paid
        );
      }
    }

    const items: ReportLedgerItem[] = transactions.map((txn) => ({
      txn,
      paidDate: normalizeDateOnly(txn.paidAt) || todayIso,
    }));

    let gapCount = 0;
    let gapAmount = 0;

    for (const inv of invoices) {
      const invPaid = Math.max(0, Number(inv.paidAmount) || 0);
      if (invPaid <= 0) continue;
      const covered = coveredByInvoiceId.get(inv.id) ?? 0;
      const missingAmt = invPaid - covered;
      if (missingAmt > 0) {
        gapCount += 1;
        gapAmount += missingAmt;
        const fallbackDate = normalizeDateOnly(inv.createdAt) || todayIso;
        items.push({
          txn: {
            id: `inv_sync_${inv.id}`,
            receiptNo: `LEDGER-${inv.id.slice(-4).toUpperCase()}`,
            studentId: inv.studentId,
            invoiceId: inv.id,
            invoiceTitle: inv.title || 'Fee Payment',
            amountPaid: missingAmt,
            paymentMethod: 'Cash',
            paidAt: fallbackDate,
            collectedBy: 'Invoice Ledger Sync',
            remarks: 'Auto-reconciled from paid invoice balance',
            feeSnapshot: {
              category: inv.category,
              billingMonth: inv.billingMonth,
              grossAmount: inv.totalAmount,
              discount: inv.discount,
              previouslyPaid: 0,
              balanceAfter: Math.max(0, inv.totalAmount - inv.discount - inv.paidAmount),
            },
          },
          paidDate: fallbackDate,
          isReconciledFromInvoice: true,
        });
      }
    }

    return {
      allLedgerItems: items,
      reconciledGapCount: gapCount,
      reconciledGapAmount: gapAmount,
    };
  }, [transactions, invoices, todayIso]);

  const { earliestTxnDate, latestTxnDate } = useMemo(() => {
    const dates = allLedgerItems
      .map((item) => item.paidDate)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    return {
      earliestTxnDate: dates[0] || todayIso,
      latestTxnDate: dates[dates.length - 1] || todayIso,
    };
  }, [allLedgerItems, todayIso]);

  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('all');
  const [selectedDate, setSelectedDate] = useState<string>(latestTxnDate);
  const [selectedMonth, setSelectedMonth] = useState<string>(latestTxnDate.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState<string>(latestTxnDate.slice(0, 4));
  const [rangeStart, setRangeStart] = useState<string>('');
  const [rangeEnd, setRangeEnd] = useState<string>('');

  const userPickedDateRef = useRef(false);
  useEffect(() => {
    if (!userPickedDateRef.current) {
      setSelectedDate(latestTxnDate);
      setSelectedMonth(latestTxnDate.slice(0, 7));
      setSelectedYear(latestTxnDate.slice(0, 4));
    }
  }, [earliestTxnDate, latestTxnDate]);

  const isRangeReversed = Boolean(rangeStart && rangeEnd && rangeStart > rangeEnd);
  const effectiveRangeStart = isRangeReversed ? rangeEnd : rangeStart;
  const effectiveRangeEnd = isRangeReversed ? rangeStart : rangeEnd;
  const rangeDayCount = useMemo(() => {
    if (!effectiveRangeStart || !effectiveRangeEnd) return null;
    return countInclusiveDays(effectiveRangeStart, effectiveRangeEnd);
  }, [effectiveRangeStart, effectiveRangeEnd]);

  const [classFilter, setClassFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FeeCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showBreakdowns, setShowBreakdowns] = useState<boolean>(true);
  const [showDetailedTable, setShowDetailedTable] = useState<boolean>(true);

  const availableYears = useMemo(() => {
    const years = new Set<string>([todayIso.slice(0, 4), latestTxnDate.slice(0, 4), '2026', '2027']);
    allLedgerItems.forEach((item) => {
      if (item.paidDate.length >= 4) {
        years.add(item.paidDate.slice(0, 4));
      }
    });
    return Array.from(years).sort().reverse();
  }, [allLedgerItems, todayIso, latestTxnDate]);

  const resolvePrimaryCategory = useCallback(
    (txn: FeeTransaction): FeeCategory => {
      if (txn.feeSnapshot?.category) return txn.feeSnapshot.category;
      if (txn.lineItems && txn.lineItems.length > 0) return txn.lineItems[0].category || 'Other';
      const inv = invoiceMap.get(txn.invoiceId);
      return inv?.category ?? 'Other';
    },
    [invoiceMap]
  );

  // Split multi-item receipts cleanly into their true fee categories and amounts
  const getTxnCategoryParts = useCallback(
    (txn: FeeTransaction): CategoryPart[] => {
      const totalTxnAmount = Math.max(0, Number(txn.amountPaid) || 0);
      if (Array.isArray(txn.lineItems) && txn.lineItems.length > 0) {
        const parts: CategoryPart[] = [];
        let lineSum = 0;
        for (const item of txn.lineItems) {
          const amt = Math.max(0, Number(item.paidNow) || 0);
          if (amt > 0) {
            lineSum += amt;
            parts.push({
              category: item.category || 'Other',
              amount: amt,
              title: item.title || item.category || 'Fee',
            });
          }
        }
        if (parts.length > 0) {
          if (totalTxnAmount > lineSum) {
            parts.push({
              category: resolvePrimaryCategory(txn),
              amount: totalTxnAmount - lineSum,
              title: txn.invoiceTitle || 'Fee Adjustment',
            });
          }
          return parts;
        }
      }

      return [
        {
          category: resolvePrimaryCategory(txn),
          amount: totalTxnAmount,
          title: txn.invoiceTitle || 'Fee Payment',
        },
      ];
    },
    [resolvePrimaryCategory]
  );

  const resolveTxnClassId = useCallback(
    (txn: FeeTransaction): string | undefined => {
      const stu = studentMap.get(txn.studentId);
      if (stu?.classId) return stu.classId;
      return invoiceMap.get(txn.invoiceId)?.classId;
    },
    [studentMap, invoiceMap]
  );

  // Filter ledger items by Period + Class + Method + Category + Search
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return allLedgerItems
      .map((item) => {
        const { txn, paidDate } = item;
        if (!paidDate) return null;

        if (periodMode === 'daily' && paidDate !== selectedDate) return null;
        if (periodMode === 'monthly' && paidDate.slice(0, 7) !== selectedMonth) return null;
        if (periodMode === 'yearly' && paidDate.slice(0, 4) !== selectedYear) return null;
        if (periodMode === 'range') {
          if (effectiveRangeStart && paidDate < effectiveRangeStart) return null;
          if (effectiveRangeEnd && paidDate > effectiveRangeEnd) return null;
        }

        const stu = studentMap.get(txn.studentId);
        const clsId = resolveTxnClassId(txn);
        if (classFilter !== 'all' && clsId !== classFilter) return null;
        if (methodFilter !== 'all' && txn.paymentMethod !== methodFilter) return null;

        const parts = getTxnCategoryParts(txn);
        const matchedParts =
          categoryFilter === 'all'
            ? parts
            : parts.filter((p) => p.category === categoryFilter);

        if (categoryFilter !== 'all' && matchedParts.length === 0) return null;

        const effectiveAmount =
          categoryFilter === 'all'
            ? Math.max(0, Number(txn.amountPaid) || 0)
            : matchedParts.reduce((sum, p) => sum + p.amount, 0);

        if (q) {
          const clsName = clsId ? classMap.get(clsId)?.name.toLowerCase() ?? '' : '';
          const matchesReceipt = txn.receiptNo.toLowerCase().includes(q);
          const matchesTitle =
            txn.invoiceTitle.toLowerCase().includes(q) ||
            parts.some(
              (p) =>
                p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
            );
          const matchesStudent =
            stu?.name.toLowerCase().includes(q) ||
            stu?.studentCode.toLowerCase().includes(q) ||
            stu?.phone.includes(q) ||
            clsName.includes(q);
          if (!matchesReceipt && !matchesTitle && !matchesStudent) return null;
        }

        return {
          ...item,
          parts,
          matchedParts,
          effectiveAmount,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => {
        const dateCmp = b.paidDate.localeCompare(a.paidDate);
        if (dateCmp !== 0) return dateCmp;
        return b.txn.receiptNo.localeCompare(a.txn.receiptNo);
      });
  }, [
    allLedgerItems,
    periodMode,
    selectedDate,
    selectedMonth,
    selectedYear,
    effectiveRangeStart,
    effectiveRangeEnd,
    studentMap,
    classMap,
    classFilter,
    methodFilter,
    categoryFilter,
    searchQuery,
    resolveTxnClassId,
    getTxnCategoryParts,
  ]);

  // Aggregate summary stats, payment method totals, category totals, class totals, and periodic breakdown
  const stats = useMemo(() => {
    let totalAmount = 0;
    const uniqueStudents = new Set<string>();
    const methodTotals: Record<PaymentMethod, { count: number; amount: number }> = {
      Cash: { count: 0, amount: 0 },
      bKash: { count: 0, amount: 0 },
      Nagad: { count: 0, amount: 0 },
      'Bank Transfer': { count: 0, amount: 0 },
      Card: { count: 0, amount: 0 },
    };
    const categoryTotals: Record<FeeCategory, { count: number; amount: number }> = {
      Admission: { count: 0, amount: 0 },
      Tuition: { count: 0, amount: 0 },
      Exam: { count: 0, amount: 0 },
      Lab: { count: 0, amount: 0 },
      Library: { count: 0, amount: 0 },
      Other: { count: 0, amount: 0 },
    };
    const classTotalsMap = new Map<string, { id: string; name: string; count: number; amount: number }>();

    const dailyMap = new Map<
      string,
      { date: string; count: number; cash: number; digital: number; total: number }
    >();
    const monthlyMap = new Map<
      string,
      { monthIdx: number; label: string; count: number; cash: number; digital: number; total: number }
    >();

    if (periodMode === 'yearly') {
      MONTH_NAMES.forEach((mName, idx) => {
        const key = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
        monthlyMap.set(key, {
          monthIdx: idx,
          label: `${mName} ${selectedYear}`,
          count: 0,
          cash: 0,
          digital: 0,
          total: 0,
        });
      });
    }

    for (const entry of filteredEntries) {
      const { txn, paidDate, matchedParts, effectiveAmount } = entry;
      totalAmount += effectiveAmount;
      uniqueStudents.add(txn.studentId);

      const mBucket = methodTotals[txn.paymentMethod] ?? methodTotals.Cash;
      mBucket.count += 1;
      mBucket.amount += effectiveAmount;

      const seenCategoriesInReceipt = new Set<FeeCategory>();
      for (const part of matchedParts) {
        const cBucket = categoryTotals[part.category] ?? categoryTotals.Other;
        if (!seenCategoriesInReceipt.has(part.category)) {
          cBucket.count += 1;
          seenCategoriesInReceipt.add(part.category);
        }
        cBucket.amount += part.amount;
      }

      const clsId = resolveTxnClassId(txn) ?? 'unassigned';
      const clsName =
        clsId === 'unassigned'
          ? 'Unassigned / Other'
          : classMap.get(clsId)?.name ?? 'Unknown Class';
      const existingCls = classTotalsMap.get(clsId) ?? {
        id: clsId,
        name: clsName,
        count: 0,
        amount: 0,
      };
      existingCls.count += 1;
      existingCls.amount += effectiveAmount;
      classTotalsMap.set(clsId, existingCls);

      const isCash = txn.paymentMethod === 'Cash';

      if (periodMode === 'monthly' || periodMode === 'all' || periodMode === 'range') {
        const dayEntry = dailyMap.get(paidDate) ?? {
          date: paidDate,
          count: 0,
          cash: 0,
          digital: 0,
          total: 0,
        };
        dayEntry.count += 1;
        if (isCash) dayEntry.cash += effectiveAmount;
        else dayEntry.digital += effectiveAmount;
        dayEntry.total += effectiveAmount;
        dailyMap.set(paidDate, dayEntry);
      }

      if (periodMode === 'yearly') {
        const ym = paidDate.slice(0, 7);
        const monthEntry = monthlyMap.get(ym);
        if (monthEntry) {
          monthEntry.count += 1;
          if (isCash) monthEntry.cash += effectiveAmount;
          else monthEntry.digital += effectiveAmount;
          monthEntry.total += effectiveAmount;
        }
      }
    }

    const dailyBreakdown = Array.from(dailyMap.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    );
    const monthlyBreakdown = Array.from(monthlyMap.values()).sort(
      (a, b) => a.monthIdx - b.monthIdx
    );
    const classBreakdown = Array.from(classTotalsMap.values()).sort(
      (a, b) => b.amount - a.amount
    );

    const avgAmount =
      filteredEntries.length > 0 ? Math.round(totalAmount / filteredEntries.length) : 0;

    return {
      totalAmount,
      receiptCount: filteredEntries.length,
      uniqueStudentCount: uniqueStudents.size,
      avgAmount,
      methodTotals,
      categoryTotals,
      classBreakdown,
      dailyBreakdown,
      monthlyBreakdown,
    };
  }, [filteredEntries, periodMode, selectedYear, resolveTxnClassId, classMap]);

  const rangeDescription = useMemo(() => {
    if (effectiveRangeStart && effectiveRangeEnd) {
      return `${formatDateShort(effectiveRangeStart)} – ${formatDateShort(effectiveRangeEnd)}`;
    }
    if (effectiveRangeStart) return `From ${formatDateShort(effectiveRangeStart)}`;
    if (effectiveRangeEnd) return `Up to ${formatDateShort(effectiveRangeEnd)}`;
    return 'All Collection Dates';
  }, [effectiveRangeStart, effectiveRangeEnd]);

  const periodHeading = useMemo(() => {
    if (periodMode === 'all') return 'Complete Fee Collection Report — All Dates';
    if (periodMode === 'daily') return `Daily Collection Report — ${formatDateShort(selectedDate)}`;
    if (periodMode === 'monthly') return `Monthly Collection Report — ${formatMonthLabel(selectedMonth)}`;
    if (periodMode === 'range') {
      if (effectiveRangeStart && effectiveRangeEnd) {
        return `Collection Report — ${formatDateShort(effectiveRangeStart)} to ${formatDateShort(
          effectiveRangeEnd
        )}`;
      }
      if (effectiveRangeStart) {
        return `Collection Report — From ${formatDateShort(effectiveRangeStart)}`;
      }
      if (effectiveRangeEnd) {
        return `Collection Report — Through ${formatDateShort(effectiveRangeEnd)}`;
      }
      return 'Custom Date Range Collection Report — All Dates';
    }
    return `Yearly Collection Report — Fiscal Year ${selectedYear}`;
  }, [
    periodMode,
    selectedDate,
    selectedMonth,
    selectedYear,
    effectiveRangeStart,
    effectiveRangeEnd,
  ]);

  const periodScopeValue = useMemo(() => {
    if (periodMode === 'all') return 'All Time (Every Collected Fee)';
    if (periodMode === 'daily') return formatDateShort(selectedDate);
    if (periodMode === 'monthly') return formatMonthLabel(selectedMonth);
    if (periodMode === 'range') {
      return rangeDayCount
        ? `${rangeDescription} (${rangeDayCount} ${rangeDayCount === 1 ? 'day' : 'days'})`
        : rangeDescription;
    }
    return `Year ${selectedYear} (Jan – Dec)`;
  }, [periodMode, selectedDate, selectedMonth, selectedYear, rangeDescription, rangeDayCount]);

  const selectedClassName =
    classFilter === 'all' ? 'All Classes' : classMap.get(classFilter)?.name ?? 'Selected Class';

  const applyCustomRange = (start: string, end: string) => {
    userPickedDateRef.current = true;
    setRangeStart(start);
    setRangeEnd(end);
    setPeriodMode('range');
  };

  const resetCustomRange = () => {
    userPickedDateRef.current = true;
    setRangeStart('');
    setRangeEnd('');
    setPeriodMode('all');
  };

  const handleExportCSV = () => {
    const headers = [
      'Date',
      'Time',
      'Receipt No',
      'Student ID',
      'Student Name',
      'Class',
      'Section',
      'Roll',
      'Fee Particulars',
      'Category Breakdown',
      'Payment Method',
      'Collected By',
      'Amount Paid',
    ];

    const rows = filteredEntries.map((entry) => {
      const { txn, paidDate, matchedParts, effectiveAmount } = entry;
      const stu = studentMap.get(txn.studentId);
      const clsId = resolveTxnClassId(txn);
      const cls = clsId ? classMap.get(clsId) : undefined;
      const catSummary = matchedParts
        .map((p) => `${p.category}: ${p.amount}`)
        .join(' | ');
      return [
        paidDate,
        txn.paidTime || '',
        txn.receiptNo,
        stu?.studentCode ?? '',
        stu?.name ?? '',
        cls?.name ?? '',
        stu?.section ?? '',
        stu?.rollNo ?? '',
        txn.invoiceTitle,
        catSummary,
        txn.paymentMethod,
        txn.collectedBy,
        effectiveAmount,
      ];
    });

    const suffix =
      periodMode === 'all'
        ? 'all_time'
        : periodMode === 'daily'
        ? selectedDate
        : periodMode === 'monthly'
        ? selectedMonth
        : periodMode === 'range'
        ? `${effectiveRangeStart || 'start'}_to_${effectiveRangeEnd || 'end'}`
        : selectedYear;

    exportToCSV(`Fee_Collection_${periodMode}_${suffix}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Action Buttons (Hidden on Print) */}
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileBarChart2 className="h-5 w-5 text-emerald-600" />
            Fee Collection Reports (All / Daily / Monthly / Yearly)
          </h1>
          <p className="text-sm text-slate-500">
            Complete breakdown of every collected fee across all fee heads, payment methods, classes, and dates
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 shadow-xs"
          >
            <Printer className="h-4 w-4" />
            Print Official Report
          </button>
        </div>
      </div>

      {/* Filter & Period Controls Card (Hidden on Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: 'All Fees', icon: Layers },
                { id: 'daily', label: 'Daily Report', icon: Calendar },
                { id: 'monthly', label: 'Monthly Report', icon: CalendarDays },
                { id: 'yearly', label: 'Yearly Report', icon: CalendarRange },
                { id: 'range', label: 'Custom Date Range', icon: CalendarRange },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              const active = periodMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    if (mode.id === 'all') {
                      setRangeStart('');
                      setRangeEnd('');
                    } else if (mode.id === 'range' && !rangeStart && !rangeEnd) {
                      setRangeStart(earliestTxnDate);
                      setRangeEnd(latestTxnDate);
                    }
                    setPeriodMode(mode.id);
                  }}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {mode.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={showBreakdowns}
                onChange={(e) => setShowBreakdowns(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
              />
              Show Summary Breakdown
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={showDetailedTable}
                onChange={(e) => setShowDetailedTable(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
              />
              Show Detailed Receipt List
            </label>
          </div>
        </div>

        {/* Custom From / To Date Range Panel (Visible in Custom Range & All Fees modes) */}
        {(periodMode === 'range' || periodMode === 'all') && (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarRange className="h-4 w-4 text-indigo-600 shrink-0" />
                <span className="text-xs font-bold text-slate-800">
                  Custom Period Filter (From Date – To Date)
                </span>
                {periodMode === 'range' && rangeDayCount !== null && (
                  <span className="font-mono text-[11px] font-semibold text-indigo-700 tabular-nums">
                    · {rangeDayCount} {rangeDayCount === 1 ? 'day' : 'days'} selected
                  </span>
                )}
              </div>

              {/* Quick Period Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyCustomRange(todayIso, todayIso)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => applyCustomRange(shiftDaysIso(todayIso, -6), todayIso)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                >
                  Last 7 Days
                </button>
                <button
                  type="button"
                  onClick={() => applyCustomRange(shiftDaysIso(todayIso, -29), todayIso)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                >
                  Last 30 Days
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const { start, end } = getMonthRangeIso(now.getFullYear(), now.getMonth());
                    applyCustomRange(start, end);
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                >
                  This Month
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                    const { start, end } = getMonthRangeIso(prev.getFullYear(), prev.getMonth());
                    applyCustomRange(start, end);
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                >
                  Last Month
                </button>
                <button
                  type="button"
                  onClick={() => applyCustomRange(earliestTxnDate, latestTxnDate)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                >
                  All Recorded
                </button>
                {(periodMode === 'range' || rangeStart || rangeEnd) && (
                  <button
                    type="button"
                    onClick={resetCustomRange}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-50 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-4">
                <label
                  htmlFor="report-from-date"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  From Date
                </label>
                <input
                  id="report-from-date"
                  type="date"
                  value={rangeStart}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    userPickedDateRef.current = true;
                    setRangeStart(nextStart);
                    setPeriodMode(nextStart || rangeEnd ? 'range' : 'all');
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-4">
                <label
                  htmlFor="report-to-date"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  To Date
                </label>
                <input
                  id="report-to-date"
                  type="date"
                  value={rangeEnd}
                  onChange={(e) => {
                    const nextEnd = e.target.value;
                    userPickedDateRef.current = true;
                    setRangeEnd(nextEnd);
                    setPeriodMode(rangeStart || nextEnd ? 'range' : 'all');
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-4">
                {isRangeReversed ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                    <span>From Date is after To Date (auto-normalized).</span>
                    <button
                      type="button"
                      onClick={() => {
                        setRangeStart(rangeEnd);
                        setRangeEnd(rangeStart);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-amber-900 hover:underline whitespace-nowrap shrink-0"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      Swap
                    </button>
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-800">Active Window: </span>
                    <span className="font-mono">
                      {periodMode === 'range' ? rangeDescription : 'Unfiltered (All Dates)'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Date / Month / Year + Attribute Filters */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {periodMode === 'daily' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Select Date *
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    userPickedDateRef.current = true;
                    setSelectedDate(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => {
                    userPickedDateRef.current = true;
                    setSelectedDate(todayIso);
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                >
                  Today
                </button>
              </div>
            </div>
          )}

          {periodMode === 'monthly' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Select Month *
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  userPickedDateRef.current = true;
                  setSelectedMonth(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900"
              />
            </div>
          )}

          {periodMode === 'yearly' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Select Year *
              </label>
              <select
                value={selectedYear}
                onChange={(e) => {
                  userPickedDateRef.current = true;
                  setSelectedYear(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Class</label>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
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
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Payment Method
            </label>
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="all">All Methods</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Fee Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | FeeCategory)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="all">All Categories</option>
              {FEE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div
            className={
              periodMode === 'all' || periodMode === 'range' ? 'sm:col-span-2 lg:col-span-2' : ''
            }
          >
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Filter by Receipt / Student / Fee Head
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Receipt, ID, Name, Tuition, Exam..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-8 text-xs text-slate-900"
              />
            </div>
          </div>
        </div>

        {reconciledGapCount > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-800">
            Reconciled <strong>{reconciledGapCount}</strong> paid invoice balance(s) totaling{' '}
            <strong className="font-mono">
              {formatMoney(reconciledGapAmount, settings.currencySymbol)}
            </strong>{' '}
            that had no standalone receipt record so 100% of collected fees appear accurately below.
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* PRINTABLE REPORT DOCUMENT WITH FORMAL INSTITUTIONAL HEADER            */}
      {/* ===================================================================== */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs print:rounded-none print:border-none print:p-0 print:shadow-none">
        {/* Formal Institutional Letterhead Header */}
        <div className="overflow-hidden rounded-xl border-2 border-slate-800 print:rounded-none">
          {/* Top Accent Strip */}
          <div className="bg-slate-900 px-5 py-2 text-white flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold tracking-wider uppercase">
              Accounts &amp; Finance Statement
            </span>
            <span className="font-mono">
              {[
                settings.eiinCode ? `EIIN: ${settings.eiinCode}` : '',
                settings.academicSession ? `Session: ${settings.academicSession}` : '',
              ]
                .filter(Boolean)
                .join(' · ') || 'Official Accounting Ledger'}
            </span>
          </div>

          {/* Center Institution Identity */}
          <div className="border-b border-slate-300 bg-slate-50/70 px-6 py-4 print:bg-white">
            <div className="flex flex-col items-center justify-center gap-3 text-center sm:flex-row sm:text-left">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.collegeName}
                  className="h-16 w-16 shrink-0 rounded-xl border border-slate-300 bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-900 font-display text-lg font-bold text-white">
                  {settings.collegeName.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="flex-1 text-center">
                <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 uppercase sm:text-2xl">
                  {settings.collegeName}
                </h2>
                {settings.collegeSubtitle && (
                  <p className="text-xs font-semibold text-slate-700">
                    {settings.collegeSubtitle}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-slate-600">
                  {[
                    settings.address,
                    settings.phone ? `Tel: ${settings.phone}` : '',
                    settings.email,
                    settings.website,
                  ]
                    .filter(Boolean)
                    .join('  |  ')}
                </p>
              </div>
            </div>

            {/* Report Title Ribbon */}
            <div className="mt-4 flex flex-col items-center">
              <div className="rounded-lg border border-slate-800 bg-white px-5 py-1.5 text-center shadow-2xs">
                <p className="font-display text-sm font-extrabold tracking-wider text-slate-900 uppercase">
                  {periodHeading}
                </p>
              </div>
            </div>
          </div>

          {/* 4-Column Report Scope Metadata Strip */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 bg-white px-5 py-3 text-xs sm:grid-cols-4">
            <div>
              <span className="block text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                Reporting Period
              </span>
              <strong className="font-mono text-slate-900">{periodScopeValue}</strong>
            </div>
            <div>
              <span className="block text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                Class &amp; Category Scope
              </span>
              <strong className="text-slate-900">
                {selectedClassName} ({categoryFilter === 'all' ? 'All Fees' : categoryFilter})
              </strong>
            </div>
            <div>
              <span className="block text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                Payment Channel
              </span>
              <strong className="text-slate-900">
                {methodFilter === 'all' ? 'All Methods' : methodFilter}
              </strong>
            </div>
            <div>
              <span className="block text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                Printed / Generated On
              </span>
              <strong className="font-mono text-slate-900">{formatDateShort(todayIso)}</strong>
            </div>
          </div>
        </div>

        {/* Executive KPI Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/50 px-4 py-3 print:bg-transparent">
            <p className="text-[11px] font-semibold text-emerald-800 uppercase">
              Total Fee Collected
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold text-emerald-700 tabular-nums">
              {formatMoney(stats.totalAmount, settings.currencySymbol)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 print:bg-transparent">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Total Receipts</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {stats.receiptCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 print:bg-transparent">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Unique Students</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {stats.uniqueStudentCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 print:bg-transparent">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Average Receipt</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {formatMoney(stats.avgAmount, settings.currencySymbol)}
            </p>
          </div>
        </div>

        {/* Payment Method, Fee Category & Class Breakdown */}
        {showBreakdowns && (
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3 break-inside-avoid">
            <div className="overflow-hidden rounded-xl border border-slate-300">
              <div className="border-b border-slate-300 bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-800 uppercase">
                Collection by Payment Method
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2 font-semibold">Method</th>
                    <th className="px-2.5 py-2 text-center font-semibold">Receipts</th>
                    <th className="px-3.5 py-2 text-right font-semibold">Amount</th>
                    <th className="px-3 py-2 text-right font-semibold">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {PAYMENT_METHODS.map((method) => {
                    const row = stats.methodTotals[method];
                    const share =
                      stats.totalAmount > 0
                        ? ((row.amount / stats.totalAmount) * 100).toFixed(1)
                        : '0.0';
                    return (
                      <tr key={method}>
                        <td className="px-3.5 py-1.5 font-medium text-slate-800">{method}</td>
                        <td className="px-2.5 py-1.5 text-center font-mono text-slate-600">
                          {row.count}
                        </td>
                        <td className="px-3.5 py-1.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMoney(row.amount, settings.currencySymbol)}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-500">
                          {share}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-300">
              <div className="border-b border-slate-300 bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-800 uppercase">
                Collection by Fee Category
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2 font-semibold">Category</th>
                    <th className="px-2.5 py-2 text-center font-semibold">Items</th>
                    <th className="px-3.5 py-2 text-right font-semibold">Amount</th>
                    <th className="px-3 py-2 text-right font-semibold">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {FEE_CATEGORIES.map((cat) => {
                    const row = stats.categoryTotals[cat];
                    const share =
                      stats.totalAmount > 0
                        ? ((row.amount / stats.totalAmount) * 100).toFixed(1)
                        : '0.0';
                    return (
                      <tr key={cat}>
                        <td className="px-3.5 py-1.5 font-medium text-slate-800">{cat}</td>
                        <td className="px-2.5 py-1.5 text-center font-mono text-slate-600">
                          {row.count}
                        </td>
                        <td className="px-3.5 py-1.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMoney(row.amount, settings.currencySymbol)}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-500">
                          {share}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-300">
              <div className="border-b border-slate-300 bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-800 uppercase">
                Collection by Class
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2 font-semibold">Class</th>
                    <th className="px-2.5 py-2 text-center font-semibold">Receipts</th>
                    <th className="px-3.5 py-2 text-right font-semibold">Amount</th>
                    <th className="px-3 py-2 text-right font-semibold">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {stats.classBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3.5 py-4 text-center text-slate-400">
                        No class collections in this period
                      </td>
                    </tr>
                  ) : (
                    stats.classBreakdown.map((clsRow) => {
                      const share =
                        stats.totalAmount > 0
                          ? ((clsRow.amount / stats.totalAmount) * 100).toFixed(1)
                          : '0.0';
                      return (
                        <tr key={clsRow.id}>
                          <td className="px-3.5 py-1.5 font-medium text-slate-800">
                            {clsRow.name}
                          </td>
                          <td className="px-2.5 py-1.5 text-center font-mono text-slate-600">
                            {clsRow.count}
                          </td>
                          <td className="px-3.5 py-1.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                            {formatMoney(clsRow.amount, settings.currencySymbol)}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-slate-500">
                            {share}%
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* All / Monthly / Range Mode -> Day-by-Day Summary Table */}
        {(periodMode === 'monthly' || periodMode === 'all' || periodMode === 'range') &&
          stats.dailyBreakdown.length > 0 && (
            <div className="mt-5 overflow-hidden rounded-xl border border-slate-300 break-inside-avoid">
              <div className="border-b border-slate-300 bg-slate-100 px-4 py-2 text-xs font-bold text-slate-800 uppercase">
                Day-Wise Collection Summary (
                {periodMode === 'monthly'
                  ? formatMonthLabel(selectedMonth)
                  : periodMode === 'range'
                  ? rangeDescription
                  : 'All Collection Dates'}
                )
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Collection Date</th>
                      <th className="px-3 py-2 text-center font-semibold">Receipts</th>
                      <th className="px-3 py-2 text-right font-semibold">Cash</th>
                      <th className="px-3 py-2 text-right font-semibold">Digital / Bank</th>
                      <th className="px-4 py-2 text-right font-semibold">Daily Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono">
                    {stats.dailyBreakdown.map((day) => (
                      <tr key={day.date}>
                        <td className="px-4 py-2 font-semibold text-slate-900">
                          {formatDateShort(day.date)}
                        </td>
                        <td className="px-3 py-2 text-center text-slate-700">{day.count}</td>
                        <td className="px-3 py-2 text-right text-slate-700 tabular-nums">
                          {formatMoney(day.cash, settings.currencySymbol)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-700 tabular-nums">
                          {formatMoney(day.digital, settings.currencySymbol)}
                        </td>
                        <td className="px-4 py-2 text-right font-bold text-emerald-700 tabular-nums">
                          {formatMoney(day.total, settings.currencySymbol)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        {/* Yearly Mode -> Month-by-Month Summary Table */}
        {periodMode === 'yearly' && (
          <div className="mt-5 overflow-hidden rounded-xl border border-slate-300 break-inside-avoid">
            <div className="border-b border-slate-300 bg-slate-100 px-4 py-2 text-xs font-bold text-slate-800 uppercase">
              Month-Wise Collection Summary (Year {selectedYear})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Month</th>
                    <th className="px-3 py-2 text-center font-semibold">Receipts</th>
                    <th className="px-3 py-2 text-right font-semibold">Cash</th>
                    <th className="px-3 py-2 text-right font-semibold">Digital / Bank</th>
                    <th className="px-3 py-2 text-right font-semibold">Monthly Total</th>
                    <th className="px-4 py-2 text-right font-semibold">% of Year</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {stats.monthlyBreakdown.map((m) => {
                    const share =
                      stats.totalAmount > 0
                        ? ((m.total / stats.totalAmount) * 100).toFixed(1)
                        : '0.0';
                    return (
                      <tr key={m.label} className={m.count === 0 ? 'text-slate-400' : ''}>
                        <td className="px-4 py-2 font-semibold text-slate-900">{m.label}</td>
                        <td className="px-3 py-2 text-center font-mono">{m.count}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatMoney(m.cash, settings.currencySymbol)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatMoney(m.digital, settings.currencySymbol)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700 tabular-nums">
                          {formatMoney(m.total, settings.currencySymbol)}
                        </td>
                        <td className="px-4 py-2 text-right font-mono">{share}%</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
                    <td className="px-4 py-2">Annual Grand Total ({selectedYear})</td>
                    <td className="px-3 py-2 text-center font-mono">{stats.receiptCount}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatMoney(stats.methodTotals.Cash.amount, settings.currencySymbol)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatMoney(
                        stats.totalAmount - stats.methodTotals.Cash.amount,
                        settings.currencySymbol
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-emerald-800 tabular-nums">
                      {formatMoney(stats.totalAmount, settings.currencySymbol)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono">100.0%</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* Detailed Collection Register Table */}
        {showDetailedTable && (
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-800 uppercase">
                <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                Detailed Fee Collection Register ({filteredEntries.length} Receipts)
              </h3>
            </div>

            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full border-collapse border border-slate-300 text-left text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="w-10 border border-slate-300 px-2 py-2 text-center font-bold">
                      SL
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 font-bold">Date</th>
                    <th className="border border-slate-300 px-2.5 py-2 font-bold">Receipt No</th>
                    <th className="border border-slate-300 px-2.5 py-2 font-bold">Student ID</th>
                    <th className="border border-slate-300 px-3 py-2 font-bold">
                      Student Name &amp; Class
                    </th>
                    <th className="border border-slate-300 px-3 py-2 font-bold">Fee Particulars</th>
                    <th className="border border-slate-300 px-2.5 py-2 font-bold">Method</th>
                    <th className="border border-slate-300 px-2.5 py-2 font-bold">Collected By</th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right font-bold">
                      Amount
                    </th>
                    <th className="no-print border border-slate-300 px-2.5 py-2 text-right font-bold">
                      Receipt
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={10}
                        className="border border-slate-300 px-6 py-10 text-center text-sm text-slate-500"
                      >
                        No fee collection transactions found for this period and filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredEntries.map((entry, idx) => {
                      const { txn, paidDate, matchedParts, effectiveAmount, isReconciledFromInvoice } =
                        entry;
                      const stu = studentMap.get(txn.studentId);
                      const clsId = resolveTxnClassId(txn);
                      const cls = clsId ? classMap.get(clsId) : undefined;
                      const isMultiLine = matchedParts.length > 1;
                      return (
                        <tr key={txn.id} className="hover:bg-slate-50/70">
                          <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-600">
                            {idx + 1}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {formatDateShort(paidDate)}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-indigo-700 whitespace-nowrap">
                            {txn.receiptNo}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                            {stu?.studentCode ?? '—'}
                          </td>
                          <td className="border border-slate-300 px-3 py-1.5">
                            <p className="font-semibold text-slate-900">
                              {stu?.name ?? 'Unknown Student'}
                            </p>
                            {stu ? (
                              <p className="text-[10px] text-slate-500">
                                {cls?.code ?? cls?.name ?? '—'} · Sec {stu.section} · Roll{' '}
                                {stu.rollNo}
                              </p>
                            ) : (
                              cls && (
                                <p className="text-[10px] text-slate-500">{cls.name}</p>
                              )
                            )}
                          </td>
                          <td className="border border-slate-300 px-3 py-1.5">
                            <p className="font-medium text-slate-800">{txn.invoiceTitle}</p>
                            {isMultiLine ? (
                              <p className="mt-0.5 text-[10px] text-slate-500">
                                {matchedParts
                                  .map(
                                    (p) =>
                                      `${p.category}: ${formatMoney(p.amount, settings.currencySymbol)}`
                                  )
                                  .join(' · ')}
                              </p>
                            ) : (
                              <p className="text-[10px] text-slate-500">
                                {matchedParts[0]?.category ?? 'Other'}
                              </p>
                            )}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-medium text-slate-700">
                            {txn.paymentMethod}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-[11px] text-slate-600">
                            {txn.collectedBy}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono font-bold text-emerald-700 tabular-nums">
                            {formatMoney(effectiveAmount, settings.currencySymbol)}
                          </td>
                          <td className="no-print border border-slate-300 px-2.5 py-1.5 text-right">
                            {isReconciledFromInvoice ? (
                              <span className="text-[10px] font-medium text-amber-700">
                                Invoice Sync
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onViewReceipt(txn)}
                                className="rounded-md bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
                              >
                                View
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filteredEntries.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100 font-bold text-slate-900">
                      <td
                        colSpan={8}
                        className="border border-slate-300 px-3 py-2 text-right uppercase"
                      >
                        Grand Total ({filteredEntries.length} Receipts)
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right font-mono text-sm text-emerald-800 tabular-nums">
                        {formatMoney(stats.totalAmount, settings.currencySymbol)}
                      </td>
                      <td className="no-print border border-slate-300" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* Official Signature Footer */}
        <div className="mt-8 flex flex-wrap items-end justify-between gap-6 border-t border-slate-200 pt-5 text-xs text-slate-600 break-inside-avoid">
          <div>
            <p className="text-[11px] text-slate-500">
              {settings.receiptFooterNote ||
                'Computer-generated official accounting collection statement.'}
            </p>
            <p className="mt-1 text-[10px] text-slate-400">
              Software Developed By <span className="font-semibold text-slate-600">Shoriful Islam</span>
            </p>
          </div>
          <div className="flex items-end gap-10">
            <div className="text-center">
              <div className="mb-1 h-10 w-32 border-b border-slate-500" />
              <p className="font-semibold text-slate-700">Prepared By / Cashier</p>
            </div>
            <div className="text-center">
              <div className="mb-1 h-10 w-32 border-b border-slate-500" />
              {settings.accountsOfficerName && (
                <p className="text-[11px] font-bold text-slate-900">
                  {settings.accountsOfficerName}
                </p>
              )}
              <p className="font-semibold text-slate-700">Accounts Officer</p>
            </div>
            <div className="text-center">
              <div className="mb-1 flex h-10 w-36 items-end justify-center border-b border-slate-500 pb-0.5">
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
              <p className="font-semibold text-slate-700">Principal / Headmaster</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
