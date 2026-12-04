import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Award, BookOpen, Save, UserCheck, AlertCircle } from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  ExamConfig,
  ExamSubjectSchedule,
  Student,
  Teacher,
} from '../types/college';

interface ExamMarksEntryPanelProps {
  exam: ExamConfig;
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  students: Student[];
  teachers?: Teacher[];
  currentTeacher?: Teacher | null;
  isAdmin: boolean;
  onUpdateExam: (exam: ExamConfig) => void;
}

export function ExamMarksEntryPanel({
  exam,
  classes,
  classMap,
  students,
  currentTeacher,
  isAdmin,
  onUpdateExam,
}: ExamMarksEntryPanelProps) {
  // Eligible classes for this exam
  const eligibleClasses = useMemo(() => {
    if (exam.classIds.length === 0) return classes;
    return classes.filter((c) => exam.classIds.includes(c.id));
  }, [exam.classIds, classes]);

  const [selectedClassId, setSelectedClassId] = useState<string>(eligibleClasses[0]?.id ?? classes[0]?.id ?? '');

  // Eligible subjects (teachers can only enter marks for subjects assigned to them unless admin)
  const availableSubjects = useMemo(() => {
    if (isAdmin || !currentTeacher) return exam.subjects;
    return exam.subjects.filter(
      (sub) => sub.assignedTeacherId === currentTeacher.id || sub.subjectName.toLowerCase().includes(currentTeacher.subject.toLowerCase())
    );
  }, [exam.subjects, isAdmin, currentTeacher]);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(availableSubjects[0]?.id ?? exam.subjects[0]?.id ?? '');
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  const activeSubject = useMemo(
    () => exam.subjects.find((s) => s.id === selectedSubjectId) ?? exam.subjects[0] ?? null,
    [exam.subjects, selectedSubjectId]
  );

  const classStudents = useMemo(() => {
    return students
      .filter((s) => s.classId === selectedClassId && s.status === 'active')
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, selectedClassId]);

  // Local state for editing marks: studentId -> mark number
  const [localMarks, setLocalMarks] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    const marksData = exam.marks ?? {};
    if (activeSubject) {
      Object.entries(marksData).forEach(([stuId, subMap]) => {
        if (subMap && typeof subMap[activeSubject.id] === 'number') {
          map[stuId] = String(subMap[activeSubject.id]);
        }
      });
    }
    return map;
  });

  useEffect(() => {
    if (eligibleClasses.length > 0 && !eligibleClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(eligibleClasses[0].id);
    }
  }, [eligibleClasses, selectedClassId]);

  useEffect(() => {
    const nextSub = availableSubjects.find((s) => s.id === selectedSubjectId) ?? availableSubjects[0] ?? exam.subjects[0] ?? null;
    if (nextSub && nextSub.id !== selectedSubjectId) {
      setSelectedSubjectId(nextSub.id);
    }
    const map: Record<string, string> = {};
    const marksData = exam.marks ?? {};
    if (nextSub) {
      Object.entries(marksData).forEach(([stuId, subMap]) => {
        if (subMap && typeof subMap[nextSub.id] === 'number') {
          map[stuId] = String(subMap[nextSub.id]);
        }
      });
    }
    setLocalMarks(map);
  }, [exam.id]);

  const handleMarkChange = (studentId: string, val: string) => {
    setLocalMarks((prev) => ({ ...prev, [studentId]: val }));
  };

  const handleSaveMarks = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubject) return;

    const existingMarks = exam.marks ?? {};
    const nextMarks: Record<string, Record<string, number>> = { ...existingMarks };

    classStudents.forEach((stu) => {
      const rawVal = localMarks[stu.id];
      if (rawVal !== undefined && rawVal.trim() !== '') {
        const num = Number(rawVal);
        if (!isNaN(num)) {
          const clamped = Math.max(0, Math.min(activeSubject.fullMarks ?? 100, num));
          if (!nextMarks[stu.id]) nextMarks[stu.id] = {};
          nextMarks[stu.id][activeSubject.id] = clamped;
        }
      }
    });

    const updatedExam: ExamConfig = {
      ...exam,
      marks: nextMarks,
    };

    onUpdateExam(updatedExam);
    showToast(`Successfully saved marks for ${activeSubject.subjectName} (${classStudents.length} students).`);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Award className="h-5 w-5 text-indigo-600" />
              Exam Mark Entry ({activeSubject?.subjectName ?? 'Select Subject'})
            </h2>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? 'Admin: Enter or update marks for any class and subject in this examination.'
                : `Teacher Portal: Enter marks for your assigned subject (${currentTeacher?.name ?? 'Faculty'}).`}
            </p>
          </div>
          {toastMsg && (
            <div className="inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 border border-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              {toastMsg}
            </div>
          )}
        </div>

        {/* Filters bar */}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Select Class *</label>
            <select
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setLocalMarks({});
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
            >
              {eligibleClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} ({cls.department})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Select Subject / Paper *</label>
            <select
              value={selectedSubjectId}
              onChange={(e) => {
                setSelectedSubjectId(e.target.value);
                // Load existing marks into local state
                const subId = e.target.value;
                const marksMap = exam.marks ?? {};
                const nextLocal: Record<string, string> = {};
                Object.entries(marksMap).forEach(([stuId, subDict]) => {
                  if (subDict && typeof subDict[subId] === 'number') {
                    nextLocal[stuId] = String(subDict[subId]);
                  }
                });
                setLocalMarks(nextLocal);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
            >
              {availableSubjects.length === 0 ? (
                <option value="">No subjects available</option>
              ) : (
                availableSubjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.subjectName} ({sub.subjectCode || 'No Code'}) · Full: {sub.fullMarks ?? 100}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3 flex-1 text-xs">
              <span className="text-slate-500 block">Full Marks</span>
              <strong className="font-mono text-sm text-slate-900">{activeSubject?.fullMarks ?? 100}</strong>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3 flex-1 text-xs">
              <span className="text-slate-500 block">Pass Marks</span>
              <strong className="font-mono text-sm text-emerald-700">{activeSubject?.passMarks ?? 33}</strong>
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                // Populate all empty with 0 or mock
                const next = { ...localMarks };
                classStudents.forEach((s) => {
                  if (next[s.id] === undefined) next[s.id] = '';
                });
                setLocalMarks(next);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Reset / Clear Inputs
            </button>
          </div>
        </div>

        {/* Students Mark Entry Form */}
        <form onSubmit={handleSaveMarks} className="mt-6 space-y-4">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700">
                <tr>
                  <th className="px-4 py-3">Roll</th>
                  <th className="px-4 py-3">Student ID &amp; Name</th>
                  <th className="px-4 py-3">Section</th>
                  <th className="px-4 py-3 text-center">Marks Obtained (Max: {activeSubject?.fullMarks ?? 100})</th>
                  <th className="px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {classStudents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-xs text-slate-500">
                      No active students found in this class.
                    </td>
                  </tr>
                ) : (
                  classStudents.map((stu) => {
                    const currentVal = localMarks[stu.id] ?? (exam.marks?.[stu.id]?.[activeSubject?.id ?? ''] !== undefined ? String(exam.marks[stu.id][activeSubject!.id]) : '');
                    const numVal = Number(currentVal);
                    const passMark = activeSubject?.passMarks ?? 33;
                    const hasEntered = currentVal.trim() !== '' && !isNaN(numVal);
                    const isPassed = hasEntered && numVal >= passMark;

                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 font-mono text-xs font-bold text-slate-800">
                          {stu.rollNo}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{stu.name}</p>
                          <p className="font-mono text-xs text-slate-500">{stu.studentCode}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          Sec {stu.section}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input
                            type="number"
                            min={0}
                            max={activeSubject?.fullMarks ?? 100}
                            value={currentVal}
                            onChange={(e) => handleMarkChange(stu.id, e.target.value)}
                            placeholder="e.g. 75"
                            className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-center font-mono text-sm font-bold text-slate-900 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>
                        <td className="px-4 py-3 text-center">
                          {!hasEntered ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                              Pending
                            </span>
                          ) : isPassed ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" /> Pass ({numVal})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                              <AlertCircle className="h-3 w-3" /> Fail ({numVal})
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 shadow-xs"
            >
              <Save className="h-4 w-4" />
              Save Marks &amp; Update Record
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
