import {
  AttendanceRecord,
  CollegeClass,
  ExamConfig,
  ExamSubjectSchedule,
  Student,
  Teacher,
} from '../types/college';

export interface GradeScaleEntry {
  grade: 'A+' | 'A' | 'A-' | 'B' | 'C' | 'D' | 'F';
  point: number;
  minPct: number;
  rangeLabel: string;
  comment: string;
}

export const GRADES_REFERENCE: GradeScaleEntry[] = [
  { grade: 'A+', point: 5.0, minPct: 80, rangeLabel: '80-100%', comment: 'Excellent' },
  { grade: 'A', point: 4.0, minPct: 70, rangeLabel: '70-79%', comment: 'Very Good' },
  { grade: 'A-', point: 3.5, minPct: 60, rangeLabel: '60-69%', comment: 'Good' },
  { grade: 'B', point: 3.0, minPct: 50, rangeLabel: '50-59%', comment: 'Satisfactory' },
  { grade: 'C', point: 2.0, minPct: 40, rangeLabel: '40-49%', comment: 'Average' },
  { grade: 'D', point: 1.0, minPct: 33, rangeLabel: '33-39%', comment: 'Pass' },
  { grade: 'F', point: 0.0, minPct: 0, rangeLabel: '0-32%', comment: 'Needs Improvement' },
];

export type LetterGrade = GradeScaleEntry['grade'];

export const GRADE_KEYS: LetterGrade[] = ['A+', 'A', 'A-', 'B', 'C', 'D', 'F'];

export interface SubjectScoreDetail {
  subjectId: string;
  subjectName: string;
  shortName: string;
  full: number;
  pass: number;
  obtained: number | null; // null = absent / not entered
  isAbsent: boolean;
  isPass: boolean;
  gp: number;
  lg: LetterGrade;
}

export interface StudentExamResult {
  student: Student;
  appeared: boolean;
  subjectScores: Record<string, SubjectScoreDetail>;
  totalObtained: number;
  totalFull: number;
  percentage: number;
  failedCount: number;
  failedSubjectsText: string;
  isPassedAll: boolean;
  gpa: number;
  grade: LetterGrade;
  meritPosition: number | null;
  gradeCounts: Record<LetterGrade, number>;
}

export interface GroupAggregateCounts {
  totalStudents: number;
  appeared: number;
  passed: number;
  failed: number;
  absent: number;
  gradeCounts: Record<LetterGrade, number>;
}

export interface SubjectAnalyticsRow extends GroupAggregateCounts {
  subject: ExamSubjectSchedule;
  highest: number;
  lowest: number;
  average: number;
}

export interface ClassSectionAnalyticsRow extends GroupAggregateCounts {
  classObj: CollegeClass;
  section: string;
}

export interface TeacherSubjectAnalyticsRow extends GroupAggregateCounts {
  classObj: CollegeClass;
  section: string;
  subject: ExamSubjectSchedule;
}

export function getShortSubjectName(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'Sub';
  const words = cleaned.split(/\s+/);
  if (words.length === 1) {
    return cleaned.length <= 6 ? cleaned : cleaned.slice(0, 4);
  }
  const first = words[0];
  if (/bangla/i.test(first)) return words[1] ? `Bn ${words[1].slice(0, 3)}` : 'Bn';
  if (/english/i.test(first)) return words[1] ? `En ${words[1].slice(0, 3)}` : 'En';
  if (/math/i.test(cleaned)) return 'Math';
  if (/ict/i.test(cleaned)) return 'ICT';
  if (/physics/i.test(first)) return 'Phy';
  if (/chemistry/i.test(first)) return 'Chem';
  if (/biology/i.test(first)) return 'Bio';
  if (/relig|islam|hindu/i.test(first)) return 'Rel';
  if (/science/i.test(first)) return 'Sci';
  if (/bgs|bangladesh/i.test(first)) return 'BGS';
  return first.slice(0, 5);
}

export function getGradeFromPercentage(pct: number): GradeScaleEntry {
  for (const entry of GRADES_REFERENCE) {
    if (pct >= entry.minPct) return entry;
  }
  return GRADES_REFERENCE[GRADES_REFERENCE.length - 1];
}

export function getOverallGradeFromGpa(gpa: number, isPassedAll: boolean): LetterGrade {
  if (!isPassedAll) return 'F';
  if (gpa >= 5.0) return 'A+';
  if (gpa >= 4.0) return 'A';
  if (gpa >= 3.5) return 'A-';
  if (gpa >= 3.0) return 'B';
  if (gpa >= 2.0) return 'C';
  if (gpa >= 1.0) return 'D';
  return 'F';
}

export function formatPctInt(count: number, total: number): string {
  if (total <= 0) return '0%';
  return `${Math.round((count / total) * 100)}%`;
}

export function getTeacherCommentForResult(result: StudentExamResult): string {
  if (!result.appeared) {
    return 'Absent in this examination. Guardian is requested to contact the class teacher.';
  }
  if (!result.isPassedAll) {
    return `Needs improvement in ${result.failedCount} subject${result.failedCount > 1 ? 's' : ''}. Regular attendance and extra care advised.`;
  }
  if (result.gpa >= 4.5) {
    return 'Outstanding performance! Keep up this dedication and consistency.';
  }
  if (result.gpa >= 3.5) {
    return 'Very good result. Be more attentive and aim for excellence.';
  }
  if (result.gpa >= 2.5) {
    return 'Satisfactory progress. More focused revision can raise grades higher.';
  }
  return 'Passed, but consistent daily study is recommended for stronger results.';
}

export function computeStudentAttendanceSummary(
  attendanceRecords: AttendanceRecord[],
  student: Student
): { held: number; present: number; absent: number } {
  const relevant = attendanceRecords.filter(
    (rec) => rec.classId === student.classId && (!rec.section || rec.section === student.section)
  );
  let held = 0;
  let present = 0;
  let absent = 0;
  for (const rec of relevant) {
    const status = rec.entries?.[student.id];
    if (status) {
      held += 1;
      if (status === 'present' || status === 'late') {
        present += 1;
      } else if (status === 'absent') {
        absent += 1;
      }
    }
  }
  return { held, present, absent };
}

export function computeGroupStudentResults(
  exam: ExamConfig,
  groupStudents: Student[]
): {
  results: StudentExamResult[];
  meritList: StudentExamResult[];
  failedAndAbsentList: StudentExamResult[];
  highestBySubject: Record<string, number>;
  lowestBySubject: Record<string, number>;
  averageBySubject: Record<string, number>;
  summary: GroupAggregateCounts;
  subjectAnalytics: SubjectAnalyticsRow[];
} {
  const subjects = exam.subjects;
  const marksData = exam.marks ?? {};

  const rawResults: StudentExamResult[] = groupStudents.map((stu) => {
    const stuMarks = marksData[stu.id] ?? {};
    let totalObtained = 0;
    let totalFull = 0;
    let failedCount = 0;
    let sumGp = 0;
    let appeared = false;
    const failedParts: string[] = [];
    const subjectScores: Record<string, SubjectScoreDetail> = {};
    const gradeCounts: Record<LetterGrade, number> = {
      'A+': 0,
      A: 0,
      'A-': 0,
      B: 0,
      C: 0,
      D: 0,
      F: 0,
    };

    for (const sub of subjects) {
      const full = sub.fullMarks ?? 100;
      const pass = sub.passMarks ?? Math.round((full * 33) / 100);
      const rawMark = stuMarks[sub.id];
      const hasMark = typeof rawMark === 'number' && Number.isFinite(rawMark);
      totalFull += full;

      const shortName = getShortSubjectName(sub.subjectName);

      if (hasMark) {
        appeared = true;
        totalObtained += rawMark;
        const pct = full > 0 ? (rawMark / full) * 100 : 0;
        const isPass = rawMark >= pass;
        const scaled = isPass ? getGradeFromPercentage(pct) : GRADES_REFERENCE[GRADES_REFERENCE.length - 1];
        if (!isPass) {
          failedCount += 1;
          failedParts.push(`${shortName} (${rawMark})`);
        }
        sumGp += scaled.point;
        gradeCounts[scaled.grade] += 1;
        subjectScores[sub.id] = {
          subjectId: sub.id,
          subjectName: sub.subjectName,
          shortName,
          full,
          pass,
          obtained: rawMark,
          isAbsent: false,
          isPass,
          gp: scaled.point,
          lg: scaled.grade,
        };
      } else {
        failedCount += 1;
        failedParts.push(`${shortName} (Ab)`);
        gradeCounts.F += 1;
        subjectScores[sub.id] = {
          subjectId: sub.id,
          subjectName: sub.subjectName,
          shortName,
          full,
          pass,
          obtained: null,
          isAbsent: true,
          isPass: false,
          gp: 0,
          lg: 'F',
        };
      }
    }

    const percentage = totalFull > 0 ? (totalObtained / totalFull) * 100 : 0;
    const isPassedAll = appeared && failedCount === 0 && subjects.length > 0;
    const gpa = isPassedAll && subjects.length > 0 ? Math.min(5, sumGp / subjects.length) : 0;
    const grade = getOverallGradeFromGpa(gpa, isPassedAll);

    return {
      student: stu,
      appeared,
      subjectScores,
      totalObtained,
      totalFull,
      percentage,
      failedCount,
      failedSubjectsText: appeared
        ? failedParts.join(', ')
        : subjects.map((s) => `${getShortSubjectName(s.subjectName)} (Ab)`).join(', '),
      isPassedAll,
      gpa,
      grade,
      meritPosition: null,
      gradeCounts,
    };
  });

  // Assign merit rank strictly among passed students
  const passedSorted = rawResults
    .filter((r) => r.isPassedAll)
    .sort((a, b) => {
      if (b.gpa !== a.gpa) return b.gpa - a.gpa;
      if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
      return a.student.rollNo - b.student.rollNo;
    });

  passedSorted.forEach((res, idx) => {
    res.meritPosition = idx + 1;
  });

  const failedAndAbsentList = rawResults
    .filter((r) => !r.isPassedAll)
    .sort((a, b) => {
      if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
      return a.student.rollNo - b.student.rollNo;
    });

  // Roll-sorted list for Tabulation Sheet & Transcripts
  const results = [...rawResults].sort((a, b) => a.student.rollNo - b.student.rollNo);

  // Subject highest / lowest / average & breakdown
  const highestBySubject: Record<string, number> = {};
  const lowestBySubject: Record<string, number> = {};
  const averageBySubject: Record<string, number> = {};

  const subjectAnalytics: SubjectAnalyticsRow[] = subjects.map((sub) => {
    const subGradeCounts: Record<LetterGrade, number> = {
      'A+': 0,
      A: 0,
      'A-': 0,
      B: 0,
      C: 0,
      D: 0,
      F: 0,
    };
    let subAppeared = 0;
    let subPassed = 0;
    let subAbsent = 0;
    let maxMark = -Infinity;
    let minMark = Infinity;
    let sumMark = 0;

    for (const res of results) {
      const sc = res.subjectScores[sub.id];
      if (!sc || sc.isAbsent || sc.obtained === null) {
        subAbsent += 1;
        continue;
      }
      subAppeared += 1;
      sumMark += sc.obtained;
      if (sc.obtained > maxMark) maxMark = sc.obtained;
      if (sc.obtained < minMark) minMark = sc.obtained;
      if (sc.isPass) subPassed += 1;
      subGradeCounts[sc.lg] += 1;
    }

    const highest = subAppeared > 0 ? maxMark : 0;
    const lowest = subAppeared > 0 ? minMark : 0;
    const average = subAppeared > 0 ? sumMark / subAppeared : 0;
    highestBySubject[sub.id] = highest;
    lowestBySubject[sub.id] = lowest;
    averageBySubject[sub.id] = average;

    return {
      subject: sub,
      totalStudents: results.length,
      appeared: subAppeared,
      passed: subPassed,
      failed: subAppeared - subPassed,
      absent: subAbsent,
      gradeCounts: subGradeCounts,
      highest,
      lowest,
      average,
    };
  });

  const summary = aggregateResultsSummary(results);

  return {
    results,
    meritList: passedSorted,
    failedAndAbsentList,
    highestBySubject,
    lowestBySubject,
    averageBySubject,
    summary,
    subjectAnalytics,
  };
}

export function aggregateResultsSummary(results: StudentExamResult[]): GroupAggregateCounts {
  const gradeCounts: Record<LetterGrade, number> = {
    'A+': 0,
    A: 0,
    'A-': 0,
    B: 0,
    C: 0,
    D: 0,
    F: 0,
  };
  let appeared = 0;
  let passed = 0;
  let failed = 0;
  let absent = 0;

  for (const res of results) {
    if (!res.appeared) {
      absent += 1;
      continue;
    }
    appeared += 1;
    if (res.isPassedAll) {
      passed += 1;
      gradeCounts[res.grade] += 1;
    } else {
      failed += 1;
      gradeCounts.F += 1;
    }
  }

  return {
    totalStudents: results.length,
    appeared,
    passed,
    failed,
    absent,
    gradeCounts,
  };
}

export function computeInstitutionAtAGlance(
  exam: ExamConfig,
  classes: CollegeClass[],
  students: Student[]
): {
  overall: GroupAggregateCounts;
  rows: ClassSectionAnalyticsRow[];
} {
  const eligibleClasses =
    exam.classIds.length === 0
      ? classes
      : classes.filter((c) => exam.classIds.includes(c.id));

  const rows: ClassSectionAnalyticsRow[] = [];
  const allResults: StudentExamResult[] = [];

  for (const cls of eligibleClasses) {
    const classStudents = students.filter(
      (s) => s.classId === cls.id && s.status === 'active'
    );
    const sectionSet = new Set<string>(cls.sections);
    classStudents.forEach((s) => {
      if (s.section) sectionSet.add(s.section);
    });
    const sections = Array.from(sectionSet);
    if (sections.length === 0) {
      const computed = computeGroupStudentResults(exam, classStudents);
      allResults.push(...computed.results);
      rows.push({
        classObj: cls,
        section: 'All',
        ...computed.summary,
      });
    } else {
      for (const sec of sections) {
        const secStudents = classStudents.filter((s) => s.section === sec);
        if (secStudents.length === 0 && !cls.sections.includes(sec)) continue;
        const computed = computeGroupStudentResults(exam, secStudents);
        allResults.push(...computed.results);
        rows.push({
          classObj: cls,
          section: sec,
          ...computed.summary,
        });
      }
    }
  }

  return {
    overall: aggregateResultsSummary(allResults),
    rows,
  };
}

export function computeTeacherWiseAnalytics(
  exam: ExamConfig,
  classes: CollegeClass[],
  students: Student[],
  teacher: Teacher
): TeacherSubjectAnalyticsRow[] {
  const eligibleClasses =
    exam.classIds.length === 0
      ? classes
      : classes.filter((c) => exam.classIds.includes(c.id));

  const matchedSubjects = exam.subjects.filter(
    (sub) =>
      sub.assignedTeacherId === teacher.id ||
      (teacher.subject &&
        sub.subjectName.toLowerCase().includes(teacher.subject.toLowerCase()))
  );

  const targetSubjects = matchedSubjects.length > 0 ? matchedSubjects : [];
  const rows: TeacherSubjectAnalyticsRow[] = [];

  for (const cls of eligibleClasses) {
    const classStudents = students.filter(
      (s) => s.classId === cls.id && s.status === 'active'
    );
    const sectionSet = new Set<string>(cls.sections);
    classStudents.forEach((s) => {
      if (s.section) sectionSet.add(s.section);
    });

    for (const sec of Array.from(sectionSet)) {
      const secStudents = classStudents.filter((s) => s.section === sec);
      if (secStudents.length === 0) continue;

      const computed = computeGroupStudentResults(exam, secStudents);
      for (const sub of targetSubjects) {
        const subAnalytic = computed.subjectAnalytics.find((sa) => sa.subject.id === sub.id);
        if (!subAnalytic) continue;
        rows.push({
          classObj: cls,
          section: sec,
          subject: sub,
          totalStudents: subAnalytic.totalStudents,
          appeared: subAnalytic.appeared,
          passed: subAnalytic.passed,
          failed: subAnalytic.failed,
          absent: subAnalytic.absent,
          gradeCounts: subAnalytic.gradeCounts,
        });
      }
    }
  }

  return rows;
}
