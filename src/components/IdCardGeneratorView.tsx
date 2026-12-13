import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  GraduationCap,
  IdCard,
  Loader2,
  Printer,
  Search,
  Square,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  Student,
  Teacher,
} from '../types/college';
import { formatDateShort } from '../utils/formatters';
import {
  exportIdCardsPdf,
  ID_CARD_THEMES,
  IdCardItem,
  IdCardLayoutMode,
  IdCardTheme,
} from '../utils/idCardPdf';
import { IdCardPreviewCard } from './IdCardPreviewCard';
import { TeacherFormModal } from './TeacherFormModal';

interface IdCardGeneratorViewProps {
  students: Student[];
  teachers: Teacher[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  settings: CollegeSettings;
  onUpdateStudent?: (studentId: string, patch: Partial<Student>) => void;
  onSaveTeacher?: (teacher: Teacher) => void;
  onDeleteTeacher?: (teacherId: string) => void;
  onSetTeacherPassword?: (teacher: Teacher, password: string) => Promise<void>;
}

type CardAudienceTab = 'students' | 'teachers';

export function IdCardGeneratorView({
  students,
  teachers,
  classes,
  classMap,
  settings,
  onUpdateStudent,
  onSaveTeacher,
  onDeleteTeacher,
  onSetTeacherPassword,
}: IdCardGeneratorViewProps) {
  const [audienceTab, setAudienceTab] = useState<CardAudienceTab>('students');

  // Student filters
  const [filterClassId, setFilterClassId] = useState<string>(classes[0]?.id ?? 'all');
  const [filterSection, setFilterSection] = useState<string>('all');
  const [filterSession, setFilterSession] = useState<string>('all');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [excludedStudentIds, setExcludedStudentIds] = useState<Set<string>>(new Set());

  // Teacher filters & modal
  const [filterDepartment, setFilterDepartment] = useState<string>('all');
  const [teacherSearch, setTeacherSearch] = useState<string>('');
  const [excludedTeacherIds, setExcludedTeacherIds] = useState<Set<string>>(new Set());
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);

  // Card layout & PDF configuration
  const [layoutMode, setLayoutMode] = useState<IdCardLayoutMode>('paired');
  const [themeId, setThemeId] = useState<IdCardTheme['id']>('slate');
  const [validUpto, setValidUpto] = useState<string>('Dec 2027');
  const [showBarcode, setShowBarcode] = useState<boolean>(true);
  const [showCropMarks, setShowCropMarks] = useState<boolean>(true);

  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [toastMessage, setToastMessage] = useState<string>('');
  const [exportError, setExportError] = useState<string>('');

  const selectedTheme = useMemo(
    () => ID_CARD_THEMES.find((t) => t.id === themeId) ?? ID_CARD_THEMES[0],
    [themeId]
  );

  // Dynamic sections for selected class
  const availableSections = useMemo(() => {
    const set = new Set<string>();
    const pool =
      filterClassId === 'all'
        ? classes
        : classes.filter((c) => c.id === filterClassId);
    pool.forEach((c) => c.sections.forEach((sec) => set.add(sec)));
    return Array.from(set).sort();
  }, [classes, filterClassId]);

  const availableSessions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.session) set.add(s.session);
    });
    return Array.from(set).sort().reverse();
  }, [students]);

  const availableDepartments = useMemo(() => {
    const set = new Set<string>();
    teachers.forEach((t) => {
      if (t.department) set.add(t.department);
    });
    return Array.from(set).sort();
  }, [teachers]);

  // Filtered students
  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students
      .filter((s) => {
        if (s.status !== 'active') return false;
        if (filterClassId !== 'all' && s.classId !== filterClassId) return false;
        if (filterSection !== 'all' && s.section !== filterSection) return false;
        if (filterSession !== 'all' && s.session !== filterSession) return false;
        if (q) {
          return (
            s.name.toLowerCase().includes(q) ||
            s.studentCode.toLowerCase().includes(q) ||
            String(s.rollNo).includes(q) ||
            s.phone.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (a.classId !== b.classId) return a.classId.localeCompare(b.classId);
        if (a.section !== b.section) return a.section.localeCompare(b.section);
        return a.rollNo - b.rollNo;
      });
  }, [students, filterClassId, filterSection, filterSession, studentSearch]);

  // Filtered teachers
  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return teachers
      .filter((t) => {
        if (t.status !== 'active') return false;
        if (filterDepartment !== 'all' && t.department !== filterDepartment) return false;
        if (q) {
          return (
            t.name.toLowerCase().includes(q) ||
            t.teacherCode.toLowerCase().includes(q) ||
            t.designation.toLowerCase().includes(q) ||
            t.department.toLowerCase().includes(q) ||
            t.subject.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.teacherCode.localeCompare(b.teacherCode));
  }, [teachers, filterDepartment, teacherSearch]);

  const selectedStudents = useMemo(
    () => filteredStudents.filter((s) => !excludedStudentIds.has(s.id)),
    [filteredStudents, excludedStudentIds]
  );

  const selectedTeachers = useMemo(
    () => filteredTeachers.filter((t) => !excludedTeacherIds.has(t.id)),
    [filteredTeachers, excludedTeacherIds]
  );

  // Build normalized IdCardItem records
  const activeCardItems: IdCardItem[] = useMemo(() => {
    if (audienceTab === 'students') {
      return selectedStudents.map((stu) => {
        const cls = classMap.get(stu.classId);
        return {
          id: stu.id,
          kind: 'student',
          code: stu.studentCode,
          name: stu.name,
          photoUrl: stu.photoUrl,
          badgeLabel: 'STUDENT IDENTITY CARD',
          subtitle: `${cls?.name ?? 'College Student'} · Sec ${stu.section}`,
          bloodGroup: stu.bloodGroup,
          frontFields: [
            { label: 'ID No', value: stu.studentCode },
            { label: 'Roll No', value: String(stu.rollNo) },
            { label: 'Class', value: `${cls?.code ?? cls?.name ?? '—'} (Sec ${stu.section})` },
            { label: 'Session', value: stu.session },
          ],
          backFields: [
            { label: "Father's Name", value: stu.fatherName },
            { label: "Mother's Name", value: stu.motherName },
            { label: 'Date of Birth', value: formatDateShort(stu.dateOfBirth) },
            { label: 'Student Phone', value: stu.phone },
            { label: 'Emergency Tel', value: stu.guardianPhone || stu.phone },
            { label: 'Address', value: stu.address },
          ],
          emergencyPhone: stu.guardianPhone || stu.phone,
          address: stu.address,
        };
      });
    }

    return selectedTeachers.map((tch) => ({
      id: tch.id,
      kind: 'teacher',
      code: tch.teacherCode,
      name: tch.name,
      photoUrl: tch.photoUrl,
      badgeLabel: 'FACULTY IDENTITY CARD',
      subtitle: `${tch.designation} · ${tch.department}`,
      bloodGroup: tch.bloodGroup,
      frontFields: [
        { label: 'Faculty ID', value: tch.teacherCode },
        { label: 'Dept.', value: tch.department },
        { label: 'Subject', value: tch.subject },
        { label: 'Phone', value: tch.phone },
      ],
      backFields: [
        { label: 'Qualification', value: tch.qualification || '—' },
        { label: 'Joining Date', value: formatDateShort(tch.joiningDate) },
        { label: 'Official Email', value: tch.email },
        { label: 'Personal Tel', value: tch.phone },
        { label: 'Emergency Tel', value: tch.emergencyPhone || tch.phone },
        { label: 'Address', value: tch.address },
      ],
      emergencyPhone: tch.emergencyPhone || tch.phone,
      address: tch.address,
    }));
  }, [audienceTab, selectedStudents, selectedTeachers, classMap]);

  const toggleStudentSelection = (id: string) => {
    setExcludedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleTeacherSelection = (id: string) => {
    setExcludedTeacherIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (audienceTab === 'students') {
      setExcludedStudentIds((prev) => {
        const next = new Set(prev);
        filteredStudents.forEach((s) => next.delete(s.id));
        return next;
      });
    } else {
      setExcludedTeacherIds((prev) => {
        const next = new Set(prev);
        filteredTeachers.forEach((t) => next.delete(t.id));
        return next;
      });
    }
  };

  const handleClearAll = () => {
    if (audienceTab === 'students') {
      setExcludedStudentIds((prev) => {
        const next = new Set(prev);
        filteredStudents.forEach((s) => next.add(s.id));
        return next;
      });
    } else {
      setExcludedTeacherIds((prev) => {
        const next = new Set(prev);
        filteredTeachers.forEach((t) => next.add(t.id));
        return next;
      });
    }
  };

  const handleDownloadPdf = async () => {
    if (activeCardItems.length === 0) return;
    setIsExportingPdf(true);
    setExportError('');
    try {
      const clsSlug =
        audienceTab === 'students'
          ? filterClassId === 'all'
            ? 'All_Classes'
            : classMap.get(filterClassId)?.code ?? 'Class'
          : filterDepartment === 'all'
          ? 'All_Depts'
          : filterDepartment.replace(/\s+/g, '_');
      const secSlug =
        audienceTab === 'students' && filterSection !== 'all'
          ? `_Sec-${filterSection}`
          : '';
      const filename =
        audienceTab === 'students'
          ? `Student_ID_Cards_${clsSlug}${secSlug}.pdf`
          : `Teacher_ID_Cards_${clsSlug}.pdf`;

      await exportIdCardsPdf({
        cards: activeCardItems,
        settings,
        layoutMode,
        theme: selectedTheme,
        validUpto: validUpto.trim(),
        showBarcode,
        showCropMarks,
        filename,
      });

      setToastMessage(
        `Saved ${activeCardItems.length} two-sided ID card(s) to ${filename}`
      );
      setTimeout(() => setToastMessage(''), 4000);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Failed to generate PDF file. Please try Print / Save PDF.'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const canUploadForTab =
    audienceTab === 'students' ? Boolean(onUpdateStudent) : Boolean(onSaveTeacher);

  const handleUploadCardPhoto = (id: string, dataUrl: string) => {
    if (audienceTab === 'students') {
      if (!onUpdateStudent) return;
      onUpdateStudent(id, { photoUrl: dataUrl });
      setToastMessage('Student photo saved to database.');
    } else {
      if (!onSaveTeacher) return;
      const target = teachers.find((t) => t.id === id);
      if (target) {
        onSaveTeacher({ ...target, photoUrl: dataUrl });
        setToastMessage('Teacher photo saved.');
      }
    }
    setTimeout(() => setToastMessage(''), 3000);
  };

  // Duplex print batches (9 portrait cards per page: 3 cols x 3 rows)
  const duplexBatches = useMemo(() => {
    const batches: IdCardItem[][] = [];
    for (let i = 0; i < activeCardItems.length; i += 9) {
      batches.push(activeCardItems.slice(i, i + 9));
    }
    return batches;
  }, [activeCardItems]);

  return (
    <div className="space-y-6">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
        }
      `}</style>

      {/* Top Executive Header (Hidden on print) */}
      <div className="no-print flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Identity &amp; Credential Studio
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            Student &amp; Teacher ID Card Generator
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Generate class-wise, section-wise Student &amp; Faculty ID cards with Front &amp; Back sides and export directly to PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {audienceTab === 'teachers' && (
            <button
              type="button"
              onClick={() => {
                setEditingTeacher(null);
                setTeacherModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-4 w-4 text-slate-500" />
              Add Teacher
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            disabled={activeCardItems.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4 text-slate-500" />
            Print / Browser PDF
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={activeCardItems.length === 0 || isExportingPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400 whitespace-nowrap shrink-0"
          >
            {isExportingPdf ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {isExportingPdf
              ? 'Generating PDF...'
              : `Save PDF (${activeCardItems.length})`}
          </button>
        </div>
      </div>

      {toastMessage && (
        <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {toastMessage}
        </div>
      )}

      {exportError && (
        <div className="no-print rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {exportError}
        </div>
      )}

      {/* Audience Tabs + Filter & Design Controls (Hidden on print) */}
      <div className="no-print rounded-xl border border-slate-200 bg-white">
        {/* Segmented Audience Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setAudienceTab('students')}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                audienceTab === 'students'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Student ID Cards ({filteredStudents.length})
            </button>
            <button
              type="button"
              onClick={() => setAudienceTab('teachers')}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                audienceTab === 'teachers'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Teacher ID Cards ({filteredTeachers.length})
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <IdCard className="h-4 w-4 text-slate-400" />
            <span>
              Selected:{' '}
              <strong className="font-mono text-slate-900 tabular-nums">
                {activeCardItems.length}
              </strong>{' '}
              two-sided card(s)
            </span>
          </div>
        </div>

        {/* Filters Grid */}
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {audienceTab === 'students' ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Class
                </label>
                <select
                  value={filterClassId}
                  onChange={(e) => {
                    setFilterClassId(e.target.value);
                    setFilterSection('all');
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="all">All Classes</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Section
                </label>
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
                  Academic Session
                </label>
                <select
                  value={filterSession}
                  onChange={(e) => setFilterSession(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="all">All Sessions</option>
                  {availableSessions.map((ses) => (
                    <option key={ses} value={ses}>
                      {ses}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Search Student
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Name, Roll, or ID..."
                    className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Department
                </label>
                <select
                  value={filterDepartment}
                  onChange={(e) => setFilterDepartment(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="all">All Departments</option>
                  {availableDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Search Faculty / Teacher
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={teacherSearch}
                    onChange={(e) => setTeacherSearch(e.target.value)}
                    placeholder="Teacher name, designation, subject, or ID..."
                    className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900"
                  />
                </div>
              </div>

              {onSaveTeacher && (
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTeacher(null);
                      setTeacherModalOpen(true);
                    }}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <UserPlus className="h-4 w-4" />
                    New Teacher Profile
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* PDF & Print Design Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 uppercase">
                PDF / Print Layout
              </label>
              <select
                value={layoutMode}
                onChange={(e) => setLayoutMode(e.target.value as IdCardLayoutMode)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                <option value="paired">Front &amp; Back Side-by-Side (3 pairs / A4)</option>
                <option value="duplex">Duplex Sheets (9 cards / A4 · Fronts + Backs)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 uppercase">
                Valid Upto
              </label>
              <input
                type="text"
                value={validUpto}
                onChange={(e) => setValidUpto(e.target.value)}
                placeholder="Dec 2027"
                className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 uppercase">
                Card Accent
              </label>
              <div className="flex items-center gap-2 pt-0.5">
                {ID_CARD_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    title={t.label}
                    aria-label={t.label}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${
                      themeId === t.id
                        ? 'scale-110 border-slate-900 ring-2 ring-slate-300'
                        : 'border-white hover:scale-105'
                    }`}
                    style={{ backgroundColor: t.primaryHex }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={showBarcode}
                onChange={(e) => setShowBarcode(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <span>Barcode</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={showCropMarks}
                onChange={(e) => setShowCropMarks(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <span>PDF Cut Marks</span>
            </label>
          </div>
        </div>

        {/* Quick Multi-Select Strip */}
        {(audienceTab === 'students' ? filteredStudents.length : filteredTeachers.length) > 0 && (
          <div className="border-t border-slate-100 px-5 py-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">
                Select {audienceTab === 'students' ? 'Students' : 'Teachers'} for ID Card Batch
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-emerald-600" />
                  Select All
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Square className="h-3.5 w-3.5 text-slate-400" />
                  Clear
                </button>
              </div>
            </div>

            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pt-0.5">
              {audienceTab === 'students'
                ? filteredStudents.map((stu) => {
                    const checked = !excludedStudentIds.has(stu.id);
                    return (
                      <button
                        key={stu.id}
                        type="button"
                        onClick={() => toggleStudentSelection(stu.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                          checked
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span className="font-mono text-[11px] opacity-80">#{stu.rollNo}</span>
                        <span>{stu.name}</span>
                      </button>
                    );
                  })
                : filteredTeachers.map((tch) => {
                    const checked = !excludedTeacherIds.has(tch.id);
                    return (
                      <button
                        key={tch.id}
                        type="button"
                        onClick={() => toggleTeacherSelection(tch.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                          checked
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span className="font-mono text-[11px] opacity-80">
                          {tch.teacherCode}
                        </span>
                        <span>{tch.name}</span>
                      </button>
                    );
                  })}
            </div>
          </div>
        )}
      </div>

      {/* Cards Preview / Print Area */}
      {activeCardItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <IdCard className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            No ID cards selected for preview
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Select a class, section, or check students/teachers above to preview Front &amp; Back ID cards.
          </p>
        </div>
      ) : layoutMode === 'paired' ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 print:block print:space-y-[6mm]">
          {activeCardItems.map((card, idx) => {
            const shouldBreak = (idx + 1) % 3 === 0 && idx < activeCardItems.length - 1;
            return (
              <div
                key={card.id}
                className={shouldBreak ? 'print:break-after-page' : undefined}
              >
                <IdCardPreviewCard
                  card={card}
                  settings={settings}
                  theme={selectedTheme}
                  validUpto={validUpto}
                  showBarcode={showBarcode}
                  showSide="both"
                  onUploadPhoto={canUploadForTab ? handleUploadCardPhoto : undefined}
                  onEditTeacher={
                    audienceTab === 'teachers' && onSaveTeacher
                      ? (id) => {
                          const target = teachers.find((t) => t.id === id);
                          if (target) {
                            setEditingTeacher(target);
                            setTeacherModalOpen(true);
                          }
                        }
                      : undefined
                  }
                  onDeleteTeacher={
                    audienceTab === 'teachers' && onDeleteTeacher
                      ? (id) => {
                          onDeleteTeacher(id);
                          setToastMessage('Teacher removed from directory.');
                          setTimeout(() => setToastMessage(''), 3000);
                        }
                      : undefined
                  }
                />
              </div>
            );
          })}
        </div>
      ) : (
        /* Duplex Sheets Preview & Print (3 cols x 3 rows = 9 Portrait Cards per sheet) */
        <div className="space-y-8">
          {duplexBatches.map((batch, batchIdx) => {
            const rows: IdCardItem[][] = [];
            for (let r = 0; r < batch.length; r += 3) {
              rows.push(batch.slice(r, r + 3));
            }

            return (
              <div key={batchIdx} className="space-y-6">
                {/* Front Sheet */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 print:border-0 print:p-0 print:break-after-page">
                  <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                      Duplex Sheet {batchIdx + 1} · Front Sides ({batch.length} Cards)
                    </h3>
                    <span className="font-mono text-[11px] text-slate-400">
                      Side 1 (Print First)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 justify-items-center gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 print:gap-[6mm]">
                    {batch.map((card) => (
                      <IdCardPreviewCard
                        key={`front-${card.id}`}
                        card={card}
                        settings={settings}
                        theme={selectedTheme}
                        validUpto={validUpto}
                        showBarcode={showBarcode}
                        showSide="front"
                        onUploadPhoto={canUploadForTab ? handleUploadCardPhoto : undefined}
                      />
                    ))}
                  </div>
                </section>

                {/* Mirrored Back Sheet */}
                <section
                  className={`rounded-2xl border border-slate-200 bg-white p-5 print:border-0 print:p-0 ${
                    batchIdx < duplexBatches.length - 1 ? 'print:break-after-page' : ''
                  }`}
                >
                  <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                      Duplex Sheet {batchIdx + 1} · Back Sides Mirrored ({batch.length} Cards)
                    </h3>
                    <span className="font-mono text-[11px] text-slate-400">
                      Side 2 (Flip on Long Edge)
                    </span>
                  </div>
                  <div className="space-y-4 print:space-y-[6mm]">
                    {rows.map((rowGroup, rowIdx) => {
                      const paddedSlots: (IdCardItem | null)[] = [
                        rowGroup[2] ?? null,
                        rowGroup[1] ?? null,
                        rowGroup[0] ?? null,
                      ];
                      return (
                        <div
                          key={rowIdx}
                          className="grid grid-cols-1 justify-items-center gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 print:gap-[6mm]"
                        >
                          {paddedSlots.map((slot, colIdx) =>
                            slot ? (
                              <IdCardPreviewCard
                                key={`back-${slot.id}`}
                                card={slot}
                                settings={settings}
                                theme={selectedTheme}
                                validUpto={validUpto}
                                showBarcode={showBarcode}
                                showSide="back"
                              />
                            ) : (
                              <div
                                key={`empty-${rowIdx}-${colIdx}`}
                                className="hidden lg:block print:block print:w-[54mm]"
                              />
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            );
          })}
        </div>
      )}

      {/* Teacher Add / Edit Modal */}
      <TeacherFormModal
        isOpen={teacherModalOpen}
        editingTeacher={editingTeacher}
        existingTeachers={teachers}
        onClose={() => {
          setTeacherModalOpen(false);
          setEditingTeacher(null);
        }}
        onSave={async (saved, newPassword) => {
          onSaveTeacher?.(saved);
          if (newPassword && onSetTeacherPassword) {
            await onSetTeacherPassword(saved, newPassword);
          }
          setToastMessage(
            editingTeacher
              ? `Updated teacher profile${newPassword ? ' and login password' : ''} for ${saved.name}.`
              : `Added ${saved.name} (${saved.teacherCode}) to Faculty Directory${newPassword ? ' with login password' : ''}.`
          );
          setTimeout(() => setToastMessage(''), 3500);
        }}
      />
    </div>
  );
}
