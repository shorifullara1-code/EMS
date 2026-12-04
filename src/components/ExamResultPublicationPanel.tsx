import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  Printer,
  Send,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  AttendanceRecord,
  CollegeClass,
  CollegeSettings,
  ExamConfig,
  Student,
  Teacher,
} from '../types/college';
import {
  computeGroupStudentResults,
  computeInstitutionAtAGlance,
  computeTeacherWiseAnalytics,
} from '../utils/examResults';
import { formatCurrentTime } from '../utils/formatters';
import { AcademicTranscriptCard } from './AcademicTranscriptCard';
import {
  InstitutionAtAGlanceReport,
  MeritAndFailedListReport,
  SectionSummaryReport,
  TabulationSheetReport,
  TeacherWiseResultReport,
} from './ExamReportViews';

interface ExamResultPublicationPanelProps {
  exam: ExamConfig;
  exams?: ExamConfig[];
  availableYears?: string[];
  selectedYear?: string;
  onSelectYear?: (year: string) => void;
  onSelectExam?: (examId: string) => void;
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  students: Student[];
  settings: CollegeSettings;
  teachers?: Teacher[];
  attendance?: AttendanceRecord[];
  onUpdateExam: (exam: ExamConfig) => void;
}

type ReportType =
  | 'results'
  | 'toplist'
  | 'summary'
  | 'institution'
  | 'tabulation'
  | 'teacher';

interface GeneratedSheetCriteria {
  year: string;
  examId: string;
  classId: string;
  section: string;
  teacherId: string;
}

export function ExamResultPublicationPanel({
  exam,
  exams,
  availableYears,
  selectedYear,
  onSelectYear,
  onSelectExam,
  classes,
  classMap,
  students,
  settings,
  teachers = [],
  attendance = [],
  onUpdateExam,
}: ExamResultPublicationPanelProps) {
  const allExams = useMemo(
    () => (exams && exams.length > 0 ? exams : [exam]),
    [exams, exam]
  );

  const yearsList = useMemo(() => {
    if (availableYears && availableYears.length > 0) return availableYears;
    const set = new Set<string>();
    if (settings.academicSession) set.add(settings.academicSession);
    allExams.forEach((ex) => {
      if (ex.academicYear) set.add(ex.academicYear);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [availableYears, allExams, settings.academicSession]);

  const [activeReport, setActiveReport] = useState<ReportType>('results');
  const [draftYear, setDraftYear] = useState<string>(
    selectedYear || exam.academicYear || yearsList[0] || 'ALL'
  );
  const [draftExamId, setDraftExamId] = useState<string>(exam.id);

  // Sync draftYear / draftExamId when parent header changes
  useEffect(() => {
    if (selectedYear !== undefined) {
      setDraftYear(selectedYear);
    }
  }, [selectedYear]);

  useEffect(() => {
    setDraftExamId(exam.id);
  }, [exam.id]);

  const yearFilteredExams = useMemo(() => {
    if (draftYear === 'ALL') return allExams;
    return allExams.filter((ex) => ex.academicYear === draftYear);
  }, [allExams, draftYear]);

  const draftExam = useMemo(() => {
    return (
      yearFilteredExams.find((ex) => ex.id === draftExamId) ??
      yearFilteredExams[0] ??
      exam
    );
  }, [yearFilteredExams, draftExamId, exam]);

  const eligibleClasses = useMemo(() => {
    if (!draftExam || draftExam.classIds.length === 0) return classes;
    return classes.filter((c) => draftExam.classIds.includes(c.id));
  }, [draftExam, classes]);

  const [draftClassId, setDraftClassId] = useState<string>(
    eligibleClasses[0]?.id ?? classes[0]?.id ?? ''
  );
  const [draftSection, setDraftSection] = useState<string>('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('ALL');
  const [draftTeacherId, setDraftTeacherId] = useState<string>(
    teachers[0]?.id ?? ''
  );
  const [generatedCriteria, setGeneratedCriteria] =
    useState<GeneratedSheetCriteria | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  // Keep draftClassId valid when exam changes
  useEffect(() => {
    if (
      eligibleClasses.length > 0 &&
      !eligibleClasses.some((c) => c.id === draftClassId)
    ) {
      setDraftClassId(eligibleClasses[0].id);
      setDraftSection('ALL');
      setSelectedStudentId('ALL');
    }
  }, [eligibleClasses, draftClassId]);

  const activeDraftClass = classMap.get(draftClassId);

  const availableSections = useMemo(() => {
    const secSet = new Set<string>(activeDraftClass?.sections ?? []);
    students.forEach((s) => {
      if (s.classId === draftClassId && s.status === 'active' && s.section) {
        secSet.add(s.section);
      }
    });
    return Array.from(secSet);
  }, [activeDraftClass, students, draftClassId]);

  // Committed exam & criteria used to generate the sheet
  const committedExam = useMemo(() => {
    if (!generatedCriteria) return draftExam;
    return (
      allExams.find((ex) => ex.id === generatedCriteria.examId) ?? draftExam
    );
  }, [allExams, generatedCriteria, draftExam]);

  const committedClassId = generatedCriteria?.classId ?? draftClassId;
  const committedSection = generatedCriteria?.section ?? draftSection;
  const committedTeacherId = generatedCriteria?.teacherId ?? draftTeacherId;

  const isDirty = useMemo(() => {
    if (!generatedCriteria) return true;
    if (generatedCriteria.year !== draftYear) return true;
    if (generatedCriteria.examId !== (draftExam?.id ?? '')) return true;
    if (
      activeReport !== 'institution' &&
      activeReport !== 'teacher' &&
      (generatedCriteria.classId !== draftClassId ||
        generatedCriteria.section !== draftSection)
    ) {
      return true;
    }
    if (
      activeReport === 'teacher' &&
      generatedCriteria.teacherId !== draftTeacherId
    ) {
      return true;
    }
    return false;
  }, [
    generatedCriteria,
    draftYear,
    draftExam,
    activeReport,
    draftClassId,
    draftSection,
    draftTeacherId,
  ]);

  const handleYearChange = (yr: string) => {
    setDraftYear(yr);
    onSelectYear?.(yr);
    const matching =
      yr === 'ALL' ? allExams : allExams.filter((ex) => ex.academicYear === yr);
    const nextExamId = matching[0]?.id ?? '';
    setDraftExamId(nextExamId);
    if (nextExamId) {
      onSelectExam?.(nextExamId);
    }
  };

  const handleExamChange = (exId: string) => {
    setDraftExamId(exId);
    onSelectExam?.(exId);
  };

  const handleGenerateSheet = () => {
    if (!draftExam) return;
    if (
      activeReport !== 'institution' &&
      activeReport !== 'teacher' &&
      !draftClassId
    ) {
      return;
    }
    setGeneratedCriteria({
      year: draftYear,
      examId: draftExam.id,
      classId: draftClassId,
      section: draftSection,
      teacherId: draftTeacherId,
    });
    setSelectedStudentId('ALL');
  };

  const scopedStudents = useMemo(() => {
    return students
      .filter(
        (s) =>
          s.classId === committedClassId &&
          s.status === 'active' &&
          (committedSection === 'ALL' || s.section === committedSection)
      )
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, committedClassId, committedSection]);

  const groupComputed = useMemo(
    () => computeGroupStudentResults(committedExam, scopedStudents),
    [committedExam, scopedStudents]
  );

  const institutionComputed = useMemo(
    () => computeInstitutionAtAGlance(committedExam, classes, students),
    [committedExam, classes, students]
  );

  const activeTeacher = useMemo(
    () =>
      teachers.find((t) => t.id === committedTeacherId) ?? teachers[0] ?? null,
    [teachers, committedTeacherId]
  );

  const teacherRows = useMemo(() => {
    if (!activeTeacher) return [];
    return computeTeacherWiseAnalytics(
      committedExam,
      classes,
      students,
      activeTeacher
    );
  }, [committedExam, classes, students, activeTeacher]);

  const transcriptResults = useMemo(() => {
    if (selectedStudentId === 'ALL') return groupComputed.results;
    return groupComputed.results.filter(
      (r) => r.student.id === selectedStudentId
    );
  }, [groupComputed.results, selectedStudentId]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  const togglePublish = () => {
    const nextPublished = !draftExam.isPublished;
    const nextExam: ExamConfig = {
      ...draftExam,
      isPublished: nextPublished,
      publishedAt: nextPublished ? formatCurrentTime() : undefined,
    };
    onUpdateExam(nextExam);
    showToast(
      nextPublished
        ? `Published results for "${draftExam.name}" (${draftExam.academicYear}) successfully. Students can now view their Academic Transcripts.`
        : `Unpublished results for "${draftExam.name}" (${draftExam.academicYear}).`
    );
  };

  const handlePrint = () => {
    window.print();
  };

  const committedClassObj = classMap.get(committedClassId);
  const classLabel = committedClassObj?.name ?? 'All Classes';
  const sectionLabel =
    committedSection === 'ALL'
      ? 'All Sections'
      : `Section ${committedSection}`;

  const needsClassFilter =
    activeReport !== 'institution' && activeReport !== 'teacher';

  const draftClassLabel = activeDraftClass?.name ?? 'No Class Selected';
  const draftSectionLabel =
    draftSection === 'ALL' ? 'All Sections' : `Section ${draftSection}`;
  const draftTeacherObj =
    teachers.find((t) => t.id === draftTeacherId) ?? teachers[0] ?? null;

  return (
    <div className="space-y-5">
      {toastMsg && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toastMsg}
        </div>
      )}

      {/* Publication Control Card (Hidden on Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex h-3 w-3 rounded-full ${
                draftExam.isPublished
                  ? 'bg-emerald-500 animate-pulse'
                  : 'bg-amber-500'
              }`}
            />
            <h2 className="text-base font-bold text-slate-900">
              Result Publication Status:{' '}
              {draftExam.isPublished ? 'PUBLISHED & ACTIVE' : 'DRAFT / UNPUBLISHED'}
            </h2>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
              {draftExam.academicYear} · {draftExam.name}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {draftExam.isPublished
              ? `Published on ${
                  draftExam.publishedAt || 'recently'
                } for ${
                  eligibleClasses.length === classes.length
                    ? 'All Classes'
                    : eligibleClasses.map((c) => c.name).join(', ')
                }. Students can view and print their official Academic Transcripts.`
              : 'Select Year & Exam below and publish results once all teacher mark entries are verified.'}
          </p>
        </div>

        <button
          type="button"
          onClick={togglePublish}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors shrink-0 ${
            draftExam.isPublished
              ? 'bg-amber-600 hover:bg-amber-700'
              : 'bg-emerald-600 hover:bg-emerald-700'
          }`}
        >
          <Send className="h-4 w-4" />
          {draftExam.isPublished ? 'Unpublish Results' : 'Publish Result Now'}
        </button>
      </div>

      {/* Report Selector & Year -> Exam -> Class -> Generate Toolbar (Hidden on Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        {/* Step 1: Choose Sheet / Report Format */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'results', label: 'Academic Transcript', icon: Award },
              { id: 'toplist', label: 'Merit & Failed List', icon: Users },
              { id: 'summary', label: 'Section Result Summary', icon: TrendingUp },
              {
                id: 'institution',
                label: 'Institution At-a-Glance',
                icon: BarChart3,
              },
              {
                id: 'tabulation',
                label: 'Tabulation Sheet',
                icon: FileSpreadsheet,
              },
              { id: 'teacher', label: 'Teacher-Wise Result', icon: UserCheck },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeReport === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveReport(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#0e2d52] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Step 2: Select Year, Exam, Class, Section -> Generate Sheet */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
            {/* Academic Year */}
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                <Calendar className="h-3 w-3 text-indigo-600" />
                1. Academic Year *
              </label>
              <select
                value={draftYear}
                onChange={(e) => handleYearChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900"
              >
                <option value="ALL">All Years</option>
                {yearsList.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            {/* Examination */}
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                <GraduationCap className="h-3 w-3 text-indigo-600" />
                2. Examination *
              </label>
              <select
                value={draftExam?.id ?? ''}
                onChange={(e) => handleExamChange(e.target.value)}
                disabled={yearFilteredExams.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 disabled:bg-slate-100"
              >
                {yearFilteredExams.length === 0 ? (
                  <option value="">No exam in {draftYear}</option>
                ) : (
                  yearFilteredExams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.academicYear})
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Class */}
            {needsClassFilter ? (
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                  <Layers className="h-3 w-3 text-indigo-600" />
                  3. Select Class *
                </label>
                <select
                  value={draftClassId}
                  onChange={(e) => {
                    setDraftClassId(e.target.value);
                    setDraftSection('ALL');
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                >
                  {eligibleClasses.length === 0 ? (
                    <option value="">No classes available</option>
                  ) : (
                    eligibleClasses.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.department})
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : activeReport === 'teacher' ? (
              <div className="lg:col-span-2">
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                  <UserCheck className="h-3 w-3 text-indigo-600" />
                  3. Select Teacher *
                </label>
                <select
                  value={draftTeacherId}
                  onChange={(e) => setDraftTeacherId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                >
                  {teachers.length === 0 ? (
                    <option value="">No active teachers found</option>
                  ) : (
                    teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.teacherCode}) — {t.subject}
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : (
              <div className="lg:col-span-2">
                <label className="mb-1 block text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                  3. Institution Scope
                </label>
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
                  All Active Classes &amp; Sections ({eligibleClasses.length}{' '}
                  Classes)
                </div>
              </div>
            )}

            {/* Section (when Class filter shown) */}
            {needsClassFilter && (
              <div>
                <label className="mb-1 block text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                  4. Section
                </label>
                <select
                  value={draftSection}
                  onChange={(e) => setDraftSection(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                >
                  <option value="ALL">All Sections</option>
                  {availableSections.map((sec) => (
                    <option key={sec} value={sec}>
                      Section {sec}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Generate & Print Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateSheet}
                disabled={
                  yearFilteredExams.length === 0 ||
                  (needsClassFilter && !draftClassId)
                }
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:bg-slate-300 ${
                  isDirty
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {generatedCriteria
                  ? isDirty
                    ? 'Generate Sheet'
                    : 'Regenerate'
                  : 'Generate Sheet'}
              </button>
            </div>
          </div>

          {/* Generated Active Bar + Student Quick Filter + Print */}
          {generatedCriteria && !isDirty && (
            <div className="flex flex-col justify-between gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Generated
                </span>
                <span>
                  Year: <strong className="font-mono">{committedExam.academicYear}</strong>
                </span>
                <span>·</span>
                <span>
                  Exam: <strong>{committedExam.name}</strong>
                </span>
                {needsClassFilter && (
                  <>
                    <span>·</span>
                    <span>
                      Class: <strong>{classLabel}</strong> ({sectionLabel})
                    </span>
                  </>
                )}

                {activeReport === 'results' && (
                  <div className="ml-2 flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Filter Student:
                    </span>
                    <select
                      value={selectedStudentId}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 max-w-[220px]"
                    >
                      <option value="ALL">
                        All Students ({groupComputed.results.length})
                      </option>
                      {groupComputed.results.map((res) => (
                        <option key={res.student.id} value={res.student.id}>
                          Roll {res.student.rollNo} — {res.student.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeReport === 'tabulation' && (
                  <span className="hidden md:inline-block rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600">
                    Tip: Choose <strong>Landscape</strong> in print dialog
                  </span>
                )}
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0e2d52] px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shadow-xs"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Sheet
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Prompt Card Before Generation OR When Year/Exam/Class Changed */}
      {!generatedCriteria || isDirty ? (
        <div className="no-print rounded-2xl border-2 border-dashed border-indigo-200 bg-white px-6 py-14 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <FileText className="h-6 w-6" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h3 className="text-base font-bold text-slate-900">
              {generatedCriteria
                ? 'Selection Updated — Ready to Regenerate Sheet'
                : 'Select Year, Exam & Class to Generate Sheet'}
            </h3>
            <p className="text-xs text-slate-500">
              Current selection: Year{' '}
              <strong className="font-mono text-slate-800">
                {draftYear === 'ALL' ? draftExam.academicYear : draftYear}
              </strong>{' '}
              · Exam{' '}
              <strong className="text-slate-800">
                {draftExam?.name ?? 'None'}
              </strong>
              {needsClassFilter ? (
                <>
                  {' '}
                  · Class <strong className="text-slate-800">{draftClassLabel}</strong> (
                  {draftSectionLabel})
                </>
              ) : activeReport === 'teacher' && draftTeacherObj ? (
                <>
                  {' '}
                  · Teacher{' '}
                  <strong className="text-slate-800">{draftTeacherObj.name}</strong>
                </>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateSheet}
            disabled={
              yearFilteredExams.length === 0 || (needsClassFilter && !draftClassId)
            }
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Sparkles className="h-4 w-4" />
            Generate{' '}
            {activeReport === 'tabulation'
              ? 'Tabulation Sheet'
              : activeReport === 'results'
              ? 'Academic Transcripts'
              : activeReport === 'toplist'
              ? 'Merit & Failed List'
              : activeReport === 'summary'
              ? 'Result Summary'
              : activeReport === 'institution'
              ? 'At-a-Glance Result'
              : 'Teacher-Wise Result'}
          </button>
        </div>
      ) : (
        /* Printable Report Canvas */
        <div
          className={
            activeReport === 'results'
              ? 'space-y-8 print:space-y-0'
              : 'rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xs print:border-none print:shadow-none print:p-0'
          }
        >
          {activeReport === 'results' && (
            <>
              {transcriptResults.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
                  No active students found in {classLabel} ({sectionLabel}).
                </div>
              ) : (
                transcriptResults.map((res, idx) => (
                  <AcademicTranscriptCard
                    key={res.student.id}
                    result={res}
                    exam={committedExam}
                    classObj={classMap.get(res.student.classId)}
                    settings={settings}
                    highestBySubject={groupComputed.highestBySubject}
                    attendanceRecords={attendance}
                    pageBreakAfter={idx < transcriptResults.length - 1}
                  />
                ))
              )}
            </>
          )}

          {activeReport === 'toplist' && (
            <MeritAndFailedListReport
              settings={settings}
              exam={committedExam}
              classLabel={classLabel}
              sectionLabel={sectionLabel}
              meritList={groupComputed.meritList}
              failedAndAbsentList={groupComputed.failedAndAbsentList}
            />
          )}

          {activeReport === 'summary' && (
            <SectionSummaryReport
              settings={settings}
              exam={committedExam}
              classLabel={classLabel}
              sectionLabel={sectionLabel}
              summary={groupComputed.summary}
              subjectAnalytics={groupComputed.subjectAnalytics}
            />
          )}

          {activeReport === 'institution' && (
            <InstitutionAtAGlanceReport
              settings={settings}
              exam={committedExam}
              overall={institutionComputed.overall}
              rows={institutionComputed.rows}
            />
          )}

          {activeReport === 'tabulation' && (
            <TabulationSheetReport
              settings={settings}
              exam={committedExam}
              classLabel={classLabel}
              sectionLabel={sectionLabel}
              results={groupComputed.results}
              summary={groupComputed.summary}
              highestBySubject={groupComputed.highestBySubject}
              lowestBySubject={groupComputed.lowestBySubject}
              averageBySubject={groupComputed.averageBySubject}
            />
          )}

          {activeReport === 'teacher' && (
            <TeacherWiseResultReport
              settings={settings}
              exam={committedExam}
              teacher={activeTeacher}
              rows={teacherRows}
            />
          )}
        </div>
      )}
    </div>
  );
}
