import { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Edit3,
  Plus,
  ReceiptText,
  Save,
  SlidersHorizontal,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  CustomFeeHead,
  FeeCategory,
  FeeRule,
  LateFineType,
  Student,
} from '../types/college';
import { CLASS_COLOR_STYLES, formatMoney, generateId } from '../utils/formatters';

interface FeesSetupViewProps {
  classes: CollegeClass[];
  students: Student[];
  feeRules: FeeRule[];
  customFeeHeads: CustomFeeHead[];
  settings: CollegeSettings;
  onSaveFeeRule: (rule: FeeRule) => void;
  onDeleteFeeRule: (ruleId: string) => void;
  onSaveCustomFeeHead: (fee: CustomFeeHead) => void;
  onDeleteCustomFeeHead: (feeId: string) => void;
  onApplyRuleBilling: (params: {
    classId: string;
    section: string;
    academicYear: string;
    category: FeeCategory;
    title: string;
    amount: number;
    billingMonth: string;
    dueDate: string;
  }) => number;
  onUpdateSettings: (patch: Partial<CollegeSettings>) => void;
}

const YEAR_OPTIONS = ['2025-2026', '2026-2027', '2027-2028', 'all'];

export function FeesSetupView({
  classes,
  students,
  feeRules,
  customFeeHeads,
  settings,
  onSaveFeeRule,
  onDeleteFeeRule,
  onSaveCustomFeeHead,
  onDeleteCustomFeeHead,
  onApplyRuleBilling,
  onUpdateSettings,
}: FeesSetupViewProps) {
  // Filters
  const [filterYear, setFilterYear] = useState<string>('all');
  const [filterClass, setFilterClass] = useState<string>('all');

  // Global Default Late Fine Policy
  const [globalFineEnabled, setGlobalFineEnabled] = useState<boolean>(
    settings.lateFineEnabled ?? true
  );
  const [globalFineType, setGlobalFineType] = useState<LateFineType>(
    settings.lateFineType ?? 'fixed'
  );
  const [globalFineAmount, setGlobalFineAmount] = useState<number>(
    settings.lateFineAmount ?? 100
  );
  const [globalFineMaxCap, setGlobalFineMaxCap] = useState<number>(
    settings.lateFineMaxCap ?? 500
  );
  const [globalGraceDays, setGlobalGraceDays] = useState<number>(
    settings.graceDays ?? 3
  );

  const [toastMsg, setToastMsg] = useState('');

  // Rule Editor Modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleClassId, setRuleClassId] = useState<string>(classes[0]?.id ?? 'all');
  const [ruleSection, setRuleSection] = useState<string>('all');
  const [ruleYear, setRuleYear] = useState<string>(settings.academicSession || '2026-2027');
  const [admissionFee, setAdmissionFee] = useState<number>(8500);
  const [monthlyTuition, setMonthlyTuition] = useState<number>(2200);
  const [examFee, setExamFee] = useState<number>(1200);
  const [labFee, setLabFee] = useState<number>(800);
  const [libraryFee, setLibraryFee] = useState<number>(500);
  const [lateFineEnabled, setLateFineEnabled] = useState<boolean>(true);
  const [lateFineType, setLateFineType] = useState<LateFineType>('per_day');
  const [lateFineAmount, setLateFineAmount] = useState<number>(15);
  const [lateFineMaxCap, setLateFineMaxCap] = useState<number>(300);
  const [graceDays, setGraceDays] = useState<number>(5);
  const [ruleNotes, setRuleNotes] = useState<string>('');

  // Quick Billing Modal from a Rule or Custom Fee
  const [billingRule, setBillingRule] = useState<FeeRule | null>(null);
  const [billingScopeOverride, setBillingScopeOverride] = useState<{
    classId: string;
    section: string;
    academicYear: string;
  } | null>(null);
  const [billCategory, setBillCategory] = useState<FeeCategory>('Tuition');
  const [billTitle, setBillTitle] = useState('December Tuition Fee');
  const [billAmount, setBillAmount] = useState<number>(0);
  const [billMonth, setBillMonth] = useState('2026-12');
  const [billDueDate, setBillDueDate] = useState('2026-12-10');

  // Custom Named Fee Modal
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<FeeCategory>('Other');
  const [customAmount, setCustomAmount] = useState<number>(500);
  const [customClassId, setCustomClassId] = useState<string>('all');
  const [customSection, setCustomSection] = useState<string>('all');
  const [customYear, setCustomYear] = useState<string>('all');
  const [customBillingMonth, setCustomBillingMonth] = useState<string>('2026-12');
  const [customDueDate, setCustomDueDate] = useState<string>('2026-12-15');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  const classMap = useMemo(() => {
    const m = new Map<string, CollegeClass>();
    classes.forEach((c) => m.set(c.id, c));
    return m;
  }, [classes]);

  const availableYears = useMemo(() => {
    const set = new Set<string>(YEAR_OPTIONS);
    if (settings.academicSession) set.add(settings.academicSession);
    students.forEach((s) => {
      if (s.session) set.add(s.session);
    });
    feeRules.forEach((r) => {
      if (r.academicYear) set.add(r.academicYear);
    });
    return Array.from(set);
  }, [settings.academicSession, students, feeRules]);

  const availableSectionsForRuleClass = useMemo(() => {
    if (ruleClassId === 'all') {
      const set = new Set<string>();
      classes.forEach((c) => c.sections.forEach((sec) => set.add(sec)));
      return Array.from(set).sort();
    }
    return classMap.get(ruleClassId)?.sections ?? ['A'];
  }, [ruleClassId, classes, classMap]);

  const availableSectionsForCustomClass = useMemo(() => {
    if (customClassId === 'all') {
      const set = new Set<string>();
      classes.forEach((c) => c.sections.forEach((sec) => set.add(sec)));
      return Array.from(set).sort();
    }
    return classMap.get(customClassId)?.sections ?? ['A'];
  }, [customClassId, classes, classMap]);

  const filteredRules = useMemo(() => {
    return feeRules.filter((r) => {
      if (filterYear !== 'all' && r.academicYear !== filterYear && r.academicYear !== 'all') {
        return false;
      }
      if (filterClass !== 'all' && r.classId !== filterClass && r.classId !== 'all') {
        return false;
      }
      return true;
    });
  }, [feeRules, filterYear, filterClass]);

  const openAddRule = () => {
    const firstCls = classes[0];
    setEditingRuleId(null);
    setRuleClassId(firstCls?.id ?? 'all');
    setRuleSection('all');
    setRuleYear(settings.academicSession || '2026-2027');
    setAdmissionFee(firstCls?.admissionFee ?? 8000);
    setMonthlyTuition(firstCls?.monthlyTuition ?? 2200);
    setExamFee(firstCls?.examFee ?? 1200);
    setLabFee(firstCls?.labFee ?? 600);
    setLibraryFee(500);
    setLateFineEnabled(globalFineEnabled);
    setLateFineType(globalFineType);
    setLateFineAmount(globalFineAmount);
    setLateFineMaxCap(globalFineMaxCap);
    setGraceDays(globalGraceDays);
    setRuleNotes('');
    setRuleModalOpen(true);
  };

  const openEditRule = (rule: FeeRule) => {
    setEditingRuleId(rule.id);
    setRuleClassId(rule.classId);
    setRuleSection(rule.section);
    setRuleYear(rule.academicYear);
    setAdmissionFee(rule.admissionFee);
    setMonthlyTuition(rule.monthlyTuition);
    setExamFee(rule.examFee);
    setLabFee(rule.labFee);
    setLibraryFee(rule.libraryFee);
    setLateFineEnabled(rule.lateFineEnabled);
    setLateFineType(rule.lateFineType);
    setLateFineAmount(rule.lateFineAmount);
    setLateFineMaxCap(rule.lateFineMaxCap);
    setGraceDays(rule.graceDays);
    setRuleNotes(rule.notes ?? '');
    setRuleModalOpen(true);
  };

  const handleRuleClassChange = (newClassId: string) => {
    setRuleClassId(newClassId);
    setRuleSection('all');
    if (!editingRuleId && newClassId !== 'all') {
      const cls = classMap.get(newClassId);
      if (cls) {
        setAdmissionFee(cls.admissionFee);
        setMonthlyTuition(cls.monthlyTuition);
        setExamFee(cls.examFee);
        setLabFee(cls.labFee);
      }
    }
  };

  const handleRuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rule: FeeRule = {
      id: editingRuleId ?? generateId('rule'),
      classId: ruleClassId,
      section: ruleSection,
      academicYear: ruleYear.trim() || 'all',
      admissionFee: Math.max(0, Number(admissionFee) || 0),
      monthlyTuition: Math.max(0, Number(monthlyTuition) || 0),
      examFee: Math.max(0, Number(examFee) || 0),
      labFee: Math.max(0, Number(labFee) || 0),
      libraryFee: Math.max(0, Number(libraryFee) || 0),
      lateFineEnabled,
      lateFineType,
      lateFineAmount: Math.max(0, Number(lateFineAmount) || 0),
      lateFineMaxCap: Math.max(0, Number(lateFineMaxCap) || 0),
      graceDays: Math.max(0, Number(graceDays) || 0),
      notes: ruleNotes.trim() || undefined,
      updatedAt: '2026-12-01',
    };
    onSaveFeeRule(rule);
    setRuleModalOpen(false);
    showToast(
      editingRuleId
        ? 'Fee structure & late fine rule updated.'
        : 'New class/section/year fee rule added.'
    );
  };

  const handleSaveGlobalFine = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      lateFineEnabled: globalFineEnabled,
      lateFineType: globalFineType,
      lateFineAmount: Math.max(0, Number(globalFineAmount) || 0),
      lateFineMaxCap: Math.max(0, Number(globalFineMaxCap) || 0),
      graceDays: Math.max(0, Number(globalGraceDays) || 0),
    });
    showToast('Default campus-wide late fine policy saved.');
  };

  const openQuickBillModal = (rule: FeeRule) => {
    setBillingScopeOverride(null);
    setBillingRule(rule);
    setBillCategory('Tuition');
    setBillTitle('December Tuition Fee');
    setBillAmount(rule.monthlyTuition);
    setBillMonth('2026-12');
    setBillDueDate('2026-12-10');
  };

  const openCustomQuickBillModal = (fee: CustomFeeHead) => {
    setBillingRule(null);
    setBillingScopeOverride({
      classId: fee.classId,
      section: fee.section,
      academicYear: fee.academicYear,
    });
    setBillCategory(fee.category);
    setBillTitle(fee.name);
    setBillAmount(fee.amount);
    setBillMonth(fee.billingMonth || '2026-12');
    setBillDueDate(fee.dueDate || '2026-12-15');
  };

  const openAddCustomFee = () => {
    setEditingCustomId(null);
    setCustomName('');
    setCustomCategory('Other');
    setCustomAmount(500);
    setCustomClassId('all');
    setCustomSection('all');
    setCustomYear(settings.academicSession || 'all');
    setCustomBillingMonth('2026-12');
    setCustomDueDate('2026-12-15');
    setCustomModalOpen(true);
  };

  const openEditCustomFee = (fee: CustomFeeHead) => {
    setEditingCustomId(fee.id);
    setCustomName(fee.name);
    setCustomCategory(fee.category);
    setCustomAmount(fee.amount);
    setCustomClassId(fee.classId);
    setCustomSection(fee.section);
    setCustomYear(fee.academicYear);
    setCustomBillingMonth(fee.billingMonth || '2026-12');
    setCustomDueDate(fee.dueDate || '2026-12-15');
    setCustomModalOpen(true);
  };

  const buildCustomFeePayload = (): CustomFeeHead => ({
    id: editingCustomId ?? generateId('cfh'),
    name: customName.trim(),
    category: customCategory,
    amount: Math.max(1, Number(customAmount) || 0),
    classId: customClassId,
    section: customSection,
    academicYear: customYear.trim() || 'all',
    billingMonth: customBillingMonth || '2026-12',
    dueDate: customDueDate || '2026-12-15',
    createdAt: '2026-12-01',
  });

  const handleSaveCustomFee = (e: React.FormEvent, alsoBillNow = false) => {
    e.preventDefault();
    if (!customName.trim() || Number(customAmount) <= 0) return;
    const payload = buildCustomFeePayload();
    onSaveCustomFeeHead(payload);
    setCustomModalOpen(false);
    if (alsoBillNow) {
      const count = onApplyRuleBilling({
        classId: payload.classId,
        section: payload.section,
        academicYear: payload.academicYear,
        category: payload.category,
        title: payload.name,
        amount: payload.amount,
        billingMonth: payload.billingMonth || '2026-12',
        dueDate: payload.dueDate || '2026-12-15',
      });
      showToast(
        count > 0
          ? `Saved "${payload.name}" and billed ${count} matching student(s).`
          : `Saved "${payload.name}". No new invoices generated (already billed or no matching students).`
      );
    } else {
      showToast(
        editingCustomId
          ? `Updated custom fee "${payload.name}".`
          : `Created custom fee "${payload.name}".`
      );
    }
  };

  const handleBillCategoryChange = (cat: FeeCategory) => {
    setBillCategory(cat);
    if (!billingRule) return;
    if (cat === 'Tuition') {
      setBillTitle('December Tuition Fee');
      setBillAmount(billingRule.monthlyTuition);
    } else if (cat === 'Exam') {
      setBillTitle('Term Exam Fee');
      setBillAmount(billingRule.examFee);
    } else if (cat === 'Lab') {
      setBillTitle('Laboratory Fee');
      setBillAmount(billingRule.labFee);
    } else if (cat === 'Library') {
      setBillTitle('Library & ID Fee');
      setBillAmount(billingRule.libraryFee);
    } else if (cat === 'Admission') {
      setBillTitle('Admission / Re-Admission Fee');
      setBillAmount(billingRule.admissionFee);
    }
  };

  const activeBillingScope = billingRule
    ? {
        classId: billingRule.classId,
        section: billingRule.section,
        academicYear: billingRule.academicYear,
      }
    : billingScopeOverride;

  const handleConfirmRuleBilling = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBillingScope || billAmount <= 0 || !billTitle.trim()) return;
    const count = onApplyRuleBilling({
      classId: activeBillingScope.classId,
      section: activeBillingScope.section,
      academicYear: activeBillingScope.academicYear,
      category: billCategory,
      title: billTitle,
      amount: Number(billAmount),
      billingMonth: billMonth,
      dueDate: billDueDate,
    });
    setBillingRule(null);
    setBillingScopeOverride(null);
    showToast(
      count > 0
        ? `Generated ${count} fee invoice(s) for matching students.`
        : 'No new invoices generated (either no matching students or already billed).'
    );
  };

  const countMatchingStudentsByScope = (scope: {
    classId: string;
    section: string;
    academicYear: string;
  }) =>
    students.filter((stu) => {
      if (stu.status !== 'active') return false;
      if (scope.classId !== 'all' && stu.classId !== scope.classId) return false;
      if (scope.section !== 'all' && stu.section !== scope.section) return false;
      if (scope.academicYear !== 'all' && stu.session !== scope.academicYear) return false;
      return true;
    }).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Fees Setup &amp; Late Fine Rules
          </h1>
          <p className="text-sm text-slate-500">
            Configure class/section/year schedules, create custom fees by name, and set late fine policies
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openAddCustomFee}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
          >
            <Tag className="h-4 w-4" />
            Create Custom Fee
          </button>
          <button
            type="button"
            onClick={openAddRule}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Fee Setup Rule
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toastMsg}
        </div>
      )}

      {/* Global Default Late Fine Policy Card */}
      <form
        onSubmit={handleSaveGlobalFine}
        className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/80 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <CalendarClock className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Default Late Fine Policy (Fallback)
              </h2>
              <p className="text-xs text-slate-600">
                Applied automatically to overdue dues when no class/section/year override rule exists
              </p>
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={globalFineEnabled}
              onChange={(e) => setGlobalFineEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
            />
            <span>Enable Late Fine</span>
          </label>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Fine Mode
            </label>
            <select
              value={globalFineType}
              onChange={(e) => setGlobalFineType(e.target.value as LateFineType)}
              disabled={!globalFineEnabled}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
            >
              <option value="fixed">Fixed Fine ({settings.currencySymbol})</option>
              <option value="per_day">Per-Day Fine ({settings.currencySymbol}/day)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {globalFineType === 'fixed'
                ? `Fine Amount (${settings.currencySymbol})`
                : `Fine Per Day (${settings.currencySymbol})`}
            </label>
            <input
              type="number"
              min={0}
              disabled={!globalFineEnabled}
              value={globalFineAmount}
              onChange={(e) => setGlobalFineAmount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Grace Period (Days)
            </label>
            <input
              type="number"
              min={0}
              disabled={!globalFineEnabled}
              value={globalGraceDays}
              onChange={(e) => setGlobalGraceDays(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Max Fine Cap ({settings.currencySymbol})
            </label>
            <input
              type="number"
              min={0}
              disabled={!globalFineEnabled || globalFineType === 'fixed'}
              value={globalFineType === 'fixed' ? globalFineAmount : globalFineMaxCap}
              onChange={(e) => setGlobalFineMaxCap(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums disabled:bg-slate-100"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              <Save className="h-4 w-4" />
              Save Policy
            </button>
          </div>
        </div>
      </form>

      {/* Class / Section / Year Fee Rules Section */}
      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Class, Section &amp; Year-Wise Fee Schedules ({filteredRules.length})
              </h2>
              <p className="text-xs text-slate-500">
                Specific rules override the default class &amp; late fine settings during admission, billing, and collection
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              aria-label="Filter by academic year"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Academic Years</option>
              {availableYears
                .filter((y) => y !== 'all')
                .map((yr) => (
                  <option key={yr} value={yr}>
                    Session {yr}
                  </option>
                ))}
            </select>

            <select
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
              aria-label="Filter by class"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Classes</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3">Class &amp; Section</th>
                <th className="px-4 py-3">Academic Year</th>
                <th className="px-3 py-3 text-right">Admission</th>
                <th className="px-3 py-3 text-right">Tuition/Mo</th>
                <th className="px-3 py-3 text-right">Exam</th>
                <th className="px-3 py-3 text-right">Lab</th>
                <th className="px-3 py-3 text-right">Library</th>
                <th className="px-4 py-3">Late Fine Rule</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRules.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      No fee rules match this filter.
                    </p>
                    <button
                      type="button"
                      onClick={openAddRule}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Create Fee Rule
                    </button>
                  </td>
                </tr>
              ) : (
                filteredRules.map((rule) => {
                  const cls = rule.classId === 'all' ? undefined : classMap.get(rule.classId);
                  const style = cls ? CLASS_COLOR_STYLES[cls.color] : CLASS_COLOR_STYLES.blue;
                  const matchCount = countMatchingStudentsByScope(rule);

                  return (
                    <tr key={rule.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-xs shrink-0 ${style.bar}`} />
                          <div>
                            <p className="font-semibold text-slate-900">
                              {rule.classId === 'all' ? 'All Classes' : cls?.name ?? 'Unknown Class'}
                            </p>
                            <p className="text-xs text-slate-500">
                              {rule.section === 'all' ? 'All Sections' : `Section ${rule.section}`} ·{' '}
                              <span className="font-mono">{matchCount} students</span>
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-800">
                        {rule.academicYear === 'all' ? 'All Years' : rule.academicYear}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs font-medium text-slate-800 tabular-nums">
                        {formatMoney(rule.admissionFee, settings.currencySymbol)}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs font-bold text-indigo-700 tabular-nums">
                        {formatMoney(rule.monthlyTuition, settings.currencySymbol)}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {formatMoney(rule.examFee, settings.currencySymbol)}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {formatMoney(rule.labFee, settings.currencySymbol)}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {formatMoney(rule.libraryFee, settings.currencySymbol)}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {rule.lateFineEnabled ? (
                          <div>
                            <p className="font-mono font-semibold text-amber-700 tabular-nums">
                              {rule.lateFineType === 'fixed'
                                ? `${formatMoney(rule.lateFineAmount, settings.currencySymbol)} Fixed`
                                : `${formatMoney(rule.lateFineAmount, settings.currencySymbol)}/day`}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {rule.graceDays}d grace
                              {rule.lateFineType === 'per_day' && rule.lateFineMaxCap > 0
                                ? ` · cap ${formatMoney(rule.lateFineMaxCap, settings.currencySymbol)}`
                                : ''}
                            </p>
                          </div>
                        ) : (
                          <span className="text-slate-400">Disabled</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openQuickBillModal(rule)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
                            title="Generate invoices for students matching this rule"
                          >
                            <ReceiptText className="h-3.5 w-3.5" />
                            Bill Now
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditRule(rule)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            aria-label="Edit fee rule"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteFeeRule(rule.id);
                              showToast('Fee setup rule deleted.');
                            }}
                            className="rounded-lg border border-slate-200 p-1.5 text-rose-500 transition-colors hover:bg-rose-50 hover:text-rose-700"
                            aria-label="Delete fee rule"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Custom Named Fees Section (Create Your Own Fee by Name) */}
      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Tag className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Custom Named Fees ({customFeeHeads.length})
              </h2>
              <p className="text-xs text-slate-500">
                Create fees with your own custom title (e.g. Picnic Fee, ID Card, Model Test, Certificate) and bill matching students or select them in Fee Collection
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAddCustomFee}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Custom Fee
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3">Custom Fee Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Target Class &amp; Section</th>
                <th className="px-4 py-3">Session / Year</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {customFeeHeads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      No custom fees created yet.
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Click &ldquo;Create Custom Fee&rdquo; to define any fee by typing your own name and amount.
                    </p>
                    <button
                      type="button"
                      onClick={openAddCustomFee}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Tag className="h-3.5 w-3.5" />
                      Create First Custom Fee
                    </button>
                  </td>
                </tr>
              ) : (
                customFeeHeads.map((fee) => {
                  const cls = fee.classId === 'all' ? undefined : classMap.get(fee.classId);
                  const style = cls ? CLASS_COLOR_STYLES[cls.color] : CLASS_COLOR_STYLES.teal;
                  const matchCount = countMatchingStudentsByScope(fee);

                  return (
                    <tr key={fee.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{fee.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {fee.billingMonth ? `Month ${fee.billingMonth}` : 'Custom Schedule'}
                          {fee.dueDate ? ` · Due ${fee.dueDate}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {fee.category}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-xs shrink-0 ${style.bar}`} />
                          <div>
                            <p className="text-xs font-semibold text-slate-900">
                              {fee.classId === 'all' ? 'All Classes' : cls?.name ?? 'Unknown Class'}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {fee.section === 'all' ? 'All Sections' : `Section ${fee.section}`} ·{' '}
                              <span className="font-mono">{matchCount} students</span>
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-800">
                        {fee.academicYear === 'all' ? 'All Years' : fee.academicYear}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-sm font-bold text-emerald-700 tabular-nums">
                        {formatMoney(fee.amount, settings.currencySymbol)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCustomQuickBillModal(fee)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
                            title="Generate invoices for students matching this custom fee"
                          >
                            <ReceiptText className="h-3.5 w-3.5" />
                            Bill Now
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditCustomFee(fee)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            aria-label={`Edit ${fee.name}`}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteCustomFeeHead(fee.id);
                              showToast(`Deleted custom fee "${fee.name}".`);
                            }}
                            className="rounded-lg border border-slate-200 p-1.5 text-rose-500 transition-colors hover:bg-rose-50 hover:text-rose-700"
                            aria-label={`Delete ${fee.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Fee Rule Modal */}
      {ruleModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Configure Fee Rule"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingRuleId ? 'Edit Fee Setup Rule' : 'New Class / Section / Year Fee Rule'}
                </h3>
                <p className="text-xs text-slate-500">
                  Set fee structure and late fine policy for a specific scope
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRuleSubmit} className="overflow-y-auto p-6 space-y-5">
              {/* Scope Selection: Class, Section, Academic Year */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Class *</label>
                  <select
                    value={ruleClassId}
                    onChange={(e) => handleRuleClassChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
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
                  <label className="mb-1 block text-xs font-medium text-slate-700">Section *</label>
                  <select
                    value={ruleSection}
                    onChange={(e) => setRuleSection(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="all">All Sections</option>
                    {availableSectionsForRuleClass.map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Academic Year / Session *
                  </label>
                  <input
                    type="text"
                    list="academic-year-suggestions"
                    required
                    value={ruleYear}
                    onChange={(e) => setRuleYear(e.target.value)}
                    placeholder="e.g. 2026-2027 or all"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                  <datalist id="academic-year-suggestions">
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Fee Amounts */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <p className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                  Fee Schedule ({settings.currencySymbol})
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Admission</label>
                    <input
                      type="number"
                      min={0}
                      value={admissionFee}
                      onChange={(e) => setAdmissionFee(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Tuition/Mo</label>
                    <input
                      type="number"
                      min={0}
                      value={monthlyTuition}
                      onChange={(e) => setMonthlyTuition(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm font-bold text-indigo-700 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Exam Fee</label>
                    <input
                      type="number"
                      min={0}
                      value={examFee}
                      onChange={(e) => setExamFee(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Lab Fee</label>
                    <input
                      type="number"
                      min={0}
                      value={labFee}
                      onChange={(e) => setLabFee(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Library/ID</label>
                    <input
                      type="number"
                      min={0}
                      value={libraryFee}
                      onChange={(e) => setLibraryFee(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Late Fine Configuration */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wider text-amber-900 uppercase">
                    Late Fine Setup (For Overdue Payments)
                  </p>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={lateFineEnabled}
                      onChange={(e) => setLateFineEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    <span>Enable Late Fine</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Fine Type</label>
                    <select
                      value={lateFineType}
                      disabled={!lateFineEnabled}
                      onChange={(e) => setLateFineType(e.target.value as LateFineType)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 disabled:bg-slate-100"
                    >
                      <option value="fixed">Fixed Flat</option>
                      <option value="per_day">Per Day</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      {lateFineType === 'fixed'
                        ? `Amount (${settings.currencySymbol})`
                        : `Per Day (${settings.currencySymbol})`}
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!lateFineEnabled}
                      value={lateFineAmount}
                      onChange={(e) => setLateFineAmount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Grace Days
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!lateFineEnabled}
                      value={graceDays}
                      onChange={(e) => setGraceDays(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Max Cap ({settings.currencySymbol})
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!lateFineEnabled || lateFineType === 'fixed'}
                      value={lateFineType === 'fixed' ? lateFineAmount : lateFineMaxCap}
                      onChange={(e) => setLateFineMaxCap(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={ruleNotes}
                  onChange={(e) => setRuleNotes(e.target.value)}
                  placeholder="e.g. Science wing 2026-27 tuition & lab schedule"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setRuleModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  {editingRuleId ? 'Update Rule' : 'Save Fee Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Custom Fee Modal */}
      {customModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Create Custom Fee"
        >
          <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingCustomId ? 'Edit Custom Fee' : 'Create Custom Fee by Name'}
                </h3>
                <p className="text-xs text-slate-500">
                  Write your own fee name, set amount &amp; scope, and optionally bill students immediately
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => handleSaveCustomFee(e, false)}
              className="overflow-y-auto p-6 space-y-4"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Custom Fee Name *
                </label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. Picnic & Study Tour Fee, ID Card Fee, Model Test Fee"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Category *
                  </label>
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as FeeCategory)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="Other">Other / Custom</option>
                    <option value="Tuition">Tuition</option>
                    <option value="Exam">Exam</option>
                    <option value="Lab">Lab</option>
                    <option value="Library">Library</option>
                    <option value="Admission">Admission</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Fee Amount ({settings.currencySymbol}) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={customAmount}
                    onChange={(e) => setCustomAmount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-bold text-emerald-700 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Target Class</label>
                  <select
                    value={customClassId}
                    onChange={(e) => {
                      setCustomClassId(e.target.value);
                      setCustomSection('all');
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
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
                    value={customSection}
                    onChange={(e) => setCustomSection(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="all">All Sections</option>
                    {availableSectionsForCustomClass.map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Academic Year
                  </label>
                  <input
                    type="text"
                    list="academic-year-suggestions"
                    value={customYear}
                    onChange={(e) => setCustomYear(e.target.value)}
                    placeholder="all or 2026-2027"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Billing Month
                  </label>
                  <input
                    type="month"
                    value={customBillingMonth}
                    onChange={(e) => setCustomBillingMonth(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Default Due Date
                  </label>
                  <input
                    type="date"
                    value={customDueDate}
                    onChange={(e) => setCustomDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                Matching active students in selected scope:{' '}
                <strong className="font-mono text-slate-900">
                  {countMatchingStudentsByScope({
                    classId: customClassId,
                    section: customSection,
                    academicYear: customYear.trim() || 'all',
                  })}
                </strong>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg border border-indigo-600 bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                >
                  {editingCustomId ? 'Update Custom Fee' : 'Save Custom Fee'}
                </button>
                <button
                  type="button"
                  onClick={(e) => handleSaveCustomFee(e, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                >
                  <ReceiptText className="h-4 w-4" />
                  Save &amp; Bill Students Now
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Bill Matching Students Modal */}
      {activeBillingScope && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Generate Invoices from Fee Setup"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Apply Fee Setup &amp; Bill Students
                </h3>
                <p className="text-xs text-slate-500">
                  {activeBillingScope.classId === 'all'
                    ? 'All Classes'
                    : classMap.get(activeBillingScope.classId)?.name}{' '}
                  ·{' '}
                  {activeBillingScope.section === 'all'
                    ? 'All Sections'
                    : `Sec ${activeBillingScope.section}`}{' '}
                  ·{' '}
                  {activeBillingScope.academicYear === 'all'
                    ? 'All Years'
                    : activeBillingScope.academicYear}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBillingRule(null);
                  setBillingScopeOverride(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmRuleBilling} className="p-6 space-y-4">
              {billingRule ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Fee Head</label>
                  <select
                    value={billCategory}
                    onChange={(e) => handleBillCategoryChange(e.target.value as FeeCategory)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="Tuition">
                      Monthly Tuition ({formatMoney(billingRule.monthlyTuition, settings.currencySymbol)})
                    </option>
                    <option value="Exam">
                      Exam Fee ({formatMoney(billingRule.examFee, settings.currencySymbol)})
                    </option>
                    <option value="Lab">
                      Lab Fee ({formatMoney(billingRule.labFee, settings.currencySymbol)})
                    </option>
                    <option value="Library">
                      Library / ID ({formatMoney(billingRule.libraryFee, settings.currencySymbol)})
                    </option>
                    <option value="Admission">
                      Admission Fee ({formatMoney(billingRule.admissionFee, settings.currencySymbol)})
                    </option>
                    <option value="Other">Custom / Other</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
                  <select
                    value={billCategory}
                    onChange={(e) => setBillCategory(e.target.value as FeeCategory)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="Other">Other / Custom</option>
                    <option value="Tuition">Tuition</option>
                    <option value="Exam">Exam</option>
                    <option value="Lab">Lab</option>
                    <option value="Library">Library</option>
                    <option value="Admission">Admission</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Invoice Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={billTitle}
                    onChange={(e) => setBillTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Amount ({settings.currencySymbol}) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={billAmount}
                    onChange={(e) => setBillAmount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Billing Month
                  </label>
                  <input
                    type="month"
                    value={billMonth}
                    onChange={(e) => setBillMonth(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Due Date</label>
                  <input
                    type="date"
                    value={billDueDate}
                    onChange={(e) => setBillDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                Matching active students in this scope:{' '}
                <strong className="font-mono text-slate-900">
                  {countMatchingStudentsByScope(activeBillingScope)}
                </strong>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setBillingRule(null);
                    setBillingScopeOverride(null);
                  }}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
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
