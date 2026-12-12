import { useEffect, useMemo, useState } from 'react';
import { FileSignature, FileText, Printer, Sparkles } from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  ExamConfig,
  ExamRoomAssignment,
  ExamSubjectSchedule,
  Student,
} from '../types/college';

interface ExamSignatureSheetPanelProps {
  exam: ExamConfig;
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  studentMap: Map<string, Student>;
  settings: CollegeSettings;
}

function formatDateReadable(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateCompact(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ExamSignatureSheetPanel({
  exam,
  classes,
  classMap,
  studentMap,
  settings,
}: ExamSignatureSheetPanelProps) {
  const examClasses = useMemo(() => {
    if (exam.classIds.length === 0) return classes;
    const set = new Set(exam.classIds);
    return classes.filter((c) => set.has(c.id));
  }, [classes, exam.classIds]);

  const [sheetMode, setSheetMode] = useState<'combined' | 'per-subject'>('combined');
  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    exam.rooms[0]?.id ?? 'all'
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    exam.subjects[0]?.id ?? 'all'
  );
  const [includeOmrCol, setIncludeOmrCol] = useState<boolean>(true);
  const [showPhoto, setShowPhoto] = useState<boolean>(true);
  const [extraBlankRows, setExtraBlankRows] = useState<number>(2);
  const [invigilatorName, setInvigilatorName] = useState<string>('');
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedClassId('all');
    setGeneratedKey(null);
  }, [exam.id]);

  // Keep selections valid when user switches exams
  const validRoomId =
    selectedRoomId === 'all' || exam.rooms.some((r) => r.id === selectedRoomId)
      ? selectedRoomId
      : exam.rooms[0]?.id ?? 'all';

  const validSubjectId =
    selectedSubjectId === 'all' ||
    exam.subjects.some((s) => s.id === selectedSubjectId)
      ? selectedSubjectId
      : exam.subjects[0]?.id ?? 'all';

  const sortedSubjects = useMemo<ExamSubjectSchedule[]>(() => {
    return [...exam.subjects].sort((a, b) => a.examDate.localeCompare(b.examDate));
  }, [exam.subjects]);

  const targetRooms = useMemo<ExamRoomAssignment[]>(() => {
    if (validRoomId === 'all') return exam.rooms;
    return exam.rooms.filter((r) => r.id === validRoomId);
  }, [exam.rooms, validRoomId]);

  const targetSubjects = useMemo<ExamSubjectSchedule[]>(() => {
    if (validSubjectId === 'all') return sortedSubjects;
    return sortedSubjects.filter((s) => s.id === validSubjectId);
  }, [sortedSubjects, validSubjectId]);

  const currentSelectionKey = `${exam.id}__${sheetMode}__${selectedClassId}__${validRoomId}__${
    sheetMode === 'per-subject' ? validSubjectId : 'ALL_SUBS'
  }`;
  const isGenerated = generatedKey === currentSelectionKey;

  // Combined All-Subjects Room Sheets (1 sheet per room, columns for EVERY subject)
  const combinedSheets = useMemo(() => {
    return targetRooms
      .map((room) => {
        const rows = room.allocations
          .map((alloc) => ({
            seatNo: alloc.seatNo,
            student: studentMap.get(alloc.studentId),
          }))
          .filter((item): item is { seatNo: string; student: Student } => {
            if (!item.student) return false;
            if (selectedClassId !== 'all' && item.student.classId !== selectedClassId) {
              return false;
            }
            return true;
          });

        if (selectedClassId !== 'all' && rows.length === 0) return null;

        const classNames = Array.from(
          new Set(rows.map((r) => classMap.get(r.student.classId)?.code ?? 'Class'))
        );

        return {
          key: `combined_${room.id}`,
          room,
          subjects: sortedSubjects,
          rows,
          classesLabel: classNames.join(', ') || '—',
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [targetRooms, sortedSubjects, studentMap, classMap, selectedClassId]);

  // Per-Subject Sheets (Room x Subject)
  const sheets = useMemo(() => {
    const list: {
      key: string;
      room: ExamRoomAssignment;
      subject: ExamSubjectSchedule;
      rows: { seatNo: string; student: Student }[];
      classesLabel: string;
    }[] = [];

    targetRooms.forEach((room) => {
      const rows = room.allocations
        .map((alloc) => ({
          seatNo: alloc.seatNo,
          student: studentMap.get(alloc.studentId),
        }))
        .filter((item): item is { seatNo: string; student: Student } => {
          if (!item.student) return false;
          if (selectedClassId !== 'all' && item.student.classId !== selectedClassId) {
            return false;
          }
          return true;
        });

      if (selectedClassId !== 'all' && rows.length === 0) return;

      const classNames = Array.from(
        new Set(
          rows.map((r) => classMap.get(r.student.classId)?.code ?? 'Class')
        )
      );

      targetSubjects.forEach((subject) => {
        list.push({
          key: `${room.id}__${subject.id}`,
          room,
          subject,
          rows,
          classesLabel: classNames.join(', ') || '—',
        });
      });
    });

    return list;
  }, [targetRooms, targetSubjects, studentMap, classMap, selectedClassId]);

  const activeSheetCount =
    sheetMode === 'combined' ? combinedSheets.length : sheets.length;
  const useLandscapePrint = sheetMode === 'combined' && sortedSubjects.length > 3;

  const blankArray = Array.from({ length: extraBlankRows }, (_, i) => i);

  return (
    <div className="space-y-5">
      <style>{`
        @media print {
          @page {
            size: ${useLandscapePrint ? 'A4 landscape' : 'A4 portrait'};
            margin: 7mm;
          }
          body {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {/* Controls Bar (Hidden in Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <FileSignature className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Examination Attendance &amp; Signature Sheet ({activeSheetCount}{' '}
                {activeSheetCount === 1 ? 'Sheet' : 'Sheets'})
              </h2>
              <p className="text-xs text-slate-500">
                {sheetMode === 'combined'
                  ? `Combined sheet showing all ${sortedSubjects.length} subject columns so students can sign per subject`
                  : 'Single-subject attendance & signature sheets with Answer Script/OMR tracking'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGeneratedKey(currentSelectionKey)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 ${
                isGenerated
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              <Sparkles className="h-4 w-4" />
              {isGenerated ? 'Regenerate Sheet' : 'Generate Sheet'}
            </button>
            {isGenerated && (
              <button
                type="button"
                onClick={() => window.print()}
                disabled={activeSheetCount === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
              >
                <Printer className="h-4 w-4" />
                Print Signature Sheet{activeSheetCount > 1 ? 's' : ''}
              </button>
            )}
          </div>
        </div>

        {/* Sheet Layout Mode Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-white p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setSheetMode('combined')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                sheetMode === 'combined'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Subjects Combined ({sortedSubjects.length} Columns)
            </button>
            <button
              type="button"
              onClick={() => setSheetMode('per-subject')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                sheetMode === 'per-subject'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Separate Sheet per Subject
            </button>
          </div>
          {useLandscapePrint && (
            <span className="text-[11px] font-medium text-indigo-700">
              Prints automatically in A4 Landscape so all {sortedSubjects.length} subject signature columns fit clearly
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Select Class *
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="all">All Exam Classes</option>
              {examClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Select Exam Room *
            </label>
            <select
              value={validRoomId}
              onChange={(e) => setSelectedRoomId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="all">All Assigned Rooms ({exam.rooms.length})</option>
              {exam.rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.roomNo} ({room.allocations.length} students)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {sheetMode === 'combined'
                ? 'Subjects Included'
                : 'Assigned Subject (From Exam Setup) *'}
            </label>
            {sheetMode === 'combined' ? (
              <div className="flex h-[38px] items-center rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 text-xs font-semibold text-indigo-800">
                All {sortedSubjects.length} Assigned Subjects
              </div>
            ) : (
              <select
                value={validSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="all">
                  All Exam Subjects ({exam.subjects.length})
                </option>
                {sortedSubjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.subjectName}
                    {sub.subjectCode ? ` (${sub.subjectCode})` : ''} — {sub.examDate}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Invigilator Name (Optional)
            </label>
            <input
              type="text"
              value={invigilatorName}
              onChange={(e) => setInvigilatorName(e.target.value)}
              placeholder="e.g. Prof. Kamal Uddin"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Extra Blank Rows
            </label>
            <select
              value={extraBlankRows}
              onChange={(e) => setExtraBlankRows(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value={0}>0 rows</option>
              <option value={2}>2 extra rows</option>
              <option value={5}>5 extra rows</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 border-t border-slate-100 pt-3 text-xs text-slate-700">
          {sheetMode === 'per-subject' && (
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={includeOmrCol}
                onChange={(e) => setIncludeOmrCol(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <span>Include Answer Script / OMR No. column</span>
            </label>
          )}
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={showPhoto}
              onChange={(e) => setShowPhoto(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span>Show Student Photo column</span>
          </label>
        </div>
      </div>

      {/* Empty States or Printable Sheets */}
      {exam.rooms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
          No exam rooms configured yet. Go to <strong>Seat Plan</strong> tab to add rooms and assign students.
        </div>
      ) : exam.subjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
          No subjects assigned to this exam yet. Go to <strong>Exam &amp; Subjects Setup</strong> tab to add subjects.
        </div>
      ) : !isGenerated ? (
        <div className="no-print rounded-2xl border-2 border-dashed border-indigo-200 bg-white px-6 py-14 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <FileText className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">
              Select Year, Exam &amp; Class to Generate Signature Sheets
            </h3>
            <p className="text-xs text-slate-500">
              Year <strong className="font-mono text-slate-800">{exam.academicYear}</strong> · Exam{' '}
              <strong className="text-slate-800">{exam.name}</strong> · Class{' '}
              <strong className="text-slate-800">
                {selectedClassId === 'all'
                  ? 'All Exam Classes'
                  : classMap.get(selectedClassId)?.name ?? selectedClassId}
              </strong>{' '}
              · Mode{' '}
              <strong className="text-indigo-700">
                {sheetMode === 'combined'
                  ? `All ${sortedSubjects.length} Subjects Combined`
                  : 'Per-Subject'}
              </strong>{' '}
              ({activeSheetCount} {activeSheetCount === 1 ? 'Sheet' : 'Sheets'})
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGeneratedKey(currentSelectionKey)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Sparkles className="h-4 w-4" />
            Generate Signature Sheet
          </button>
        </div>
      ) : sheetMode === 'combined' ? (
        <div className="space-y-6 print:space-y-0">
          {combinedSheets.map((sheet, idx) => (
            <section
              key={sheet.key}
              className={`rounded-2xl border-2 border-slate-800 bg-white p-6 shadow-xs print:rounded-none print:border-none print:p-0 print:shadow-none ${
                idx < combinedSheets.length - 1 ? 'print:break-after-page' : ''
              }`}
            >
              {/* Official College Header */}
              <div className="border-b-2 border-slate-900 pb-3 text-center">
                <div className="flex flex-col items-center">
                  {settings.logoUrl && (
                    <img
                      src={settings.logoUrl}
                      alt={settings.collegeName}
                      className="mb-1.5 h-11 w-11 rounded-lg border border-slate-200 bg-white p-0.5 object-contain"
                    />
                  )}
                  <h3 className="font-display text-lg font-extrabold text-slate-900 print:text-base">
                    {settings.collegeName}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {settings.address} · {settings.phone}
                    {settings.eiinCode ? ` · ${settings.eiinCode}` : ''}
                  </p>
                </div>
                <p className="mt-2 font-display text-sm font-extrabold tracking-wider text-indigo-900 uppercase">
                  Examination Attendance &amp; All-Subjects Signature Sheet
                </p>
                <p className="text-xs font-semibold text-slate-700">
                  {exam.name} · Session {exam.academicYear}
                </p>
              </div>

              {/* Room Metadata Bar */}
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border border-slate-400 bg-slate-50/70 px-3.5 py-2 text-xs sm:grid-cols-4 print:bg-white">
                <div>
                  <span className="text-slate-500">Exam Room:</span>{' '}
                  <span className="font-bold text-slate-900">
                    {sheet.room.roomNo}
                    {sheet.room.roomName ? ` (${sheet.room.roomName})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Classes in Room:</span>{' '}
                  <span className="font-semibold text-slate-900">{sheet.classesLabel}</span>
                </div>
                <div>
                  <span className="text-slate-500">Examinees / Subjects:</span>{' '}
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {sheet.rows.length} / {sheet.subjects.length}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Invigilator:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {invigilatorName.trim() || '_________________'}
                  </span>
                </div>
              </div>

              {/* Combined Multi-Subject Signature Table */}
              <div className="mt-3 overflow-x-auto print:overflow-visible">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-indigo-50/80 text-slate-900 print:bg-slate-100">
                      <th className="w-8 border border-slate-500 px-1.5 py-2 text-center font-bold">
                        SL
                      </th>
                      <th className="w-16 border border-slate-500 px-1.5 py-2 text-center font-bold">
                        Seat No
                      </th>
                      <th className="w-12 border border-slate-500 px-1.5 py-2 text-center font-bold">
                        Roll
                      </th>
                      <th className="w-20 border border-slate-500 px-1.5 py-2 font-bold">
                        Student ID
                      </th>
                      {showPhoto && (
                        <th className="w-10 border border-slate-500 px-1 py-2 text-center font-bold">
                          Photo
                        </th>
                      )}
                      <th className="min-w-[140px] border border-slate-500 px-2 py-2 font-bold">
                        Student Name &amp; Class
                      </th>
                      {sheet.subjects.map((sub) => (
                        <th
                          key={sub.id}
                          className="min-w-[92px] border border-slate-500 px-1.5 py-1.5 text-center align-top"
                        >
                          <p className="font-bold text-slate-900 leading-tight">
                            {sub.subjectName}
                          </p>
                          <p className="mt-0.5 text-[9px] font-medium text-slate-600">
                            {sub.subjectCode ? `${sub.subjectCode} · ` : ''}
                            {formatDateCompact(sub.examDate)}
                          </p>
                          <p className="mt-0.5 text-[9px] font-semibold tracking-wider text-indigo-800 uppercase">
                            Signature
                          </p>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5 + (showPhoto ? 1 : 0) + sheet.subjects.length}
                          className="border border-slate-500 py-8 text-center text-slate-500"
                        >
                          No students assigned to {sheet.room.roomNo}. Assign seats in the Seat Plan tab.
                        </td>
                      </tr>
                    ) : (
                      sheet.rows.map(({ seatNo, student }, rIdx) => {
                        const cls = classMap.get(student.classId);
                        return (
                          <tr key={student.id} className="h-11">
                            <td className="border border-slate-500 px-1 py-1 text-center font-mono text-[11px] text-slate-700 tabular-nums">
                              {rIdx + 1}
                            </td>
                            <td className="border border-slate-500 px-1.5 py-1 text-center font-mono text-[11px] font-bold text-indigo-800">
                              {seatNo}
                            </td>
                            <td className="border border-slate-500 px-1.5 py-1 text-center font-mono font-bold text-slate-900 tabular-nums">
                              {student.rollNo}
                            </td>
                            <td className="border border-slate-500 px-1.5 py-1 font-mono text-[10px] text-slate-700">
                              {student.studentCode}
                            </td>
                            {showPhoto && (
                              <td className="border border-slate-500 p-1 text-center">
                                {student.photoUrl ? (
                                  <img
                                    src={student.photoUrl}
                                    alt={student.name}
                                    className="mx-auto h-8 w-7 rounded-xs border border-slate-200 object-cover"
                                  />
                                ) : (
                                  <div className="mx-auto flex h-8 w-7 items-center justify-center rounded-xs bg-slate-100 text-[9px] font-bold text-slate-600">
                                    {getInitials(student.name)}
                                  </div>
                                )}
                              </td>
                            )}
                            <td className="border border-slate-500 px-2 py-1">
                              <p className="font-semibold text-slate-900 leading-tight">
                                {student.name}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {cls?.code ?? cls?.name} · Sec {student.section}
                              </p>
                            </td>
                            {sheet.subjects.map((sub) => (
                              <td
                                key={sub.id}
                                className="border border-slate-500 bg-white px-1.5 py-1 align-bottom"
                              >
                                <div className="h-7 w-full border-b border-dotted border-slate-300" />
                              </td>
                            ))}
                          </tr>
                        );
                      })
                    )}

                    {/* Extra Blank Rows for late/unlisted examinees */}
                    {blankArray.map((bIdx) => (
                      <tr key={`combined_blank_${bIdx}`} className="h-11">
                        <td className="border border-slate-500 bg-white px-1 py-1" />
                        <td className="border border-slate-500 bg-white px-1.5 py-1" />
                        <td className="border border-slate-500 bg-white px-1.5 py-1" />
                        <td className="border border-slate-500 bg-white px-1.5 py-1" />
                        {showPhoto && (
                          <td className="border border-slate-500 bg-white p-1" />
                        )}
                        <td className="border border-slate-500 bg-white px-2 py-1" />
                        {sheet.subjects.map((sub) => (
                          <td
                            key={sub.id}
                            className="border border-slate-500 bg-white px-1.5 py-1 align-bottom"
                          >
                            <div className="h-7 w-full border-b border-dotted border-slate-300" />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Bottom Summary & Official Signatures */}
              <div className="mt-5 flex flex-wrap items-end justify-between gap-6 border-t border-slate-200 pt-4 text-xs text-slate-700">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="rounded border border-slate-400 px-3 py-1.5">
                    <span className="text-slate-500">Assigned:</span>{' '}
                    <strong className="font-mono">{sheet.rows.length}</strong>
                  </div>
                  <div className="rounded border border-slate-400 px-3 py-1.5">
                    <span className="text-slate-500">Subjects:</span>{' '}
                    <strong className="font-mono">{sheet.subjects.length}</strong>
                  </div>
                </div>

                <div className="flex items-end gap-8">
                  <div className="text-center">
                    <div className="mb-1 w-36 border-b border-slate-600 pt-5" />
                    <p className="font-semibold text-slate-700">
                      Room Invigilator Signature
                    </p>
                  </div>
                  <div className="text-center">
                    <div className="mb-1 w-36 border-b border-slate-600 pt-5" />
                    <p className="font-semibold text-slate-700">
                      Center Superintendent
                    </p>
                  </div>
                  <div className="text-center">
                    <div className="mb-1 flex h-8 w-36 items-end justify-center border-b border-slate-600 pb-0.5">
                      {settings.principalSignatureUrl && (
                        <img
                          src={settings.principalSignatureUrl}
                          alt="Principal Signature"
                          className="max-h-7 max-w-full object-contain"
                        />
                      )}
                    </div>
                    {settings.principalName && (
                      <p className="text-[10px] font-bold text-slate-900">
                        {settings.principalName}
                      </p>
                    )}
                    <p className="font-semibold text-slate-700">Principal</p>
                  </div>
                </div>
              </div>

              <p className="mt-3 text-center text-[10px] text-slate-400">
                Software Developed By Shoriful Islam
              </p>
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-6 print:space-y-0">
          {sheets.map((sheet, idx) => (
            <section
              key={sheet.key}
              className={`rounded-2xl border-2 border-slate-800 bg-white p-6 shadow-xs print:rounded-none print:border-none print:p-0 print:shadow-none ${
                idx < sheets.length - 1 ? 'print:break-after-page' : ''
              }`}
            >
              {/* Centered College Header */}
              <div className="border-b-2 border-slate-900 pb-3 text-center">
                <div className="flex flex-col items-center">
                  {settings.logoUrl && (
                    <img
                      src={settings.logoUrl}
                      alt={settings.collegeName}
                      className="mb-1 h-10 w-10 object-contain"
                    />
                  )}
                  <h3 className="font-display text-lg font-extrabold text-slate-900 print:text-base">
                    {settings.collegeName}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {settings.address} · {settings.phone}
                    {settings.eiinCode ? ` · ${settings.eiinCode}` : ''}
                  </p>
                </div>
                <p className="mt-2 font-display text-sm font-extrabold tracking-wider text-slate-900 uppercase">
                  Room-Wise Examination Attendance &amp; Signature Sheet
                </p>
                <p className="text-xs font-semibold text-slate-700">
                  {exam.name} · Session {exam.academicYear}
                </p>
              </div>

              {/* Room & Subject Metadata Box */}
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border border-slate-400 bg-slate-50/70 px-3.5 py-2.5 text-xs sm:grid-cols-3 print:bg-white">
                <div>
                  <span className="text-slate-500">Exam Room:</span>{' '}
                  <span className="font-bold text-slate-900">
                    {sheet.room.roomNo}
                    {sheet.room.roomName ? ` (${sheet.room.roomName})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Subject:</span>{' '}
                  <span className="font-bold text-indigo-800">
                    {sheet.subject.subjectName}
                    {sheet.subject.subjectCode
                      ? ` (${sheet.subject.subjectCode})`
                      : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Date &amp; Time:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {formatDateReadable(sheet.subject.examDate)} ·{' '}
                    {sheet.subject.startTime} – {sheet.subject.endTime}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Classes in Room:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {sheet.classesLabel}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Total Examinees:</span>{' '}
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {sheet.rows.length}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Invigilator:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {invigilatorName.trim() || '_____________________'}
                  </span>
                </div>
              </div>

              {/* Signature Table */}
              <div className="mt-3 overflow-x-auto print:overflow-visible">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-900 print:bg-slate-100">
                      <th className="w-9 border border-slate-400 px-1.5 py-2 text-center font-bold">
                        SL
                      </th>
                      <th className="w-20 border border-slate-400 px-2 py-2 text-center font-bold">
                        Seat No
                      </th>
                      <th className="w-16 border border-slate-400 px-2 py-2 text-center font-bold">
                        Roll
                      </th>
                      <th className="w-24 border border-slate-400 px-2 py-2 font-bold">
                        Student ID
                      </th>
                      {showPhoto && (
                        <th className="w-12 border border-slate-400 px-1.5 py-2 text-center font-bold">
                          Photo
                        </th>
                      )}
                      <th className="min-w-[155px] border border-slate-400 px-2.5 py-2 font-bold">
                        Student Name &amp; Class
                      </th>
                      {includeOmrCol && (
                        <th className="w-28 border border-slate-400 px-2 py-2 text-center font-bold">
                          Script / OMR No.
                        </th>
                      )}
                      <th className="min-w-[140px] border border-slate-400 px-2 py-2 text-center font-bold">
                        Examinee Signature
                      </th>
                      <th className="w-24 border border-slate-400 px-2 py-2 text-center font-bold">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={
                            6 +
                            (showPhoto ? 1 : 0) +
                            (includeOmrCol ? 1 : 0) +
                            1
                          }
                          className="border border-slate-400 py-8 text-center text-slate-500"
                        >
                          No students assigned to {sheet.room.roomNo}. Assign seats in the Seat Plan tab.
                        </td>
                      </tr>
                    ) : (
                      sheet.rows.map(({ seatNo, student }, rIdx) => {
                        const cls = classMap.get(student.classId);
                        return (
                          <tr key={student.id} className="h-10">
                            <td className="border border-slate-400 px-1.5 py-1 text-center font-mono text-slate-700 tabular-nums">
                              {rIdx + 1}
                            </td>
                            <td className="border border-slate-400 px-2 py-1 text-center font-mono font-bold text-indigo-800">
                              {seatNo}
                            </td>
                            <td className="border border-slate-400 px-2 py-1 text-center font-mono font-bold text-slate-900 tabular-nums">
                              {student.rollNo}
                            </td>
                            <td className="border border-slate-400 px-2 py-1 font-mono text-[11px] text-slate-700">
                              {student.studentCode}
                            </td>
                            {showPhoto && (
                              <td className="border border-slate-400 p-1 text-center">
                                {student.photoUrl ? (
                                  <img
                                    src={student.photoUrl}
                                    alt={student.name}
                                    className="mx-auto h-8 w-7 rounded-xs object-cover"
                                  />
                                ) : (
                                  <span className="text-[9px] text-slate-400">
                                    —
                                  </span>
                                )}
                              </td>
                            )}
                            <td className="border border-slate-400 px-2.5 py-1">
                              <p className="font-semibold text-slate-900">
                                {student.name}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {cls?.code ?? cls?.name} · Sec {student.section}
                              </p>
                            </td>
                            {includeOmrCol && (
                              <td className="border border-slate-400 bg-white px-2 py-1" />
                            )}
                            <td className="border border-slate-400 bg-white px-2 py-1" />
                            <td className="border border-slate-400 bg-white px-1.5 py-1 text-center font-mono text-[10px] text-slate-700 whitespace-nowrap">
                              <span className="mr-1.5 inline-flex items-center gap-0.5">
                                <span className="inline-block h-3 w-3 border border-slate-600 align-middle" />{' '}
                                P
                              </span>
                              <span className="inline-flex items-center gap-0.5">
                                <span className="inline-block h-3 w-3 border border-slate-600 align-middle" />{' '}
                                A
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}

                    {/* Extra Blank Rows for late/unlisted examinees */}
                    {blankArray.map((bIdx) => (
                      <tr key={`blank_${bIdx}`} className="h-10">
                        <td className="border border-slate-400 bg-white px-1.5 py-1" />
                        <td className="border border-slate-400 bg-white px-2 py-1" />
                        <td className="border border-slate-400 bg-white px-2 py-1" />
                        <td className="border border-slate-400 bg-white px-2 py-1" />
                        {showPhoto && (
                          <td className="border border-slate-400 bg-white p-1" />
                        )}
                        <td className="border border-slate-400 bg-white px-2.5 py-1" />
                        {includeOmrCol && (
                          <td className="border border-slate-400 bg-white px-2 py-1" />
                        )}
                        <td className="border border-slate-400 bg-white px-2 py-1" />
                        <td className="border border-slate-400 bg-white px-1.5 py-1 text-center font-mono text-[10px] text-slate-700 whitespace-nowrap">
                          <span className="mr-1.5 inline-flex items-center gap-0.5">
                            <span className="inline-block h-3 w-3 border border-slate-600 align-middle" />{' '}
                            P
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <span className="inline-block h-3 w-3 border border-slate-600 align-middle" />{' '}
                            A
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Bottom Summary & Invigilator Signatures */}
              <div className="mt-5 flex flex-wrap items-end justify-between gap-6 border-t border-slate-200 pt-4 text-xs text-slate-700">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="rounded border border-slate-400 px-3 py-1.5">
                    <span className="text-slate-500">Assigned:</span>{' '}
                    <strong className="font-mono">{sheet.rows.length}</strong>
                  </div>
                  <div className="rounded border border-slate-400 px-3 py-1.5">
                    <span className="text-slate-500">Present:</span>{' '}
                    <span className="inline-block w-10 border-b border-dotted border-slate-500" />
                  </div>
                  <div className="rounded border border-slate-400 px-3 py-1.5">
                    <span className="text-slate-500">Absent:</span>{' '}
                    <span className="inline-block w-10 border-b border-dotted border-slate-500" />
                  </div>
                </div>

                <div className="flex items-end gap-8">
                  <div className="text-center">
                    <div className="mb-1 w-36 border-b border-slate-600 pt-5" />
                    <p className="font-semibold text-slate-700">
                      Room Invigilator Signature
                    </p>
                  </div>
                  <div className="text-center">
                    <div className="mb-1 w-36 border-b border-slate-600 pt-5" />
                    <p className="font-semibold text-slate-700">
                      Center Superintendent
                    </p>
                  </div>
                  <div className="text-center">
                    <div className="mb-1 flex h-8 w-36 items-end justify-center border-b border-slate-600 pb-0.5">
                      {settings.principalSignatureUrl && (
                        <img
                          src={settings.principalSignatureUrl}
                          alt="Principal Signature"
                          className="max-h-7 max-w-full object-contain"
                        />
                      )}
                    </div>
                    {settings.principalName && (
                      <p className="text-[10px] font-bold text-slate-900">
                        {settings.principalName}
                      </p>
                    )}
                    <p className="font-semibold text-slate-700">Principal</p>
                  </div>
                </div>
              </div>

              <p className="mt-3 text-center text-[10px] text-slate-400">
                Software Developed By Shoriful Islam
              </p>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
