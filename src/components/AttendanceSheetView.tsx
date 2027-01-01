import { useMemo, useState } from 'react';
import { CalendarCheck, Check, ClipboardList, Clock, MessageSquareText, Printer, X } from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  CollegeClass,
  CollegeSettings,
  Student,
} from '../types/college';
import { CLASS_COLOR_STYLES } from '../utils/formatters';
import { formatCutoffTime12h } from '../utils/smsService';

interface AttendanceSheetViewProps {
  classes: CollegeClass[];
  students: Student[];
  attendance: AttendanceRecord[];
  settings: CollegeSettings;
  onMarkAttendance?: (
    date: string,
    classId: string,
    section: string,
    studentId: string,
    status: AttendanceStatus
  ) => void;
  onViewStudent?: (student: Student) => void;
  autoLateSmsEnabled?: boolean;
  autoAbsentSmsEnabled?: boolean;
  lateEntryCutoffTime?: string;
  canToggleAutoLateSms?: boolean;
  onToggleAutoLateSms?: () => void;
  onToggleAutoAbsentSms?: () => void;
}

type SheetLayoutMode = 'monthly' | 'fortnight' | 'single';
type SheetDataMode = 'saved' | 'blank';

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentMonthString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

const NEXT_STATUS_CYCLE: Record<AttendanceStatus | 'unmarked', AttendanceStatus> = {
  unmarked: 'present',
  present: 'absent',
  absent: 'late',
  late: 'present',
};

export function AttendanceSheetView({
  classes,
  students,
  attendance,
  settings,
  onMarkAttendance,
  onViewStudent,
  autoLateSmsEnabled = true,
  autoAbsentSmsEnabled = true,
  lateEntryCutoffTime = '',
  canToggleAutoLateSms = false,
  onToggleAutoLateSms,
  onToggleAutoAbsentSms,
}: AttendanceSheetViewProps) {
  const [selectedClassId, setSelectedClassId] = useState(classes[0]?.id ?? '');
  const [selectedSection, setSelectedSection] = useState<string>(
    classes[0]?.sections[0] ?? 'all'
  );
  const [layoutMode, setLayoutMode] = useState<SheetLayoutMode>('monthly');
  const [dataMode, setDataMode] = useState<SheetDataMode>('saved');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthString);
  const [fortnightHalf, setFortnightHalf] = useState<'first' | 'second'>(() =>
    new Date().getDate() <= 15 ? 'first' : 'second'
  );
  const [singleDate, setSingleDate] = useState(getTodayDateString);
  const [subjectName, setSubjectName] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [extraBlankRows, setExtraBlankRows] = useState<number>(0);
  const [includeSummaryCols, setIncludeSummaryCols] = useState(true);
  const [showStudentCode, setShowStudentCode] = useState(false);

  const activeClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? classes[0],
    [classes, selectedClassId]
  );

  const handleClassChange = (newClassId: string) => {
    setSelectedClassId(newClassId);
    const cls = classes.find((c) => c.id === newClassId);
    if (cls) {
      setSelectedSection(cls.sections[0] ?? 'all');
    }
  };

  const sheetStudents = useMemo(() => {
    if (!activeClass) return [];
    return students
      .filter((s) => {
        if (s.status !== 'active' || s.classId !== activeClass.id) return false;
        if (selectedSection !== 'all' && s.section !== selectedSection) return false;
        return true;
      })
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, activeClass, selectedSection]);

  const genderBreakdown = useMemo(() => {
    const boys = sheetStudents.filter((s) => s.gender === 'Male').length;
    const girls = sheetStudents.filter((s) => s.gender === 'Female').length;
    return { boys, girls };
  }, [sheetStudents]);

  // Calculate columns based on selected month & layout mode
  const dayColumns = useMemo(() => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const year = Number(yearStr) || new Date().getFullYear();
    const month = Number(monthStr) || new Date().getMonth() + 1;
    const daysInMonth = new Date(year, month, 0).getDate();

    if (layoutMode === 'fortnight') {
      if (fortnightHalf === 'first') {
        return Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0'));
      }
      return Array.from({ length: Math.max(0, daysInMonth - 15) }, (_, i) =>
        String(i + 16).padStart(2, '0')
      );
    }
    if (layoutMode === 'monthly') {
      return Array.from({ length: daysInMonth }, (_, i) => String(i + 1).padStart(2, '0'));
    }
    return [];
  }, [layoutMode, selectedMonth, fortnightHalf]);

  // Lookup saved attendance (Face + Manual unified) for the selected month & single date
  const monthStatusMap = useMemo(() => {
    const map = new Map<string, AttendanceStatus>();
    const prefix = `${selectedMonth}-`;
    for (const rec of attendance) {
      if (!rec.date.startsWith(prefix)) continue;
      const dayPart = rec.date.slice(prefix.length, prefix.length + 2);
      for (const [stuId, st] of Object.entries(rec.entries || {})) {
        map.set(`${stuId}_${dayPart}`, st);
      }
    }
    return map;
  }, [attendance, selectedMonth]);

  const singleDateStatusMap = useMemo(() => {
    const map = new Map<string, AttendanceStatus>();
    for (const rec of attendance) {
      if (rec.date !== singleDate) continue;
      for (const [stuId, st] of Object.entries(rec.entries || {})) {
        map.set(stuId, st);
      }
    }
    return map;
  }, [attendance, singleDate]);

  // Precompute per-student totals for the visible day columns
  const studentSheetSummaries = useMemo(() => {
    const map = new Map<
      string,
      { present: number; absent: number; late: number; totalMarked: number; rate: number }
    >();
    for (const stu of sheetStudents) {
      let present = 0;
      let absent = 0;
      let late = 0;
      for (const day of dayColumns) {
        const st = monthStatusMap.get(`${stu.id}_${day}`);
        if (st === 'present') present += 1;
        else if (st === 'absent') absent += 1;
        else if (st === 'late') late += 1;
      }
      const totalMarked = present + absent + late;
      const rate = totalMarked > 0 ? Math.round(((present + late) / totalMarked) * 100) : 0;
      map.set(stu.id, { present, absent, late, totalMarked, rate });
    }
    return map;
  }, [sheetStudents, dayColumns, monthStatusMap]);

  const sheetTotalsSummary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    if (layoutMode === 'single') {
      for (const stu of sheetStudents) {
        const st = singleDateStatusMap.get(stu.id);
        if (st === 'present') present += 1;
        else if (st === 'absent') absent += 1;
        else if (st === 'late') late += 1;
      }
    } else {
      studentSheetSummaries.forEach((v) => {
        present += v.present;
        absent += v.absent;
        late += v.late;
      });
    }
    return { present, absent, late, total: present + absent + late };
  }, [layoutMode, sheetStudents, singleDateStatusMap, studentSheetSummaries]);

  const monthLabel = useMemo(() => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const year = Number(yearStr) || new Date().getFullYear();
    const month = (Number(monthStr) || new Date().getMonth() + 1) - 1;
    const dateObj = new Date(year, month, 1);
    return dateObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [selectedMonth]);

  const formattedSingleDate = useMemo(() => {
    const d = new Date(`${singleDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return singleDate;
    return d.toLocaleDateString('en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }, [singleDate]);

  const handlePrintSheet = () => {
    window.print();
  };

  const handleCycleCellStatus = (stu: Student, dateStr: string, current?: AttendanceStatus) => {
    if (!onMarkAttendance || dataMode !== 'saved') return;
    const nextStatus = NEXT_STATUS_CYCLE[current ?? 'unmarked'];
    onMarkAttendance(dateStr, stu.classId, stu.section, stu.id, nextStatus);
  };

  const activeColor = activeClass
    ? CLASS_COLOR_STYLES[activeClass.color]
    : CLASS_COLOR_STYLES.blue;

  const blankRowsArray = Array.from({ length: extraBlankRows }, (_, idx) => idx);

  return (
    <div className="space-y-5">
      {/* Dynamic @page rule so monthly/15-day sheets print in Landscape and single-day in Portrait */}
      <style>{`
        @media print {
          @page {
            size: ${layoutMode === 'single' ? 'A4 portrait' : 'A4 landscape'};
            margin: 8mm;
          }
        }
      `}</style>

      {/* Top Page Header (Hidden in print) */}
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Class Attendance Sheet (Face &amp; Manual Synced)
          </h1>
          <p className="text-sm text-slate-500">
            View &amp; print live saved attendance sheets (from Face Verification &amp; Manual
            Register) or switch to blank sheets for manual pen entry
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canToggleAutoLateSms && onToggleAutoAbsentSms && (
            <button
              type="button"
              role="switch"
              aria-checked={autoAbsentSmsEnabled}
              onClick={onToggleAutoAbsentSms}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                autoAbsentSmsEnabled
                  ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
              title="Automatically send SMS to guardian when a student is marked Absent"
            >
              <MessageSquareText className="h-4 w-4" />
              Auto Absent SMS: {autoAbsentSmsEnabled ? 'ON' : 'OFF'}
            </button>
          )}
          {canToggleAutoLateSms && onToggleAutoLateSms && (
            <button
              type="button"
              role="switch"
              aria-checked={autoLateSmsEnabled}
              onClick={onToggleAutoLateSms}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                autoLateSmsEnabled
                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
              title="Automatically send SMS to guardian when a student is marked Late"
            >
              <MessageSquareText className="h-4 w-4" />
              Auto Late SMS: {autoLateSmsEnabled ? 'ON' : 'OFF'}
            </button>
          )}
          {lateEntryCutoffTime && formatCutoffTime12h(lateEntryCutoffTime) && (
            <span
              className="no-print inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs font-bold text-amber-800 whitespace-nowrap shrink-0"
              title="Students marked Present after this time today are automatically saved as Late"
            >
              <Clock className="h-3.5 w-3.5" />
              Late after {formatCutoffTime12h(lateEntryCutoffTime)}
            </span>
          )}
          <button
            type="button"
            onClick={handlePrintSheet}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" />
            Print Attendance Sheet
          </button>
        </div>
      </div>

      {/* Sheet Generator Controls (Hidden in print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
              <ClipboardList className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-bold text-slate-900">Sheet Configuration</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Saved vs Blank Toggle */}
            <div className="flex items-center gap-1 rounded-lg bg-teal-50 p-1 border border-teal-200">
              <button
                type="button"
                onClick={() => setDataMode('saved')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  dataMode === 'saved'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-teal-800 hover:bg-teal-100'
                }`}
              >
                Saved Data (Face + Manual)
              </button>
              <button
                type="button"
                onClick={() => setDataMode('blank')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  dataMode === 'blank'
                    ? 'bg-slate-800 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                Blank Printable Sheet
              </button>
            </div>

            {/* Layout Preset Tabs */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'monthly', label: 'Monthly (1–31)' },
                  { id: 'fortnight', label: '15-Day Sheet' },
                  { id: 'single', label: 'Single Day' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setLayoutMode(mode.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    layoutMode === mode.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Form Controls Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Select Class *
            </label>
            <select
              value={activeClass?.id ?? ''}
              onChange={(e) => handleClassChange(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Section
            </label>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Sections</option>
              {(activeClass?.sections ?? ['A']).map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </div>

          {layoutMode === 'single' ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Session / Exam Date
              </label>
              <input
                type="date"
                value={singleDate}
                onChange={(e) => setSingleDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Month &amp; Year
              </label>
              <div className="flex gap-1.5">
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                {layoutMode === 'fortnight' && (
                  <select
                    value={fortnightHalf}
                    onChange={(e) =>
                      setFortnightHalf(e.target.value === 'second' ? 'second' : 'first')
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                    aria-label="Half of month"
                  >
                    <option value="first">1–15</option>
                    <option value="second">16–End</option>
                  </select>
                )}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Subject / Paper (Optional)
            </label>
            <input
              type="text"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="e.g. Physics 1st Paper"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Teacher Name (Optional)
            </label>
            <input
              type="text"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder="e.g. Prof. Rahman"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Secondary options row */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2">
              <span className="font-medium text-slate-700">Extra Blank Rows:</span>
              <select
                value={extraBlankRows}
                onChange={(e) => setExtraBlankRows(Number(e.target.value))}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
              >
                <option value={0}>0</option>
                <option value={3}>3 rows</option>
                <option value={5}>5 rows</option>
                <option value={10}>10 rows</option>
              </select>
            </label>

            {layoutMode !== 'single' && (
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeSummaryCols}
                  onChange={(e) => setIncludeSummaryCols(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Include Present / Absent Totals &amp; % columns</span>
              </label>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={showStudentCode}
                onChange={(e) => setShowStudentCode(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Show Student ID</span>
            </label>
          </div>

          <span className="text-slate-500">
            Print format:{' '}
            <strong className="text-slate-800">
              {layoutMode === 'single' ? 'A4 Portrait' : 'A4 Landscape'}
            </strong>{' '}
            · {sheetStudents.length} students ({genderBreakdown.boys} Boys ·{' '}
            {genderBreakdown.girls} Girls)
          </span>
        </div>

        {/* Live Saved Attendance Sync Strip */}
        {dataMode === 'saved' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-teal-900">
              <CalendarCheck className="h-4 w-4 text-teal-600" />
              <span>
                Live Attendance Loaded: {sheetTotalsSummary.present} Present ·{' '}
                {sheetTotalsSummary.late} Late · {sheetTotalsSummary.absent} Absent (from Face
                Verification &amp; Manual Register)
              </span>
            </div>
            {onMarkAttendance && (
              <span className="text-[11px] font-medium text-teal-700">
                Tip: Click any day cell below to manually mark or toggle (✓ → ✗ → L)
              </span>
            )}
          </div>
        )}
      </div>

      {/* Printable Sheet Preview */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs print:rounded-none print:border-none print:p-0 print:shadow-none">
        {/* Institutional Sheet Header */}
        <div className="border-b-2 border-slate-800 pb-3">
          <div className="flex flex-col items-center justify-between gap-2 text-center sm:flex-row sm:text-left">
            <div className="flex items-center gap-3">
              {settings.logoUrl && (
                <img
                  src={settings.logoUrl}
                  alt={settings.collegeName}
                  className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                />
              )}
              <div>
                <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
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
            <div className="text-center sm:text-right">
              <p className="font-display text-sm font-extrabold tracking-wider text-slate-900 uppercase">
                Class Attendance Sheet
              </p>
              <p className="text-xs text-slate-600">
                Session {settings.academicSession}
              </p>
            </div>
          </div>

          {/* Class / Section / Subject Metadata Row */}
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border border-slate-300 bg-slate-50/60 px-3.5 py-2 text-xs sm:grid-cols-4 print:bg-transparent">
            <div className="flex items-center gap-1.5">
              <span className={`no-print h-2.5 w-2.5 rounded-xs ${activeColor.bar}`} />
              <span className="text-slate-500">Class:</span>
              <span className="font-bold text-slate-900">{activeClass?.name ?? '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">Section:</span>{' '}
              <span className="font-bold text-slate-900">
                {selectedSection === 'all' ? 'All Sections' : `Section ${selectedSection}`}
              </span>
            </div>
            <div>
              <span className="text-slate-500">
                {layoutMode === 'single' ? 'Date:' : 'Month:'}
              </span>{' '}
              <span className="font-bold text-slate-900">
                {layoutMode === 'single' ? formattedSingleDate : monthLabel}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Students:</span>{' '}
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {sheetStudents.length} ({genderBreakdown.boys}B / {genderBreakdown.girls}G)
              </span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-slate-500">Subject:</span>{' '}
              <span className="font-semibold text-slate-900">
                {subjectName.trim() || '__________________________'}
              </span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-slate-500">Teacher:</span>{' '}
              <span className="font-semibold text-slate-900">
                {teacherName.trim() || '__________________________'}
              </span>
            </div>
          </div>
        </div>

        {/* Attendance Grid Table */}
        <div className="mt-4 overflow-x-auto print:overflow-visible">
          {sheetStudents.length === 0 && extraBlankRows === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
              No active students found in this class and section. Select another section or add extra blank rows above.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-800 print:bg-slate-100">
                  <th className="w-12 border border-slate-400 px-2 py-2 text-center font-bold">
                    Roll
                  </th>
                  <th className="min-w-[165px] border border-slate-400 px-2.5 py-2 font-bold">
                    Student Name
                  </th>
                  {selectedSection === 'all' && (
                    <th className="w-10 border border-slate-400 px-1.5 py-2 text-center font-bold">
                      Sec
                    </th>
                  )}
                  {showStudentCode && (
                    <th className="w-24 border border-slate-400 px-2 py-2 font-bold">
                      Student ID
                    </th>
                  )}

                  {layoutMode === 'single' ? (
                    <>
                      <th className="w-24 border border-slate-400 px-2 py-2 text-center font-bold">
                        Present (✓)
                      </th>
                      <th className="w-24 border border-slate-400 px-2 py-2 text-center font-bold">
                        Absent (✗)
                      </th>
                      <th className="w-24 border border-slate-400 px-2 py-2 text-center font-bold">
                        Late (L)
                      </th>
                      <th className="min-w-[140px] border border-slate-400 px-2 py-2 text-center font-bold">
                        Student Signature
                      </th>
                      <th className="min-w-[120px] border border-slate-400 px-2 py-2 font-bold">
                        Remarks
                      </th>
                    </>
                  ) : (
                    <>
                      {dayColumns.map((day) => (
                        <th
                          key={day}
                          className="min-w-[24px] border border-slate-400 px-0.5 py-2 text-center font-mono text-[11px] font-bold tabular-nums"
                        >
                          {day}
                        </th>
                      ))}
                      {includeSummaryCols && (
                        <>
                          <th
                            className="w-11 border border-slate-400 px-1 py-2 text-center font-bold text-emerald-800"
                            title="Total Present (including Late)"
                          >
                            P
                          </th>
                          <th
                            className="w-11 border border-slate-400 px-1 py-2 text-center font-bold text-rose-700"
                            title="Total Absent"
                          >
                            A
                          </th>
                          <th className="w-12 border border-slate-400 px-1 py-2 text-center font-bold">
                            %
                          </th>
                        </>
                      )}
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {sheetStudents.map((stu) => {
                  const singleStatus =
                    dataMode === 'saved' ? singleDateStatusMap.get(stu.id) : undefined;
                  const summary = studentSheetSummaries.get(stu.id);

                  return (
                    <tr key={stu.id} className="h-8 print:h-7">
                      <td className="border border-slate-400 px-2 py-1 text-center font-mono font-bold text-slate-900 tabular-nums">
                        {stu.rollNo}
                      </td>
                      <td className="border border-slate-400 px-2.5 py-1 font-medium text-slate-900 whitespace-nowrap">
                        {onViewStudent ? (
                          <button
                            type="button"
                            onClick={() => onViewStudent(stu)}
                            className="text-left hover:text-indigo-600 print:text-slate-900"
                          >
                            {stu.name}
                          </button>
                        ) : (
                          stu.name
                        )}
                      </td>
                      {selectedSection === 'all' && (
                        <td className="border border-slate-400 px-1.5 py-1 text-center font-mono text-slate-700">
                          {stu.section}
                        </td>
                      )}
                      {showStudentCode && (
                        <td className="border border-slate-400 px-2 py-1 font-mono text-[11px] text-slate-700">
                          {stu.studentCode}
                        </td>
                      )}

                      {layoutMode === 'single' ? (
                        <>
                          <td className="border border-slate-400 bg-white p-1 text-center">
                            <button
                              type="button"
                              disabled={dataMode === 'blank' || !onMarkAttendance}
                              onClick={() =>
                                onMarkAttendance?.(
                                  singleDate,
                                  stu.classId,
                                  stu.section,
                                  stu.id,
                                  'present'
                                )
                              }
                              aria-label={`Present ${stu.name}`}
                              className={`inline-flex h-5 w-5 items-center justify-center rounded-xs border align-middle transition-colors ${
                                singleStatus === 'present'
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-500 bg-white text-transparent'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </td>
                          <td className="border border-slate-400 bg-white p-1 text-center">
                            <button
                              type="button"
                              disabled={dataMode === 'blank' || !onMarkAttendance}
                              onClick={() =>
                                onMarkAttendance?.(
                                  singleDate,
                                  stu.classId,
                                  stu.section,
                                  stu.id,
                                  'absent'
                                )
                              }
                              aria-label={`Absent ${stu.name}`}
                              className={`inline-flex h-5 w-5 items-center justify-center rounded-xs border align-middle transition-colors ${
                                singleStatus === 'absent'
                                  ? 'border-rose-600 bg-rose-600 text-white'
                                  : 'border-slate-500 bg-white text-transparent'
                              }`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </td>
                          <td className="border border-slate-400 bg-white p-1 text-center">
                            <button
                              type="button"
                              disabled={dataMode === 'blank' || !onMarkAttendance}
                              onClick={() =>
                                onMarkAttendance?.(
                                  singleDate,
                                  stu.classId,
                                  stu.section,
                                  stu.id,
                                  'late'
                                )
                              }
                              aria-label={`Late ${stu.name}`}
                              className={`inline-flex h-5 w-5 items-center justify-center rounded-xs border align-middle transition-colors ${
                                singleStatus === 'late'
                                  ? 'border-amber-500 bg-amber-500 text-white'
                                  : 'border-slate-500 bg-white text-transparent'
                              }`}
                            >
                              <Clock className="h-3.5 w-3.5" />
                            </button>
                          </td>
                          <td className="border border-slate-400 bg-white px-2 py-1" />
                          <td className="border border-slate-400 bg-white px-2 py-1 font-mono text-[10px] text-slate-600">
                            {dataMode === 'saved' && singleStatus
                              ? singleStatus.toUpperCase()
                              : ''}
                          </td>
                        </>
                      ) : (
                        <>
                          {dayColumns.map((day) => {
                            const cellStatus =
                              dataMode === 'saved'
                                ? monthStatusMap.get(`${stu.id}_${day}`)
                                : undefined;
                            const dateStr = `${selectedMonth}-${day}`;
                            const interactive = dataMode === 'saved' && Boolean(onMarkAttendance);

                            let cellClass = 'bg-white text-slate-300';
                            let symbol = '';
                            if (cellStatus === 'present') {
                              cellClass = 'bg-emerald-50 text-emerald-700 font-bold print:bg-white';
                              symbol = '✓';
                            } else if (cellStatus === 'absent') {
                              cellClass = 'bg-rose-50 text-rose-700 font-bold print:bg-white';
                              symbol = '✗';
                            } else if (cellStatus === 'late') {
                              cellClass = 'bg-amber-50 text-amber-700 font-bold print:bg-white';
                              symbol = 'L';
                            }

                            return (
                              <td
                                key={day}
                                onClick={
                                  interactive
                                    ? () => handleCycleCellStatus(stu, dateStr, cellStatus)
                                    : undefined
                                }
                                title={
                                  dataMode === 'saved'
                                    ? `${stu.name} (${dateStr}): ${cellStatus ?? 'Not marked'}${
                                        interactive ? ' — Click to toggle' : ''
                                      }`
                                    : undefined
                                }
                                className={`border border-slate-400 p-0 text-center font-mono text-[11px] select-none ${cellClass} ${
                                  interactive ? 'cursor-pointer hover:ring-1 hover:ring-inset hover:ring-indigo-400' : ''
                                }`}
                                aria-label={`Attendance for ${stu.name} day ${day}`}
                              >
                                {symbol}
                              </td>
                            );
                          })}
                          {includeSummaryCols && (
                            <>
                              <td className="border border-slate-400 bg-emerald-50/40 px-1 py-1 text-center font-mono font-bold text-emerald-700 tabular-nums print:bg-white">
                                {dataMode === 'saved' && summary && summary.totalMarked > 0
                                  ? summary.present + summary.late
                                  : ''}
                              </td>
                              <td className="border border-slate-400 bg-rose-50/40 px-1 py-1 text-center font-mono font-bold text-rose-600 tabular-nums print:bg-white">
                                {dataMode === 'saved' && summary && summary.totalMarked > 0
                                  ? summary.absent
                                  : ''}
                              </td>
                              <td className="border border-slate-400 bg-slate-50/50 px-1 py-1 text-center font-mono font-bold text-slate-800 tabular-nums print:bg-white">
                                {dataMode === 'saved' && summary && summary.totalMarked > 0
                                  ? `${summary.rate}%`
                                  : ''}
                              </td>
                            </>
                          )}
                        </>
                      )}
                    </tr>
                  );
                })}

                {/* Extra Blank Rows for manual write-in */}
                {blankRowsArray.map((idx) => (
                  <tr key={`blank_${idx}`} className="h-8 print:h-7">
                    <td className="border border-slate-400 bg-white px-2 py-1" />
                    <td className="border border-slate-400 bg-white px-2.5 py-1" />
                    {selectedSection === 'all' && (
                      <td className="border border-slate-400 bg-white px-1.5 py-1" />
                    )}
                    {showStudentCode && (
                      <td className="border border-slate-400 bg-white px-2 py-1" />
                    )}

                    {layoutMode === 'single' ? (
                      <>
                        <td className="border border-slate-400 bg-white p-1 text-center">
                          <span className="inline-block h-4 w-4 rounded-xs border border-slate-500 align-middle" />
                        </td>
                        <td className="border border-slate-400 bg-white p-1 text-center">
                          <span className="inline-block h-4 w-4 rounded-xs border border-slate-500 align-middle" />
                        </td>
                        <td className="border border-slate-400 bg-white p-1 text-center">
                          <span className="inline-block h-4 w-4 rounded-xs border border-slate-500 align-middle" />
                        </td>
                        <td className="border border-slate-400 bg-white px-2 py-1" />
                        <td className="border border-slate-400 bg-white px-2 py-1" />
                      </>
                    ) : (
                      <>
                        {dayColumns.map((day) => (
                          <td key={day} className="border border-slate-400 bg-white p-0" />
                        ))}
                        {includeSummaryCols && (
                          <>
                            <td className="border border-slate-400 bg-white px-1 py-1" />
                            <td className="border border-slate-400 bg-white px-1 py-1" />
                            <td className="border border-slate-400 bg-white px-1 py-1" />
                          </>
                        )}
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer Signature & Legend */}
        <div className="mt-6 flex flex-wrap items-end justify-between gap-6 pt-4 text-xs text-slate-600">
          <div>
            <p className="font-medium text-slate-700">
              Marking Guide: <span className="font-bold text-emerald-700">✓</span> Present ·{' '}
              <span className="font-bold text-rose-700">✗</span> Absent ·{' '}
              <span className="font-bold text-amber-700">L</span> Late ·{' '}
              <span className="font-bold">P</span> Total Present ·{' '}
              <span className="font-bold">A</span> Total Absent
            </p>
          </div>
          <div className="flex items-end gap-10">
            <div className="text-center">
              <div className="mb-1 w-36 border-b border-slate-500 pt-5" />
              <p className="font-medium text-slate-700">Class Teacher</p>
            </div>
            <div className="text-center">
              <div className="mb-1 flex h-9 w-36 items-end justify-center border-b border-slate-500 pb-0.5">
                {settings.principalSignatureUrl && (
                  <img
                    src={settings.principalSignatureUrl}
                    alt="Principal Signature"
                    className="max-h-8 max-w-full object-contain"
                  />
                )}
              </div>
              {settings.principalName && (
                <p className="text-[11px] font-bold text-slate-900">{settings.principalName}</p>
              )}
              <p className="font-medium text-slate-700">Principal / Coordinator</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
