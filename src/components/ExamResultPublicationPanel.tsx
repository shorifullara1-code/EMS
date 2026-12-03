import { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  FileText,
  Printer,
  Send,
  ShieldCheck,
  TrendingUp,
  Users,
  AlertTriangle,
} from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  ExamConfig,
  Student,
} from '../types/college';
import { formatCurrentTime } from '../utils/formatters';

interface ExamResultPublicationPanelProps {
  exam: ExamConfig;
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  students: Student[];
  settings: CollegeSettings;
  onUpdateExam: (exam: ExamConfig) => void;
}

type ReportType = 'tabulation' | 'results' | 'summary' | 'toplist';

export function ExamResultPublicationPanel({
  exam,
  classes,
  classMap,
  students,
  settings,
  onUpdateExam,
}: ExamResultPublicationPanelProps) {
  const [activeReport, setActiveReport] = useState<ReportType>('summary');
  const eligibleClasses = useMemo(() => {
    if (exam.classIds.length === 0) return classes;
    return classes.filter((c) => exam.classIds.includes(c.id));
  }, [exam.classIds, classes]);

  const [selectedClassId, setSelectedClassId] = useState<string>(eligibleClasses[0]?.id ?? classes[0]?.id ?? '');
  const [toastMsg, setToastMsg] = useState('');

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
        ? `Published results for "${exam.name}" successfully. Students can now view their mark sheets.`
        : `Unpublished results for "${exam.name}".`
    );
  };

  const classStudents = useMemo(() => {
    return students
      .filter((s) => s.classId === selectedClassId && s.status === 'active')
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, selectedClassId]);

  // Compute student results in this class
  const studentResults = useMemo(() => {
    const subjects = exam.subjects;
    const marksData = exam.marks ?? {};

    return classStudents.map((stu) => {
      let totalObtained = 0;
      let totalFull = 0;
      let failedCount = 0;
      const subjectScores: Record<string, { obtained: number; full: number; pass: number; isPass: boolean }> = {};

      subjects.forEach((sub) => {
        const full = sub.fullMarks ?? 100;
        const pass = sub.passMarks ?? 33;
        const obtained = marksData[stu.id]?.[sub.id];
        totalFull += full;

        if (obtained !== undefined && !isNaN(obtained)) {
          totalObtained += obtained;
          const isPass = obtained >= pass;
          if (!isPass) failedCount += 1;
          subjectScores[sub.id] = { obtained, full, pass, isPass };
        } else {
          subjectScores[sub.id] = { obtained: 0, full, pass, isPass: false };
        }
      });

      const percentage = totalFull > 0 ? (totalObtained / totalFull) * 100 : 0;
      const isPassedAll = failedCount === 0 && subjects.length > 0;
      const grade = percentage >= 80 ? 'A+' : percentage >= 70 ? 'A' : percentage >= 60 ? 'A-' : percentage >= 50 ? 'B' : percentage >= 40 ? 'C' : percentage >= 33 ? 'D' : 'F';
      const gpa = percentage >= 80 ? 5.0 : percentage >= 70 ? 4.0 : percentage >= 60 ? 3.5 : percentage >= 50 ? 3.0 : percentage >= 40 ? 2.0 : percentage >= 33 ? 1.0 : 0.0;

      return {
        student: stu,
        subjectScores,
        totalObtained,
        totalFull,
        percentage,
        failedCount,
        isPassedAll,
        grade: isPassedAll ? grade : 'F',
        gpa: isPassedAll ? gpa : 0.0,
      };
    }).sort((a, b) => b.totalObtained - a.totalObtained);
  }, [classStudents, exam.subjects, exam.marks]);

  const summaryStats = useMemo(() => {
    const total = classStudents.length;
    if (total === 0) return { total: 0, appeared: 0, passed: 0, failed: 0, passRate: 0, avgMarks: 0 };

    let appeared = 0;
    let passed = 0;
    let sumMarks = 0;

    studentResults.forEach((res) => {
      const hasAnyMarks = Object.values(res.subjectScores).some((s) => s.obtained > 0 || exam.marks?.[res.student.id]?.[Object.keys(res.subjectScores)[0]] !== undefined);
      if (hasAnyMarks) {
        appeared += 1;
        sumMarks += res.totalObtained;
        if (res.isPassedAll) passed += 1;
      }
    });

    const failed = appeared - passed;
    const passRate = appeared > 0 ? (passed / appeared) * 100 : 0;
    const avgMarks = appeared > 0 ? sumMarks / appeared : 0;

    return { total, appeared, passed, failed, passRate, avgMarks };
  }, [classStudents.length, studentResults, exam.marks]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      {toastMsg && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toastMsg}
        </div>
      )}

      {/* Publication Control Card (Hidden on Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex h-3 w-3 rounded-full ${exam.isPublished ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
            <h2 className="text-base font-bold text-slate-900">
              Result Publication Status: {exam.isPublished ? 'PUBLISHED & ACTIVE' : 'DRAFT / UNPUBLISHED'}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {exam.isPublished
              ? `Results were published on ${exam.publishedAt || 'recently'}. Students can view their complete mark sheets in their portal.`
              : 'Results are currently in draft mode. Publish results when all teacher mark entries are verified.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePublish}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors ${
              exam.isPublished ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            <Send className="h-4 w-4" />
            {exam.isPublished ? 'Unpublish Results' : 'Publish Result Now'}
          </button>
        </div>
      </div>

      {/* Reports & Print Bar (Hidden on Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'summary', label: 'Summary & Statistics', icon: TrendingUp },
                { id: 'tabulation', label: 'Tabulation Sheet', icon: FileText },
                { id: 'results', label: 'Result Sheets (Report Cards)', icon: Award },
                { id: 'toplist', label: 'Class-wise Top List', icon: Users },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeReport === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveReport(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900"
            >
              {eligibleClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} ({cls.department})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shadow-xs"
            >
              <Printer className="h-4 w-4" />
              Print Report
            </button>
          </div>
        </div>
      </div>

      {/* Main Report Body (Printable Container) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm print:border-none print:shadow-none print:p-0">
        {/* Printable Institution Header */}
        <div className="mb-6 border-b border-slate-200 pb-4 text-center">
          <h1 className="text-xl font-display font-bold text-slate-900">
            {settings.collegeName}
          </h1>
          <p className="text-xs text-slate-600">{settings.address || settings.collegeSubtitle}</p>
          <div className="mt-2 inline-block rounded-lg bg-slate-100 px-4 py-1 text-xs font-bold text-slate-800 uppercase tracking-wide">
            {exam.name} — {activeReport === 'summary' ? 'Performance Summary Report' : activeReport === 'tabulation' ? 'Tabulation Sheet' : activeReport === 'results' ? 'Individual Student Result Sheets' : 'Class Merit Top List'}
          </div>
          <p className="mt-1 text-xs text-slate-500 font-mono">
            Class: {classMap.get(selectedClassId)?.name ?? 'All Classes'} | Academic Session: {exam.academicYear}
          </p>
        </div>

        {/* 1. Summary & Statistics Report */}
        {activeReport === 'summary' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold text-slate-500">Total Enrolled Students</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{summaryStats.total}</p>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="text-xs font-semibold text-blue-700">Appeared Candidates</p>
                <p className="mt-1 font-mono text-2xl font-bold text-blue-900">{summaryStats.appeared}</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-xs font-semibold text-emerald-700">Passed Candidates</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-900">{summaryStats.passed}</p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                <p className="text-xs font-semibold text-rose-700">Pass Rate (%)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-rose-900">{summaryStats.passRate.toFixed(1)}%</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-5 bg-white">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Examination Subjects Breakdown</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b">
                    <tr>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">Subject Name</th>
                      <th className="px-3 py-2 text-center">Full Marks</th>
                      <th className="px-3 py-2 text-center">Pass Marks</th>
                      <th className="px-3 py-2 text-center">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono">
                    {exam.subjects.map((sub) => (
                      <tr key={sub.id}>
                        <td className="px-3 py-2 font-semibold text-slate-800">{sub.subjectCode || '—'}</td>
                        <td className="px-3 py-2 font-sans font-semibold text-slate-900">{sub.subjectName}</td>
                        <td className="px-3 py-2 text-center">{sub.fullMarks ?? 100}</td>
                        <td className="px-3 py-2 text-center text-emerald-700">{sub.passMarks ?? 33}</td>
                        <td className="px-3 py-2 text-center">{sub.examDate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 2. Tabulation Sheet Report */}
        {activeReport === 'tabulation' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 text-slate-800 font-bold">
                  <th className="border border-slate-300 px-3 py-2 text-center">Roll</th>
                  <th className="border border-slate-300 px-3 py-2">Student Name</th>
                  {exam.subjects.map((sub) => (
                    <th key={sub.id} className="border border-slate-300 px-2.5 py-2 text-center">
                      {sub.subjectName} ({sub.fullMarks ?? 100})
                    </th>
                  ))}
                  <th className="border border-slate-300 px-3 py-2 text-center">Total</th>
                  <th className="border border-slate-300 px-3 py-2 text-center">GPA</th>
                  <th className="border border-slate-300 px-3 py-2 text-center">Result</th>
                </tr>
              </thead>
              <tbody>
                {studentResults.length === 0 ? (
                  <tr>
                    <td colSpan={exam.subjects.length + 5} className="border border-slate-300 px-4 py-8 text-center text-slate-500">
                      No students found in this class.
                    </td>
                  </tr>
                ) : (
                  studentResults.map((res) => (
                    <tr key={res.student.id} className="hover:bg-slate-50">
                      <td className="border border-slate-300 px-3 py-2 text-center font-mono font-bold">
                        {res.student.rollNo}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 font-semibold text-slate-900">
                        {res.student.name}
                        <span className="block font-mono text-[10px] text-slate-500">{res.student.studentCode}</span>
                      </td>
                      {exam.subjects.map((sub) => {
                        const score = res.subjectScores[sub.id];
                        return (
                          <td key={sub.id} className="border border-slate-300 px-2.5 py-2 text-center font-mono">
                            {score ? (
                              <span className={score.isPass ? 'text-slate-900' : 'text-rose-600 font-bold'}>
                                {score.obtained} {!score.isPass && '*'}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        );
                      })}
                      <td className="border border-slate-300 px-3 py-2 text-center font-mono font-bold bg-slate-50">
                        {res.totalObtained} / {res.totalFull}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-mono font-bold">
                        {res.gpa.toFixed(2)} ({res.grade})
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-bold">
                        {res.isPassedAll ? (
                          <span className="text-emerald-700">PASS</span>
                        ) : (
                          <span className="text-rose-600">FAIL ({res.failedCount})</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 3. Result Sheets (Report Cards) */}
        {activeReport === 'results' && (
          <div className="space-y-8">
            {studentResults.map((res) => (
              <div key={res.student.id} className="rounded-xl border-2 border-slate-300 p-6 bg-white break-inside-avoid shadow-xs">
                <div className="flex justify-between items-start border-b pb-3 mb-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{res.student.name}</h3>
                    <p className="font-mono text-xs text-slate-600">
                      ID: {res.student.studentCode} | Roll: {res.student.rollNo} | Sec: {res.student.section}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className={`inline-block rounded-lg px-3 py-1 font-mono text-xs font-bold ${res.isPassedAll ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                      {res.isPassedAll ? `PASSED (GPA: ${res.gpa.toFixed(2)} — ${res.grade})` : 'FAILED'}
                    </span>
                  </div>
                </div>

                <table className="w-full text-xs border border-slate-200">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b">
                    <tr>
                      <th className="px-3 py-2 text-left">Subject Name</th>
                      <th className="px-3 py-2 text-center">Full Marks</th>
                      <th className="px-3 py-2 text-center">Pass Marks</th>
                      <th className="px-3 py-2 text-center">Marks Obtained</th>
                      <th className="px-3 py-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono">
                    {exam.subjects.map((sub) => {
                      const score = res.subjectScores[sub.id];
                      return (
                        <tr key={sub.id}>
                          <td className="px-3 py-2 font-sans font-semibold text-slate-900">{sub.subjectName}</td>
                          <td className="px-3 py-2 text-center">{sub.fullMarks ?? 100}</td>
                          <td className="px-3 py-2 text-center">{sub.passMarks ?? 33}</td>
                          <td className="px-3 py-2 text-center font-bold text-slate-900">{score ? score.obtained : 0}</td>
                          <td className="px-3 py-2 text-center">
                            {score?.isPass ? (
                              <span className="text-emerald-700 font-bold">PASS</span>
                            ) : (
                              <span className="text-rose-600 font-bold">FAIL</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="mt-4 flex flex-wrap justify-between items-end bg-slate-50 p-3 rounded-lg text-xs font-semibold gap-4">
                  <span>Grand Total: <strong className="font-mono text-sm">{res.totalObtained} / {res.totalFull}</strong> ({res.percentage.toFixed(1)}%)</span>
                  <div className="text-center">
                    <div className="mb-1 flex h-8 w-44 items-end justify-center border-b border-slate-400 pb-0.5">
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
                    <span>Principal / Controller of Examinations</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 4. Class-wise Top List */}
        {activeReport === 'toplist' && (
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Merit Position Top List</h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700">
                  <tr>
                    <th className="px-4 py-3 text-center">Rank</th>
                    <th className="px-4 py-3">Student Name &amp; ID</th>
                    <th className="px-4 py-3 text-center">Roll</th>
                    <th className="px-4 py-3 text-center">Total Marks</th>
                    <th className="px-4 py-3 text-center">GPA</th>
                    <th className="px-4 py-3 text-center">Grade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {studentResults.slice(0, 20).map((res, index) => (
                    <tr key={res.student.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-center font-mono font-bold text-indigo-600">
                        #{index + 1}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{res.student.name}</p>
                        <p className="font-mono text-xs text-slate-500">{res.student.studentCode}</p>
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-xs text-slate-700">
                        {res.student.rollNo}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-slate-900">
                        {res.totalObtained} / {res.totalFull}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-emerald-700">
                        {res.gpa.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-slate-800">
                        {res.grade}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
