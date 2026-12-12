import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  DoorOpen,
  Edit3,
  Plus,
  Printer,
  Shuffle,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  ExamConfig,
  ExamRoomAssignment,
  ExamSeatAllocation,
  Student,
} from '../types/college';
import { CLASS_COLOR_STYLES, generateId } from '../utils/formatters';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getCollegeMonogram(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2 || /^[A-Z0-9]+$/.test(w));
  if (words.length === 0) return 'CLG';
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

interface ExamSeatPlanPanelProps {
  exam: ExamConfig;
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  students: Student[];
  settings: CollegeSettings;
  onUpdateExam: (updated: ExamConfig) => void;
}

type SeatPrintLayout = 'desks' | 'notice';

export function ExamSeatPlanPanel({
  exam,
  classes,
  classMap,
  students,
  settings,
  onUpdateExam,
}: ExamSeatPlanPanelProps) {
  const [printLayout, setPrintLayout] = useState<SeatPrintLayout>('desks');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [selectedRoomFilter, setSelectedRoomFilter] = useState<string>('all');
  const [showPhoto, setShowPhoto] = useState<boolean>(true);
  const [showLogoOnSeat, setShowLogoOnSeat] = useState<boolean>(true);
  const [toastMsg, setToastMsg] = useState('');

  // Room Add/Edit Modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [roomNo, setRoomNo] = useState('');
  const [roomName, setRoomName] = useState('');
  const [capacity, setCapacity] = useState<number>(30);
  const [seatsPerBench, setSeatsPerBench] = useState<number>(2);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [pickerClassId, setPickerClassId] = useState<string>('all');

  // Auto-Assign Mode
  const [autoAssignMode, setAutoAssignMode] = useState<'sequential' | 'interleaved'>(
    'sequential'
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  const studentMap = useMemo(() => {
    const m = new Map<string, Student>();
    students.forEach((s) => m.set(s.id, s));
    return m;
  }, [students]);

  const examClasses = useMemo(() => {
    if (exam.classIds.length === 0) return classes;
    const set = new Set(exam.classIds);
    return classes.filter((c) => set.has(c.id));
  }, [classes, exam.classIds]);

  const eligibleStudents = useMemo(() => {
    const classSet = new Set(exam.classIds);
    return students
      .filter((s) => {
        if (s.status !== 'active') return false;
        if (classSet.size > 0 && !classSet.has(s.classId)) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.classId !== b.classId) return a.classId.localeCompare(b.classId);
        if (a.section !== b.section) return a.section.localeCompare(b.section);
        return a.rollNo - b.rollNo;
      });
  }, [students, exam.classIds]);

  // Map studentId -> roomNo for any assigned student
  const assignedStudentRoomMap = useMemo(() => {
    const m = new Map<string, { roomId: string; roomNo: string }>();
    exam.rooms.forEach((r) => {
      r.allocations.forEach((a) => {
        m.set(a.studentId, { roomId: r.id, roomNo: r.roomNo });
      });
    });
    return m;
  }, [exam.rooms]);

  const unassignedCount = useMemo(
    () => eligibleStudents.filter((s) => !assignedStudentRoomMap.has(s.id)).length,
    [eligibleStudents, assignedStudentRoomMap]
  );

  const openAddRoom = () => {
    setEditingRoomId(null);
    setRoomNo(`Room ${101 + exam.rooms.length}`);
    setRoomName('Academic Building');
    setCapacity(30);
    setSeatsPerBench(2);
    setSelectedStudentIds([]);
    setPickerClassId('all');
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: ExamRoomAssignment) => {
    setEditingRoomId(room.id);
    setRoomNo(room.roomNo);
    setRoomName(room.roomName || '');
    setCapacity(room.capacity);
    setSeatsPerBench(room.seatsPerBench || 2);
    setSelectedStudentIds(room.allocations.map((a) => a.studentId));
    setPickerClassId('all');
    setRoomModalOpen(true);
  };

  const handleToggleStudentForRoom = (stuId: string) => {
    setSelectedStudentIds((prev) => {
      if (prev.includes(stuId)) return prev.filter((id) => id !== stuId);
      if (prev.length >= capacity) return prev;
      return [...prev, stuId];
    });
  };

  const handleSaveRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomNo.trim()) return;

    const cleanRoomNo = roomNo.trim();
    const prefix = cleanRoomNo.replace(/[^0-9A-Za-z]/g, '').slice(-4) || 'RM';
    const allocations: ExamSeatAllocation[] = selectedStudentIds.map((studentId, idx) => ({
      studentId,
      seatNo: `${prefix}-${String(idx + 1).padStart(2, '0')}`,
    }));

    const selectedSet = new Set(selectedStudentIds);
    const roomPayload: ExamRoomAssignment = {
      id: editingRoomId ?? generateId('room'),
      roomNo: cleanRoomNo,
      roomName: roomName.trim() || undefined,
      capacity: Math.max(1, Number(capacity) || 30),
      seatsPerBench: Math.max(1, Number(seatsPerBench) || 2),
      allocations,
    };

    // Remove newly selected students from any other room to prevent duplicate seat assignment
    const sanitizedRooms = exam.rooms.map((r) => {
      if (r.id === roomPayload.id) return roomPayload;
      return {
        ...r,
        allocations: r.allocations.filter((a) => !selectedSet.has(a.studentId)),
      };
    });

    const nextRooms = editingRoomId
      ? sanitizedRooms
      : [...sanitizedRooms, roomPayload];

    onUpdateExam({ ...exam, rooms: nextRooms });
    setRoomModalOpen(false);
    showToast(
      editingRoomId
        ? `Updated ${roomPayload.roomNo} (${allocations.length} seats assigned).`
        : `Added ${roomPayload.roomNo} (${allocations.length} seats assigned).`
    );
  };

  const handleDeleteRoom = (roomId: string, label: string) => {
    onUpdateExam({
      ...exam,
      rooms: exam.rooms.filter((r) => r.id !== roomId),
    });
    showToast(`Removed ${label} from seat plan.`);
  };

  const handleAutoAssignAll = () => {
    if (exam.rooms.length === 0) {
      showToast('Please create at least one room first.');
      return;
    }

    let orderedStudents: Student[] = [];
    if (autoAssignMode === 'sequential') {
      orderedStudents = [...eligibleStudents];
    } else {
      // Interleave students across classes round-robin so adjacent benchmates come from different classes
      const buckets = new Map<string, Student[]>();
      eligibleStudents.forEach((stu) => {
        const key = `${stu.classId}_${stu.section}`;
        const list = buckets.get(key) ?? [];
        list.push(stu);
        buckets.set(key, list);
      });
      const queues = Array.from(buckets.values());
      let added = true;
      while (added) {
        added = false;
        for (const q of queues) {
          const item = q.shift();
          if (item) {
            orderedStudents.push(item);
            added = true;
          }
        }
      }
    }

    let cursor = 0;
    const updatedRooms = exam.rooms.map((room) => {
      const prefix = room.roomNo.replace(/[^0-9A-Za-z]/g, '').slice(-4) || 'RM';
      const nextAllocs: ExamSeatAllocation[] = [];
      for (let i = 0; i < room.capacity && cursor < orderedStudents.length; i += 1) {
        nextAllocs.push({
          studentId: orderedStudents[cursor].id,
          seatNo: `${prefix}-${String(i + 1).padStart(2, '0')}`,
        });
        cursor += 1;
      }
      return { ...room, allocations: nextAllocs };
    });

    onUpdateExam({ ...exam, rooms: updatedRooms });
    showToast(
      `Auto-assigned ${cursor} of ${eligibleStudents.length} students across ${updatedRooms.length} room(s).`
    );
  };

  const visibleRooms = useMemo(() => {
    return exam.rooms.filter((r) => {
      if (selectedRoomFilter !== 'all' && r.id !== selectedRoomFilter) return false;
      if (selectedClassFilter !== 'all') {
        const hasClassStudent = r.allocations.some(
          (a) => studentMap.get(a.studentId)?.classId === selectedClassFilter
        );
        if (!hasClassStudent) return false;
      }
      return true;
    });
  }, [exam.rooms, selectedRoomFilter, selectedClassFilter, studentMap]);

  const pickerStudents = useMemo(() => {
    return eligibleStudents.filter((s) =>
      pickerClassId === 'all' ? true : s.classId === pickerClassId
    );
  }, [eligibleStudents, pickerClassId]);

  const selectPickerClassStudents = () => {
    const idsToAdd = pickerStudents.map((s) => s.id);
    setSelectedStudentIds((prev) => {
      const merged = [...prev];
      for (const id of idsToAdd) {
        if (merged.length >= capacity) break;
        if (!merged.includes(id)) merged.push(id);
      }
      return merged;
    });
  };

  return (
    <div className="space-y-5">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm;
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
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Exam Seat Plan &amp; Room Allocation ({exam.rooms.length} Rooms)
            </h2>
            <p className="text-xs text-slate-500">
              Total eligible students: <strong className="font-mono">{eligibleStudents.length}</strong>{' '}
              · Assigned:{' '}
              <strong className="font-mono text-emerald-700">
                {eligibleStudents.length - unassignedCount}
              </strong>{' '}
              · Unassigned:{' '}
              <strong className="font-mono text-amber-700">{unassignedCount}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddRoom}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Add Room
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={exam.rooms.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300 whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" />
              Print Seat Plan
            </button>
          </div>
        </div>

        {toastMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            {toastMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedClassFilter}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              aria-label="Filter class"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Exam Classes</option>
              {examClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>

            <select
              value={selectedRoomFilter}
              onChange={(e) => setSelectedRoomFilter(e.target.value)}
              aria-label="Filter room"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Rooms ({exam.rooms.length})</option>
              {exam.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.roomNo} ({r.allocations.length}/{r.capacity})
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setPrintLayout('desks')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  printLayout === 'desks'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Room Bench / Seat Map
              </button>
              <button
                type="button"
                onClick={() => setPrintLayout('notice')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  printLayout === 'notice'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Notice Board Summary
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={autoAssignMode}
              onChange={(e) =>
                setAutoAssignMode(e.target.value as 'sequential' | 'interleaved')
              }
              aria-label="Auto assign mode"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="sequential">Sequential Roll Order</option>
              <option value="interleaved">Interleaved (Mix Classes)</option>
            </select>
            <button
              type="button"
              onClick={handleAutoAssignAll}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Auto-Assign Seats
            </button>
          </div>
        </div>

        {printLayout === 'desks' && (
          <div className="flex flex-wrap items-center gap-5 border-t border-slate-100 pt-2.5 text-xs text-slate-700">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={showPhoto}
                onChange={(e) => setShowPhoto(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <span>Show Student Photo on Seat Cards</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={showLogoOnSeat}
                onChange={(e) => setShowLogoOnSeat(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <span>Show College Logo on Seat Cards</span>
            </label>
          </div>
        )}
      </div>

      {/* Printable Seat Plan Output */}
      {exam.rooms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <DoorOpen className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-700">
            No exam rooms configured yet.
          </p>
          <button
            type="button"
            onClick={openAddRoom}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add First Exam Room
          </button>
        </div>
      ) : printLayout === 'notice' ? (
        /* Master Notice Board Summary Sheet */
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs print:rounded-none print:border-none print:p-0 print:shadow-none">
          <div className="border-b-2 border-slate-900 pb-3 text-center">
            <div className="flex flex-col items-center">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.collegeName}
                  className="mb-1.5 h-12 w-12 rounded-xl border border-slate-200 bg-white p-1 object-contain"
                />
              ) : (
                <div className="mb-1.5 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-700 font-display text-sm font-extrabold text-white">
                  {getCollegeMonogram(settings.collegeName)}
                </div>
              )}
              <h3 className="font-display text-lg font-extrabold text-slate-900">
                {settings.collegeName}
              </h3>
              <p className="text-xs text-slate-600">
                {settings.address} · {settings.phone}
                {settings.eiinCode ? ` · ${settings.eiinCode}` : ''}
              </p>
            </div>
            <p className="mt-2 font-display text-sm font-extrabold tracking-wider text-indigo-900 uppercase">
              Examination Seat Plan — Notice Board Summary
            </p>
            <p className="text-xs font-semibold text-slate-700">
              {exam.name} · Session {exam.academicYear}
            </p>
          </div>

          <table className="mt-4 w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-900 print:bg-slate-100">
                <th className="border border-slate-400 px-3 py-2 font-bold">Room No.</th>
                <th className="border border-slate-400 px-3 py-2 font-bold">
                  Class &amp; Section Breakdown
                </th>
                <th className="border border-slate-400 px-3 py-2 font-bold">Roll Numbers</th>
                <th className="border border-slate-400 px-3 py-2 text-center font-bold">
                  Seat Range
                </th>
                <th className="border border-slate-400 px-3 py-2 text-center font-bold">
                  Total Seated
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleRooms.map((room) => {
                const seatedStudents = room.allocations
                  .map((a) => ({ alloc: a, stu: studentMap.get(a.studentId) }))
                  .filter((item): item is { alloc: ExamSeatAllocation; stu: Student } =>
                    Boolean(item.stu)
                  );

                const groups = new Map<string, number[]>();
                seatedStudents.forEach(({ stu }) => {
                  const clsName = classMap.get(stu.classId)?.name ?? stu.classId;
                  const key = `${clsName} (Sec ${stu.section})`;
                  const arr = groups.get(key) ?? [];
                  arr.push(stu.rollNo);
                  groups.set(key, arr);
                });

                const firstSeat = room.allocations[0]?.seatNo ?? '—';
                const lastSeat =
                  room.allocations[room.allocations.length - 1]?.seatNo ?? '—';

                return (
                  <tr key={room.id} className="align-top">
                    <td className="border border-slate-400 px-3 py-2.5">
                      <p className="font-bold text-slate-900">{room.roomNo}</p>
                      {room.roomName && (
                        <p className="text-[11px] text-slate-500">{room.roomName}</p>
                      )}
                    </td>
                    <td className="border border-slate-400 px-3 py-2.5">
                      {groups.size === 0 ? (
                        <span className="text-slate-400">No students assigned</span>
                      ) : (
                        <div className="space-y-1">
                          {Array.from(groups.entries()).map(([label, rolls]) => (
                            <p key={label} className="font-medium text-slate-800">
                              {label} ({rolls.length})
                            </p>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="border border-slate-400 px-3 py-2.5 font-mono text-[11px] text-slate-800">
                      {groups.size === 0 ? (
                        '—'
                      ) : (
                        <div className="space-y-1">
                          {Array.from(groups.entries()).map(([label, rolls]) => {
                            const sorted = [...rolls].sort((a, b) => a - b);
                            return (
                              <p key={label}>{sorted.join(', ')}</p>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="border border-slate-400 px-3 py-2.5 text-center font-mono text-slate-800 whitespace-nowrap">
                      {room.allocations.length > 0 ? `${firstSeat} – ${lastSeat}` : '—'}
                    </td>
                    <td className="border border-slate-400 px-3 py-2.5 text-center font-mono font-bold text-slate-900 tabular-nums">
                      {seatedStudents.length} / {room.capacity}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="mt-8 flex items-end justify-between text-xs text-slate-600">
            <p className="text-[10px] text-slate-400">
              Software Developed By Shoriful Islam
            </p>
            <div className="flex gap-10">
              <div className="text-center">
                <div className="mb-1 w-36 border-b border-slate-500 pt-5" />
                <p className="font-semibold text-slate-700">Controller of Exams</p>
              </div>
              <div className="text-center">
                <div className="mb-1 flex h-9 w-36 items-end justify-center border-b border-slate-500 pb-0.5">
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
                <p className="font-semibold text-slate-700">Principal</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Room Bench / Desk Seat Map Cards */
        <div className="space-y-6 print:space-y-4">
          {visibleRooms.map((room, rIdx) => {
            const perBench = Math.max(1, room.seatsPerBench || 2);
            const benches: { alloc: ExamSeatAllocation; stu: Student }[][] = [];
            const validAllocs = room.allocations
              .map((alloc) => ({ alloc, stu: studentMap.get(alloc.studentId) }))
              .filter((x): x is { alloc: ExamSeatAllocation; stu: Student } => Boolean(x.stu));

            for (let i = 0; i < validAllocs.length; i += perBench) {
              benches.push(validAllocs.slice(i, i + perBench));
            }

            // Class summary chips inside room header
            const roomClassCounts = new Map<string, { label: string; count: number; colorKey: keyof typeof CLASS_COLOR_STYLES }>();
            validAllocs.forEach(({ stu }) => {
              const cls = classMap.get(stu.classId);
              const key = stu.classId;
              const existing = roomClassCounts.get(key);
              if (existing) {
                existing.count += 1;
              } else {
                roomClassCounts.set(key, {
                  label: cls?.code ?? cls?.name ?? stu.classId,
                  count: 1,
                  colorKey: cls?.color ?? 'blue',
                });
              }
            });

            return (
              <section
                key={room.id}
                className={`overflow-hidden rounded-2xl border-2 border-slate-800 bg-white shadow-xs break-inside-avoid print:rounded-xl print:shadow-none ${
                  rIdx < visibleRooms.length - 1 ? 'print:break-after-page' : ''
                }`}
              >
                {/* Official College & Room Banner Header */}
                <div className="border-b-2 border-slate-800 bg-gradient-to-r from-indigo-50/90 via-white to-teal-50/80 px-5 py-4 print:bg-slate-50">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      {settings.logoUrl ? (
                        <img
                          src={settings.logoUrl}
                          alt={settings.collegeName}
                          className="h-14 w-14 shrink-0 rounded-xl border border-slate-300 bg-white p-1 object-contain shadow-2xs"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-700 font-display text-base font-extrabold text-white shadow-2xs">
                          {getCollegeMonogram(settings.collegeName)}
                        </div>
                      )}
                      <div>
                        <h3 className="font-display text-base font-extrabold text-slate-900 sm:text-lg">
                          {settings.collegeName}
                        </h3>
                        <p className="text-[11px] text-slate-600">
                          {settings.address}
                          {settings.phone ? ` · ${settings.phone}` : ''}
                          {settings.eiinCode ? ` · ${settings.eiinCode}` : ''}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <span className="inline-block rounded bg-indigo-700 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white uppercase">
                            Seat Plan
                          </span>
                          <span className="text-xs font-extrabold text-indigo-900 sm:text-sm">
                            {exam.name}
                          </span>
                          <span className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            Session {exam.academicYear}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <div className="rounded-xl border-2 border-slate-800 bg-white px-3.5 py-2 text-right shadow-2xs">
                        <p className="font-display text-sm font-extrabold text-slate-900">
                          {room.roomNo}
                          {room.roomName ? (
                            <span className="ml-1 text-xs font-semibold text-slate-500">
                              ({room.roomName})
                            </span>
                          ) : null}
                        </p>
                        <p className="font-mono text-[11px] font-bold text-indigo-700 tabular-nums">
                          Seated: {validAllocs.length} / {room.capacity}
                        </p>
                      </div>

                      <div className="no-print flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditRoom(room)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit Seats
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRoom(room.id, room.roomNo)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                          aria-label={`Delete ${room.roomNo}`}
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>

                  {roomClassCounts.size > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2.5">
                      <span className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                        Classes in Room:
                      </span>
                      {Array.from(roomClassCounts.entries()).map(([cid, info]) => {
                        const style = CLASS_COLOR_STYLES[info.colorKey] ?? CLASS_COLOR_STYLES.blue;
                        return (
                          <span
                            key={cid}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold ${style.bgSoft} ${style.text} ${style.border}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${style.bar}`} />
                            {info.label}: {info.count}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Desk / Bench Grid */}
                <div className="p-5">
                  {benches.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500">
                      No students seated in {room.roomNo}. Click &ldquo;Edit Seats&rdquo; or &ldquo;Auto-Assign Seats&rdquo;.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      {benches.map((bench, bIdx) => (
                        <div
                          key={bIdx}
                          className="rounded-xl border border-slate-400 bg-slate-50/60 p-2.5 print:bg-white"
                        >
                          <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
                            <span className="font-mono text-[10px] font-extrabold tracking-wider text-slate-600 uppercase">
                              Bench #{bIdx + 1}
                            </span>
                            <span className="truncate text-[10px] font-semibold text-slate-500">
                              {exam.name} · {room.roomNo}
                            </span>
                          </div>
                          <div
                            className={`grid gap-2 ${
                              perBench === 1
                                ? 'grid-cols-1'
                                : perBench === 3
                                ? 'grid-cols-3'
                                : 'grid-cols-2'
                            }`}
                          >
                            {bench.map(({ alloc, stu }) => {
                              const cls = classMap.get(stu.classId);
                              const colorStyle =
                                CLASS_COLOR_STYLES[cls?.color ?? 'blue'] ??
                                CLASS_COLOR_STYLES.blue;

                              return (
                                <div
                                  key={stu.id}
                                  className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xs"
                                >
                                  {/* Top Colored Strip + Logo + Seat/Roll */}
                                  <div
                                    className={`flex items-center justify-between gap-1 border-b px-2 py-1 ${colorStyle.bgSoft} ${colorStyle.border}`}
                                  >
                                    <div className="flex items-center gap-1 min-w-0">
                                      {showLogoOnSeat && (
                                        settings.logoUrl ? (
                                          <img
                                            src={settings.logoUrl}
                                            alt=""
                                            className="h-4 w-4 shrink-0 rounded-xs bg-white object-contain p-0.5"
                                          />
                                        ) : (
                                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-xs bg-indigo-700 text-[7px] font-extrabold text-white">
                                            {getCollegeMonogram(settings.collegeName).slice(0, 2)}
                                          </span>
                                        )
                                      )}
                                      <span
                                        className={`truncate font-mono text-[11px] font-extrabold ${colorStyle.text}`}
                                      >
                                        {alloc.seatNo}
                                      </span>
                                    </div>
                                    <span className="shrink-0 rounded bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-900 tabular-nums border border-slate-200">
                                      Roll {stu.rollNo}
                                    </span>
                                  </div>

                                  {/* Student Photo & Details */}
                                  <div className="flex items-center gap-2 p-2">
                                    {showPhoto && (
                                      stu.photoUrl ? (
                                        <img
                                          src={stu.photoUrl}
                                          alt={stu.name}
                                          className="h-12 w-10 shrink-0 rounded-md border border-slate-300 bg-slate-50 object-cover"
                                        />
                                      ) : (
                                        <div
                                          className={`flex h-12 w-10 shrink-0 items-center justify-center rounded-md border font-display text-xs font-extrabold ${colorStyle.bgSoft} ${colorStyle.text} ${colorStyle.border}`}
                                        >
                                          {getInitials(stu.name)}
                                        </div>
                                      )
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-bold text-slate-900 leading-tight">
                                        {stu.name}
                                      </p>
                                      <p className="mt-0.5 truncate text-[10px] font-semibold text-slate-700">
                                        {cls?.code ?? cls?.name} · Sec {stu.section}
                                      </p>
                                      <p className="truncate font-mono text-[9px] text-slate-500">
                                        ID: {stu.studentCode}
                                      </p>
                                    </div>
                                  </div>

                                  {/* Exam Name Strip on Each Seat Sticker */}
                                  <div className="border-t border-slate-200 bg-slate-50 px-2 py-0.5 text-center">
                                    <p className="truncate text-[9px] font-bold text-indigo-800">
                                      {exam.name} ({exam.academicYear})
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Official Signatures Footer */}
                  <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-slate-200 pt-3 text-[10px] text-slate-500">
                    <span>Software Developed By Shoriful Islam</span>
                    <div className="flex items-end gap-8">
                      <div className="text-center">
                        <div className="mb-1 w-32 border-b border-slate-500 pt-4" />
                        <p className="font-semibold text-slate-700">
                          Controller of Exams
                        </p>
                      </div>
                      <div className="text-center">
                        <div className="mb-1 flex h-8 w-32 items-end justify-center border-b border-slate-500 pb-0.5">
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
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Add / Edit Room & Assign Students Modal */}
      {roomModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Configure Exam Room & Seats"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingRoomId ? `Edit ${roomNo} Seats` : 'Add Exam Room & Assign Seats'}
                </h3>
                <p className="text-xs text-slate-500">
                  Configure room capacity and select students seated in this room
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoomModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRoom} className="overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Room No. *
                  </label>
                  <input
                    type="text"
                    required
                    value={roomNo}
                    onChange={(e) => setRoomNo(e.target.value)}
                    placeholder="e.g. Room 101"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Total Seats *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    required
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Seats / Bench
                  </label>
                  <select
                    value={seatsPerBench}
                    onChange={(e) => setSeatsPerBench(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value={1}>1 per Bench</option>
                    <option value={2}>2 per Bench</option>
                    <option value={3}>3 per Bench</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Building / Floor
                  </label>
                  <input
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="1st Floor"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              {/* Student Picker */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-indigo-600" />
                    <span className="text-xs font-bold text-slate-800">
                      Assign Students ({selectedStudentIds.length} / {capacity} seats)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={pickerClassId}
                      onChange={(e) => setPickerClassId(e.target.value)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800"
                    >
                      <option value="all">All Exam Classes</option>
                      {examClasses.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={selectPickerClassStudents}
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Add Visible
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedStudentIds([])}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                  {pickerStudents.length === 0 ? (
                    <p className="p-4 text-center text-xs text-slate-500">
                      No active students found in this exam&apos;s classes.
                    </p>
                  ) : (
                    pickerStudents.map((stu) => {
                      const isChecked = selectedStudentIds.includes(stu.id);
                      const cls = classMap.get(stu.classId);
                      const otherRoom = assignedStudentRoomMap.get(stu.id);
                      const inAnotherRoom = otherRoom && otherRoom.roomId !== editingRoomId;
                      return (
                        <label
                          key={stu.id}
                          className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50 ${
                            isChecked ? 'bg-indigo-50/40' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleStudentForRoom(stu.id)}
                              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                            />
                            {stu.photoUrl ? (
                              <img
                                src={stu.photoUrl}
                                alt={stu.name}
                                className="h-7 w-7 shrink-0 rounded-full border border-slate-200 object-cover"
                              />
                            ) : (
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[10px] font-bold text-indigo-700">
                                {getInitials(stu.name)}
                              </div>
                            )}
                            <span className="font-mono font-bold text-slate-800 w-10">
                              #{stu.rollNo}
                            </span>
                            <span className="truncate font-semibold text-slate-900">
                              {stu.name}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {cls?.code} · Sec {stu.section}
                            </span>
                          </div>
                          {inAnotherRoom && !isChecked && (
                            <span className="shrink-0 font-mono text-[10px] text-amber-700">
                              In {otherRoom.roomNo}
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setRoomModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  {editingRoomId ? 'Update Room' : 'Save Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
