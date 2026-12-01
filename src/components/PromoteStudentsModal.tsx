import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, CheckCircle2, GraduationCap, X } from 'lucide-react';
import { CollegeClass, Student } from '../types/college';

interface PromoteStudentsModalProps {
  isOpen: boolean;
  classes: CollegeClass[];
  students: Student[];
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
  }) => number;
}

export function PromoteStudentsModal({
  isOpen,
  classes,
  students,
  defaultSession,
  initialFromClassId,
  onClose,
  onPromote,
}: PromoteStudentsModalProps) {
  const [fromClassId, setFromClassId] = useState(
    initialFromClassId || classes[0]?.id || ''
  );
  const [fromSection, setFromSection] = useState<'all' | string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [targetClassId, setTargetClassId] = useState<string | 'GRADUATE'>(
    classes[1]?.id || classes[0]?.id || 'GRADUATE'
  );
  const [targetSection, setTargetSection] = useState<string>('keep');
  const [targetSession, setTargetSession] = useState<string>('2027-2028');
  const [rollMode, setRollMode] = useState<'keep' | 'sequential'>('keep');
  const [startingRollNo, setStartingRollNo] = useState<number>(101);

  useEffect(() => {
    if (isOpen) {
      const startCls = initialFromClassId || classes[0]?.id || '';
      setFromClassId(startCls);
      setFromSection('all');
      const nextCls =
        classes.find((c) => c.id !== startCls)?.id || 'GRADUATE';
      setTargetClassId(nextCls);
      setTargetSection('keep');
      setTargetSession(defaultSession === '2026-2027' ? '2027-2028' : defaultSession);
    }
  }, [isOpen, initialFromClassId, classes, defaultSession]);

  const fromClass = useMemo(
    () => classes.find((c) => c.id === fromClassId),
    [classes, fromClassId]
  );

  const targetClass = useMemo(
    () =>
      targetClassId === 'GRADUATE'
        ? undefined
        : classes.find((c) => c.id === targetClassId),
    [classes, targetClassId]
  );

  const eligibleStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (s.status !== 'active' || s.classId !== fromClassId) return false;
        if (fromSection !== 'all' && s.section !== fromSection) return false;
        return true;
      })
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, fromClassId, fromSection]);

  // Select all eligible students automatically when From Class/Section changes
  useEffect(() => {
    setSelectedIds(eligibleStudents.map((s) => s.id));
  }, [fromClassId, fromSection, isOpen]);

  // Auto-suggest next available roll in target class
  useEffect(() => {
    if (targetClassId === 'GRADUATE') return;
    const maxTargetRoll = students
      .filter((s) => s.classId === targetClassId && s.status === 'active')
      .reduce((max, s) => Math.max(max, s.rollNo), 0);
    setStartingRollNo(maxTargetRoll > 0 ? maxTargetRoll + 1 : 1);
  }, [targetClassId, students]);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    onPromote({
      studentIds: selectedIds,
      targetClassId,
      targetSection,
      targetSession,
      rollMode,
      startingRollNo: Number(startingRollNo) || 1,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Promote Students to Next Class"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <GraduationCap className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Student Class Promotion
              </h3>
              <p className="text-xs text-slate-500">
                Promote selected students from one class to the next class or mark as graduated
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
                  From (Current Class)
                </p>
                <div className="grid grid-cols-3 gap-2">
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
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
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
                  To (Promote To)
                </p>
                <div className="grid grid-cols-3 gap-2">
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
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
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

            {/* Session & Roll Number Options */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  New Academic Session
                </label>
                <input
                  type="text"
                  value={targetSession}
                  onChange={(e) => setTargetSession(e.target.value)}
                  placeholder="e.g. 2027-2028"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                />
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
                    {fromSection !== 'all' ? ` (Section ${fromSection})` : ''}.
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
                              {stu.section} · Session {stu.session}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                          <span className="text-slate-500">Roll {stu.rollNo}</span>
                          {isChecked && targetClassId !== 'GRADUATE' && (
                            <>
                              <ArrowUpRight className="h-3.5 w-3.5 text-indigo-500" />
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-bold text-indigo-700">
                                Roll {nextRoll}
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
                  ? `${selectedIds.length} student(s) will be marked as Graduated.`
                  : `${selectedIds.length} student(s) will move to ${targetClass?.name ?? 'target class'}.`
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
                disabled={selectedIds.length === 0 || fromClassId === targetClassId}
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
