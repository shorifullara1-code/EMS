import {
  AttendanceRecord,
  CollegeClass,
  CollegeSettings,
  ExamConfig,
} from '../types/college';
import {
  computeStudentAttendanceSummary,
  getTeacherCommentForResult,
  GRADES_REFERENCE,
  StudentExamResult,
} from '../utils/examResults';

interface AcademicTranscriptCardProps {
  result: StudentExamResult;
  exam: ExamConfig;
  classObj?: CollegeClass;
  settings: CollegeSettings;
  highestBySubject: Record<string, number>;
  attendanceRecords?: AttendanceRecord[];
  attendanceOverride?: { held: number; present: number; absent: number };
  pageBreakAfter?: boolean;
}

export function AcademicTranscriptCard({
  result,
  exam,
  classObj,
  settings,
  highestBySubject,
  attendanceRecords = [],
  attendanceOverride,
  pageBreakAfter = false,
}: AcademicTranscriptCardProps) {
  const { student } = result;
  const att =
    attendanceOverride ?? computeStudentAttendanceSummary(attendanceRecords, student);
  const teacherComment = getTeacherCommentForResult(result);

  return (
    <div
      className={`mx-auto max-w-[820px] bg-white text-slate-900 break-inside-avoid ${
        pageBreakAfter ? 'print:break-after-page' : ''
      }`}
    >
      {/* Formal Double Border Frame */}
      <div className="border-[3px] border-[#102a4c] p-1 bg-white">
        <div className="border border-[#1d4375] px-4 py-4 sm:px-6 sm:py-5 space-y-4">
          {/* Top Institution Header */}
          <div className="relative flex flex-col items-center text-center border-b border-slate-200 pb-3">
            <div className="flex items-center justify-center gap-3">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.collegeName}
                  className="h-12 w-12 rounded-lg object-contain border border-slate-200 p-0.5 bg-white"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#102a4c] bg-[#eef4fb] text-sm font-black text-[#102a4c]">
                  {settings.collegeName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="text-center">
                {settings.collegeSubtitle && (
                  <p className="text-[10px] font-medium italic text-slate-600">
                    {settings.collegeSubtitle}
                  </p>
                )}
                <h2 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-[#0d2240]">
                  {settings.collegeName}
                </h2>
                {settings.address && (
                  <p className="text-[10px] text-slate-600">{settings.address}</p>
                )}
              </div>
            </div>

            <div className="mt-2.5 inline-block rounded-full bg-[#102a4c] px-6 py-1 text-[11px] font-bold tracking-wider text-white uppercase print:bg-[#102a4c] print:text-white">
              Academic Transcript
            </div>
          </div>

          {/* Side-by-Side Student Information + Grades Reference */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            {/* Student Information Table */}
            <div className="sm:col-span-6">
              <table className="w-full border-collapse border border-slate-400 text-[11px]">
                <thead>
                  <tr>
                    <th
                      colSpan={2}
                      className="border border-slate-400 bg-slate-100 px-2.5 py-1 text-center font-bold text-[#0d2240]"
                    >
                      Student Information
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="w-28 border border-slate-400 px-2.5 py-1 font-semibold text-slate-700">
                      ID
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 font-mono font-bold text-slate-900">
                      {student.studentCode}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold text-slate-700">
                      Name
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 font-bold text-slate-900">
                      {student.name}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold text-slate-700">
                      Session
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 font-mono text-slate-800">
                      {student.session || exam.academicYear}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold text-slate-700">
                      Class
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold text-slate-900">
                      {classObj?.name ?? '—'}{' '}
                      {classObj?.department ? `(${classObj.department})` : ''}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold text-slate-700">
                      Section / Roll
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 font-mono text-slate-900">
                      Sec {student.section || 'A'} · Roll #{student.rollNo}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-1 font-semibold text-slate-700">
                      Merit Position
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 font-mono font-bold text-[#0d2240]">
                      {result.meritPosition
                        ? `#${result.meritPosition}`
                        : result.appeared
                        ? 'Failed'
                        : 'Absent'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Grades Reference Mini-Table */}
            <div className="sm:col-span-6">
              <table className="w-full border-collapse border border-slate-400 text-[10px]">
                <thead>
                  <tr>
                    <th
                      colSpan={4}
                      className="border border-slate-400 bg-slate-100 px-2 py-1 text-center font-bold text-[#0d2240]"
                    >
                      Grades Reference
                    </th>
                  </tr>
                  <tr className="bg-slate-50 font-semibold text-slate-700">
                    <th className="border border-slate-400 px-1.5 py-0.5 text-center">Grade</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-center">Point</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-center">Marks Range</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-left">Comments</th>
                  </tr>
                </thead>
                <tbody>
                  {GRADES_REFERENCE.map((g) => (
                    <tr key={g.grade}>
                      <td className="border border-slate-400 px-1.5 py-0.5 text-center font-bold">
                        {g.grade}
                      </td>
                      <td className="border border-slate-400 px-1.5 py-0.5 text-center font-mono">
                        {g.point.toFixed(1)}
                      </td>
                      <td className="border border-slate-400 px-1.5 py-0.5 text-center font-mono">
                        {g.rangeLabel}
                      </td>
                      <td className="border border-slate-400 px-1.5 py-0.5 text-slate-700">
                        {g.comment}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Central Subject Marks Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-slate-500 text-[11px]">
              <thead>
                <tr>
                  <th
                    colSpan={7}
                    className="border border-slate-500 bg-[#eef4fb] px-3 py-1.5 text-center text-xs font-bold text-[#0d2240]"
                  >
                    {exam.name} ({exam.academicYear})
                  </th>
                </tr>
                <tr className="bg-slate-100 font-bold text-slate-800">
                  <th className="border border-slate-500 px-2.5 py-1.5 text-left">Subject</th>
                  <th className="border border-slate-500 px-2 py-1.5 text-center">Full Marks</th>
                  <th className="border border-slate-500 px-2 py-1.5 text-center">Pass Marks</th>
                  <th className="border border-slate-500 px-2 py-1.5 text-center">Marks Obtained</th>
                  <th className="border border-slate-500 px-2 py-1.5 text-center">Highest</th>
                  <th className="border border-slate-500 px-2 py-1.5 text-center">GP</th>
                  <th className="border border-slate-500 px-2 py-1.5 text-center">LG</th>
                </tr>
              </thead>
              <tbody>
                {exam.subjects.map((sub) => {
                  const sc = result.subjectScores[sub.id];
                  const highest = highestBySubject[sub.id] ?? 0;
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/70">
                      <td className="border border-slate-400 px-2.5 py-1.5 font-semibold text-slate-900">
                        {sub.subjectName}
                        {sub.subjectCode ? (
                          <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500">
                            ({sub.subjectCode})
                          </span>
                        ) : null}
                      </td>
                      <td className="border border-slate-400 px-2 py-1.5 text-center font-mono tabular-nums">
                        {sc?.full ?? sub.fullMarks ?? 100}
                      </td>
                      <td className="border border-slate-400 px-2 py-1.5 text-center font-mono text-slate-600 tabular-nums">
                        {sc?.pass ?? sub.passMarks ?? 33}
                      </td>
                      <td className="border border-slate-400 px-2 py-1.5 text-center font-mono font-bold tabular-nums">
                        {sc?.isAbsent || sc?.obtained === null ? (
                          <span className="text-amber-700 font-semibold">Ab</span>
                        ) : !sc.isPass ? (
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-rose-600 px-1.5 text-rose-700">
                            {sc.obtained}
                          </span>
                        ) : (
                          <span className="text-slate-900">{sc.obtained}</span>
                        )}
                      </td>
                      <td className="border border-slate-400 px-2 py-1.5 text-center font-mono text-slate-700 tabular-nums">
                        {highest}
                      </td>
                      <td className="border border-slate-400 px-2 py-1.5 text-center font-mono font-semibold tabular-nums">
                        {sc ? sc.gp.toFixed(1) : '0.0'}
                      </td>
                      <td
                        className={`border border-slate-400 px-2 py-1.5 text-center font-bold ${
                          sc && !sc.isPass ? 'text-rose-700' : 'text-slate-900'
                        }`}
                      >
                        {sc?.lg ?? 'F'}
                      </td>
                    </tr>
                  );
                })}
                {/* Grand Total Row */}
                <tr className="bg-slate-100 font-bold text-slate-900">
                  <td className="border border-slate-500 px-2.5 py-1.5 text-right uppercase text-[10px] tracking-wide">
                    Grand Total
                  </td>
                  <td className="border border-slate-500 px-2 py-1.5 text-center font-mono tabular-nums">
                    {result.totalFull}
                  </td>
                  <td className="border border-slate-500 px-2 py-1.5 text-center font-mono text-slate-500">
                    —
                  </td>
                  <td className="border border-slate-500 px-2 py-1.5 text-center font-mono text-xs tabular-nums">
                    {result.totalObtained}{' '}
                    <span className="text-[10px] font-normal text-slate-600">
                      ({result.percentage.toFixed(1)}%)
                    </span>
                  </td>
                  <td className="border border-slate-500 px-2 py-1.5 text-center font-mono text-slate-500">
                    —
                  </td>
                  <td className="border border-slate-500 px-2 py-1.5 text-center font-mono text-[#0d2240]">
                    {result.gpa.toFixed(2)}
                  </td>
                  <td
                    className={`border border-slate-500 px-2 py-1.5 text-center ${
                      result.isPassedAll ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {result.grade}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Teacher's Comments Bar */}
          <table className="w-full border-collapse border border-slate-400 text-[11px]">
            <tbody>
              <tr>
                <td className="w-36 border border-slate-400 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">
                  Teacher&apos;s Comments
                </td>
                <td className="border border-slate-400 px-3 py-1.5 text-slate-800 italic">
                  {teacherComment}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Bottom Attendance Box + Signature Blocks */}
          <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-12 items-end">
            <div className="sm:col-span-4">
              <table className="w-full border-collapse border border-slate-400 text-[10px]">
                <tbody>
                  <tr>
                    <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-semibold text-slate-700">
                      Classes Held
                    </td>
                    <td className="border border-slate-400 px-2 py-1 text-center font-mono font-bold">
                      {att.held > 0 ? att.held : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-semibold text-slate-700">
                      Present
                    </td>
                    <td className="border border-slate-400 px-2 py-1 text-center font-mono font-bold text-emerald-700">
                      {att.held > 0 ? att.present : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-semibold text-slate-700">
                      Absent
                    </td>
                    <td className="border border-slate-400 px-2 py-1 text-center font-mono font-bold text-rose-700">
                      {att.held > 0 ? att.absent : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-semibold text-slate-700">
                      Result Published
                    </td>
                    <td className="border border-slate-400 px-2 py-1 text-center font-mono">
                      {exam.publishedAt || (exam.isPublished ? 'Published' : 'Draft')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="sm:col-span-8 grid grid-cols-3 gap-3 text-center text-[10px]">
              <div className="flex flex-col items-center justify-end">
                <div className="h-9 w-full border-b border-slate-500 mb-1" />
                <span className="font-semibold text-slate-700">
                  Class Teacher&apos;s Signature
                </span>
              </div>

              <div className="flex flex-col items-center justify-end">
                <div className="h-9 w-full border-b border-slate-500 mb-1" />
                <span className="font-semibold text-slate-700">
                  Exam Controller&apos;s Signature
                </span>
              </div>

              <div className="flex flex-col items-center justify-end">
                <div className="flex h-9 w-full items-end justify-center border-b border-slate-500 mb-1 pb-0.5">
                  {settings.principalSignatureUrl && (
                    <img
                      src={settings.principalSignatureUrl}
                      alt="Principal Signature"
                      className="max-h-8 max-w-full object-contain"
                    />
                  )}
                </div>
                {settings.principalName && (
                  <span className="font-bold text-slate-900 leading-tight">
                    {settings.principalName}
                  </span>
                )}
                <span className="font-semibold text-slate-700">
                  Principal&apos;s Signature
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
