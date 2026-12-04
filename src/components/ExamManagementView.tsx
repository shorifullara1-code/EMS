import { useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  DoorOpen,
  Edit3,
  FileSignature,
  GraduationCap,
  IdCard,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  AttendanceRecord,
  CollegeClass,
  CollegeSettings,
  ExamConfig,
  ExamSubjectSchedule,
  Student,
} from '../types/college';
import { generateId } from '../utils/formatters';
import { ExamAdmitCardsPanel } from './ExamAdmitCardsPanel';
import { ExamSeatPlanPanel } from './ExamSeatPlanPanel';
import { ExamSignatureSheetPanel } from './ExamSignatureSheetPanel';
import { ExamMarksEntryPanel } from './ExamMarksEntryPanel';
import { ExamResultPublicationPanel } from './ExamResultPublicationPanel';
import { Teacher } from '../types/college';
import { Award, TrendingUp } from 'lucide-react';

interface ExamManagementViewProps {
  exams: ExamConfig[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  students: Student[];
  studentMap: Map<string, Student>;
  settings: CollegeSettings;
  teachers?: Teacher[];
  attendance?: AttendanceRecord[];
  currentTeacher?: Teacher | null;
  isAdmin: boolean;
  onSaveExam: (exam: ExamConfig) => void;
  onDeleteExam: (examId: string) => void;
}

type ExamSubTab = 'admit' | 'seat' | 'signature' | 'marks' | 'results' | 'setup';

export function ExamManagementView({
  exams,
  classes,
  classMap,
  students,
  studentMap,
  settings,
  teachers = [],
  attendance = [],
  currentTeacher = null,
  isAdmin,
  onSaveExam,
  onDeleteExam,
}: ExamManagementViewProps) {
  const availableYears = useMemo(() => {
    const yearSet = new Set<string>();
    if (settings.academicSession) yearSet.add(settings.academicSession);
    exams.forEach((ex) => {
      if (ex.academicYear) yearSet.add(ex.academicYear);
    });
    students.forEach((stu) => {
      if (stu.session) yearSet.add(stu.session);
    });
    return Array.from(yearSet).sort((a, b) => b.localeCompare(a));
  }, [exams, students, settings.academicSession]);

  const [selectedYear, setSelectedYear] = useState<string>(
    exams[0]?.academicYear || settings.academicSession || 'ALL'
  );
  const [selectedExamId, setSelectedExamId] = useState<string>(exams[0]?.id ?? '');
  const [activeSubTab, setActiveSubTab] = useState<ExamSubTab>('admit');
  const [toastMsg, setToastMsg] = useState('');

  // Create / Edit Exam Modal
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examName, setExamName] = useState('');
  const [academicYear, setAcademicYear] = useState(settings.academicSession || '2026-2027');
  const [targetClassIds, setTargetClassIds] = useState<string[]>([]);
  const [instructions, setInstructions] = useState(
    '1. Examinees must bring this Admit Card and College ID Card to every examination. 2. Enter the exam hall 15 minutes before the scheduled time.'
  );
  const [subjectRows, setSubjectRows] = useState<ExamSubjectSchedule[]>([]);

  // Inline quick add subject row inside Setup Tab
  const [newSubName, setNewSubName] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubDate, setNewSubDate] = useState('2026-12-12');
  const [newSubStart, setNewSubStart] = useState('10:00 AM');
  const [newSubEnd, setNewSubEnd] = useState('01:00 PM');
  const [newSubMarks, setNewSubMarks] = useState<number>(100);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  const yearExams = useMemo(() => {
    if (selectedYear === 'ALL') return exams;
    return exams.filter((ex) => ex.academicYear === selectedYear);
  }, [exams, selectedYear]);

  const activeExam = useMemo(() => {
    if (selectedYear !== 'ALL') {
      return yearExams.find((ex) => ex.id === selectedExamId) ?? yearExams[0] ?? null;
    }
    return exams.find((ex) => ex.id === selectedExamId) ?? exams[0] ?? null;
  }, [selectedYear, yearExams, exams, selectedExamId]);

  const handleSelectYear = (year: string) => {
    setSelectedYear(year);
    const matching =
      year === 'ALL' ? exams : exams.filter((ex) => ex.academicYear === year);
    setSelectedExamId(matching[0]?.id ?? '');
  };

  const openCreateExamModal = () => {
    setEditingExamId(null);
    setExamName('');
    setAcademicYear(
      selectedYear !== 'ALL'
        ? selectedYear
        : settings.academicSession || '2026-2027'
    );
    setTargetClassIds(classes[0]?.id ? [classes[0].id] : []);
    setInstructions(
      '1. Examinees must bring this Admit Card and College ID Card to every examination. 2. Enter the exam hall 15 minutes before the scheduled time.'
    );
    setSubjectRows([
      {
        id: generateId('sub'),
        subjectName: 'Bangla 1st Paper',
        subjectCode: '101',
        examDate: '2026-12-10',
        startTime: '10:00 AM',
        endTime: '01:00 PM',
        fullMarks: 100,
      },
      {
        id: generateId('sub'),
        subjectName: 'English 1st Paper',
        subjectCode: '107',
        examDate: '2026-12-13',
        startTime: '10:00 AM',
        endTime: '01:00 PM',
        fullMarks: 100,
      },
    ]);
    setExamModalOpen(true);
  };

  const openEditExamModal = (exam: ExamConfig) => {
    setEditingExamId(exam.id);
    setExamName(exam.name);
    setAcademicYear(exam.academicYear);
    setTargetClassIds(exam.classIds);
    setInstructions(exam.instructions || '');
    setSubjectRows(exam.subjects.map((s) => ({ ...s })));
    setExamModalOpen(true);
  };

  const toggleTargetClass = (classId: string) => {
    setTargetClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const addModalSubjectRow = () => {
    setSubjectRows((prev) => [
      ...prev,
      {
        id: generateId('sub'),
        subjectName: '',
        subjectCode: '',
        examDate: '2026-12-15',
        startTime: '10:00 AM',
        endTime: '01:00 PM',
        fullMarks: 100,
      },
    ]);
  };

  const updateModalSubjectRow = (
    id: string,
    patch: Partial<ExamSubjectSchedule>
  ) => {
    setSubjectRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const removeModalSubjectRow = (id: string) => {
    setSubjectRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleExamModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examName.trim()) return;

    const existing = editingExamId
      ? exams.find((ex) => ex.id === editingExamId)
      : undefined;

    const cleanedSubjects = subjectRows
      .filter((s) => s.subjectName.trim().length > 0)
      .map((s) => ({
        ...s,
        subjectName: s.subjectName.trim(),
        subjectCode: s.subjectCode?.trim() || undefined,
      }));

    const nextExam: ExamConfig = {
      id: existing?.id ?? generateId('exam'),
      name: examName.trim(),
      academicYear: academicYear.trim() || '2026-2027',
      classIds: targetClassIds,
      subjects: cleanedSubjects,
      rooms: existing?.rooms ?? [],
      instructions: instructions.trim() || undefined,
      createdAt: existing?.createdAt ?? '2026-12-01',
    };

    onSaveExam(nextExam);
    setSelectedExamId(nextExam.id);
    setExamModalOpen(false);
    showToast(
      editingExamId
        ? `Updated exam "${nextExam.name}".`
        : `Created exam "${nextExam.name}". Now assign rooms in Seat Plan or print Admit Cards.`
    );
  };

  const handleQuickAddSubjectInSetup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam || !newSubName.trim()) return;
    const nextSubject: ExamSubjectSchedule = {
      id: generateId('sub'),
      subjectName: newSubName.trim(),
      subjectCode: newSubCode.trim() || undefined,
      examDate: newSubDate,
      startTime: newSubStart.trim() || '10:00 AM',
      endTime: newSubEnd.trim() || '01:00 PM',
      fullMarks: Number(newSubMarks) || 100,
    };
    onSaveExam({
      ...activeExam,
      subjects: [...activeExam.subjects, nextSubject],
    });
    setNewSubName('');
    setNewSubCode('');
    showToast(`Added "${nextSubject.subjectName}" to ${activeExam.name}.`);
  };

  const handleDeleteSubjectInSetup = (subjectId: string) => {
    if (!activeExam) return;
    onSaveExam({
      ...activeExam,
      subjects: activeExam.subjects.filter((s) => s.id !== subjectId),
    });
    showToast('Removed subject from exam schedule.');
  };

  const totalSeatedCount = useMemo(() => {
    if (!activeExam) return 0;
    return activeExam.rooms.reduce((sum, r) => sum + r.allocations.length, 0);
  }, [activeExam]);

  return (
    <div className="space-y-5">
      {/* Page Header & Exam Selector (Hidden on Print) */}
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Exams, Admit Cards, Seat Plan &amp; Signature Sheets
          </h1>
          <p className="text-sm text-slate-500">
            Assign exam schedules &amp; rooms, print Admit Cards with timetable, generate Seat Plans, and print Room &amp; Subject-wise Signature Sheets
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateExamModal}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Assign New Exam
        </button>
      </div>

      {toastMsg && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toastMsg}
        </div>
      )}

      {/* Active Year & Exam Picker + Sub-Tabs Bar (Hidden on Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <GraduationCap className="h-5 w-5" />
            </span>

            <div className="w-40 shrink-0">
              <label className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Academic Year
              </label>
              <select
                value={selectedYear}
                onChange={(e) => handleSelectYear(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm font-bold text-slate-900"
              >
                <option value="ALL">All Years</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0 flex-1 max-w-md">
              <label className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Selected Examination
              </label>
              <select
                value={activeExam?.id ?? ''}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold text-slate-900"
              >
                {yearExams.length === 0 ? (
                  <option value="">
                    {exams.length === 0
                      ? 'No exams created yet'
                      : `No exams in ${selectedYear}`}
                  </option>
                ) : (
                  yearExams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.academicYear})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {activeExam && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                Subjects:{' '}
                <strong className="font-mono text-slate-900">
                  {activeExam.subjects.length}
                </strong>{' '}
                · Rooms:{' '}
                <strong className="font-mono text-slate-900">
                  {activeExam.rooms.length}
                </strong>{' '}
                · Seated:{' '}
                <strong className="font-mono text-emerald-700">
                  {totalSeatedCount}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => openEditExamModal(activeExam)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Exam
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteExam(activeExam.id);
                  showToast(`Deleted exam "${activeExam.name}".`);
                }}
                className="rounded-lg border border-slate-200 p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                aria-label="Delete selected exam"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Sub-Navigation Pills */}
        {activeExam && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
            {(
              [
                {
                  id: 'admit',
                  label: 'Admit Cards',
                  icon: IdCard,
                },
                {
                  id: 'seat',
                  label: 'Seat Plan',
                  icon: DoorOpen,
                },
                {
                  id: 'signature',
                  label: 'Signature Sheet',
                  icon: FileSignature,
                },
                {
                  id: 'marks',
                  label: 'Mark Entry',
                  icon: Award,
                },
                {
                  id: 'results',
                  label: 'Results & Publication',
                  icon: TrendingUp,
                },
                {
                  id: 'setup',
                  label: 'Exam & Subjects Setup',
                  icon: CalendarDays,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id as ExamSubTab)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Active Sub-Tab Body */}
      {!activeExam ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center px-4">
          <GraduationCap className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-base font-semibold text-slate-800">
            {exams.length === 0
              ? 'No Examination Created Yet'
              : `No Examination Found for Year ${selectedYear}`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {exams.length === 0
              ? 'Click "Assign New Exam" to set up exam subjects, room seat plans, admit cards, and signature sheets.'
              : 'Create a new exam for this academic year or switch Academic Year above.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {exams.length > 0 && selectedYear !== 'ALL' && (
              <button
                type="button"
                onClick={() => handleSelectYear('ALL')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Show All Years
              </button>
            )}
            <button
              type="button"
              onClick={openCreateExamModal}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              {exams.length === 0 ? 'Create First Exam' : `Create Exam (${selectedYear})`}
            </button>
          </div>
        </div>
      ) : activeSubTab === 'admit' ? (
        <ExamAdmitCardsPanel
          exam={activeExam}
          classes={classes}
          classMap={classMap}
          students={students}
          settings={settings}
        />
      ) : activeSubTab === 'seat' ? (
        <ExamSeatPlanPanel
          exam={activeExam}
          classes={classes}
          classMap={classMap}
          students={students}
          settings={settings}
          onUpdateExam={onSaveExam}
        />
      ) : activeSubTab === 'signature' ? (
        <ExamSignatureSheetPanel
          exam={activeExam}
          classes={classes}
          classMap={classMap}
          studentMap={studentMap}
          settings={settings}
        />
      ) : activeSubTab === 'marks' ? (
        <ExamMarksEntryPanel
          exam={activeExam}
          classes={classes}
          classMap={classMap}
          students={students}
          teachers={teachers}
          currentTeacher={currentTeacher}
          isAdmin={isAdmin}
          onUpdateExam={onSaveExam}
        />
      ) : activeSubTab === 'results' ? (
        <ExamResultPublicationPanel
          exam={activeExam}
          exams={exams}
          availableYears={availableYears}
          selectedYear={selectedYear}
          onSelectYear={handleSelectYear}
          onSelectExam={setSelectedExamId}
          classes={classes}
          classMap={classMap}
          students={students}
          settings={settings}
          teachers={teachers}
          attendance={attendance}
          onUpdateExam={onSaveExam}
        />
      ) : (
        /* Sub-Tab 4: Exam & Subjects Schedule Setup */
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Assigned Exam Subjects &amp; Schedule ({activeExam.subjects.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Every subject added here appears at the bottom of the Admit Card AND in the Room-wise Signature Sheet dropdown
                </p>
              </div>
              <button
                type="button"
                onClick={() => openEditExamModal(activeExam)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Exam Classes &amp; Instructions
              </button>
            </div>

            {/* Quick Add Subject Form */}
            <form
              onSubmit={handleQuickAddSubjectInSetup}
              className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-4 sm:grid-cols-2 lg:grid-cols-6"
            >
              <div className="lg:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Subject / Paper Name *
                </label>
                <input
                  type="text"
                  required
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  placeholder="e.g. Chemistry 1st Paper"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Code
                </label>
                <input
                  type="text"
                  value={newSubCode}
                  onChange={(e) => setNewSubCode(e.target.value)}
                  placeholder="176"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Exam Date *
                </label>
                <input
                  type="date"
                  required
                  value={newSubDate}
                  onChange={(e) => setNewSubDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Start – End Time
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={newSubStart}
                    onChange={(e) => setNewSubStart(e.target.value)}
                    placeholder="10:00 AM"
                    className="w-1/2 rounded-lg border border-slate-200 bg-white px-2 py-2 font-mono text-xs text-slate-900"
                  />
                  <input
                    type="text"
                    value={newSubEnd}
                    onChange={(e) => setNewSubEnd(e.target.value)}
                    placeholder="01:00 PM"
                    className="w-1/2 rounded-lg border border-slate-200 bg-white px-2 py-2 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>
              <div className="flex items-end gap-2">
                <div className="w-20">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Marks
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={newSubMarks}
                    onChange={(e) => setNewSubMarks(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                >
                  + Add
                </button>
              </div>
            </form>

            {/* Subjects Table */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Subject Name</th>
                    <th className="px-4 py-3 text-center">Full Marks</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activeExam.subjects.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-xs text-slate-500"
                      >
                        No subjects assigned yet. Use the form above to add exam subjects.
                      </td>
                    </tr>
                  ) : (
                    [...activeExam.subjects]
                      .sort((a, b) => a.examDate.localeCompare(b.examDate))
                      .map((sub) => (
                        <tr key={sub.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                            {sub.examDate}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">
                            {sub.startTime} – {sub.endTime}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-700">
                            {sub.subjectCode || '—'}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {sub.subjectName}
                          </td>
                          <td className="px-4 py-3 text-center font-mono text-xs text-slate-700 tabular-nums">
                            {sub.fullMarks ?? '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteSubjectInSetup(sub.id)}
                              className="rounded-lg border border-slate-200 p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                              aria-label={`Remove ${sub.subjectName}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Target Classes Summary */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Target Classes:</span>{' '}
              {activeExam.classIds.length === 0
                ? 'All Classes'
                : activeExam.classIds
                    .map((id) => classMap.get(id)?.name ?? id)
                    .join(', ')}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Exam Modal */}
      {examModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Configure Examination"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingExamId ? 'Edit Exam & Subject Schedule' : 'Assign New Examination'}
                </h3>
                <p className="text-xs text-slate-500">
                  Set exam name, target classes, and assign subjects for Admit Cards &amp; Signature Sheets
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExamModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleExamModalSubmit}
              className="overflow-y-auto p-6 space-y-5"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Examination Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={examName}
                    onChange={(e) => setExamName(e.target.value)}
                    placeholder="e.g. Pre-Test / Year Final Examination 2026"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Academic Year *
                  </label>
                  <input
                    type="text"
                    required
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    placeholder="2026-2027"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              {/* Target Classes */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Eligible Classes (Leave unchecked for All Classes)
                </label>
                <div className="flex flex-wrap gap-2">
                  {classes.map((cls) => {
                    const checked = targetClassIds.includes(cls.id);
                    return (
                      <label
                        key={cls.id}
                        className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          checked
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTargetClass(cls.id)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                        />
                        <span>{cls.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Subject Schedule Rows */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                    Assigned Exam Subjects &amp; Schedule ({subjectRows.length})
                  </p>
                  <button
                    type="button"
                    onClick={addModalSubjectRow}
                    className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Subject Row
                  </button>
                </div>

                <div className="space-y-2">
                  {subjectRows.map((row) => (
                    <div
                      key={row.id}
                      className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-12 sm:items-center"
                    >
                      <input
                        type="text"
                        placeholder="Subject Name *"
                        value={row.subjectName}
                        onChange={(e) =>
                          updateModalSubjectRow(row.id, {
                            subjectName: e.target.value,
                          })
                        }
                        className="sm:col-span-4 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="Code"
                        value={row.subjectCode ?? ''}
                        onChange={(e) =>
                          updateModalSubjectRow(row.id, {
                            subjectCode: e.target.value,
                          })
                        }
                        className="sm:col-span-2 rounded-md border border-slate-200 px-2 py-1.5 font-mono text-xs text-slate-900"
                      />
                      <input
                        type="date"
                        value={row.examDate}
                        onChange={(e) =>
                          updateModalSubjectRow(row.id, {
                            examDate: e.target.value,
                          })
                        }
                        className="sm:col-span-2 rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="10:00 AM"
                        value={row.startTime}
                        onChange={(e) =>
                          updateModalSubjectRow(row.id, {
                            startTime: e.target.value,
                          })
                        }
                        className="sm:col-span-2 rounded-md border border-slate-200 px-2 py-1.5 font-mono text-xs text-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="01:00 PM"
                        value={row.endTime}
                        onChange={(e) =>
                          updateModalSubjectRow(row.id, {
                            endTime: e.target.value,
                          })
                        }
                        className="sm:col-span-1 rounded-md border border-slate-200 px-2 py-1.5 font-mono text-xs text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => removeModalSubjectRow(row.id)}
                        className="sm:col-span-1 flex items-center justify-center rounded-md border border-slate-200 p-1.5 text-rose-500 hover:bg-rose-50"
                        aria-label="Remove subject row"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Admit Card Instructions
                </label>
                <textarea
                  rows={2}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setExamModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  {editingExamId ? 'Update Exam' : 'Save Exam'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
