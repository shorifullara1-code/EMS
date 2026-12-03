import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Printer,
  Send,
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

export function ExamResultPublicationPanel({
  exam,
  classes,
  classMap,
  students,
  settings,
  teachers = [],
  attendance = [],
  onUpdateExam,
}: ExamResultPublicationPanelProps) {
  const [activeReport, setActiveReport] = useState<ReportType>('results');

  const eligibleClasses = useMemo(() => {
    if (exam.classIds.length === 0) return classes;
    return classes.filter((c) => exam.classIds.includes(c.id));
  }, [exam.classIds, classes]);

  const [selectedClassId, setSelectedClassId] = useState<string>(
    eligibleClasses[0]?.id ?? classes[0]?.id ?? ''
  );
  const [selectedSection, setSelectedSection] = useState<string>('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('ALL');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(
    teachers[0]?.id ?? ''
  );
  const [toastMsg, setToastMsg] = useState('');

  // Reset class if current exam excludes it
  useEffect(() => {
    if (
      eligibleClasses.length > 0 &&
      !eligibleClasses.some((c) => c.id === selectedClassId)
    ) {
      setSelectedClassId(eligibleClasses[0].id);
      setSelectedSection('ALL');
      setSelectedStudentId('ALL');
    }
  }, [eligibleClasses, selectedClassId]);

  const activeClass = classMap.get(selectedClassId);

  const availableSections = useMemo(() => {
    const secSet = new Set<string>(activeClass?.sections ?? []);
    students.forEach((s) => {
      if (s.classId === selectedClassId && s.status === 'active' && s.section) {
        secSet.add(s.section);
      }
    });
    return Array.from(secSet);
  }, [activeClass, students, selectedClassId]);

  const scopedStudents = useMemo(() => {
    return students
      .filter(
        (s) =>
          s.classId === selectedClassId &&
          s.status === 'active' &&
          (selectedSection === 'ALL' || s.section === selectedSection)
      )
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, selectedClassId, selectedSection]);

  const groupComputed = useMemo(
    () => computeGroupStudentResults(exam, scopedStudents),
    [exam, scopedStudents]
  );

  const institutionComputed = useMemo(
    () => computeInstitutionAtAGlance(exam, classes, students),
    [exam, classes, students]
  );

  const activeTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedTeacherId) ?? teachers[0] ?? null,
    [teachers, selectedTeacherId]
  );

  const teacherRows = useMemo(() => {
    if (!activeTeacher) return [];
    return computeTeacherWiseAnalytics(exam, classes, students, activeTeacher);
  }, [exam, classes, students, activeTeacher]);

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
    const nextPublished = !exam.isPublished;
    const nextExam: ExamConfig = {
      ...exam,
      isPublished: nextPublished,
      publishedAt: nextPublished ? formatCurrentTime() : undefined,
    };
    onUpdateExam(nextExam);
    showToast(
      nextPublished
        ? `Published results for "${exam.name}" successfully. Students can now view their Academic Transcripts.`
        : `Unpublished results for "${exam.name}".`
    );
  };

  const handlePrint = () => {
    window.print();
  };

  const classLabel = activeClass?.name ?? 'All Classes';
  const sectionLabel =
    selectedSection === 'ALL' ? 'All Sections' : `Section ${selectedSection}`;

  const needsClassFilter =
    activeReport !== 'institution' && activeReport !== 'teacher';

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
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-3 w-3 rounded-full ${
                exam.isPublished ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
            <h2 className="text-base font-bold text-slate-900">
              Result Publication Status:{' '}
              {exam.isPublished ? 'PUBLISHED & ACTIVE' : 'DRAFT / UNPUBLISHED'}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {exam.isPublished
              ? `Results were published on ${
                  exam.publishedAt || 'recently'
                }. Students can view and print their official Academic Transcripts.`
              : 'Results are currently in draft mode. Publish results when all teacher mark entries are verified.'}
          </p>
        </div>

        <button
          type="button"
          onClick={togglePublish}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors shrink-0 ${
            exam.isPublished
              ? 'bg-amber-600 hover:bg-amber-700'
              : 'bg-emerald-600 hover:bg-emerald-700'
          }`}
        >
          <Send className="h-4 w-4" />
          {exam.isPublished ? 'Unpublish Results' : 'Publish Result Now'}
        </button>
      </div>

      {/* Report Selector & Filter Toolbar (Hidden on Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'results', label: 'Academic Transcript', icon: Award },
              { id: 'toplist', label: 'Merit & Failed List', icon: Users },
              { id: 'summary', label: 'Section Result Summary', icon: TrendingUp },
              { id: 'institution', label: 'Institution At-a-Glance', icon: BarChart3 },
              { id: 'tabulation', label: 'Tabulation Sheet', icon: FileSpreadsheet },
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

        {/* Context Filters + Print Button */}
        <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2.5">
            {needsClassFilter && (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Class:
                  </span>
                  <select
                    value={selectedClassId}
                    onChange={(e) => {
                      setSelectedClassId(e.target.value);
                      setSelectedSection('ALL');
                      setSelectedStudentId('ALL');
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900"
                  >
                    {eligibleClasses.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.department})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Section:
                  </span>
                  <select
                    value={selectedSection}
                    onChange={(e) => {
                      setSelectedSection(e.target.value);
                      setSelectedStudentId('ALL');
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900"
                  >
                    <option value="ALL">All Sections</option>
                    {availableSections.map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {activeReport === 'results' && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500">
                  Student:
                </span>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 max-w-[230px]"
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

            {activeReport === 'teacher' && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500">
                  Teacher:
                </span>
                <select
                  value={activeTeacher?.id ?? ''}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900"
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
            )}

            {activeReport === 'institution' && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <FileText className="h-4 w-4 text-indigo-600" />
                Showing all classes &amp; sections across the entire institution for{' '}
                <strong>{exam.name}</strong>.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeReport === 'tabulation' && (
              <span className="hidden sm:inline-block rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                Tip: Choose <strong>Landscape</strong> in print dialog for wide tabulation sheets
              </span>
            )}
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shadow-xs"
            >
              <Printer className="h-4 w-4" />
              Print Report
            </button>
          </div>
        </div>
      </div>

      {/* Printable Report Canvas */}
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
                No active students found in this class or section.
              </div>
            ) : (
              transcriptResults.map((res, idx) => (
                <AcademicTranscriptCard
                  key={res.student.id}
                  result={res}
                  exam={exam}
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
            exam={exam}
            classLabel={classLabel}
            sectionLabel={sectionLabel}
            meritList={groupComputed.meritList}
            failedAndAbsentList={groupComputed.failedAndAbsentList}
          />
        )}

        {activeReport === 'summary' && (
          <SectionSummaryReport
            settings={settings}
            exam={exam}
            classLabel={classLabel}
            sectionLabel={sectionLabel}
            summary={groupComputed.summary}
            subjectAnalytics={groupComputed.subjectAnalytics}
          />
        )}

        {activeReport === 'institution' && (
          <InstitutionAtAGlanceReport
            settings={settings}
            exam={exam}
            overall={institutionComputed.overall}
            rows={institutionComputed.rows}
          />
        )}

        {activeReport === 'tabulation' && (
          <TabulationSheetReport
            settings={settings}
            exam={exam}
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
            exam={exam}
            teacher={activeTeacher}
            rows={teacherRows}
          />
        )}
      </div>
    </div>
  );
}
