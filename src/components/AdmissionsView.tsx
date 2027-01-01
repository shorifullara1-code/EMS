import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  Inbox,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { CollegeClass, CollegeSettings, Student } from '../types/college';
import { CLASS_COLOR_STYLES, exportToCSV, formatDateShort, formatMoney } from '../utils/formatters';
import { OnlineAdmissionInquiriesPanel } from './OnlineAdmissionInquiriesPanel';

interface AdmissionsViewProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  settings: CollegeSettings;
  globalSearch: string;
  authToken?: string;
  onUpdateSettings?: (patch: Partial<CollegeSettings>) => void;
  getStudentFinancials: (studentId: string) => {
    totalPaid: number;
    totalDue: number;
  };
  getStudentAttendanceStats: (studentId: string) => {
    rate: number;
    totalDays: number;
  };
  onNewAdmission: () => void;
  onOpenBulkAdmission: () => void;
  onOpenPromote: (fromClassId?: string) => void;
  onEditStudent: (student: Student) => void;
  onViewStudent: (student: Student) => void;
  onCollectFee: (studentId: string) => void;
}

export function AdmissionsView({
  students,
  classes,
  classMap,
  settings,
  globalSearch,
  authToken,
  onUpdateSettings,
  getStudentFinancials,
  getStudentAttendanceStats,
  onNewAdmission,
  onOpenBulkAdmission,
  onOpenPromote,
  onEditStudent,
  onViewStudent,
  onCollectFee,
}: AdmissionsViewProps) {
  const [sectionTab, setSectionTab] = useState<'directory' | 'online'>('directory');
  const [localSearch, setLocalSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'Male' | 'Female'>('all');
  const [feeFilter, setFeeFilter] = useState<'all' | 'due' | 'cleared'>('all');

  const onlineInquiries = settings.websiteConfig?.inquiries ?? [];
  const pendingOnlineCount = onlineInquiries.filter((i) => i.status === 'new').length;

  const combinedQuery = (localSearch || globalSearch).trim().toLowerCase();

  const summaryStats = useMemo(() => {
    const boys = students.filter((s) => s.gender === 'Male').length;
    const girls = students.filter((s) => s.gender === 'Female').length;
    const total = students.length;
    const withDue = students.filter((s) => getStudentFinancials(s.id).totalDue > 0).length;
    return {
      total,
      boys,
      girls,
      boysPct: total > 0 ? Math.round((boys / total) * 100) : 0,
      girlsPct: total > 0 ? Math.round((girls / total) * 100) : 0,
      withDue,
      cleared: total - withDue,
    };
  }, [students, getStudentFinancials]);

  const filteredStudents = useMemo(() => {
    return students
      .filter((stu) => {
        if (classFilter !== 'all' && stu.classId !== classFilter) return false;
        if (genderFilter !== 'all' && stu.gender !== genderFilter) return false;
        const fin = getStudentFinancials(stu.id);
        if (feeFilter === 'due' && fin.totalDue <= 0) return false;
        if (feeFilter === 'cleared' && fin.totalDue > 0) return false;
        if (combinedQuery) {
          const matchName = stu.name.toLowerCase().includes(combinedQuery);
          const matchRoll = String(stu.rollNo).includes(combinedQuery);
          const matchCode = stu.studentCode.toLowerCase().includes(combinedQuery);
          const matchPhone =
            stu.phone.includes(combinedQuery) || stu.guardianPhone.includes(combinedQuery);
          return matchName || matchRoll || matchCode || matchPhone;
        }
        return true;
      })
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, classFilter, genderFilter, feeFilter, combinedQuery, getStudentFinancials]);

  const handleExportCSV = () => {
    const headers = [
      'Student Code',
      'Roll No',
      'Name',
      'Class',
      'Section',
      'Phone',
      'Guardian Phone',
      'Admission Date',
      'Total Paid',
      'Total Due',
    ];
    const rows = filteredStudents.map((stu) => {
      const cls = classMap.get(stu.classId);
      const fin = getStudentFinancials(stu.id);
      return [
        stu.studentCode,
        stu.rollNo,
        stu.name,
        cls?.name ?? '',
        stu.section,
        stu.phone,
        stu.guardianPhone,
        stu.admissionDate,
        fin.totalPaid,
        fin.totalDue,
      ];
    });
    exportToCSV('college_students_directory.csv', headers, rows);
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Admissions & Student Directory</h1>
          <p className="text-sm text-slate-500">
            Admit new students, assign class & roll numbers, and manage academic profiles
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenPromote(classFilter !== 'all' ? classFilter : undefined)}
            className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 whitespace-nowrap shrink-0"
          >
            <GraduationCap className="h-4 w-4" />
            Promote Class
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onOpenBulkAdmission}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Bulk Admission
          </button>
          <button
            type="button"
            onClick={onNewAdmission}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            New Admission
          </button>
        </div>
      </div>

      {/* Section Tabs: Student Directory | Online Applications */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setSectionTab('directory')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
            sectionTab === 'directory'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Users className="h-4 w-4" />
          Student Directory ({students.length})
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('online')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
            sectionTab === 'online'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Inbox className="h-4 w-4" />
          Online Applications ({onlineInquiries.length})
          {pendingOnlineCount > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                sectionTab === 'online' ? 'bg-white text-teal-700' : 'bg-amber-500 text-white'
              }`}
            >
              {pendingOnlineCount}
            </span>
          )}
        </button>
      </div>

      {sectionTab === 'online' ? (
        <OnlineAdmissionInquiriesPanel
          settings={settings}
          authToken={authToken}
          onUpdateSettings={onUpdateSettings}
        />
      ) : (
        <>
      {/* Demographic Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Students</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {summaryStats.total}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Across {classes.length} classes</p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
          <p className="text-xs font-medium text-blue-700">Boys (Male)</p>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-800 tabular-nums">
            {summaryStats.boys}{' '}
            <span className="text-xs font-normal text-blue-600">({summaryStats.boysPct}%)</span>
          </p>
          <p className="mt-0.5 text-xs text-blue-600">Active male students</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
          <p className="text-xs font-medium text-rose-700">Girls (Female)</p>
          <p className="mt-1 font-mono text-2xl font-bold text-rose-700 tabular-nums">
            {summaryStats.girls}{' '}
            <span className="text-xs font-normal text-rose-500">({summaryStats.girlsPct}%)</span>
          </p>
          <p className="mt-0.5 text-xs text-rose-600">Active female students</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <p className="text-xs font-medium text-emerald-800">Fee Status</p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums">
            <span className="text-emerald-700">{summaryStats.cleared} Cleared</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="text-rose-600">{summaryStats.withDue} Due</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Showing {filteredStudents.length} in list</p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search name, roll, or phone..."
              className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by Class"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Classes ({students.length})</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>

          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as 'all' | 'Male' | 'Female')}
            aria-label="Filter by Gender"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Genders</option>
            <option value="Male">Boys ({summaryStats.boys})</option>
            <option value="Female">Girls ({summaryStats.girls})</option>
          </select>
        </div>

        {/* Segmented Fee Status Filter */}
        <div className="flex items-center gap-1 self-start rounded-lg bg-slate-100 p-1 lg:self-auto">
          {(
            [
              { id: 'all', label: 'All Students' },
              { id: 'due', label: 'Has Due' },
              { id: 'cleared', label: 'Fees Cleared' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFeeFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                feeFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Directory Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3.5">Roll & ID</th>
                <th className="px-4 py-3.5">Student Name</th>
                <th className="px-4 py-3.5">Class & Section</th>
                <th className="px-4 py-3.5">Phone</th>
                <th className="px-4 py-3.5">Attendance</th>
                <th className="px-4 py-3.5 text-right">Fee Balance</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-slate-700">No students match your filters</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Try clearing your search or admit a new student.
                    </p>
                    <button
                      type="button"
                      onClick={onNewAdmission}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Admit First Student
                    </button>
                  </td>
                </tr>
              ) : (
                filteredStudents.map((stu) => {
                  const cls = classMap.get(stu.classId);
                  const color = cls ? CLASS_COLOR_STYLES[cls.color] : CLASS_COLOR_STYLES.blue;
                  const fin = getStudentFinancials(stu.id);
                  const att = getStudentAttendanceStats(stu.id);

                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3.5">
                        <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {stu.rollNo}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">{stu.studentCode}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          {stu.photoUrl ? (
                            <img
                              src={stu.photoUrl}
                              alt={stu.name}
                              className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-slate-600">
                              {stu.name
                                .split(' ')
                                .slice(0, 2)
                                .map((n) => n[0])
                                .join('')}
                            </div>
                          )}
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onViewStudent(stu)}
                              className="text-left font-semibold text-slate-900 hover:text-indigo-600"
                            >
                              {stu.name}
                            </button>
                            {stu.status === 'graduated' && (
                              <span className="ml-2 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Graduated
                              </span>
                            )}
                            <p className="text-xs text-slate-500">
                              {stu.gender === 'Male'
                                ? 'Boy'
                                : stu.gender === 'Female'
                                  ? 'Girl'
                                  : stu.gender}{' '}
                              · {stu.bloodGroup} ·{' '}
                              {stu.fatherName
                                ? `S/O ${stu.fatherName}`
                                : `Admitted ${formatDateShort(stu.admissionDate)}`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-xs shrink-0 ${color.bar}`} />
                          <span className="font-medium text-slate-800">{cls?.name ?? '—'}</span>
                        </div>
                        <p className="pl-4.5 text-xs text-slate-500">
                          Section {stu.section} · {stu.session}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-700">
                        <p>{stu.phone}</p>
                        {stu.guardianPhone && (
                          <p className="text-slate-400">G: {stu.guardianPhone}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums">
                        {att.totalDays > 0 ? (
                          <span
                            className={`font-semibold ${
                              att.rate >= 75 ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {att.rate}% ({att.totalDays}d)
                          </span>
                        ) : (
                          <span className="text-slate-400">No logs</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {fin.totalDue > 0 ? (
                          <div className="inline-flex items-center justify-end gap-1 font-mono text-xs font-bold text-rose-600 tabular-nums">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            Due {formatMoney(fin.totalDue, settings.currencySymbol)}
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            Cleared
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onViewStudent(stu)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            title="View Profile & Admission Card"
                            aria-label={`View profile for ${stu.name}`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditStudent(stu)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            title="Edit Student"
                            aria-label={`Edit ${stu.name}`}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onCollectFee(stu.id)}
                            className="rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 whitespace-nowrap shrink-0"
                          >
                            Collect Fee
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
