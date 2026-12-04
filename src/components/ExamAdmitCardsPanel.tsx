import { useEffect, useMemo, useState } from 'react';
import { FileText, Printer, Search, Sparkles } from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  ExamConfig,
  Student,
} from '../types/college';
import { ReceiptBarcode } from './ReceiptBarcode';

interface ExamAdmitCardsPanelProps {
  exam: ExamConfig;
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  students: Student[];
  settings: CollegeSettings;
  autoGenerate?: boolean;
  isStudentPortal?: boolean;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function formatExamDateWithDay(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function ExamAdmitCardsPanel({
  exam,
  classes,
  classMap,
  students,
  settings,
  autoGenerate = false,
  isStudentPortal = false,
}: ExamAdmitCardsPanelProps) {
  const examClasses = useMemo(() => {
    if (exam.classIds.length === 0) return classes;
    const set = new Set(exam.classIds);
    return classes.filter((c) => set.has(c.id));
  }, [classes, exam.classIds]);

  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [filterSection, setFilterSection] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyAssignedRoom, setOnlyAssignedRoom] = useState<boolean>(false);
  const [showBarcode, setShowBarcode] = useState<boolean>(true);
  const [cardsPerPage, setCardsPerPage] = useState<1 | 2>(1);
  const [generatedKey, setGeneratedKey] = useState<string | null>(
    autoGenerate ? `${exam.id}__all__all` : null
  );

  const currentSelectionKey = `${exam.id}__${filterClassId}__${filterSection}`;
  const isGenerated = autoGenerate || generatedKey === currentSelectionKey;

  useEffect(() => {
    if (!autoGenerate) {
      setFilterClassId('all');
      setFilterSection('all');
      setGeneratedKey(null);
    }
  }, [exam.id, autoGenerate]);

  // Map studentId -> { roomNo, roomName, seatNo }
  const seatLookup = useMemo(() => {
    const map = new Map<
      string,
      { roomNo: string; roomName?: string; seatNo: string }
    >();
    exam.rooms.forEach((room) => {
      room.allocations.forEach((alloc) => {
        map.set(alloc.studentId, {
          roomNo: room.roomNo,
          roomName: room.roomName,
          seatNo: alloc.seatNo,
        });
      });
    });
    return map;
  }, [exam.rooms]);

  const availableSections = useMemo(() => {
    const set = new Set<string>();
    const pool =
      filterClassId === 'all'
        ? examClasses
        : examClasses.filter((c) => c.id === filterClassId);
    pool.forEach((c) => c.sections.forEach((sec) => set.add(sec)));
    return Array.from(set).sort();
  }, [examClasses, filterClassId]);

  const sortedSchedule = useMemo(() => {
    return [...exam.subjects].sort((a, b) => a.examDate.localeCompare(b.examDate));
  }, [exam.subjects]);

  const filteredStudents = useMemo(() => {
    const classSet = new Set(exam.classIds);
    const q = searchQuery.trim().toLowerCase();

    return students
      .filter((s) => {
        if (s.status !== 'active') return false;
        if (classSet.size > 0 && !classSet.has(s.classId)) return false;
        if (filterClassId !== 'all' && s.classId !== filterClassId) return false;
        if (filterSection !== 'all' && s.section !== filterSection) return false;
        if (onlyAssignedRoom && !seatLookup.has(s.id)) return false;
        if (q) {
          const matchName = s.name.toLowerCase().includes(q);
          const matchCode = s.studentCode.toLowerCase().includes(q);
          const matchRoll = String(s.rollNo).includes(q);
          return matchName || matchCode || matchRoll;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.classId !== b.classId) return a.classId.localeCompare(b.classId);
        if (a.section !== b.section) return a.section.localeCompare(b.section);
        return a.rollNo - b.rollNo;
      });
  }, [
    students,
    exam.classIds,
    filterClassId,
    filterSection,
    onlyAssignedRoom,
    seatLookup,
    searchQuery,
  ]);

  const contactLine = [settings.address, settings.phone].filter(Boolean).join(' · ');

  return (
    <div className="space-y-5">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
        }
      `}</style>

      {/* Controls Bar (Hidden on print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Admit Card Generator ({filteredStudents.length} Students)
            </h2>
            <p className="text-xs text-slate-500">
              Year <strong className="font-mono text-slate-700">{exam.academicYear}</strong> · Exam{' '}
              <strong className="text-slate-700">{exam.name}</strong> · Class{' '}
              <strong className="text-slate-700">
                {filterClassId === 'all'
                  ? 'All Exam Classes'
                  : classMap.get(filterClassId)?.name ?? filterClassId}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!autoGenerate && (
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
                {isGenerated ? 'Regenerate Admit Cards' : 'Generate Admit Cards'}
              </button>
            )}
            {isGenerated && (
              <button
                type="button"
                onClick={() => window.print()}
                disabled={filteredStudents.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
              >
                <Printer className="h-4 w-4" />
                Print Admit Cards ({filteredStudents.length})
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Class</label>
            <select
              value={filterClassId}
              onChange={(e) => {
                setFilterClassId(e.target.value);
                setFilterSection('all');
              }}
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
            <label className="mb-1 block text-xs font-medium text-slate-700">Section</label>
            <select
              value={filterSection}
              onChange={(e) => setFilterSection(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="all">All Sections</option>
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Search Name / Roll / ID
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g. 101 or Tanvir..."
                className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Print Layout
            </label>
            <select
              value={cardsPerPage}
              onChange={(e) => setCardsPerPage(Number(e.target.value) as 1 | 2)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value={1}>1 Admit Card per Page (Full Detail)</option>
              <option value={2}>2 Admit Cards per Page (Compact)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 border-t border-slate-100 pt-3 text-xs text-slate-700">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={onlyAssignedRoom}
              onChange={(e) => setOnlyAssignedRoom(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span>Show only students assigned to an Exam Room</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={showBarcode}
              onChange={(e) => setShowBarcode(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span>Include Scannable Student ID Barcode</span>
          </label>
        </div>
      </div>

      {/* Admit Cards List or Ready to Generate Prompt */}
      {!isGenerated ? (
        <div className="no-print rounded-2xl border-2 border-dashed border-indigo-200 bg-white px-6 py-14 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <FileText className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">
              Select Year, Exam &amp; Class to Generate Admit Cards
            </h3>
            <p className="text-xs text-slate-500">
              Year <strong className="font-mono text-slate-800">{exam.academicYear}</strong> · Exam{' '}
              <strong className="text-slate-800">{exam.name}</strong> · Class{' '}
              <strong className="text-slate-800">
                {filterClassId === 'all'
                  ? 'All Exam Classes'
                  : classMap.get(filterClassId)?.name ?? filterClassId}
              </strong>{' '}
              ({filteredStudents.length} Students)
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGeneratedKey(currentSelectionKey)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Sparkles className="h-4 w-4" />
            Generate Admit Cards
          </button>
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
          No active students match your selected exam classes or filter.
        </div>
      ) : (
        <div className="space-y-6 print:space-y-4">
          {filteredStudents.map((stu, index) => {
            const cls = classMap.get(stu.classId);
            const seatInfo = seatLookup.get(stu.id);
            const shouldBreakAfter =
              cardsPerPage === 1
                ? index < filteredStudents.length - 1
                : index % 2 === 1 && index < filteredStudents.length - 1;

            return (
              <article
                key={stu.id}
                className={`relative overflow-hidden rounded-2xl border-2 border-slate-800 bg-white p-5 sm:p-6 shadow-xs break-inside-avoid print:rounded-lg print:shadow-none ${
                  cardsPerPage === 2 ? 'print:p-4' : 'print:p-6'
                } ${shouldBreakAfter ? 'print:break-after-page' : ''}`}
                style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
              >
                {/* Faint Centered Institution Logo Watermark */}
                <div
                  className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center select-none"
                  aria-hidden="true"
                >
                  {settings.logoUrl ? (
                    <img
                      src={settings.logoUrl}
                      alt=""
                      className="h-64 w-64 object-contain opacity-[0.08] print:h-56 print:w-56 print:opacity-[0.09]"
                    />
                  ) : (
                    <div className="flex h-60 w-60 flex-col items-center justify-center rounded-full border-4 border-dashed border-slate-900 opacity-[0.05]">
                      <span className="font-display text-5xl font-black tracking-widest text-slate-900">
                        {getInitials(settings.collegeName)}
                      </span>
                      <span className="mt-1 px-4 text-center font-display text-[10px] font-bold tracking-widest text-slate-900 uppercase">
                        {settings.collegeName}
                      </span>
                    </div>
                  )}
                </div>

                <div className="relative z-10">
                  {/* Top Centered College Header */}
                  <div className="border-b-2 border-slate-800 pb-3 text-center">
                  <div className="flex flex-col items-center justify-center">
                    {settings.logoUrl ? (
                      <img
                        src={settings.logoUrl}
                        alt={settings.collegeName}
                        className="mb-1.5 h-12 w-12 rounded-lg border border-slate-200 bg-white object-contain p-0.5 print:h-10 print:w-10"
                      />
                    ) : (
                      <div className="mb-1.5 flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 font-display text-sm font-bold text-white print:h-9 print:w-9">
                        {getInitials(settings.collegeName)}
                      </div>
                    )}
                    <h3 className="font-display text-lg font-extrabold tracking-tight text-slate-900 print:text-base">
                      {settings.collegeName}
                    </h3>
                    {settings.collegeSubtitle && (
                      <p className="text-[11px] font-medium text-slate-600">
                        {settings.collegeSubtitle}
                        {settings.eiinCode ? ` · ${settings.eiinCode}` : ''}
                      </p>
                    )}
                    {contactLine && (
                      <p className="text-[11px] text-slate-500">{contactLine}</p>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-3">
                    <span className="border border-slate-900 bg-slate-900 px-3.5 py-0.5 font-display text-xs font-extrabold tracking-widest text-white uppercase">
                      Admit Card
                    </span>
                    <span className="text-xs font-bold text-slate-800">
                      {exam.name} · Session {exam.academicYear}
                    </span>
                  </div>
                </div>

                {/* Student Identity + Photo + Seat Info */}
                <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    {/* Student Photo */}
                    <div className="h-24 w-20 shrink-0 overflow-hidden rounded-lg border-2 border-slate-300 bg-slate-100 flex items-center justify-center print:h-22 print:w-18">
                      {stu.photoUrl ? (
                        <img
                          src={stu.photoUrl}
                          alt={stu.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="text-center">
                          <span className="font-display text-lg font-bold text-slate-400">
                            {getInitials(stu.name)}
                          </span>
                          <p className="text-[9px] text-slate-400 uppercase">Photo</p>
                        </div>
                      )}
                    </div>

                    {/* Details Grid */}
                    <div className="grid flex-1 grid-cols-1 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <span className="text-slate-500">Examinee Name:</span>{' '}
                        <span className="text-sm font-bold text-slate-900">{stu.name}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Student ID:</span>{' '}
                        <span className="font-mono font-bold text-slate-900">
                          {stu.studentCode}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Roll No:</span>{' '}
                        <span className="font-mono text-sm font-extrabold text-indigo-700 tabular-nums">
                          {stu.rollNo}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Class:</span>{' '}
                        <span className="font-semibold text-slate-900">
                          {cls?.name ?? '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Section:</span>{' '}
                        <span className="font-semibold text-slate-900">
                          Section {stu.section}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Father&apos;s Name:</span>{' '}
                        <span className="font-medium text-slate-800">{stu.fatherName}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Mother&apos;s Name:</span>{' '}
                        <span className="font-medium text-slate-800">{stu.motherName}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Side Box: Room & Seat + Barcode */}
                  <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <div className="rounded-lg border border-slate-800 bg-slate-50/85 px-3 py-2 text-center min-w-[140px]">
                      <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                        Exam Hall &amp; Seat
                      </p>
                      <p className="mt-0.5 font-display text-sm font-extrabold text-slate-900">
                        {seatInfo ? seatInfo.roomNo : 'Unassigned'}
                      </p>
                      <p className="font-mono text-xs font-bold text-indigo-700">
                        {seatInfo ? `Seat: ${seatInfo.seatNo}` : 'Seat: —'}
                      </p>
                    </div>

                    {showBarcode && (
                      <ReceiptBarcode value={stu.studentCode} height={24} />
                    )}
                  </div>
                </div>

                {/* Exam Schedule Table AT THE BOTTOM of the Admit Card */}
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="font-display text-xs font-bold tracking-wider text-slate-800 uppercase">
                      Examination Schedule &amp; Routine
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {sortedSchedule.length} Subject(s)
                    </p>
                  </div>

                  {sortedSchedule.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 px-3 py-3 text-center text-xs text-slate-500">
                      No subjects scheduled yet for this exam. Add subjects in Exam &amp; Subjects Setup.
                    </div>
                  ) : (
                    <table className="w-full border-collapse bg-transparent text-left text-xs">
                      <thead>
                        <tr className="bg-slate-100/80 text-slate-800 print:bg-slate-100/80">
                          <th className="border border-slate-400 px-2.5 py-1.5 font-bold">
                            Date &amp; Day
                          </th>
                          <th className="border border-slate-400 px-2.5 py-1.5 font-bold">
                            Time
                          </th>
                          <th className="border border-slate-400 px-2 py-1.5 text-center font-bold">
                            Code
                          </th>
                          <th className="border border-slate-400 px-2.5 py-1.5 font-bold">
                            Subject / Paper Name
                          </th>
                          <th className="border border-slate-400 px-2 py-1.5 text-center font-bold">
                            Marks
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedSchedule.map((sub) => (
                          <tr key={sub.id}>
                            <td className="border border-slate-300 px-2.5 py-1 font-medium text-slate-900 whitespace-nowrap">
                              {formatExamDateWithDay(sub.examDate)}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                              {sub.startTime} – {sub.endTime}
                            </td>
                            <td className="border border-slate-300 px-2 py-1 text-center font-mono text-[11px] font-semibold text-slate-700">
                              {sub.subjectCode || '—'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1 font-semibold text-slate-900">
                              {sub.subjectName}
                            </td>
                            <td className="border border-slate-300 px-2 py-1 text-center font-mono text-[11px] text-slate-700 tabular-nums">
                              {sub.fullMarks ?? '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Instructions & Signatures Footer */}
                <div className="mt-4 flex flex-col justify-between gap-4 border-t border-slate-200 pt-3 sm:flex-row sm:items-end">
                  <div className="max-w-md text-[10px] leading-relaxed text-slate-600">
                    <p className="font-bold text-slate-800 uppercase">Instructions:</p>
                    <p>
                      {exam.instructions ||
                        'Examinees must carry this Admit Card in the exam hall and follow all examination rules.'}
                    </p>
                  </div>

                  <div className="flex items-end gap-8 shrink-0">
                    <div className="text-center">
                      <div className="mb-1 w-32 border-b border-slate-600 pt-5" />
                      <p className="text-[11px] font-semibold text-slate-700">
                        Controller of Exams
                      </p>
                    </div>
                    <div className="text-center">
                      <div className="mb-1 flex h-9 w-32 items-end justify-center border-b border-slate-600 pb-0.5">
                        {settings.principalSignatureUrl && (
                          <img
                            src={settings.principalSignatureUrl}
                            alt="Principal Signature"
                            className="max-h-8 max-w-full object-contain"
                          />
                        )}
                      </div>
                      {settings.principalName && (
                        <p className="text-[10px] font-bold text-slate-900 leading-tight">
                          {settings.principalName}
                        </p>
                      )}
                      <p className="text-[11px] font-semibold text-slate-700">
                        Principal
                      </p>
                    </div>
                  </div>
                </div>

                  <div className="mt-2.5 border-t border-slate-100 pt-1.5 text-center text-[10px] text-slate-400">
                    Software Developed By Shoriful Islam
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
