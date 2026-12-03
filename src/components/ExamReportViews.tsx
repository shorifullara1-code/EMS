import {
  CollegeSettings,
  ExamConfig,
  Teacher,
} from '../types/college';
import {
  ClassSectionAnalyticsRow,
  formatPctInt,
  GRADE_KEYS,
  GRADES_REFERENCE,
  GroupAggregateCounts,
  StudentExamResult,
  SubjectAnalyticsRow,
  TeacherSubjectAnalyticsRow,
} from '../utils/examResults';

interface FormalHeaderProps {
  settings: CollegeSettings;
  exam: ExamConfig;
  badgeTitle: string;
  classLabel?: string;
  sectionLabel?: string;
  teacherLabel?: string;
}

export function FormalReportHeader({
  settings,
  exam,
  badgeTitle,
  classLabel,
  sectionLabel,
  teacherLabel,
}: FormalHeaderProps) {
  return (
    <div className="mb-5 grid grid-cols-1 gap-3 border-b border-slate-300 pb-4 sm:grid-cols-12 sm:items-center">
      {/* Logo Left */}
      <div className="flex justify-center sm:col-span-2 sm:justify-start">
        {settings.logoUrl ? (
          <img
            src={settings.logoUrl}
            alt={settings.collegeName}
            className="h-16 w-16 rounded-lg object-contain border border-slate-200 p-1 bg-white"
          />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-xl border-2 border-[#0e2d52] bg-[#eef4fb] text-lg font-black text-[#0e2d52]">
            {settings.collegeName.slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>

      {/* Institution Center + Dark Pill Badge */}
      <div className="text-center sm:col-span-7 space-y-1">
        {settings.collegeSubtitle && (
          <p className="text-[11px] font-medium text-slate-600">
            {settings.collegeSubtitle}
          </p>
        )}
        <h1 className="text-lg sm:text-xl font-display font-extrabold text-[#0e2d52]">
          {settings.collegeName}
        </h1>
        {settings.address && (
          <p className="text-[11px] text-slate-600">{settings.address}</p>
        )}
        <div className="pt-1">
          <span className="inline-block rounded-full bg-[#0e2d52] px-6 py-1 text-xs font-bold tracking-wide text-white print:bg-[#0e2d52] print:text-white">
            {badgeTitle}
          </span>
        </div>
      </div>

      {/* Right Metadata Block */}
      <div className="sm:col-span-3 text-[11px] text-slate-800 sm:text-left border-t sm:border-t-0 pt-2 sm:pt-0 space-y-0.5">
        <p>
          <span className="font-semibold text-slate-500">Session:</span>{' '}
          <span className="font-mono font-bold">{exam.academicYear}</span>
        </p>
        <p>
          <span className="font-semibold text-slate-500">Exam:</span>{' '}
          <span className="font-bold">{exam.name}</span>
        </p>
        {classLabel && (
          <p>
            <span className="font-semibold text-slate-500">Class:</span>{' '}
            <span className="font-bold">{classLabel}</span>
          </p>
        )}
        {sectionLabel && (
          <p>
            <span className="font-semibold text-slate-500">Section:</span>{' '}
            <span className="font-bold">{sectionLabel}</span>
          </p>
        )}
        {teacherLabel && (
          <p className="pt-0.5 font-bold text-[#0e2d52]">{teacherLabel}</p>
        )}
      </div>
    </div>
  );
}

export function ReportSignatureFooter({ settings }: { settings: CollegeSettings }) {
  return (
    <div className="mt-10 flex flex-wrap items-end justify-between gap-8 pt-4 text-[11px] text-slate-800">
      <div className="text-center min-w-[170px]">
        <div className="mb-1 h-9 border-b border-slate-500" />
        <span className="font-semibold">Class Teacher&apos;s Signature</span>
      </div>

      <div className="text-center min-w-[190px]">
        <div className="mb-1 flex h-9 items-end justify-center border-b border-slate-500 pb-0.5">
          {settings.principalSignatureUrl && (
            <img
              src={settings.principalSignatureUrl}
              alt="Principal Signature"
              className="max-h-8 max-w-full object-contain"
            />
          )}
        </div>
        {settings.principalName && (
          <p className="font-bold text-slate-900 leading-tight">{settings.principalName}</p>
        )}
        <span className="font-semibold">Principal&apos;s Signature</span>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* 1. MERIT LIST & FAILED LIST REPORT                                         */
/* ========================================================================== */
export function MeritAndFailedListReport({
  settings,
  exam,
  classLabel,
  sectionLabel,
  meritList,
  failedAndAbsentList,
}: {
  settings: CollegeSettings;
  exam: ExamConfig;
  classLabel: string;
  sectionLabel: string;
  meritList: StudentExamResult[];
  failedAndAbsentList: StudentExamResult[];
}) {
  return (
    <div className="space-y-6 text-slate-900">
      <FormalReportHeader
        settings={settings}
        exam={exam}
        badgeTitle="Merit List"
        classLabel={classLabel}
        sectionLabel={sectionLabel}
      />

      {/* Merit List Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-100 text-slate-800 font-bold">
              <th className="border border-slate-400 px-2.5 py-1.5 text-center">SL</th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-center">Pos</th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-center">ID</th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-center">Roll</th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-center">Sec</th>
              <th className="border border-slate-400 px-3 py-1.5 text-left">Name</th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-right">Total</th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-right">%</th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-center">GPA</th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-center">Grade</th>
            </tr>
          </thead>
          <tbody>
            {meritList.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="border border-slate-400 px-4 py-6 text-center text-slate-500"
                >
                  No passed candidates in this selection yet.
                </td>
              </tr>
            ) : (
              meritList.map((res, idx) => (
                <tr key={res.student.id} className="hover:bg-slate-50">
                  <td className="border border-slate-400 px-2.5 py-1 text-center font-mono">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 text-center font-mono font-bold text-[#0e2d52]">
                    {res.meritPosition}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 text-center font-mono">
                    {res.student.studentCode}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 text-center font-mono">
                    {res.student.rollNo}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 text-center font-mono">
                    {res.student.section}
                  </td>
                  <td className="border border-slate-400 px-3 py-1 font-semibold">
                    {res.student.name}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 text-right font-mono font-bold tabular-nums">
                    {res.totalObtained}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 text-right font-mono tabular-nums">
                    {res.percentage.toFixed(2)}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 text-center font-mono font-bold text-emerald-700">
                    {res.gpa.toFixed(2)}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 text-center font-bold">
                    {res.grade}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Failed & Absent List Section */}
      <div className="pt-2 space-y-3 break-inside-avoid">
        <div className="text-center">
          <span className="inline-block rounded-full bg-[#0e2d52] px-6 py-1 text-xs font-bold tracking-wide text-white print:bg-[#0e2d52] print:text-white">
            Failed &amp; Absent List
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 font-bold">
                <th className="border border-slate-400 px-2.5 py-1.5 text-center">SL</th>
                <th className="border border-slate-400 px-2.5 py-1.5 text-center">ID</th>
                <th className="border border-slate-400 px-2.5 py-1.5 text-center">Roll</th>
                <th className="border border-slate-400 px-2.5 py-1.5 text-center">Sec</th>
                <th className="border border-slate-400 px-3 py-1.5 text-left">Name</th>
                <th className="border border-slate-400 px-2.5 py-1.5 text-right">Total</th>
                <th className="border border-slate-400 px-2.5 py-1.5 text-center">
                  Fail Count
                </th>
                <th className="border border-slate-400 px-3 py-1.5 text-left">
                  Failed / Absent Subjects
                </th>
              </tr>
            </thead>
            <tbody>
              {failedAndAbsentList.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="border border-slate-400 px-4 py-5 text-center text-emerald-700 font-semibold"
                  >
                    100% Pass — No failed or absent students in this selection!
                  </td>
                </tr>
              ) : (
                failedAndAbsentList.map((res, idx) => (
                  <tr key={res.student.id} className="hover:bg-rose-50/30">
                    <td className="border border-slate-400 px-2.5 py-1 text-center font-mono">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 text-center font-mono">
                      {res.student.studentCode}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 text-center font-mono">
                      {res.student.rollNo}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 text-center font-mono">
                      {res.student.section}
                    </td>
                    <td className="border border-slate-400 px-3 py-1 font-semibold">
                      {res.student.name}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 text-right font-mono tabular-nums">
                      {res.totalObtained.toFixed(0)}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 text-center font-mono font-bold text-rose-700">
                      {res.failedCount}
                    </td>
                    <td className="border border-slate-400 px-3 py-1 text-[11px] text-slate-800">
                      {res.failedSubjectsText || 'Absent'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ReportSignatureFooter settings={settings} />
    </div>
  );
}

/* ========================================================================== */
/* Shared Breakdown Columns Table Body helper for Section, Inst & Teacher     */
/* ========================================================================== */
function BreakdownGroupedHead({
  leadHeaders,
}: {
  leadHeaders: string[];
}) {
  const columns = ['Passed', ...GRADE_KEYS, 'Absent'];
  return (
    <thead>
      <tr className="bg-slate-100 text-slate-900 font-bold text-[10px]">
        {leadHeaders.map((h) => (
          <th
            key={h}
            rowSpan={2}
            className="border border-slate-400 px-2 py-1.5 text-center whitespace-nowrap"
          >
            {h}
          </th>
        ))}
        <th
          rowSpan={2}
          className="border border-slate-400 px-2 py-1.5 text-center whitespace-nowrap"
        >
          Students
        </th>
        {columns.map((col) => (
          <th
            key={col}
            colSpan={2}
            className="border border-slate-400 px-1.5 py-1 text-center whitespace-nowrap"
          >
            {col}
          </th>
        ))}
      </tr>
      <tr className="bg-slate-50 text-slate-700 font-semibold text-[9px]">
        {columns.map((col) => (
          <FragmentPair key={col} />
        ))}
      </tr>
    </thead>
  );
}

function FragmentPair() {
  return (
    <>
      <th className="border border-slate-400 px-1.5 py-0.5 text-center">#</th>
      <th className="border border-slate-400 px-1.5 py-0.5 text-center">%</th>
    </>
  );
}

function BreakdownMetricCells({ row }: { row: GroupAggregateCounts }) {
  const total = row.totalStudents;
  return (
    <>
      <td className="border border-slate-400 px-2 py-1 text-center font-mono font-bold">
        {total}
      </td>
      {/* Passed */}
      <td className="border border-slate-400 px-1.5 py-1 text-center font-mono font-semibold text-emerald-700">
        {row.passed}
      </td>
      <td className="border border-slate-400 px-1.5 py-1 text-center font-mono text-slate-600">
        {formatPctInt(row.passed, total).replace('%', '')}
      </td>
      {/* Grades A+ .. F */}
      {GRADE_KEYS.map((g) => (
        <GradeCellPair key={g} count={row.gradeCounts[g]} total={total} />
      ))}
      {/* Absent */}
      <td className="border border-slate-400 px-1.5 py-1 text-center font-mono font-semibold text-amber-700">
        {row.absent}
      </td>
      <td className="border border-slate-400 px-1.5 py-1 text-center font-mono text-slate-600">
        {formatPctInt(row.absent, total).replace('%', '')}
      </td>
    </>
  );
}

function GradeCellPair({ count, total }: { count: number; total: number }) {
  return (
    <>
      <td className="border border-slate-400 px-1.5 py-1 text-center font-mono">
        {count}
      </td>
      <td className="border border-slate-400 px-1.5 py-1 text-center font-mono text-slate-600">
        {formatPctInt(count, total).replace('%', '')}
      </td>
    </>
  );
}

/* ========================================================================== */
/* 2. SECTION RESULT SUMMARY REPORT                                           */
/* ========================================================================== */
export function SectionSummaryReport({
  settings,
  exam,
  classLabel,
  sectionLabel,
  summary,
  subjectAnalytics,
}: {
  settings: CollegeSettings;
  exam: ExamConfig;
  classLabel: string;
  sectionLabel: string;
  summary: GroupAggregateCounts;
  subjectAnalytics: SubjectAnalyticsRow[];
}) {
  const overviewRows: { label: string; count: number }[] = [
    { label: 'Total Students', count: summary.totalStudents },
    { label: 'Passed', count: summary.passed },
    { label: 'Failed', count: summary.failed },
    { label: 'Absent', count: summary.absent },
    ...GRADE_KEYS.map((g) => ({ label: g, count: summary.gradeCounts[g] })),
  ];

  return (
    <div className="space-y-6 text-slate-900">
      <FormalReportHeader
        settings={settings}
        exam={exam}
        badgeTitle="Result Summary"
        classLabel={classLabel}
        sectionLabel={sectionLabel}
      />

      {/* Centered Compact Overall Description Table */}
      <div className="mx-auto max-w-xs">
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-100 font-bold text-slate-800">
              <th className="border border-slate-400 px-3 py-1.5 text-left">Description</th>
              <th className="border border-slate-400 px-3 py-1.5 text-center">Count</th>
              <th className="border border-slate-400 px-3 py-1.5 text-center">%</th>
            </tr>
          </thead>
          <tbody>
            {overviewRows.map((row) => (
              <tr key={row.label} className="hover:bg-slate-50">
                <td className="border border-slate-400 px-3 py-1 font-semibold text-slate-800">
                  {row.label}
                </td>
                <td className="border border-slate-400 px-3 py-1 text-center font-mono font-bold">
                  {row.count}
                </td>
                <td className="border border-slate-400 px-3 py-1 text-center font-mono text-slate-700">
                  {row.label === 'Total Students'
                    ? '—'
                    : formatPctInt(row.count, summary.totalStudents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Subject-wise Breakdown Matrix */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-slate-400 text-[11px]">
          <BreakdownGroupedHead leadHeaders={['SL', 'Subject']} />
          <tbody>
            {subjectAnalytics.length === 0 ? (
              <tr>
                <td
                  colSpan={21}
                  className="border border-slate-400 px-4 py-6 text-center text-slate-500"
                >
                  No exam subjects configured yet.
                </td>
              </tr>
            ) : (
              subjectAnalytics.map((row, idx) => (
                <tr key={row.subject.id} className="hover:bg-slate-50">
                  <td className="border border-slate-400 px-2 py-1 text-center font-mono">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 font-semibold text-slate-900 whitespace-nowrap">
                    {row.subject.subjectName}
                  </td>
                  <BreakdownMetricCells row={row} />
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ReportSignatureFooter settings={settings} />
    </div>
  );
}

/* ========================================================================== */
/* 3. AT-A-GLANCE RESULT OF ENTIRE INSTITUTION                                */
/* ========================================================================== */
export function InstitutionAtAGlanceReport({
  settings,
  exam,
  overall,
  rows,
}: {
  settings: CollegeSettings;
  exam: ExamConfig;
  overall: GroupAggregateCounts;
  rows: ClassSectionAnalyticsRow[];
}) {
  const chartBars: { label: string; value: number; color: string }[] = [
    { label: 'Total', value: overall.totalStudents, color: '#7c3aed' },
    { label: 'Passed', value: overall.passed, color: '#16a34a' },
    { label: 'Failed', value: overall.failed, color: '#dc2626' },
    { label: 'Absents', value: overall.absent, color: '#f59e0b' },
    { label: 'A+', value: overall.gradeCounts['A+'], color: '#0f3a60' },
    { label: 'A', value: overall.gradeCounts.A, color: '#1d4ed8' },
    { label: 'A-', value: overall.gradeCounts['A-'], color: '#2563eb' },
    { label: 'B', value: overall.gradeCounts.B, color: '#3b82f6' },
    { label: 'C', value: overall.gradeCounts.C, color: '#60a5fa' },
    { label: 'D', value: overall.gradeCounts.D, color: '#93c5fd' },
    { label: 'F', value: overall.gradeCounts.F, color: '#0284c7' },
  ];

  const rawMax = Math.max(10, ...chartBars.map((b) => b.value));
  const yMax = Math.ceil(rawMax / 5) * 5;
  const chartHeight = 220;
  const topPad = 24;
  const bottomPad = 28;
  const leftPad = 42;
  const plotH = chartHeight - topPad - bottomPad;
  const barSlotW = 60;
  const chartWidth = leftPad + chartBars.length * barSlotW + 16;

  return (
    <div className="space-y-6 text-slate-900">
      <FormalReportHeader
        settings={settings}
        exam={exam}
        badgeTitle="At-a-Glance Result"
      />

      {/* SVG Vertical Bar Chart matching screenshot */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="mx-auto w-full max-w-[780px] h-auto"
          role="img"
          aria-label="Institution-wide exam result distribution chart"
        >
          {/* Horizontal grid lines + Y-axis labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const val = Math.round(yMax * ratio);
            const y = topPad + plotH - ratio * plotH;
            return (
              <g key={ratio}>
                <line
                  x1={leftPad}
                  x2={chartWidth - 10}
                  y1={y}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeWidth={1}
                />
                <text
                  x={leftPad - 6}
                  y={y + 3}
                  textAnchor="end"
                  fontSize={9}
                  fill="#64748b"
                  fontFamily="monospace"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* Y-axis title */}
          <text
            x={12}
            y={topPad + plotH / 2}
            textAnchor="middle"
            fontSize={9}
            fill="#475569"
            transform={`rotate(-90 12 ${topPad + plotH / 2})`}
          >
            No. of Students
          </text>

          {/* Bars */}
          {chartBars.map((bar, i) => {
            const barW = 30;
            const x = leftPad + i * barSlotW + (barSlotW - barW) / 2;
            const h = yMax > 0 ? (bar.value / yMax) * plotH : 0;
            const y = topPad + plotH - h;
            return (
              <g key={bar.label}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={Math.max(1, h)}
                  fill={bar.color}
                  rx={2}
                />
                <text
                  x={x + barW / 2}
                  y={y - 5}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight="bold"
                  fill="#0f172a"
                  fontFamily="monospace"
                >
                  {bar.value}
                </text>
                <text
                  x={x + barW / 2}
                  y={topPad + plotH + 15}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight="600"
                  fill="#334155"
                >
                  {bar.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Institution Class & Section Breakdown Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-slate-400 text-[11px]">
          <BreakdownGroupedHead leadHeaders={['SL', 'Department', 'Class', 'Section']} />
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={23}
                  className="border border-slate-400 px-4 py-6 text-center text-slate-500"
                >
                  No active classes or students found for this exam.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr key={`${row.classObj.id}_${row.section}`} className="hover:bg-slate-50">
                  <td className="border border-slate-400 px-2 py-1 text-center font-mono">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-400 px-2 py-1 text-slate-700 whitespace-nowrap">
                    {row.classObj.department}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 font-semibold text-slate-900 whitespace-nowrap">
                    {row.classObj.name}
                  </td>
                  <td className="border border-slate-400 px-2 py-1 text-center font-mono">
                    {row.section}
                  </td>
                  <BreakdownMetricCells row={row} />
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ReportSignatureFooter settings={settings} />
    </div>
  );
}

/* ========================================================================== */
/* 4. COMPLETE TABULATION SHEET                                               */
/* ========================================================================== */
export function TabulationSheetReport({
  settings,
  exam,
  classLabel,
  sectionLabel,
  results,
  summary,
  highestBySubject,
  lowestBySubject,
  averageBySubject,
}: {
  settings: CollegeSettings;
  exam: ExamConfig;
  classLabel: string;
  sectionLabel: string;
  results: StudentExamResult[];
  summary: GroupAggregateCounts;
  highestBySubject: Record<string, number>;
  lowestBySubject: Record<string, number>;
  averageBySubject: Record<string, number>;
}) {
  const maxTotalObtained =
    results.length > 0 ? Math.max(...results.map((r) => r.totalObtained)) : 0;

  return (
    <div className="space-y-4 text-slate-900">
      {/* 3-Column Formal Header matching bottom-left reference */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 items-start border-b border-slate-300 pb-3">
        {/* Left: Institution + Tabulation Badge */}
        <div className="lg:col-span-4 flex flex-col items-center text-center space-y-1">
          {settings.logoUrl && (
            <img
              src={settings.logoUrl}
              alt={settings.collegeName}
              className="h-10 w-10 rounded object-contain border border-slate-200 p-0.5"
            />
          )}
          {settings.collegeSubtitle && (
            <p className="text-[10px] text-slate-500">{settings.collegeSubtitle}</p>
          )}
          <h2 className="text-base font-display font-extrabold text-[#0e2d52]">
            {settings.collegeName}
          </h2>
          <span className="inline-block rounded-full bg-[#0e2d52] px-4 py-1 text-[11px] font-bold text-white print:bg-[#0e2d52] print:text-white">
            Tabulation Sheet (Complete)
          </span>
          <p className="text-[11px] font-semibold text-slate-700">{exam.name}</p>
        </div>

        {/* Center: Basic Information Table */}
        <div className="lg:col-span-4">
          <table className="w-full border-collapse border border-slate-400 text-[10px]">
            <thead>
              <tr>
                <th
                  colSpan={4}
                  className="border border-slate-400 bg-slate-100 px-2 py-0.5 text-center font-bold"
                >
                  Basic Information
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-400 px-2 py-0.5 font-semibold bg-slate-50">
                  Session
                </td>
                <td className="border border-slate-400 px-2 py-0.5 font-mono">
                  {exam.academicYear}
                </td>
                <td className="border border-slate-400 px-2 py-0.5 font-semibold bg-slate-50">
                  Total Students
                </td>
                <td className="border border-slate-400 px-2 py-0.5 text-center font-mono font-bold">
                  {summary.totalStudents}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-400 px-2 py-0.5 font-semibold bg-slate-50">
                  Class
                </td>
                <td className="border border-slate-400 px-2 py-0.5 font-semibold">
                  {classLabel}
                </td>
                <td className="border border-slate-400 px-2 py-0.5 font-semibold bg-slate-50">
                  Passed
                </td>
                <td className="border border-slate-400 px-2 py-0.5 text-center font-mono text-emerald-700 font-bold">
                  {summary.passed} ({formatPctInt(summary.passed, summary.totalStudents)})
                </td>
              </tr>
              <tr>
                <td className="border border-slate-400 px-2 py-0.5 font-semibold bg-slate-50">
                  Section
                </td>
                <td className="border border-slate-400 px-2 py-0.5 font-mono">
                  {sectionLabel}
                </td>
                <td className="border border-slate-400 px-2 py-0.5 font-semibold bg-slate-50">
                  Failed / Abs
                </td>
                <td className="border border-slate-400 px-2 py-0.5 text-center font-mono text-rose-700 font-bold">
                  {summary.failed} / {summary.absent}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-400 px-2 py-0.5 font-semibold bg-slate-50">
                  Max Mark
                </td>
                <td className="border border-slate-400 px-2 py-0.5 font-mono font-bold">
                  {maxTotalObtained}
                </td>
                <td className="border border-slate-400 px-2 py-0.5 font-semibold bg-slate-50">
                  GPA 5.0 (A+)
                </td>
                <td className="border border-slate-400 px-2 py-0.5 text-center font-mono font-bold">
                  {summary.gradeCounts['A+']}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Right: Grades Reference Table */}
        <div className="lg:col-span-4">
          <table className="w-full border-collapse border border-slate-400 text-[9px]">
            <thead>
              <tr>
                <th
                  colSpan={4}
                  className="border border-slate-400 bg-slate-100 px-2 py-0.5 text-center font-bold"
                >
                  Grades Reference
                </th>
              </tr>
              <tr className="bg-slate-50 font-semibold">
                <th className="border border-slate-400 px-1.5 py-0.5 text-center">Grade</th>
                <th className="border border-slate-400 px-1.5 py-0.5 text-center">Point</th>
                <th className="border border-slate-400 px-1.5 py-0.5 text-center">Range</th>
                <th className="border border-slate-400 px-1.5 py-0.5 text-left">Comments</th>
              </tr>
            </thead>
            <tbody>
              {GRADES_REFERENCE.map((g) => (
                <tr key={g.grade}>
                  <td className="border border-slate-400 px-1 py-0.5 text-center font-bold">
                    {g.grade}
                  </td>
                  <td className="border border-slate-400 px-1 py-0.5 text-center font-mono">
                    {g.point.toFixed(1)}
                  </td>
                  <td className="border border-slate-400 px-1 py-0.5 text-center font-mono">
                    {g.rangeLabel}
                  </td>
                  <td className="border border-slate-400 px-1 py-0.5">{g.comment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Main Tabulation Matrix */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-slate-500 text-[10px]">
          <thead>
            <tr className="bg-slate-100 font-bold text-slate-900">
              <th
                rowSpan={2}
                className="border border-slate-500 px-1.5 py-1 text-center"
              >
                Roll
              </th>
              <th
                rowSpan={2}
                className="border border-slate-500 px-2 py-1 text-left whitespace-nowrap"
              >
                Student Name &amp; ID
              </th>
              {exam.subjects.map((sub) => (
                <th
                  key={sub.id}
                  colSpan={2}
                  className="border border-slate-500 px-1.5 py-1 text-center whitespace-nowrap"
                >
                  {sub.subjectName}
                  <span className="block font-mono text-[9px] font-normal text-slate-600">
                    Full: {sub.fullMarks ?? 100}
                  </span>
                </th>
              ))}
              <th colSpan={5} className="border border-slate-500 px-1.5 py-1 text-center">
                Total &amp; Merit
              </th>
              <th colSpan={4} className="border border-slate-500 px-1.5 py-1 text-center">
                No. of Grades
              </th>
            </tr>
            <tr className="bg-slate-50 font-semibold text-slate-700 text-[9px]">
              {exam.subjects.map((sub) => (
                <TabSubPairHeader key={sub.id} />
              ))}
              <th className="border border-slate-500 px-1.5 py-0.5 text-center">Total</th>
              <th className="border border-slate-500 px-1.5 py-0.5 text-center">%</th>
              <th className="border border-slate-500 px-1.5 py-0.5 text-center">GPA</th>
              <th className="border border-slate-500 px-1.5 py-0.5 text-center">GL</th>
              <th className="border border-slate-500 px-1.5 py-0.5 text-center">Pos.</th>
              <th className="border border-slate-500 px-1 py-0.5 text-center">A+</th>
              <th className="border border-slate-500 px-1 py-0.5 text-center">A</th>
              <th className="border border-slate-500 px-1 py-0.5 text-center">A-</th>
              <th className="border border-slate-500 px-1 py-0.5 text-center">F</th>
            </tr>
          </thead>

          <tbody>
            {results.length === 0 ? (
              <tr>
                <td
                  colSpan={exam.subjects.length * 2 + 11}
                  className="border border-slate-400 px-4 py-6 text-center text-slate-500"
                >
                  No students found in this selection.
                </td>
              </tr>
            ) : (
              results.map((res) => (
                <tr key={res.student.id} className="hover:bg-slate-50">
                  <td className="border border-slate-400 px-1.5 py-1 text-center font-mono font-bold">
                    {res.student.rollNo}
                  </td>
                  <td className="border border-slate-400 px-2 py-1 whitespace-nowrap">
                    <span className="font-semibold text-slate-900">{res.student.name}</span>
                    <span className="ml-1.5 font-mono text-[9px] text-slate-500">
                      ({res.student.studentCode})
                    </span>
                  </td>

                  {exam.subjects.map((sub) => {
                    const sc = res.subjectScores[sub.id];
                    return (
                      <TabScoreCells key={sub.id} sc={sc} />
                    );
                  })}

                  <td className="border border-slate-400 px-1.5 py-1 text-center font-mono font-bold bg-slate-50">
                    {res.totalObtained}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-1 text-center font-mono">
                    {res.percentage.toFixed(1)}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-1 text-center font-mono font-bold">
                    {res.gpa.toFixed(2)}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-1 text-center font-bold">
                    {res.grade}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-1 text-center font-mono font-bold">
                    {res.meritPosition ? (
                      <span className="text-emerald-700">{res.meritPosition}</span>
                    ) : (
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-rose-600 text-[9px] text-rose-700">
                        F
                      </span>
                    )}
                  </td>
                  <td className="border border-slate-400 px-1 py-1 text-center font-mono">
                    {res.gradeCounts['A+']}
                  </td>
                  <td className="border border-slate-400 px-1 py-1 text-center font-mono">
                    {res.gradeCounts.A}
                  </td>
                  <td className="border border-slate-400 px-1 py-1 text-center font-mono">
                    {res.gradeCounts['A-']}
                  </td>
                  <td className="border border-slate-400 px-1 py-1 text-center font-mono text-rose-700 font-bold">
                    {res.gradeCounts.F}
                  </td>
                </tr>
              ))
            )}
          </tbody>

          {/* Aggregate Footer Rows: Highest, Lowest, Average */}
          {results.length > 0 && (
            <tfoot className="bg-slate-50 font-mono text-[10px]">
              <tr>
                <td
                  colSpan={2}
                  className="border border-slate-500 px-2 py-1 font-sans font-bold text-slate-800"
                >
                  Highest Marks
                </td>
                {exam.subjects.map((sub) => (
                  <td
                    key={sub.id}
                    colSpan={2}
                    className="border border-slate-500 px-1.5 py-1 text-center font-bold text-emerald-700"
                  >
                    {highestBySubject[sub.id] ?? 0}
                  </td>
                ))}
                <td className="border border-slate-500 px-1.5 py-1 text-center font-bold">
                  {maxTotalObtained}
                </td>
                <td className="border border-slate-500 px-1.5 py-1 text-center">
                  {Math.max(...results.map((r) => r.percentage)).toFixed(1)}
                </td>
                <td className="border border-slate-500 px-1.5 py-1 text-center font-bold">
                  {Math.max(...results.map((r) => r.gpa)).toFixed(2)}
                </td>
                <td colSpan={6} className="border border-slate-500 px-1.5 py-1 text-center">
                  —
                </td>
              </tr>
              <tr>
                <td
                  colSpan={2}
                  className="border border-slate-500 px-2 py-1 font-sans font-bold text-slate-800"
                >
                  Lowest Marks
                </td>
                {exam.subjects.map((sub) => (
                  <td
                    key={sub.id}
                    colSpan={2}
                    className="border border-slate-500 px-1.5 py-1 text-center text-rose-700 font-semibold"
                  >
                    {lowestBySubject[sub.id] ?? 0}
                  </td>
                ))}
                <td className="border border-slate-500 px-1.5 py-1 text-center">
                  {Math.min(...results.map((r) => r.totalObtained))}
                </td>
                <td className="border border-slate-500 px-1.5 py-1 text-center">
                  {Math.min(...results.map((r) => r.percentage)).toFixed(1)}
                </td>
                <td className="border border-slate-500 px-1.5 py-1 text-center">
                  {Math.min(...results.map((r) => r.gpa)).toFixed(2)}
                </td>
                <td colSpan={6} className="border border-slate-500 px-1.5 py-1 text-center">
                  —
                </td>
              </tr>
              <tr>
                <td
                  colSpan={2}
                  className="border border-slate-500 px-2 py-1 font-sans font-bold text-slate-800"
                >
                  Average Marks
                </td>
                {exam.subjects.map((sub) => (
                  <td
                    key={sub.id}
                    colSpan={2}
                    className="border border-slate-500 px-1.5 py-1 text-center text-slate-800"
                  >
                    {(averageBySubject[sub.id] ?? 0).toFixed(1)}
                  </td>
                ))}
                <td className="border border-slate-500 px-1.5 py-1 text-center font-semibold">
                  {(
                    results.reduce((s, r) => s + r.totalObtained, 0) / results.length
                  ).toFixed(1)}
                </td>
                <td className="border border-slate-500 px-1.5 py-1 text-center">
                  {(
                    results.reduce((s, r) => s + r.percentage, 0) / results.length
                  ).toFixed(1)}
                </td>
                <td colSpan={7} className="border border-slate-500 px-1.5 py-1 text-center">
                  —
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Bottom Summary Counts Mini Table */}
      <div className="pt-2 max-w-sm break-inside-avoid">
        <table className="w-full border-collapse border border-slate-400 text-[10px]">
          <tbody>
            {[
              ['Total Students', summary.totalStudents],
              ['Students Passed', summary.passed],
              ['Students Failed', summary.failed],
              ['Students Absent', summary.absent],
              ['Students Obtained A+', summary.gradeCounts['A+']],
              ['Students Obtained A', summary.gradeCounts.A],
              ['Students Obtained A-', summary.gradeCounts['A-']],
              ['Students Obtained F', summary.gradeCounts.F],
            ].map(([label, val]) => (
              <tr key={String(label)}>
                <td className="border border-slate-400 px-2.5 py-0.5 font-semibold bg-slate-50">
                  {label}
                </td>
                <td className="w-20 border border-slate-400 px-2.5 py-0.5 text-center font-mono font-bold">
                  {val}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ReportSignatureFooter settings={settings} />
    </div>
  );
}

function TabSubPairHeader() {
  return (
    <>
      <th className="border border-slate-500 px-1 py-0.5 text-center">Obt</th>
      <th className="border border-slate-500 px-1 py-0.5 text-center">GP</th>
    </>
  );
}

function TabScoreCells({
  sc,
}: {
  sc?: {
    obtained: number | null;
    isAbsent: boolean;
    isPass: boolean;
    gp: number;
  };
}) {
  return (
    <>
      <td className="border border-slate-400 px-1 py-1 text-center font-mono">
        {!sc || sc.isAbsent || sc.obtained === null ? (
          <span className="text-amber-700 font-semibold">Ab</span>
        ) : !sc.isPass ? (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-rose-600 px-1 text-[9px] font-bold text-rose-700">
            {sc.obtained}
          </span>
        ) : (
          <span>{sc.obtained}</span>
        )}
      </td>
      <td className="border border-slate-400 px-1 py-1 text-center font-mono text-slate-600">
        {sc ? sc.gp.toFixed(1) : '0.0'}
      </td>
    </>
  );
}

/* ========================================================================== */
/* 5. TEACHER-WISE RESULT REPORT                                              */
/* ========================================================================== */
export function TeacherWiseResultReport({
  settings,
  exam,
  teacher,
  rows,
}: {
  settings: CollegeSettings;
  exam: ExamConfig;
  teacher: Teacher | null;
  rows: TeacherSubjectAnalyticsRow[];
}) {
  return (
    <div className="space-y-6 text-slate-900">
      <FormalReportHeader
        settings={settings}
        exam={exam}
        badgeTitle="Teacher-Wise Result"
        teacherLabel={
          teacher
            ? `Teacher: ${teacher.name} (${teacher.teacherCode})`
            : 'No Teacher Selected'
        }
      />

      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-slate-400 text-[11px]">
          <BreakdownGroupedHead leadHeaders={['SL', 'Class', 'Section', 'Subject']} />
          <tbody>
            {!teacher ? (
              <tr>
                <td
                  colSpan={23}
                  className="border border-slate-400 px-4 py-8 text-center text-slate-500"
                >
                  Select a teacher from the toolbar above to evaluate teacher-wise subject performance.
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={23}
                  className="border border-slate-400 px-4 py-8 text-center text-slate-500"
                >
                  No subjects in &ldquo;{exam.name}&rdquo; matched {teacher.name} ({teacher.subject || 'Unassigned'}). Assign a teacher or subject name matching {teacher.subject}.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr
                  key={`${row.classObj.id}_${row.section}_${row.subject.id}`}
                  className="hover:bg-slate-50"
                >
                  <td className="border border-slate-400 px-2 py-1 text-center font-mono">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-400 px-2 py-1 font-semibold whitespace-nowrap">
                    {row.classObj.name}
                  </td>
                  <td className="border border-slate-400 px-2 py-1 text-center font-mono">
                    {row.section}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-1 font-semibold whitespace-nowrap">
                    {row.subject.subjectName}
                  </td>
                  <BreakdownMetricCells row={row} />
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ReportSignatureFooter settings={settings} />
    </div>
  );
}
