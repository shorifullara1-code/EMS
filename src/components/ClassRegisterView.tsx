import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Download,
  MessageSquareText,
  Printer,
  X,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  CollegeClass,
  CollegeSettings,
  Student,
} from '../types/college';
import { CLASS_COLOR_STYLES, exportToCSV, formatDateShort, formatMoney } from '../utils/formatters';
import { formatCutoffTime12h } from '../utils/smsService';

interface ClassRegisterViewProps {
  classes: CollegeClass[];
  students: Student[];
  attendance: AttendanceRecord[];
  settings: CollegeSettings;
  initialClassId?: string;
  getStudentFinancials: (studentId: string) => {
    totalPaid: number;
    totalDue: number;
  };
  getStudentAttendanceStats: (studentId: string) => {
    present: number;
    absent: number;
    late: number;
    totalDays: number;
    rate: number;
  };
  onMarkAttendance: (
    date: string,
    classId: string,
    section: string,
    studentId: string,
    status: AttendanceStatus
  ) => void;
  onMarkBulkAttendance: (
    date: string,
    classId: string,
    section: string,
    studentIds: string[],
    status: AttendanceStatus
  ) => void;
  onViewStudent: (student: Student) => void;
  onCollectFee: (studentId: string) => void;
  autoLateSmsEnabled?: boolean;
  autoAbsentSmsEnabled?: boolean;
  lateEntryCutoffTime?: string;
  canToggleAutoLateSms?: boolean;
  onToggleAutoLateSms?: () => void;
  onToggleAutoAbsentSms?: () => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ClassRegisterView({
  classes,
  students,
  attendance,
  settings,
  initialClassId,
  getStudentFinancials,
  getStudentAttendanceStats,
  onMarkAttendance,
  onMarkBulkAttendance,
  onViewStudent,
  onCollectFee,
  autoLateSmsEnabled = true,
  autoAbsentSmsEnabled = true,
  lateEntryCutoffTime = '',
  canToggleAutoLateSms = false,
  onToggleAutoLateSms,
  onToggleAutoAbsentSms,
}: ClassRegisterViewProps) {
  const [selectedClassId, setSelectedClassId] = useState(
    initialClassId || classes[0]?.id || ''
  );
  const [selectedSection, setSelectedSection] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState(getTodayDateString);
  const [viewMode, setViewMode] = useState<'daily' | 'summary'>('daily');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (initialClassId && classes.some((c) => c.id === initialClassId)) {
      setSelectedClassId(initialClassId);
      setSelectedSection('all');
    }
  }, [initialClassId, classes]);

  const activeClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? classes[0],
    [classes, selectedClassId]
  );

  const classStudents = useMemo(() => {
    if (!activeClass) return [];
    return students
      .filter((s) => {
        if (s.status !== 'active' || s.classId !== activeClass.id) return false;
        if (selectedSection !== 'all' && s.section !== selectedSection) return false;
        return true;
      })
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, activeClass, selectedSection]);

  // Unified attendance status lookup for selectedDate (matches both Manual & Face Attendance records)
  const selectedDateStatusMap = useMemo(() => {
    const exactMap = new Map<string, AttendanceStatus>();
    const fallbackMap = new Map<string, AttendanceStatus>();
    for (const rec of attendance) {
      if (rec.date !== selectedDate) continue;
      for (const [stuId, st] of Object.entries(rec.entries || {})) {
        fallbackMap.set(stuId, st);
        if (!activeClass || rec.classId === activeClass.id) {
          exactMap.set(stuId, st);
        }
      }
    }
    return { exactMap, fallbackMap };
  }, [attendance, selectedDate, activeClass]);

  const getDayStatus = (stu: Student): AttendanceStatus | undefined =>
    selectedDateStatusMap.exactMap.get(stu.id) ?? selectedDateStatusMap.fallbackMap.get(stu.id);

  const dailyCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let unmarked = 0;
    for (const stu of classStudents) {
      const st =
        selectedDateStatusMap.exactMap.get(stu.id) ??
        selectedDateStatusMap.fallbackMap.get(stu.id);
      if (st === 'present') present += 1;
      else if (st === 'absent') absent += 1;
      else if (st === 'late') late += 1;
      else unmarked += 1;
    }
    return { present, absent, late, unmarked };
  }, [classStudents, selectedDateStatusMap]);

  const handleMarkAllPresent = () => {
    if (!activeClass || classStudents.length === 0) return;
    const bySection = new Map<string, string[]>();
    classStudents.forEach((stu) => {
      const list = bySection.get(stu.section) ?? [];
      list.push(stu.id);
      bySection.set(stu.section, list);
    });
    bySection.forEach((ids, sec) => {
      onMarkBulkAttendance(selectedDate, activeClass.id, sec, ids, 'present');
    });
    setSavedNotice(
      `Marked ${classStudents.length} students present for ${formatDateShort(selectedDate)}.`
    );
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const handleMarkRemainingAbsent = () => {
    if (!activeClass || classStudents.length === 0) return;
    const bySection = new Map<string, string[]>();
    let totalMarked = 0;
    classStudents.forEach((stu) => {
      const existing =
        selectedDateStatusMap.exactMap.get(stu.id) ??
        selectedDateStatusMap.fallbackMap.get(stu.id);
      if (existing) return;
      const list = bySection.get(stu.section) ?? [];
      list.push(stu.id);
      bySection.set(stu.section, list);
      totalMarked += 1;
    });
    if (totalMarked === 0) {
      setSavedNotice('All students in this view already have attendance marked for this date.');
      setTimeout(() => setSavedNotice(''), 3000);
      return;
    }
    bySection.forEach((ids, sec) => {
      onMarkBulkAttendance(selectedDate, activeClass.id, sec, ids, 'absent');
    });
    setSavedNotice(
      `Marked ${totalMarked} unmarked student(s) absent for ${formatDateShort(selectedDate)}.`
    );
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const handleExportRegister = () => {
    if (!activeClass) return;
    const headers = [
      'Roll No',
      'Student Code',
      'Student Name',
      'Section',
      'Date',
      'Day Attendance',
      'Overall Attendance %',
      'Fee Due',
    ];
    const rows = classStudents.map((stu) => {
      const dayStatus = getDayStatus(stu) ?? 'unmarked';
      const att = getStudentAttendanceStats(stu.id);
      const fin = getStudentFinancials(stu.id);
      return [
        stu.rollNo,
        stu.studentCode,
        stu.name,
        stu.section,
        selectedDate,
        dayStatus,
        `${att.rate}%`,
        fin.totalDue,
      ];
    });
    exportToCSV(`${activeClass.code}_register_${selectedDate}.csv`, headers, rows);
  };

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Class-Wise Register</h1>
          <p className="text-sm text-slate-500">
            Daily attendance register, monthly attendance percentages, and class fee check
          </p>
        </div>

        <div className="no-print flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportRegister}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" />
            Print Register
          </button>
        </div>
      </div>

      {/* Colorful Class Selector Strip */}
      <div className="no-print grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {classes.map((cls) => {
          const style = CLASS_COLOR_STYLES[cls.color];
          const count = students.filter(
            (s) => s.classId === cls.id && s.status === 'active'
          ).length;
          const isSelected = activeClass?.id === cls.id;

          return (
            <button
              key={cls.id}
              type="button"
              onClick={() => {
                setSelectedClassId(cls.id);
                setSelectedSection('all');
              }}
              className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition-all ${
                isSelected
                  ? `${style.bgSoft} ${style.border} ring-1 ring-inset ${style.ring}`
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-xs shrink-0 ${style.bar}`} />
                  <span
                    className={`truncate text-sm font-semibold ${
                      isSelected ? style.text : 'text-slate-900'
                    }`}
                  >
                    {cls.code}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500">{cls.name}</p>
              </div>
              <span className="ml-2 font-mono text-sm font-bold text-slate-700 tabular-nums shrink-0">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Register Controls & Daily Summary */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {/* View mode toggle */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'daily'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daily Register
            </button>
            <button
              type="button"
              onClick={() => setViewMode('summary')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'summary'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Overall Summary
            </button>
          </div>

          <select
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
            aria-label="Filter Section"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Sections</option>
            {(activeClass?.sections ?? ['A']).map((sec) => (
              <option key={sec} value={sec}>
                Section {sec}
              </option>
            ))}
          </select>

          {viewMode === 'daily' && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Register Date"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            />
          )}
        </div>

        {viewMode === 'daily' && (
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-3 text-xs font-medium tabular-nums">
              <span className="text-emerald-700">Present: {dailyCounts.present}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-rose-600">Absent: {dailyCounts.absent}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-amber-700">Late: {dailyCounts.late}</span>
              {dailyCounts.unmarked > 0 && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-slate-500">Unmarked: {dailyCounts.unmarked}</span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canToggleAutoLateSms && onToggleAutoAbsentSms && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoAbsentSmsEnabled}
                  onClick={onToggleAutoAbsentSms}
                  className={`no-print inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    autoAbsentSmsEnabled
                      ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                  title="Automatically send SMS when a student is marked Absent"
                >
                  <MessageSquareText className="h-3.5 w-3.5" />
                  Auto Absent SMS: {autoAbsentSmsEnabled ? 'ON' : 'OFF'}
                </button>
              )}
              {canToggleAutoLateSms && onToggleAutoLateSms && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoLateSmsEnabled}
                  onClick={onToggleAutoLateSms}
                  className={`no-print inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    autoLateSmsEnabled
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                  title="Automatically send SMS when a student is marked Late"
                >
                  <MessageSquareText className="h-3.5 w-3.5" />
                  Auto Late SMS: {autoLateSmsEnabled ? 'ON' : 'OFF'}
                </button>
              )}
              {lateEntryCutoffTime && formatCutoffTime12h(lateEntryCutoffTime) && (
                <span
                  className="no-print inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs font-semibold text-amber-800 whitespace-nowrap shrink-0"
                  title="Students marked Present after this time today are automatically saved as Late"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Late after {formatCutoffTime12h(lateEntryCutoffTime)}
                </span>
              )}
              <button
                type="button"
                onClick={handleMarkAllPresent}
                className="no-print inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark All Present
              </button>
              <button
                type="button"
                onClick={handleMarkRemainingAbsent}
                className="no-print inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                Mark Remaining Absent
              </button>
            </div>
          </div>
        )}
      </div>

      {savedNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {savedNotice}
        </div>
      )}

      {/* Register Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50/70 px-6 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span>{activeClass?.name ?? 'Class Register'}</span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="text-xs font-normal text-slate-500">
              {selectedSection === 'all' ? 'All Sections' : `Section ${selectedSection}`} ·{' '}
              {classStudents.length} Students (
              {classStudents.filter((s) => s.gender === 'Male').length} Boys ·{' '}
              {classStudents.filter((s) => s.gender === 'Female').length} Girls)
            </span>
          </div>
          {viewMode === 'daily' && (
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              Date: {formatDateShort(selectedDate)}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3">Roll</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Sec</th>
                <th className="px-4 py-3">Guardian Contact</th>
                <th className="px-4 py-3">Fee Status</th>
                {viewMode === 'daily' ? (
                  <th className="px-5 py-3 text-right">
                    Attendance ({formatDateShort(selectedDate)})
                  </th>
                ) : (
                  <>
                    <th className="px-4 py-3 text-right">Present</th>
                    <th className="px-4 py-3 text-right">Absent</th>
                    <th className="px-4 py-3 text-right">Late</th>
                    <th className="px-5 py-3 text-right">Overall %</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {classStudents.length === 0 ? (
                <tr>
                  <td colSpan={viewMode === 'daily' ? 6 : 9} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      No active students enrolled in this class/section
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Admit students into {activeClass?.name} to populate this register.
                    </p>
                  </td>
                </tr>
              ) : (
                classStudents.map((stu) => {
                  const dayStatus = getDayStatus(stu);
                  const fin = getStudentFinancials(stu.id);
                  const att = getStudentAttendanceStats(stu.id);

                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3 font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {stu.rollNo}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {stu.photoUrl ? (
                            <img
                              src={stu.photoUrl}
                              alt={stu.name}
                              className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover shadow-xs"
                            />
                          ) : (
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 font-semibold text-indigo-700 text-xs border border-indigo-100">
                              {stu.name.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onViewStudent(stu)}
                              className="truncate font-semibold text-slate-900 hover:text-indigo-600 text-left block"
                            >
                              {stu.name}
                            </button>
                            <p className="font-mono text-[11px] text-slate-500">{stu.studentCode}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{stu.section}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {stu.guardianPhone || stu.phone}
                      </td>
                      <td className="px-4 py-3">
                        {fin.totalDue > 0 ? (
                          <button
                            type="button"
                            onClick={() => onCollectFee(stu.id)}
                            className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-rose-600 hover:text-rose-800 tabular-nums"
                            title="Click to collect due"
                          >
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            Due {formatMoney(fin.totalDue, settings.currencySymbol)}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            Cleared
                          </span>
                        )}
                      </td>

                      {viewMode === 'daily' ? (
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onMarkAttendance(
                                  selectedDate,
                                  stu.classId,
                                  stu.section,
                                  stu.id,
                                  'present'
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                dayStatus === 'present'
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" />
                              Present
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onMarkAttendance(
                                  selectedDate,
                                  stu.classId,
                                  stu.section,
                                  stu.id,
                                  'absent'
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                dayStatus === 'absent'
                                  ? 'border-rose-600 bg-rose-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-rose-300 hover:text-rose-700'
                              }`}
                            >
                              <X className="h-3.5 w-3.5" />
                              Absent
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onMarkAttendance(
                                  selectedDate,
                                  stu.classId,
                                  stu.section,
                                  stu.id,
                                  'late'
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                dayStatus === 'late'
                                  ? 'border-amber-500 bg-amber-500 text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-amber-300 hover:text-amber-700'
                              }`}
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Late
                            </button>
                          </div>
                        </td>
                      ) : (
                        <>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                            {att.present}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-rose-600 tabular-nums">
                            {att.absent}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700 tabular-nums">
                            {att.late}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <div className="h-2 w-16 overflow-hidden rounded-full bg-slate-200">
                                <div
                                  className={`h-full ${
                                    att.rate >= 75 ? 'bg-emerald-500' : 'bg-amber-500'
                                  }`}
                                  style={{ width: `${att.rate}%` }}
                                />
                              </div>
                              <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                                {att.totalDays > 0 ? `${att.rate}%` : '—'}
                              </span>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
