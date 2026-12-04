import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, CheckCircle2, GraduationCap, X } from 'lucide-react';
import { AcademicYearConfig, CollegeClass, Student } from '../types/college';

interface PromoteStudentsModalProps {
  isOpen: boolean;
  classes: CollegeClass[];
  students: Student[];
  academicYears?: AcademicYearConfig[];
  defaultSession: string;
  initialFromClassId?: string;
  onClose: () => void;
  onPromote: (params: {
    studentIds: string[];
    targetClassId: string | 'GRADUATE';
    targetSection: string;
    targetSession: string;
    rollMode: 'keep' | 'sequential';
    startingRollNo?: number;
    sourceClassId?: string;
    sourceYear?: string;
    activateTargetYear?: boolean;
  }) => number;
}

function suggestNextAcademicYear(baseYear: string): string {
  const trimmed = baseYear.trim();
  const rangeMatch = trimmed.match(/^(\d{4})\s*-\s*(\d{4})$/);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]) + 1;
    const end = Number(rangeMatch[2]) + 1;
    return `${start}-${end}`;
  }
  const singleMatch = trimmed.match(/^(\d{4})$/);
  if (singleMatch) {
    return String(Number(singleMatch[1]) + 1);
  }
  return trimmed === '2026-2027' ? '2027-2028' : `${trimmed || '2027-2028'}`;
}

export function PromoteStudentsModal({
  isOpen,
  classes,
  students,
  academicYears = [],
  defaultSession,
  initialFromClassId,
  onClose,
  onPromote,
}: PromoteStudentsModalProps) {
  const yearOptions = useMemo(() => {
    const set = new Set<string>();
    if (defaultSession.trim()) set.add(defaultSession.trim());
    academicYears.forEach((y) => {
      if (y.name.trim()) set.add(y.name.trim());
    });
    classes.forEach((c) => {
      if (c.academicYear?.trim()) set.add(c.academicYear.trim());
    });
    students.forEach((s) => {
      if (s.session?.trim()) set.add(s.session.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [academicYears, classes, students, defaultSession]);

  const [fromYear, setFromYear] = useState<string>('all');
  const [fromClassId, setFromClassId] = useState(
    initialFromClassId || classes[0]?.id || ''
  );
  const [fromSection, setFromSection] = useState<'all' | string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [targetSession, setTargetSession] = useState<string>(
    suggestNextAcademicYear(defaultSession || '2026-2027')
  );
  const [targetClassId, setTargetClassId] = useState<string | 'GRADUATE'>(
    classes[1]?.id || classes[0]?.id || 'GRADUATE'
  );
  const [targetSection, setTargetSection] = useState<string>('keep');
  const [rollMode, setRollMode] = useState<'keep' | 'sequential'>('keep');
  const [startingRollNo, setStartingRollNo] = useState<number>(1);
  const [activateTargetYear, setActivateTargetYear] = useState<boolean>(false);

  const suggestedTargetYears = useMemo(() => {
    const nextFromDefault = suggestNextAcademicYear(defaultSession || '2026-2027');
    const set = new Set<string>([...yearOptions, nextFromDefault]);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [yearOptions, defaultSession]);

  const sourceClassOptions = useMemo(() => {
    if (fromYear === 'all') return classes;
    const matched = classes.filter(
      (c) => (c.academicYear || defaultSession) === fromYear
    );
    return matched.length > 0 ? matched : classes;
  }, [classes, fromYear, defaultSession]);

  useEffect(() => {
    if (!isOpen) return;
    const startClsObj =
      classes.find((c) => c.id === initialFromClassId) || classes[0];
    const startYear = startClsObj?.academicYear || defaultSession || 'all';
    const hasStudentsInStartYear =
      startYear !== 'all' &&
      classes.some((c) => (c.academicYear || defaultSession) === startYear);

    const initialYear = hasStudentsInStartYear ? startYear : 'all';
    setFromYear(initialYear);
    const startClsId = startClsObj?.id || '';
    setFromClassId(startClsId);
    setFromSection('all');

    const suggestedNext = suggestNextAcademicYear(
      startClsObj?.academicYear || defaultSession || '2026-2027'
    );
    setTargetSession(suggestedNext);

    const targetYearClass =
      classes.find(
        (c) =>
          c.id !== startClsId &&
          (c.academicYear || defaultSession) === suggestedNext
      ) ||
      classes.find((c) => c.id !== startClsId) ||
      'GRADUATE';

    setTargetClassId(targetYearClass === 'GRADUATE' ? 'GRADUATE' : targetYearClass.id);
    setTargetSection('keep');
    setActivateTargetYear(false);
  }, [isOpen, initialFromClassId, classes, defaultSession]);

  const fromClass = useMemo(
    () => classes.find((c) => c.id === fromClassId),
    [classes, fromClassId]
  );

  const effectiveFromYear = useMemo(() => {
    if (fromYear !== 'all') return fromYear;
    return fromClass?.academicYear || defaultSession;
  }, [fromYear, fromClass, defaultSession]);

  const targetClass = useMemo(
    () =>
      targetClassId === 'GRADUATE'
        ? undefined
        : classes.find((c) => c.id === targetClassId),
    [classes, targetClassId]
  );

  const targetYearClasses = useMemo(
    () =>
      classes.filter(
        (c) => (c.academicYear || defaultSession) === targetSession.trim()
      ),
    [classes, targetSession, defaultSession]
  );

  const otherYearClasses = useMemo(
    () =>
      classes.filter(
        (c) => (c.academicYear || defaultSession) !== targetSession.trim()
      ),
    [classes, targetSession, defaultSession]
  );

  const eligibleStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (s.status !== 'active' || s.classId !== fromClassId) return false;
        if (fromSection !== 'all' && s.section !== fromSection) return false;
        if (fromYear !== 'all') {
          const stuYear = s.session?.trim() || fromClass?.academicYear || defaultSession;
          if (stuYear !== fromYear) return false;
        }
        return true;
      })
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, fromClassId, fromSection, fromYear, fromClass, defaultSession]);

  // Select all eligible students automatically when From filters change
  useEffect(() => {
    setSelectedIds(eligibleStudents.map((s) => s.id));
  }, [fromClassId, fromSection, fromYear, isOpen, eligibleStudents]);

  // Auto-suggest next available roll in target class for targetSession
  useEffect(() => {
    if (targetClassId === 'GRADUATE') return;
    const maxTargetRoll = students
      .filter(
        (s) =>
          s.classId === targetClassId &&
          s.status === 'active' &&
          (!targetSession.trim() || s.session === targetSession.trim())
      )
      .reduce((max, s) => Math.max(max, s.rollNo), 0);
    setStartingRollNo(maxTargetRoll > 0 ? maxTargetRoll + 1 : 1);
  }, [targetClassId, targetSession, students]);

  if (!isOpen) return null;

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    if (selectedIds.length === eligibleStudents.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(eligibleStudents.map((s) => s.id));
    }
  };

  const sameClassAndYear =
    targetClassId !== 'GRADUATE' &&
    fromClassId === targetClassId &&
    targetSession.trim() === effectiveFromYear;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0 || sameClassAndYear) return;
    onPromote({
      studentIds: selectedIds,
      targetClassId,
      targetSection,
      targetSession: targetSession.trim() || defaultSession,
      rollMode,
      startingRollNo: Number(startingRollNo) || 1,
      sourceClassId: fromClassId,
      sourceYear: effectiveFromYear,
      activateTargetYear,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Promote Students to Next Academic Year"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <GraduationCap className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Year-End Student &amp; Class Promotion
              </h3>
              <p className="text-xs text-slate-500">
                Promote students to the next class &amp; academic year or mark graduating batches as pass out
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Source & Destination Mapping */}
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 lg:grid-cols-11 lg:items-end">
              <div className="space-y-3 lg:col-span-5">
                <p className="text-xs font-bold tracking-wider text-slate-600 uppercase">
                  From (Current Academic Year &amp; Class)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-3">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Source Academic Year
                    </label>
                    <select
                      value={fromYear}
                      onChange={(e) => {
                        const nextYear = e.target.value;
                        setFromYear(nextYear);
                        const matching =
                          nextYear === 'all'
                            ? classes
                            : classes.filter(
                                (c) => (c.academicYear || defaultSession) === nextYear
                              );
                        if (matching.length > 0 && !matching.some((c) => c.id === fromClassId)) {
                          setFromClassId(matching[0].id);
                          setFromSection('all');
                        }
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs font-medium text-slate-900"
                    >
                      <option value="all">All Academic Years</option>
                      {yearOptions.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Current Class
                    </label>
                    <select
                      value={fromClassId}
                      onChange={(e) => {
                        setFromClassId(e.target.value);
                        setFromSection('all');
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900"
                    >
                      {sourceClassOptions.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} ({cls.academicYear || defaultSession})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Section
                    </label>
                    <select
                      value={fromSection}
                      onChange={(e) => setFromSection(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900"
                    >
                      <option value="all">All</option>
                      {(fromClass?.sections ?? ['A']).map((sec) => (
                        <option key={sec} value={sec}>
                          Sec {sec}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="hidden justify-center pb-2 lg:flex lg:col-span-1">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>

              <div className="space-y-3 lg:col-span-5">
                <p className="text-xs font-bold tracking-wider text-indigo-700 uppercase">
                  To (Next Academic Year &amp; Class)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-3">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Target Academic Year / Session
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={
                          suggestedTargetYears.includes(targetSession)
                            ? targetSession
                            : '__custom__'
                        }
                        onChange={(e) => {
                          if (e.target.value !== '__custom__') {
                            setTargetSession(e.target.value);
                          }
                        }}
                        className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 font-mono text-xs font-medium text-slate-900"
                      >
                        {suggestedTargetYears.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                        <option value="__custom__">Custom Year...</option>
                      </select>
                      <input
                        type="text"
                        value={targetSession}
                        onChange={(e) => setTargetSession(e.target.value)}
                        placeholder="e.g. 2027-2028"
                        className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 font-mono text-xs font-semibold text-slate-900"
                      />
                    </div>
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Target Class
                    </label>
                    <select
                      value={targetClassId}
                      onChange={(e) => {
                        setTargetClassId(e.target.value);
                        setTargetSection('keep');
                      }}
                      className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900"
                    >
                      {targetYearClasses.length > 0 && (
                        <optgroup label={`Classes in ${targetSession || 'Target Year'}`}>
                          {targetYearClasses.map((cls) => (
                            <option key={cls.id} value={cls.id}>
                              {cls.name} ({cls.academicYear || defaultSession})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherYearClasses.length > 0 && (
                        <optgroup label="Other Academic Years">
                          {otherYearClasses.map((cls) => (
                            <option key={cls.id} value={cls.id}>
                              {cls.name} ({cls.academicYear || defaultSession})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <option value="GRADUATE">Mark as Graduated (Pass Out)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Section
                    </label>
                    <select
                      value={targetSection}
                      disabled={targetClassId === 'GRADUATE'}
                      onChange={(e) => setTargetSection(e.target.value)}
                      className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 disabled:bg-slate-100"
                    >
                      <option value="keep">Keep Same</option>
                      {(targetClass?.sections ?? ['A']).map((sec) => (
                        <option key={sec} value={sec}>
                          Sec {sec}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Session Activation & Roll Number Options */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 px-3.5 py-2.5">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={activateTargetYear}
                    onChange={(e) => setActivateTargetYear(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    <span className="block font-semibold text-indigo-900">
                      Switch Active Year to {targetSession || 'Target'}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Updates institution&apos;s current active academic session after promotion
                    </span>
                  </span>
                </label>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Roll Number Assignment
                </label>
                <select
                  value={rollMode}
                  disabled={targetClassId === 'GRADUATE'}
                  onChange={(e) => setRollMode(e.target.value as 'keep' | 'sequential')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
                >
                  <option value="keep">Keep Existing Roll Numbers</option>
                  <option value="sequential">Assign New Sequential Rolls</option>
                </select>
              </div>

              {rollMode === 'sequential' && targetClassId !== 'GRADUATE' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Starting Roll No
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={startingRollNo}
                    onChange={(e) => setStartingRollNo(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              )}
            </div>

            {sameClassAndYear && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800">
                Choose a different Target Class or enter a new Target Academic Year (e.g.{' '}
                {suggestNextAcademicYear(effectiveFromYear)}) to promote students.
              </div>
            )}

            {/* Student Selection List */}
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={
                      eligibleStudents.length > 0 &&
                      selectedIds.length === eligibleStudents.length
                    }
                    onChange={toggleAll}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Select Students ({selectedIds.length} of {eligibleStudents.length} selected)
                  </span>
                </label>
                <span className="text-[11px] text-slate-500">
                  Sorted by Roll No
                </span>
              </div>

              <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
                {eligibleStudents.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No active students found in {fromClass?.name ?? 'this class'}
                    {fromYear !== 'all' ? ` (${fromYear})` : ''}
                    {fromSection !== 'all' ? ` · Section ${fromSection}` : ''}.
                  </div>
                ) : (
                  eligibleStudents.map((stu, idx) => {
                    const isChecked = selectedIds.includes(stu.id);
                    const nextRoll =
                      rollMode === 'sequential' && isChecked
                        ? (Number(startingRollNo) || 1) +
                          eligibleStudents
                            .slice(0, idx)
                            .filter((s) => selectedIds.includes(s.id)).length
                        : stu.rollNo;

                    return (
                      <label
                        key={stu.id}
                        className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors ${
                          isChecked ? 'bg-indigo-50/40' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleStudent(stu.id)}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">
                              {stu.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              ID: <span className="font-mono">{stu.studentCode}</span> · Sec{' '}
                              {stu.section} · Year {stu.session}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                          <span className="text-slate-500">Roll {stu.rollNo}</span>
                          {isChecked && targetClassId !== 'GRADUATE' && (
                            <>
                              <ArrowUpRight className="h-3.5 w-3.5 text-indigo-500" />
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-bold text-indigo-700">
                                Roll {nextRoll} ({targetSession || stu.session})
                              </span>
                            </>
                          )}
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
            <p className="text-xs text-slate-500">
              {selectedIds.length > 0
                ? targetClassId === 'GRADUATE'
                  ? `${selectedIds.length} student(s) will be marked as Graduated (${targetSession || defaultSession}).`
                  : `${selectedIds.length} student(s) will move to ${targetClass?.name ?? 'target class'} (${targetSession || defaultSession}).`
                : 'Select at least one student to promote.'}
            </p>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={selectedIds.length === 0 || sameClassAndYear}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <CheckCircle2 className="h-4 w-4" />
                Promote Selected ({selectedIds.length})
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

