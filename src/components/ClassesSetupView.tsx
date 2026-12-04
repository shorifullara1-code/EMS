import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Copy,
  Edit3,
  GraduationCap,
  History,
  KeyRound,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  AcademicYearConfig,
  AcademicYearStatus,
  CollegeClass,
  CollegeSettings,
  DepartmentColor,
  Student,
  Teacher,
} from '../types/college';
import { CLASS_COLOR_STYLES, formatMoney, generateId, resizeImageFile } from '../utils/formatters';
import { TeacherFormModal } from './TeacherFormModal';

interface ClassesSetupViewProps {
  classes: CollegeClass[];
  students: Student[];
  teachers: Teacher[];
  settings: CollegeSettings;
  onSaveClass: (cls: CollegeClass) => void;
  onDeleteClass: (classId: string, reassignToClassId?: string) => void;
  onOpenPromote: (fromClassId?: string) => void;
  onSaveTeacher: (teacher: Teacher) => void;
  onDeleteTeacher: (teacherId: string) => void;
  onSetTeacherPassword: (teacher: Teacher, password: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<CollegeSettings>) => void;
  onResetDemoData: () => void;
}

const COLOR_OPTIONS: { id: DepartmentColor; label: string }[] = [
  { id: 'blue', label: 'Royal Blue' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'violet', label: 'Violet' },
  { id: 'teal', label: 'Teal' },
  { id: 'amber', label: 'Amber' },
  { id: 'rose', label: 'Rose' },
];

function suggestNextYearName(baseYear: string): string {
  const trimmed = baseYear.trim();
  const rangeMatch = trimmed.match(/^(\d{4})\s*-\s*(\d{4})$/);
  if (rangeMatch) {
    return `${Number(rangeMatch[1]) + 1}-${Number(rangeMatch[2]) + 1}`;
  }
  const singleMatch = trimmed.match(/^(\d{4})$/);
  if (singleMatch) {
    return String(Number(singleMatch[1]) + 1);
  }
  return '2027-2028';
}

export function ClassesSetupView({
  classes,
  students,
  teachers,
  settings,
  onSaveClass,
  onDeleteClass,
  onOpenPromote,
  onSaveTeacher,
  onDeleteTeacher,
  onSetTeacherPassword,
  onUpdateSettings,
  onResetDemoData,
}: ClassesSetupViewProps) {
  // Academic Year state
  const [selectedYearFilter, setSelectedYearFilter] = useState<'all' | string>('all');
  const [showNewYearForm, setShowNewYearForm] = useState(false);
  const [newYearName, setNewYearName] = useState(() =>
    suggestNextYearName(settings.academicSession || '2026-2027')
  );
  const [newYearStart, setNewYearStart] = useState('');
  const [newYearEnd, setNewYearEnd] = useState('');
  const [newYearStatus, setNewYearStatus] = useState<AcademicYearStatus>('upcoming');
  const [newYearSetCurrent, setNewYearSetCurrent] = useState(false);
  const [cloneSourceYear, setCloneSourceYear] = useState<string>('');

  // Class modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [department, setDepartment] = useState('');
  const [classAcademicYear, setClassAcademicYear] = useState(
    settings.academicSession || '2026-2027'
  );
  const [sectionsText, setSectionsText] = useState('A, B');
  const [seatCapacity, setSeatCapacity] = useState(60);
  const [color, setColor] = useState<DepartmentColor>('blue');
  const [admissionFee, setAdmissionFee] = useState(8000);
  const [monthlyTuition, setMonthlyTuition] = useState(2000);
  const [examFee, setExamFee] = useState(1200);
  const [labFee, setLabFee] = useState(500);

  // Delete class confirmation modal state
  const [deletingClass, setDeletingClass] = useState<CollegeClass | null>(null);
  const [reassignClassId, setReassignClassId] = useState<string>('none');

  // Institution settings state
  const [collegeName, setCollegeName] = useState(settings.collegeName);
  const [collegeSubtitle, setCollegeSubtitle] = useState(settings.collegeSubtitle);
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol);
  const [academicSession, setAcademicSession] = useState(settings.academicSession);
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [email, setEmail] = useState(settings.email ?? '');
  const [website, setWebsite] = useState(settings.website ?? '');
  const [eiinCode, setEiinCode] = useState(settings.eiinCode ?? '');
  const [logoUrl, setLogoUrl] = useState<string | undefined>(settings.logoUrl);
  const [principalName, setPrincipalName] = useState(settings.principalName ?? '');
  const [principalSignatureUrl, setPrincipalSignatureUrl] = useState<string | undefined>(
    settings.principalSignatureUrl
  );
  const [accountsOfficerName, setAccountsOfficerName] = useState(
    settings.accountsOfficerName ?? ''
  );
  const [receiptFooterNote, setReceiptFooterNote] = useState(
    settings.receiptFooterNote ?? ''
  );
  const [savedToast, setSavedToast] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  // Teacher password & profile modal state
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);

  useEffect(() => {
    setCollegeName(settings.collegeName);
    setCollegeSubtitle(settings.collegeSubtitle);
    setCurrencySymbol(settings.currencySymbol);
    setAcademicSession(settings.academicSession);
    setAddress(settings.address);
    setPhone(settings.phone);
    setEmail(settings.email ?? '');
    setWebsite(settings.website ?? '');
    setEiinCode(settings.eiinCode ?? '');
    setLogoUrl(settings.logoUrl);
    setPrincipalName(settings.principalName ?? '');
    setPrincipalSignatureUrl(settings.principalSignatureUrl);
    setAccountsOfficerName(settings.accountsOfficerName ?? '');
    setReceiptFooterNote(settings.receiptFooterNote ?? '');
  }, [settings]);

  const mergedAcademicYears = useMemo<AcademicYearConfig[]>(() => {
    const map = new Map<string, AcademicYearConfig>();
    const activeSession = settings.academicSession?.trim() || '2026-2027';

    (settings.academicYears ?? []).forEach((y) => {
      if (!y.name?.trim()) return;
      map.set(y.name.trim(), {
        ...y,
        name: y.name.trim(),
        isCurrent: y.isCurrent || y.name.trim() === activeSession,
      });
    });

    if (!map.has(activeSession)) {
      map.set(activeSession, {
        id: `ay-${activeSession}`,
        name: activeSession,
        isCurrent: true,
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
      });
    }

    classes.forEach((cls) => {
      const yr = cls.academicYear?.trim();
      if (yr && !map.has(yr)) {
        map.set(yr, {
          id: `ay-${yr}`,
          name: yr,
          isCurrent: yr === activeSession,
          status: yr === activeSession ? 'active' : 'upcoming',
          createdAt: '2026-01-01T00:00:00.000Z',
        });
      }
    });

    students.forEach((stu) => {
      const yr = stu.session?.trim();
      if (yr && !map.has(yr)) {
        map.set(yr, {
          id: `ay-${yr}`,
          name: yr,
          isCurrent: yr === activeSession,
          status: yr === activeSession ? 'active' : 'closed',
          createdAt: '2026-01-01T00:00:00.000Z',
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [settings.academicYears, settings.academicSession, classes, students]);

  const filteredClasses = useMemo(() => {
    if (selectedYearFilter === 'all') return classes;
    return classes.filter(
      (cls) => (cls.academicYear || settings.academicSession) === selectedYearFilter
    );
  }, [classes, selectedYearFilter, settings.academicSession]);

  const cloneableSourceYears = useMemo(() => {
    if (selectedYearFilter === 'all') return [];
    const yearsWithClasses = new Set<string>();
    classes.forEach((c) => {
      const yr = (c.academicYear || settings.academicSession).trim();
      if (yr && yr !== selectedYearFilter) {
        yearsWithClasses.add(yr);
      }
    });
    return Array.from(yearsWithClasses).sort((a, b) => a.localeCompare(b));
  }, [classes, selectedYearFilter, settings.academicSession]);

  useEffect(() => {
    if (cloneableSourceYears.length > 0) {
      if (!cloneSourceYear || !cloneableSourceYears.includes(cloneSourceYear)) {
        setCloneSourceYear(cloneableSourceYears[0]);
      }
    } else {
      setCloneSourceYear('');
    }
  }, [cloneableSourceYears, cloneSourceYear]);

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(''), 3500);
  };

  const handleCreateAcademicYear = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newYearName.trim();
    if (!cleanedName) return;

    const existing = mergedAcademicYears;
    if (existing.some((y) => y.name.toLowerCase() === cleanedName.toLowerCase())) {
      showToast(`Academic year "${cleanedName}" already exists.`);
      return;
    }

    const entry: AcademicYearConfig = {
      id: generateId('ay'),
      name: cleanedName,
      startDate: newYearStart || undefined,
      endDate: newYearEnd || undefined,
      isCurrent: newYearSetCurrent,
      status: newYearSetCurrent ? 'active' : newYearStatus,
      createdAt: new Date().toISOString(),
    };

    const nextYears = existing.map((y) =>
      newYearSetCurrent
        ? {
            ...y,
            isCurrent: false,
            status: y.status === 'active' ? ('closed' as const) : y.status,
          }
        : y
    );
    nextYears.push(entry);

    onUpdateSettings({
      academicYears: nextYears,
      academicSession: newYearSetCurrent ? cleanedName : settings.academicSession,
    });

    setShowNewYearForm(false);
    setSelectedYearFilter(cleanedName);
    setNewYearName(suggestNextYearName(cleanedName));
    setNewYearStart('');
    setNewYearEnd('');
    setNewYearStatus('upcoming');
    setNewYearSetCurrent(false);
    showToast(
      `Created academic year "${cleanedName}". Now you can assign or copy classes under it.`
    );
  };

  const handleSetActiveYear = (yearName: string) => {
    const nextYears = mergedAcademicYears.map((y) => ({
      ...y,
      isCurrent: y.name === yearName,
      status:
        y.name === yearName
          ? ('active' as const)
          : y.isCurrent
            ? ('closed' as const)
            : y.status,
    }));
    onUpdateSettings({
      academicYears: nextYears,
      academicSession: yearName,
    });
    showToast(`Active academic year switched to "${yearName}".`);
  };

  const handleToggleYearStatus = (yearName: string) => {
    const nextYears = mergedAcademicYears.map((y) => {
      if (y.name !== yearName) return y;
      const nextStatus: AcademicYearStatus =
        y.status === 'closed' ? (y.isCurrent ? 'active' : 'upcoming') : 'closed';
      return { ...y, status: nextStatus };
    });
    onUpdateSettings({ academicYears: nextYears });
    showToast(`Updated status for academic year "${yearName}".`);
  };

  const handleDeleteAcademicYear = (yearName: string) => {
    const nextYears = mergedAcademicYears.filter((y) => y.name !== yearName);
    onUpdateSettings({ academicYears: nextYears });
    if (selectedYearFilter === yearName) {
      setSelectedYearFilter('all');
    }
    showToast(`Removed academic year "${yearName}".`);
  };

  const handleCloneClassesToYear = () => {
    if (selectedYearFilter === 'all' || !cloneSourceYear) return;
    const sourceList = classes.filter(
      (c) => (c.academicYear || settings.academicSession) === cloneSourceYear
    );
    const existingTargetCodes = new Set(
      classes
        .filter(
          (c) => (c.academicYear || settings.academicSession) === selectedYearFilter
        )
        .map((c) => c.code.trim().toUpperCase())
    );

    let copiedCount = 0;
    sourceList.forEach((src) => {
      const codeKey = src.code.trim().toUpperCase();
      if (existingTargetCodes.has(codeKey)) return;
      copiedCount += 1;
      onSaveClass({
        ...src,
        id: generateId('cls'),
        academicYear: selectedYearFilter,
      });
    });

    if (copiedCount === 0) {
      showToast(
        `All classes from ${cloneSourceYear} already exist in ${selectedYearFilter}.`
      );
    } else {
      showToast(
        `Copied ${copiedCount} class(es) from ${cloneSourceYear} into ${selectedYearFilter}.`
      );
    }
  };

  const openAddClass = () => {
    setEditingId(null);
    setName('');
    setCode('');
    setDepartment('');
    setClassAcademicYear(
      selectedYearFilter !== 'all'
        ? selectedYearFilter
        : settings.academicSession || '2026-2027'
    );
    setSectionsText('A');
    setSeatCapacity(50);
    setColor('blue');
    setAdmissionFee(8000);
    setMonthlyTuition(2200);
    setExamFee(1200);
    setLabFee(500);
    setModalOpen(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const openEditClass = (cls: CollegeClass) => {
    setEditingId(cls.id);
    setName(cls.name);
    setCode(cls.code);
    setDepartment(cls.department);
    setClassAcademicYear(cls.academicYear || settings.academicSession || '2026-2027');
    setSectionsText(cls.sections.join(', '));
    setSeatCapacity(cls.seatCapacity);
    setColor(cls.color);
    setAdmissionFee(cls.admissionFee);
    setMonthlyTuition(cls.monthlyTuition);
    setExamFee(cls.examFee);
    setLabFee(cls.labFee);
    setModalOpen(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    const sections = sectionsText
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const resolvedYear =
      classAcademicYear.trim() || settings.academicSession || '2026-2027';

    onSaveClass({
      id: editingId ?? generateId('cls'),
      name: name.trim(),
      code: code.trim().toUpperCase(),
      department: department.trim() || 'General',
      academicYear: resolvedYear,
      sections: sections.length > 0 ? sections : ['A'],
      seatCapacity: Math.max(1, Number(seatCapacity) || 50),
      color,
      admissionFee: Math.max(0, Number(admissionFee) || 0),
      monthlyTuition: Math.max(0, Number(monthlyTuition) || 0),
      examFee: Math.max(0, Number(examFee) || 0),
      labFee: Math.max(0, Number(labFee) || 0),
    });
    setModalOpen(false);
    showToast(
      editingId
        ? `Updated class "${name.trim()}" (${resolvedYear}).`
        : `Created new class "${name.trim()}" under ${resolvedYear}.`
    );
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSession = academicSession.trim() || settings.academicSession;
    const hasEntry = mergedAcademicYears.some((y) => y.name === cleanedSession);
    const nextYears: AcademicYearConfig[] = hasEntry
      ? mergedAcademicYears.map((y) => ({
          ...y,
          isCurrent: y.name === cleanedSession,
          status:
            y.name === cleanedSession
              ? ('active' as const)
              : y.isCurrent
                ? ('closed' as const)
                : y.status,
        }))
      : [
          ...mergedAcademicYears.map((y) => ({
            ...y,
            isCurrent: false,
            status: y.isCurrent ? ('closed' as const) : y.status,
          })),
          {
            id: generateId('ay'),
            name: cleanedSession,
            isCurrent: true,
            status: 'active',
            createdAt: new Date().toISOString(),
          },
        ];

    onUpdateSettings({
      collegeName: collegeName.trim() || settings.collegeName,
      collegeSubtitle: collegeSubtitle.trim(),
      currencySymbol,
      academicSession: cleanedSession,
      academicYears: nextYears,
      address: address.trim(),
      phone: phone.trim(),
      email: email.trim(),
      website: website.trim(),
      eiinCode: eiinCode.trim(),
      logoUrl,
      principalName: principalName.trim(),
      principalSignatureUrl: principalSignatureUrl || '',
      accountsOfficerName: accountsOfficerName.trim(),
      receiptFooterNote: receiptFooterNote.trim(),
    });
    showToast('Institution profile, logo, principal signature, and accounts details updated.');
  };

  if (modalOpen) {
    const previewStyle = CLASS_COLOR_STYLES[color];
    const parsedSections = sectionsText
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const totalInitialFees =
      (Number(admissionFee) || 0) + (Number(monthlyTuition) || 0) + (Number(labFee) || 0);

    return (
      <div className="space-y-6">
        {/* Full-Screen New / Edit Class Page Header */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Classes &amp; Setup
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold text-slate-900">
                {editingId ? 'Edit Class & Fee Structure' : 'Add New Class / Program'}
              </h1>
              <p className="text-xs text-slate-500">
                Configure class identity, sections, seat capacity, and default admission/tuition fees
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 sm:self-auto">
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl font-mono text-xs font-bold text-white ${previewStyle.bgSolid}`}
            >
              {(code.trim().toUpperCase() || 'CLS').slice(0, 3)}
            </span>
            <div>
              <p className="text-xs font-bold text-slate-900">
                {name.trim() || 'New Class Preview'}
              </p>
              <p className="text-[11px] text-slate-500">
                {classAcademicYear || settings.academicSession} ·{' '}
                {department.trim() || 'General'} ·{' '}
                {parsedSections.length > 0 ? `Sec ${parsedSections.join(', ')}` : 'Sec A'}
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleClassSubmit} className="space-y-6">
          {/* Card 1: Class Identity & Sections */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                01. Class Identity &amp; Academic Year Assignment
              </h2>
              <p className="text-xs text-slate-500">
                Assign the academic year, class name, short code, department stream, available sections, and theme accent
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Academic Year *
                </label>
                <div className="flex gap-2">
                  <select
                    value={
                      mergedAcademicYears.some((y) => y.name === classAcademicYear)
                        ? classAcademicYear
                        : '__custom__'
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') {
                        setClassAcademicYear(e.target.value);
                      }
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {mergedAcademicYears.map((yr) => (
                      <option key={yr.id} value={yr.name}>
                        {yr.name}
                        {yr.isCurrent ? ' (Active)' : yr.status === 'closed' ? ' (Closed)' : ''}
                      </option>
                    ))}
                    <option value="__custom__">New Year...</option>
                  </select>
                  {!mergedAcademicYears.some((y) => y.name === classAcademicYear) && (
                    <input
                      type="text"
                      required
                      value={classAcademicYear}
                      onChange={(e) => setClassAcademicYear(e.target.value)}
                      placeholder="2027-2028"
                      className="w-32 shrink-0 rounded-lg border border-indigo-200 px-2.5 py-2 font-mono text-sm text-slate-900"
                    />
                  )}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Class Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Class XII - Humanities"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Short Code *
                </label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g. XII-HUM"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Department / Stream
                </label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g. Science / Humanities / Commerce"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Sections (Comma-separated)
                </label>
                <input
                  type="text"
                  value={sectionsText}
                  onChange={(e) => setSectionsText(e.target.value)}
                  placeholder="A, B, C"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Seat Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  value={seatCapacity}
                  onChange={(e) => setSeatCapacity(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Color Accent
                </label>
                <select
                  value={color}
                  onChange={(e) => setColor(e.target.value as DepartmentColor)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {COLOR_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Card 2: Default Fee Matrix */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  02. Default Fee Structure Matrix
                </h2>
                <p className="text-xs text-slate-500">
                  Pre-fills billing automatically during new student admission and monthly tuition runs
                </p>
              </div>
              <span className="rounded-lg bg-indigo-50 px-3 py-1 font-mono text-xs font-semibold text-indigo-700">
                Admission Package: {formatMoney(totalInitialFees, settings.currencySymbol)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Admission Fee ({settings.currencySymbol})
                </label>
                <input
                  type="number"
                  min={0}
                  value={admissionFee}
                  onChange={(e) => setAdmissionFee(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Monthly Tuition ({settings.currencySymbol})
                </label>
                <input
                  type="number"
                  min={0}
                  value={monthlyTuition}
                  onChange={(e) => setMonthlyTuition(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Exam Fee ({settings.currencySymbol})
                </label>
                <input
                  type="number"
                  min={0}
                  value={examFee}
                  onChange={(e) => setExamFee(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Lab Fee ({settings.currencySymbol})
                </label>
                <input
                  type="number"
                  min={0}
                  value={labFee}
                  onChange={(e) => setLabFee(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>
          </div>

          {/* Full-Page Footer Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-4">
            <p className="text-xs text-slate-500">
              {editingId
                ? 'Existing student enrollments in this class remain linked automatically.'
                : 'Once created, this class immediately becomes available in Admissions, Registers, and Exams.'}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Cancel &amp; Back
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="h-4 w-4" />
                {editingId ? 'Save Class Changes' : 'Create Class'}
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {savedToast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {savedToast}
        </div>
      )}

      {/* Academic Year Setup & Session Lifecycle */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <CalendarDays className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Academic Years &amp; Session Setup
              </h2>
              <p className="text-xs text-slate-500">
                Create academic years, assign classes under each year, and promote students to the next year at year-end
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenPromote()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 whitespace-nowrap"
            >
              <GraduationCap className="h-4 w-4" />
              Year-End Promotion
            </button>
            <button
              type="button"
              onClick={() => setShowNewYearForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              {showNewYearForm ? 'Close Year Form' : 'Create Academic Year'}
            </button>
          </div>
        </div>

        {showNewYearForm && (
          <form
            onSubmit={handleCreateAcademicYear}
            className="grid grid-cols-1 gap-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
          >
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Academic Year *
              </label>
              <input
                type="text"
                required
                value={newYearName}
                onChange={(e) => setNewYearName(e.target.value)}
                placeholder="e.g. 2027-2028"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Start Date (Optional)
              </label>
              <input
                type="date"
                value={newYearStart}
                onChange={(e) => setNewYearStart(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                End Date (Optional)
              </label>
              <input
                type="date"
                value={newYearEnd}
                onChange={(e) => setNewYearEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Status
              </label>
              <select
                value={newYearSetCurrent ? 'active' : newYearStatus}
                disabled={newYearSetCurrent}
                onChange={(e) => setNewYearStatus(e.target.value as AcademicYearStatus)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
              >
                <option value="upcoming">Upcoming</option>
                <option value="active">Active</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={newYearSetCurrent}
                  onChange={(e) => setNewYearSetCurrent(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                Set as Active Session
              </label>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                Save Academic Year
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {mergedAcademicYears.map((yr) => {
            const yrClassCount = classes.filter(
              (c) => (c.academicYear || settings.academicSession) === yr.name
            ).length;
            const yrStudentCount = students.filter(
              (s) => s.status === 'active' && s.session === yr.name
            ).length;
            const isSelected = selectedYearFilter === yr.name;

            return (
              <div
                key={yr.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  yr.isCurrent
                    ? 'border-indigo-300 bg-indigo-50/30'
                    : isSelected
                      ? 'border-slate-400 bg-slate-50/70'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-slate-900">
                        {yr.name}
                      </span>
                      {yr.isCurrent ? (
                        <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                          Current Active
                        </span>
                      ) : yr.status === 'closed' ? (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 uppercase">
                          Closed
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 uppercase">
                          {yr.status === 'active' ? 'Active' : 'Upcoming'}
                        </span>
                      )}
                    </div>
                    {(yr.startDate || yr.endDate) && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        {yr.startDate || '—'} → {yr.endDate || '—'}
                      </p>
                    )}
                    <p className="mt-1.5 text-xs text-slate-600">
                      <span className="font-semibold text-slate-900">{yrClassCount}</span> classes ·{' '}
                      <span className="font-semibold text-slate-900">{yrStudentCount}</span> active students
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedYearFilter(isSelected ? 'all' : yr.name)
                    }
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {isSelected ? 'Showing Classes' : 'Filter Classes'}
                  </button>
                  {!yr.isCurrent && (
                    <button
                      type="button"
                      onClick={() => handleSetActiveYear(yr.name)}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Set Active
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleToggleYearStatus(yr.name)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                  >
                    {yr.status === 'closed' ? 'Reopen' : 'Close Year'}
                  </button>
                  {!yr.isCurrent && yrClassCount === 0 && yrStudentCount === 0 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAcademicYear(yr.name)}
                      className="ml-auto rounded-lg border border-slate-200 p-1 text-rose-500 hover:bg-rose-50"
                      title={`Delete ${yr.name}`}
                      aria-label={`Delete ${yr.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Classes & Fee Structure */}
      <div className="space-y-4">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Classes &amp; Fee Structures</h1>
            <p className="text-sm text-slate-500">
              Configure classes under each academic year, sections, seat capacities, and default tuition &amp; admission fees
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenPromote()}
              className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 whitespace-nowrap shrink-0"
            >
              <GraduationCap className="h-4 w-4" />
              Promote Students
            </button>
            <button
              type="button"
              onClick={openAddClass}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Add Class / Program
            </button>
          </div>
        </div>

        {/* Academic Year Filter Bar + One-Click Class Cloning */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-slate-500">
              Academic Year:
            </span>
            <button
              type="button"
              onClick={() => setSelectedYearFilter('all')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                selectedYearFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Years ({classes.length})
            </button>
            {mergedAcademicYears.map((yr) => {
              const count = classes.filter(
                (c) => (c.academicYear || settings.academicSession) === yr.name
              ).length;
              return (
                <button
                  key={yr.id}
                  type="button"
                  onClick={() => setSelectedYearFilter(yr.name)}
                  className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                    selectedYearFilter === yr.name
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {yr.name} ({count})
                </button>
              );
            })}
          </div>

          {selectedYearFilter !== 'all' && cloneableSourceYears.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={cloneSourceYear}
                onChange={(e) => setCloneSourceYear(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-800"
              >
                {cloneableSourceYears.map((yr) => (
                  <option key={yr} value={yr}>
                    From {yr}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCloneClassesToYear}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Classes to {selectedYearFilter}
              </button>
            </div>
          )}
        </div>

        {filteredClasses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">
              No classes assigned to academic year {selectedYearFilter} yet.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Create a new class under {selectedYearFilter} or copy existing classes from a previous academic year.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={openAddClass}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Class to {selectedYearFilter}
              </button>
              {cloneableSourceYears.length > 0 && (
                <button
                  type="button"
                  onClick={handleCloneClassesToYear}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy from {cloneSourceYear}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredClasses.map((cls) => {
              const style = CLASS_COLOR_STYLES[cls.color];
              const clsYear = cls.academicYear || settings.academicSession;
              const enrolled = students.filter(
                (s) => s.classId === cls.id && s.status === 'active'
              ).length;
              const occPct = Math.min(100, Math.round((enrolled / cls.seatCapacity) * 100));

              return (
                <div
                  key={cls.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold text-white ${style.bgSolid}`}
                        >
                          {cls.code.slice(0, 3)}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-slate-900">{cls.name}</h3>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                              {clsYear}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {cls.department} · Sections: {cls.sections.join(', ')}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenPromote(cls.id)}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 p-1.5 text-indigo-600 transition-colors hover:bg-indigo-100"
                          title="Promote students from this class"
                          aria-label={`Promote students from ${cls.name}`}
                        >
                          <GraduationCap className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditClass(cls)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
                          title="Edit class"
                          aria-label={`Edit ${cls.name}`}
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={classes.length <= 1}
                          onClick={() => {
                            setDeletingClass(cls);
                            const fallbackOther = classes.find((c) => c.id !== cls.id);
                            setReassignClassId(fallbackOther?.id ?? 'none');
                          }}
                          className="rounded-lg border border-slate-200 p-1.5 text-rose-500 transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                          title={
                            classes.length <= 1
                              ? 'At least one class must remain'
                              : 'Delete class'
                          }
                          aria-label={`Delete ${cls.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Seat Occupancy */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">Seat Occupancy</span>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums">
                          {enrolled} / {cls.seatCapacity} seats ({occPct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full ${style.bar}`} style={{ width: `${occPct}%` }} />
                      </div>
                    </div>

                    {/* Fee Matrix */}
                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
                      <div>
                        <p className="text-slate-500">Admission Fee</p>
                        <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatMoney(cls.admissionFee, settings.currencySymbol)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Monthly Tuition</p>
                        <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatMoney(cls.monthlyTuition, settings.currencySymbol)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Exam Fee</p>
                        <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatMoney(cls.examFee, settings.currencySymbol)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Lab Fee</p>
                        <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatMoney(cls.labFee, settings.currencySymbol)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Year-End Class Promotion History */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <History className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Year-End Class Promotion Log
              </h2>
              <p className="text-xs text-slate-500">
                Audit trail of classes promoted from one academic year to the next
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenPromote()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <GraduationCap className="h-4 w-4" />
            Promote Class to Next Year
          </button>
        </div>

        {(settings.promotionLogs ?? []).length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">
            No promotions recorded yet. At the end of an academic year, use &quot;Promote Class to Next Year&quot; to advance students to the next class &amp; session.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-semibold">From Class &amp; Year</th>
                  <th className="py-2 pr-3 font-semibold">To Class &amp; Year</th>
                  <th className="py-2 pr-3 font-semibold">Students</th>
                  <th className="py-2 text-right font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(settings.promotionLogs ?? []).slice(0, 15).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3 font-medium text-slate-800">
                      {log.fromClassName}{' '}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                        {log.fromYear}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-indigo-700">
                      <span className="inline-flex items-center gap-1.5">
                        <ArrowRight className="h-3.5 w-3.5 text-indigo-400" />
                        {log.toClassName}
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-700">
                          {log.toYear}
                        </span>
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-bold text-slate-900">
                      {log.studentCount}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-500">
                      {log.promotedAt.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Teacher / Staff Accounts & Password Management */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Teacher / Staff Login Accounts &amp; Passwords
            </h2>
            <p className="text-xs text-slate-500">
              Teachers sign in using their Staff ID and the password you assign here
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingTeacher(null);
              setTeacherModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            Add Teacher &amp; Set Password
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Staff ID</th>
                <th className="py-2.5 pr-3 font-semibold">Teacher Name</th>
                <th className="py-2.5 pr-3 font-semibold">Designation &amp; Dept.</th>
                <th className="py-2.5 pr-3 font-semibold">Login Password</th>
                <th className="py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teachers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No faculty members added yet.
                  </td>
                </tr>
              ) : (
                teachers.map((tch) => (
                  <tr key={tch.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {tch.teacherCode}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">
                      {tch.name}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {tch.designation} · {tch.department}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {tch.hasPassword ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Password Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                          Not Set
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTeacher(tch);
                            setTeacherModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <KeyRound className="h-3 w-3 text-indigo-600" />
                          {tch.hasPassword ? 'Reset / Edit' : 'Set Password'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTeacher(tch.id);
                            setSavedToast(`Removed ${tch.name} from faculty directory.`);
                            setTimeout(() => setSavedToast(''), 3000);
                          }}
                          className="rounded-lg border border-slate-200 p-1 text-rose-500 hover:bg-rose-50"
                          title={`Delete ${tch.name}`}
                          aria-label={`Delete ${tch.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Institution Profile & Reset */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Institution Profile & Receipt Header
            </h2>
            <p className="text-xs text-slate-500">
              Appears on printed fee receipts, admission cards, and class registers
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear All Data
          </button>
        </div>

        {savedToast && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
            {savedToast}
          </div>
        )}

        <form onSubmit={handleSaveSettings} className="mt-5 space-y-5">
          {/* College Logo Uploader */}
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="College logo preview"
                  className="h-full w-full object-contain p-1"
                />
              ) : (
                <Building2 className="h-7 w-7 text-indigo-500" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">Institution Logo</p>
              <p className="text-xs text-slate-500">
                Displayed in the sidebar, official fee receipts (Student &amp; College Copy), and attendance sheets
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  {logoUrl ? 'Change Logo' : 'Upload College Logo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const dataUrl = await resizeImageFile(file, 260, true);
                        setLogoUrl(dataUrl);
                      } catch {
                        setSavedToast('Could not load the selected logo image.');
                      }
                    }}
                  />
                </label>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl(undefined)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove Logo
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">College Name</label>
              <input
                type="text"
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Subtitle / Tagline
              </label>
              <input
                type="text"
                value={collegeSubtitle}
                onChange={(e) => setCollegeSubtitle(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                EIIN / Reg. Code
              </label>
              <input
                type="text"
                value={eiinCode}
                onChange={(e) => setEiinCode(e.target.value)}
                placeholder="e.g. EIIN-108452"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Academic Session
              </label>
              <input
                type="text"
                value={academicSession}
                onChange={(e) => setAcademicSession(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Currency</label>
              <select
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="৳">BDT (৳)</option>
                <option value="₹">INR (₹)</option>
                <option value="$">USD ($)</option>
                <option value="£">GBP (£)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Official Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="accounts@college.edu"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Website</label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="www.college.edu"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Principal & Accounts Officer Names */}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Principal Name
              </label>
              <input
                type="text"
                value={principalName}
                onChange={(e) => setPrincipalName(e.target.value)}
                placeholder="e.g. Prof. Md. Abdul Karim"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Accounts Officer / Accountant Name
              </label>
              <input
                type="text"
                value={accountsOfficerName}
                onChange={(e) => setAccountsOfficerName(e.target.value)}
                placeholder="e.g. Md. Tariqul Islam"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Receipt Footer Note
              </label>
              <input
                type="text"
                value={receiptFooterNote}
                onChange={(e) => setReceiptFooterNote(e.target.value)}
                placeholder="e.g. Official computer-generated fee receipt. Please retain for verification."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Principal Signature Image Uploader */}
            <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex h-16 w-40 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white px-2">
                {principalSignatureUrl ? (
                  <img
                    src={principalSignatureUrl}
                    alt="Principal signature preview"
                    className="max-h-14 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] font-medium text-slate-400">No Signature</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">Principal Signature Image</p>
                <p className="text-xs text-slate-500">
                  Printed automatically on ID cards, Admit Cards, Marksheets, Attendance Sheets, and Official Reports
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    {principalSignatureUrl ? 'Change Signature' : 'Upload Signature'}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const dataUrl = await resizeImageFile(file, 320, true);
                          setPrincipalSignatureUrl(dataUrl);
                        } catch {
                          setSavedToast('Could not load the selected signature image.');
                        }
                      }}
                    />
                  </label>
                  {principalSignatureUrl && (
                    <button
                      type="button"
                      onClick={() => setPrincipalSignatureUrl(undefined)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove Signature
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Save className="h-4 w-4" />
              Save Institution Details
            </button>
          </div>
        </form>
      </div>

      {/* Confirm Delete Class Modal */}
      {deletingClass && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Delete Class"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Delete {deletingClass.name}?
            </h3>
            {(() => {
              const affectedCount = students.filter(
                (s) => s.classId === deletingClass.id
              ).length;
              const otherClasses = classes.filter((c) => c.id !== deletingClass.id);
              return (
                <>
                  <p className="mt-2 text-sm text-slate-600">
                    {affectedCount > 0
                      ? `This class currently has ${affectedCount} enrolled student(s). Choose whether to transfer them to another class or remove them along with the class.`
                      : 'This class has no enrolled students. Deleting it will also remove any fee rules attached exclusively to this class.'}
                  </p>
                  {affectedCount > 0 && (
                    <div className="mt-4">
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Transfer Enrolled Students To
                      </label>
                      <select
                        value={reassignClassId}
                        onChange={(e) => setReassignClassId(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        {otherClasses.map((oc) => (
                          <option key={oc.id} value={oc.id}>
                            Move students to {oc.name}
                          </option>
                        ))}
                        <option value="none">Delete students in this class too</option>
                      </select>
                    </div>
                  )}
                </>
              );
            })()}
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingClass(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteClass(
                    deletingClass.id,
                    reassignClassId !== 'none' ? reassignClassId : undefined
                  );
                  setSavedToast(`Deleted class "${deletingClass.name}".`);
                  setDeletingClass(null);
                  setTimeout(() => setSavedToast(''), 3000);
                }}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Reset Modal */}
      {confirmReset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Clear All Data"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Clear All College Data?</h3>
            <p className="mt-2 text-sm text-slate-600">
              This will delete all classes, students, teachers, fee invoices, receipts, attendance logs, and exams so you can start fresh.
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetDemoData();
                  setConfirmReset(false);
                  setSavedToast('All college records have been cleared.');
                  setTimeout(() => setSavedToast(''), 3000);
                }}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Teacher & Password Modal */}
      <TeacherFormModal
        isOpen={teacherModalOpen}
        editingTeacher={editingTeacher}
        existingTeachers={teachers}
        onClose={() => {
          setTeacherModalOpen(false);
          setEditingTeacher(null);
        }}
        onSave={async (saved, newPassword) => {
          onSaveTeacher(saved);
          if (newPassword) {
            await onSetTeacherPassword(saved, newPassword);
          }
          setSavedToast(
            newPassword
              ? `Saved ${saved.name} (${saved.teacherCode}) and updated login password.`
              : `Saved ${saved.name} (${saved.teacherCode}).`
          );
          setTimeout(() => setSavedToast(''), 3500);
        }}
      />
    </div>
  );
}
