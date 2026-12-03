import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AttendanceRecord,
  AttendanceStatus,
  CollegeClass,
  CollegeSettings,
  CollegeState,
  CustomFeeHead,
  DepartmentColor,
  ExamConfig,
  ExamRoomAssignment,
  ExamSeatAllocation,
  ExamSubjectSchedule,
  FeeCategory,
  FeeInvoice,
  FeeRule,
  FeeTransaction,
  FeeTransactionLineItem,
  LateFineType,
  PaymentMethod,
  Student,
  Teacher,
} from '../src/types/college.ts';

export interface ScryptHashPayload {
  salt: string;
  hash: string;
  updatedAt: string;
}

export interface SupabaseLoadResult {
  state: CollegeState;
  source: 'supabase' | 'memory';
  schemaReady: boolean;
}

function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/^["'](.*)["']$/, '$1').trim();
  if (!trimmed) return '';
  if (/^(my[_-]|your[_-]|enter[_-]|changeme|placeholder|undefined|null)/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

function getSupabaseUrl(): string {
  return (
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(process.env.VITE_SUPABASE_URL) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL)
  );
}

function getSupabaseKey(): string {
  return (
    cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    cleanEnvValue(process.env.SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  );
}

let cachedClient: SupabaseClient | null = null;
let cachedClientKey = '';

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseKey());
}

export function hasSupabaseServiceRole(): boolean {
  const url = getSupabaseUrl();
  const serviceKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return Boolean(url && serviceKey);
}

function getSupabaseClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const key = getSupabaseKey();

  if (!url || !key) return null;

  const signature = `${url}::${key.slice(0, 12)}`;
  if (!cachedClient || cachedClientKey !== signature) {
    cachedClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedClientKey = signature;
  }
  return cachedClient;
}

function isMissingSchemaError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

// ============================================================================
// Row Mappers: PostgreSQL snake_case <-> App camelCase
// ============================================================================

function mapSettingsFromRow(row: Record<string, unknown>, fallback: CollegeSettings): CollegeSettings {
  return {
    collegeName: typeof row.college_name === 'string' ? row.college_name : fallback.collegeName,
    collegeSubtitle:
      typeof row.college_subtitle === 'string' ? row.college_subtitle : fallback.collegeSubtitle,
    currencySymbol:
      typeof row.currency_symbol === 'string' ? row.currency_symbol : fallback.currencySymbol,
    academicSession:
      typeof row.academic_session === 'string' ? row.academic_session : fallback.academicSession,
    address: typeof row.address === 'string' ? row.address : fallback.address,
    phone: typeof row.phone === 'string' ? row.phone : fallback.phone,
    email: typeof row.email === 'string' ? row.email : fallback.email,
    website: typeof row.website === 'string' ? row.website : fallback.website,
    eiinCode: typeof row.eiin_code === 'string' ? row.eiin_code : fallback.eiinCode,
    logoUrl: typeof row.logo_url === 'string' ? row.logo_url : undefined,
    receiptFooterNote:
      typeof row.receipt_footer_note === 'string'
        ? row.receipt_footer_note
        : fallback.receiptFooterNote,
    lateFineEnabled:
      typeof row.late_fine_enabled === 'boolean'
        ? row.late_fine_enabled
        : fallback.lateFineEnabled,
    lateFineType:
      row.late_fine_type === 'per_day' || row.late_fine_type === 'fixed'
        ? (row.late_fine_type as LateFineType)
        : fallback.lateFineType,
    lateFineAmount:
      typeof row.late_fine_amount === 'number'
        ? row.late_fine_amount
        : fallback.lateFineAmount,
    lateFineMaxCap:
      typeof row.late_fine_max_cap === 'number'
        ? row.late_fine_max_cap
        : fallback.lateFineMaxCap,
    graceDays: typeof row.grace_days === 'number' ? row.grace_days : fallback.graceDays,
  };
}

function mapSettingsToRow(s: CollegeSettings) {
  return {
    id: 'default',
    college_name: s.collegeName,
    college_subtitle: s.collegeSubtitle ?? '',
    currency_symbol: s.currencySymbol ?? '৳',
    academic_session: s.academicSession ?? '2026-2027',
    address: s.address ?? '',
    phone: s.phone ?? '',
    email: s.email ?? null,
    website: s.website ?? null,
    eiin_code: s.eiinCode ?? null,
    logo_url: s.logoUrl ?? null,
    receipt_footer_note: s.receiptFooterNote ?? null,
    late_fine_enabled: s.lateFineEnabled ?? true,
    late_fine_type: s.lateFineType ?? 'fixed',
    late_fine_amount: Math.max(0, Math.round(s.lateFineAmount ?? 100)),
    late_fine_max_cap: Math.max(0, Math.round(s.lateFineMaxCap ?? 500)),
    grace_days: Math.max(0, Math.round(s.graceDays ?? 3)),
  };
}

function mapClassFromRow(row: Record<string, unknown>): CollegeClass {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    code: String(row.code ?? ''),
    department: String(row.department ?? ''),
    sections: Array.isArray(row.sections) ? row.sections.map(String) : ['A'],
    seatCapacity: Number(row.seat_capacity ?? 50),
    color: (row.color as DepartmentColor) || 'blue',
    admissionFee: Number(row.admission_fee ?? 0),
    monthlyTuition: Number(row.monthly_tuition ?? 0),
    examFee: Number(row.exam_fee ?? 0),
    labFee: Number(row.lab_fee ?? 0),
  };
}

function mapClassToRow(c: CollegeClass) {
  return {
    id: c.id,
    name: c.name,
    code: c.code,
    department: c.department,
    sections: c.sections,
    seat_capacity: Math.max(1, Math.round(c.seatCapacity)),
    color: c.color,
    admission_fee: Math.max(0, Math.round(c.admissionFee)),
    monthly_tuition: Math.max(0, Math.round(c.monthlyTuition)),
    exam_fee: Math.max(0, Math.round(c.examFee)),
    lab_fee: Math.max(0, Math.round(c.labFee)),
  };
}

function mapFeeRuleFromRow(row: Record<string, unknown>): FeeRule {
  return {
    id: String(row.id),
    classId: String(row.class_id ?? 'all'),
    section: String(row.section ?? 'all'),
    academicYear: String(row.academic_year ?? 'all'),
    admissionFee: Number(row.admission_fee ?? 0),
    monthlyTuition: Number(row.monthly_tuition ?? 0),
    examFee: Number(row.exam_fee ?? 0),
    labFee: Number(row.lab_fee ?? 0),
    libraryFee: Number(row.library_fee ?? 0),
    lateFineEnabled: Boolean(row.late_fine_enabled),
    lateFineType: row.late_fine_type === 'per_day' ? 'per_day' : 'fixed',
    lateFineAmount: Number(row.late_fine_amount ?? 0),
    lateFineMaxCap: Number(row.late_fine_max_cap ?? 0),
    graceDays: Number(row.grace_days ?? 0),
    notes: typeof row.notes === 'string' ? row.notes : undefined,
    updatedAt: String(row.updated_at ?? ''),
  };
}

function mapFeeRuleToRow(r: FeeRule) {
  return {
    id: r.id,
    class_id: r.classId,
    section: r.section,
    academic_year: r.academicYear,
    admission_fee: Math.max(0, Math.round(r.admissionFee)),
    monthly_tuition: Math.max(0, Math.round(r.monthlyTuition)),
    exam_fee: Math.max(0, Math.round(r.examFee)),
    lab_fee: Math.max(0, Math.round(r.labFee)),
    library_fee: Math.max(0, Math.round(r.libraryFee)),
    late_fine_enabled: r.lateFineEnabled,
    late_fine_type: r.lateFineType,
    late_fine_amount: Math.max(0, Math.round(r.lateFineAmount)),
    late_fine_max_cap: Math.max(0, Math.round(r.lateFineMaxCap)),
    grace_days: Math.max(0, Math.round(r.graceDays)),
    notes: r.notes ?? null,
    updated_at: r.updatedAt,
  };
}

function mapCustomFeeFromRow(row: Record<string, unknown>): CustomFeeHead {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    category: (row.category as FeeCategory) || 'Other',
    amount: Number(row.amount ?? 0),
    classId: String(row.class_id ?? 'all'),
    section: String(row.section ?? 'all'),
    academicYear: String(row.academic_year ?? 'all'),
    billingMonth: typeof row.billing_month === 'string' ? row.billing_month : undefined,
    dueDate: typeof row.due_date === 'string' ? row.due_date : undefined,
    createdAt: String(row.created_at ?? ''),
  };
}

function mapCustomFeeToRow(f: CustomFeeHead) {
  return {
    id: f.id,
    name: f.name,
    category: f.category,
    amount: Math.max(0, Math.round(f.amount)),
    class_id: f.classId,
    section: f.section,
    academic_year: f.academicYear,
    billing_month: f.billingMonth ?? null,
    due_date: f.dueDate ?? null,
    created_at: f.createdAt,
  };
}

function mapStudentFromRow(row: Record<string, unknown>): Student {
  const gender =
    row.gender === 'Female' || row.gender === 'Other' ? row.gender : 'Male';
  const status =
    row.status === 'inactive' || row.status === 'graduated' ? row.status : 'active';
  return {
    id: String(row.id),
    studentCode: String(row.student_code ?? ''),
    name: String(row.name ?? ''),
    fatherName: String(row.father_name ?? ''),
    motherName: String(row.mother_name ?? ''),
    phone: String(row.phone ?? ''),
    guardianPhone: String(row.guardian_phone ?? ''),
    email: String(row.email ?? ''),
    address: String(row.address ?? ''),
    dateOfBirth: String(row.date_of_birth ?? ''),
    gender,
    bloodGroup: String(row.blood_group ?? 'O+'),
    classId: String(row.class_id ?? ''),
    section: String(row.section ?? 'A'),
    rollNo: Number(row.roll_no ?? 1),
    session: String(row.session ?? '2026-2027'),
    admissionDate: String(row.admission_date ?? ''),
    status,
    photoUrl: typeof row.photo_url === 'string' ? row.photo_url : undefined,
    notes: typeof row.notes === 'string' ? row.notes : undefined,
  };
}

function mapStudentToRow(s: Student) {
  return {
    id: s.id,
    student_code: s.studentCode,
    name: s.name,
    father_name: s.fatherName,
    mother_name: s.motherName,
    phone: s.phone,
    guardian_phone: s.guardianPhone,
    email: s.email,
    address: s.address,
    date_of_birth: s.dateOfBirth,
    gender: s.gender,
    blood_group: s.bloodGroup,
    class_id: s.classId,
    section: s.section,
    roll_no: Math.round(s.rollNo),
    session: s.session,
    admission_date: s.admissionDate,
    status: s.status,
    photo_url: s.photoUrl ?? null,
    notes: s.notes ?? null,
  };
}

function mapTeacherFromRow(row: Record<string, unknown>): Teacher {
  return {
    id: String(row.id),
    teacherCode: String(row.teacher_code ?? ''),
    name: String(row.name ?? ''),
    designation: String(row.designation ?? ''),
    department: String(row.department ?? ''),
    subject: String(row.subject ?? ''),
    qualification: typeof row.qualification === 'string' ? row.qualification : undefined,
    phone: String(row.phone ?? ''),
    emergencyPhone: typeof row.emergency_phone === 'string' ? row.emergency_phone : undefined,
    email: String(row.email ?? ''),
    address: String(row.address ?? ''),
    bloodGroup: String(row.blood_group ?? 'O+'),
    dateOfBirth: typeof row.date_of_birth === 'string' ? row.date_of_birth : undefined,
    joiningDate: String(row.joining_date ?? ''),
    photoUrl: typeof row.photo_url === 'string' ? row.photo_url : undefined,
    status: row.status === 'inactive' ? 'inactive' : 'active',
    hasPassword: Boolean(row.has_password),
    passwordUpdatedAt:
      typeof row.password_updated_at === 'string' ? row.password_updated_at : undefined,
  };
}

function mapTeacherToRow(t: Teacher) {
  return {
    id: t.id,
    teacher_code: t.teacherCode,
    name: t.name,
    designation: t.designation,
    department: t.department,
    subject: t.subject,
    qualification: t.qualification ?? null,
    phone: t.phone,
    emergency_phone: t.emergencyPhone ?? null,
    email: t.email,
    address: t.address,
    blood_group: t.bloodGroup,
    date_of_birth: t.dateOfBirth ?? null,
    joining_date: t.joiningDate,
    photo_url: t.photoUrl ?? null,
    status: t.status,
    has_password: Boolean(t.hasPassword),
    password_updated_at: t.passwordUpdatedAt ?? null,
  };
}

function mapInvoiceFromRow(row: Record<string, unknown>): FeeInvoice {
  const status =
    row.status === 'paid' || row.status === 'partial' ? row.status : 'due';
  return {
    id: String(row.id),
    studentId: String(row.student_id ?? ''),
    classId: String(row.class_id ?? ''),
    title: String(row.title ?? ''),
    category: (row.category as FeeCategory) || 'Other',
    billingMonth: String(row.billing_month ?? ''),
    totalAmount: Number(row.total_amount ?? 0),
    discount: Number(row.discount ?? 0),
    paidAmount: Number(row.paid_amount ?? 0),
    dueDate: String(row.due_date ?? ''),
    createdAt: String(row.created_at ?? ''),
    status,
    lateFineApplied: Number(row.late_fine_applied ?? 0),
  };
}

function mapInvoiceToRow(inv: FeeInvoice) {
  return {
    id: inv.id,
    student_id: inv.studentId,
    class_id: inv.classId,
    title: inv.title,
    category: inv.category,
    billing_month: inv.billingMonth,
    total_amount: Math.max(0, Math.round(inv.totalAmount)),
    discount: Math.max(0, Math.round(inv.discount)),
    paid_amount: Math.max(0, Math.round(inv.paidAmount)),
    due_date: inv.dueDate,
    created_at: inv.createdAt,
    status: inv.status,
    late_fine_applied: Math.max(0, Math.round(inv.lateFineApplied ?? 0)),
  };
}

function mapTransactionFromRow(row: Record<string, unknown>): FeeTransaction {
  return {
    id: String(row.id),
    receiptNo: String(row.receipt_no ?? ''),
    studentId: String(row.student_id ?? ''),
    invoiceId: String(row.invoice_id ?? ''),
    invoiceTitle: String(row.invoice_title ?? ''),
    amountPaid: Number(row.amount_paid ?? 0),
    paymentMethod: (row.payment_method as PaymentMethod) || 'Cash',
    paidAt: String(row.paid_at ?? ''),
    paidTime: typeof row.paid_time === 'string' ? row.paid_time : undefined,
    collectedBy: String(row.collected_by ?? 'Accounts Desk'),
    remarks: typeof row.remarks === 'string' ? row.remarks : undefined,
    feeSnapshot:
      row.fee_snapshot && typeof row.fee_snapshot === 'object'
        ? (row.fee_snapshot as FeeTransaction['feeSnapshot'])
        : undefined,
    lineItems: Array.isArray(row.line_items)
      ? (row.line_items as FeeTransactionLineItem[])
      : undefined,
  };
}

function mapTransactionToRow(txn: FeeTransaction) {
  return {
    id: txn.id,
    receipt_no: txn.receiptNo,
    student_id: txn.studentId,
    invoice_id: txn.invoiceId,
    invoice_title: txn.invoiceTitle,
    amount_paid: Math.max(0, Math.round(txn.amountPaid)),
    payment_method: txn.paymentMethod,
    paid_at: txn.paidAt,
    paid_time: txn.paidTime ?? null,
    collected_by: txn.collectedBy,
    remarks: txn.remarks ?? null,
    fee_snapshot: txn.feeSnapshot ?? null,
    line_items: txn.lineItems ?? null,
  };
}

function mapAttendanceFromRow(row: Record<string, unknown>): AttendanceRecord {
  const entries =
    row.entries && typeof row.entries === 'object'
      ? (row.entries as Record<string, AttendanceStatus>)
      : {};
  return {
    id: String(row.id),
    date: String(row.date ?? ''),
    classId: String(row.class_id ?? ''),
    section: String(row.section ?? 'A'),
    entries,
    updatedAt: String(row.updated_at ?? ''),
  };
}

function mapAttendanceToRow(rec: AttendanceRecord) {
  return {
    id: rec.id,
    date: rec.date,
    class_id: rec.classId,
    section: rec.section,
    entries: rec.entries ?? {},
    updated_at: rec.updatedAt,
  };
}

// ============================================================================
// Sync Helpers (Upsert + Diff-Delete)
// ============================================================================

async function syncTableRows(
  client: SupabaseClient,
  table: string,
  rows: Array<Record<string, unknown>>,
  keepIds: string[]
): Promise<void> {
  if (rows.length > 0) {
    const { error: upsertErr } = await client.from(table).upsert(rows, { onConflict: 'id' });
    if (upsertErr) {
      throw new Error(`${table} upsert failed: ${upsertErr.message}`);
    }
  }

  const { data: existingRows, error: listErr } = await client.from(table).select('id');
  if (listErr) {
    throw new Error(`${table} list failed: ${listErr.message}`);
  }

  const keepSet = new Set(keepIds);
  const removedIds = (existingRows ?? [])
    .map((r) => String((r as { id: unknown }).id))
    .filter((id) => !keepSet.has(id));

  if (removedIds.length > 0) {
    const { error: delErr } = await client.from(table).delete().in('id', removedIds);
    if (delErr) {
      throw new Error(`${table} cleanup failed: ${delErr.message}`);
    }
  }
}

async function syncExamHierarchy(
  client: SupabaseClient,
  exams: ExamConfig[]
): Promise<void> {
  const examRows = exams.map((ex) => ({
    id: ex.id,
    name: ex.name,
    academic_year: ex.academicYear,
    class_ids: ex.classIds,
    instructions: ex.instructions ?? null,
    created_at: ex.createdAt,
  }));

  const subjectRows: Array<Record<string, unknown>> = [];
  const roomRows: Array<Record<string, unknown>> = [];
  const seatRows: Array<Record<string, unknown>> = [];

  for (const ex of exams) {
    ex.subjects.forEach((sub, idx) => {
      subjectRows.push({
        id: sub.id,
        exam_id: ex.id,
        subject_name: sub.subjectName,
        subject_code: sub.subjectCode ?? null,
        exam_date: sub.examDate,
        start_time: sub.startTime,
        end_time: sub.endTime,
        full_marks: sub.fullMarks ?? 100,
        sort_order: idx + 1,
      });
    });

    ex.rooms.forEach((rm, rIdx) => {
      roomRows.push({
        id: rm.id,
        exam_id: ex.id,
        room_no: rm.roomNo,
        room_name: rm.roomName ?? null,
        capacity: Math.max(1, Math.round(rm.capacity)),
        seats_per_bench: Math.max(1, Math.round(rm.seatsPerBench)),
        sort_order: rIdx + 1,
      });

      rm.allocations.forEach((alloc, aIdx) => {
        seatRows.push({
          id: `${rm.id}_${alloc.studentId}`,
          exam_id: ex.id,
          room_id: rm.id,
          student_id: alloc.studentId,
          seat_no: alloc.seatNo,
          sort_order: aIdx + 1,
        });
      });
    });
  }

  // Upsert parents first
  if (examRows.length > 0) {
    const { error } = await client.from('exams').upsert(examRows, { onConflict: 'id' });
    if (error) throw new Error(`exams upsert failed: ${error.message}`);
  }
  if (subjectRows.length > 0) {
    const { error } = await client
      .from('exam_subjects')
      .upsert(subjectRows, { onConflict: 'id' });
    if (error) throw new Error(`exam_subjects upsert failed: ${error.message}`);
  }
  if (roomRows.length > 0) {
    const { error } = await client
      .from('exam_rooms')
      .upsert(roomRows, { onConflict: 'id' });
    if (error) throw new Error(`exam_rooms upsert failed: ${error.message}`);
  }
  if (seatRows.length > 0) {
    const { error } = await client
      .from('exam_seat_allocations')
      .upsert(seatRows, { onConflict: 'id' });
    if (error) throw new Error(`exam_seat_allocations upsert failed: ${error.message}`);
  }

  // Delete removed children first, then parents
  await cleanupRemovedIds(
    client,
    'exam_seat_allocations',
    seatRows.map((r) => String(r.id))
  );
  await cleanupRemovedIds(
    client,
    'exam_rooms',
    roomRows.map((r) => String(r.id))
  );
  await cleanupRemovedIds(
    client,
    'exam_subjects',
    subjectRows.map((r) => String(r.id))
  );
  await cleanupRemovedIds(
    client,
    'exams',
    examRows.map((r) => String(r.id))
  );
}

async function cleanupRemovedIds(
  client: SupabaseClient,
  table: string,
  keepIds: string[]
): Promise<void> {
  const { data: existingRows, error: listErr } = await client.from(table).select('id');
  if (listErr) {
    throw new Error(`${table} list failed: ${listErr.message}`);
  }
  const keepSet = new Set(keepIds);
  const removedIds = (existingRows ?? [])
    .map((r) => String((r as { id: unknown }).id))
    .filter((id) => !keepSet.has(id));
  if (removedIds.length > 0) {
    const { error: delErr } = await client.from(table).delete().in('id', removedIds);
    if (delErr) {
      throw new Error(`${table} cleanup failed: ${delErr.message}`);
    }
  }
}

// ============================================================================
// Public Repository APIs
// ============================================================================

export async function fetchBrandingFromSupabase(): Promise<Partial<CollegeSettings> | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from('college_settings')
      .select(
        'college_name, college_subtitle, eiin_code, academic_session, address, phone, email, website, logo_url'
      )
      .eq('id', 'default')
      .maybeSingle();

    if (error || !data) return null;
    return {
      collegeName: typeof data.college_name === 'string' ? data.college_name : undefined,
      collegeSubtitle:
        typeof data.college_subtitle === 'string' ? data.college_subtitle : undefined,
      eiinCode: typeof data.eiin_code === 'string' ? data.eiin_code : undefined,
      academicSession:
        typeof data.academic_session === 'string' ? data.academic_session : undefined,
      address: typeof data.address === 'string' ? data.address : undefined,
      phone: typeof data.phone === 'string' ? data.phone : undefined,
      email: typeof data.email === 'string' ? data.email : undefined,
      website: typeof data.website === 'string' ? data.website : undefined,
      logoUrl: typeof data.logo_url === 'string' ? data.logo_url : undefined,
    };
  } catch {
    return null;
  }
}

export interface SupabaseStudentLoginCandidate {
  id: string;
  studentCode: string;
  rollNo: number;
  name: string;
  phone: string;
  guardianPhone: string;
  status: 'active' | 'inactive' | 'graduated';
}

function mapLoginCandidate(r: Record<string, unknown>): SupabaseStudentLoginCandidate {
  return {
    id: String(r.id),
    studentCode: String(r.student_code ?? '').trim(),
    rollNo: Number(r.roll_no ?? 0),
    name: String(r.name ?? ''),
    phone: String(r.phone ?? ''),
    guardianPhone: String(r.guardian_phone ?? ''),
    status: r.status === 'inactive' || r.status === 'graduated' ? r.status : 'active',
  };
}

export async function fetchAuthDirectoryFromSupabase(): Promise<{
  studentsOk: boolean;
  teachersOk: boolean;
  students: SupabaseStudentLoginCandidate[];
  teachers: Array<{
    id: string;
    teacherCode: string;
    name: string;
    department: string;
    designation: string;
    status: 'active' | 'inactive';
  }>;
} | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const [stuRes, tchRes] = await Promise.all([
      client.from('students').select('id, student_code, roll_no, name, phone, guardian_phone, status'),
      client.from('teachers').select('id, teacher_code, name, department, designation, status'),
    ]);

    if (stuRes.error && tchRes.error) return null;

    return {
      studentsOk: !stuRes.error,
      teachersOk: !tchRes.error,
      students: stuRes.error
        ? []
        : (stuRes.data ?? []).map((r) => mapLoginCandidate(r as Record<string, unknown>)),
      teachers: tchRes.error
        ? []
        : (tchRes.data ?? []).map((r) => ({
            id: String(r.id),
            teacherCode: String(r.teacher_code).trim(),
            name: String(r.name),
            department: String(r.department ?? ''),
            designation: String(r.designation ?? ''),
            status: r.status === 'inactive' ? 'inactive' : 'active',
          })),
    };
  } catch {
    return null;
  }
}

export async function findStudentsForLoginInSupabase(
  rawIdentifier: string
): Promise<SupabaseStudentLoginCandidate[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const trimmed = rawIdentifier.trim();
  if (!trimmed) return [];
  const compactTarget = trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '');

  try {
    const { data: exactData, error: exactErr } = await client
      .from('students')
      .select('id, student_code, roll_no, name, phone, guardian_phone, status')
      .ilike('student_code', trimmed)
      .limit(5);

    if (!exactErr && exactData && exactData.length > 0) {
      return exactData.map((r) => mapLoginCandidate(r as Record<string, unknown>));
    }

    // Fallback scan for whitespace/hyphen differences or numeric Roll No lookup
    const { data: allData, error: allErr } = await client
      .from('students')
      .select('id, student_code, roll_no, name, phone, guardian_phone, status')
      .limit(2000);

    if (allErr || !allData) return [];

    const candidates = allData.map((r) => mapLoginCandidate(r as Record<string, unknown>));
    const codeMatches = candidates.filter(
      (c) =>
        c.studentCode.toUpperCase() === trimmed.toUpperCase() ||
        c.studentCode.toUpperCase().replace(/[^A-Z0-9]/g, '') === compactTarget
    );
    if (codeMatches.length > 0) return codeMatches;

    if (/^\d+$/.test(trimmed)) {
      const rollNum = Number(trimmed);
      return candidates.filter((c) => c.rollNo === rollNum);
    }

    return [];
  } catch {
    return [];
  }
}

export async function loadCollegeStateFromSupabase(
  fallbackState: CollegeState
): Promise<SupabaseLoadResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { state: fallbackState, source: 'memory', schemaReady: false };
  }

  try {
    const [
      settingsRes,
      classesRes,
      rulesRes,
      customFeesRes,
      studentsRes,
      teachersRes,
      invoicesRes,
      txnsRes,
      attendanceRes,
      examsRes,
      subjectsRes,
      roomsRes,
      seatsRes,
    ] = await Promise.all([
      client.from('college_settings').select('*').eq('id', 'default').maybeSingle(),
      client.from('college_classes').select('*').order('name', { ascending: true }),
      client.from('fee_rules').select('*'),
      client.from('custom_fee_heads').select('*'),
      client.from('students').select('*').order('roll_no', { ascending: true }),
      client.from('teachers').select('*').order('teacher_code', { ascending: true }),
      client.from('fee_invoices').select('*').order('created_at', { ascending: false }),
      client.from('fee_transactions').select('*').order('paid_at', { ascending: false }),
      client.from('attendance_records').select('*'),
      client.from('exams').select('*').order('created_at', { ascending: false }),
      client.from('exam_subjects').select('*').order('sort_order', { ascending: true }),
      client.from('exam_rooms').select('*').order('sort_order', { ascending: true }),
      client.from('exam_seat_allocations').select('*').order('sort_order', { ascending: true }),
    ]);

    const firstError =
      settingsRes.error ||
      classesRes.error ||
      rulesRes.error ||
      customFeesRes.error ||
      studentsRes.error ||
      teachersRes.error ||
      invoicesRes.error ||
      txnsRes.error ||
      attendanceRes.error ||
      examsRes.error ||
      subjectsRes.error ||
      roomsRes.error ||
      seatsRes.error;

    if (firstError) {
      if (isMissingSchemaError(firstError)) {
        return { state: fallbackState, source: 'memory', schemaReady: false };
      }
      throw new Error(firstError.message);
    }

    // If schema exists but has never been seeded yet, populate initial data once
    if (!settingsRes.data && (classesRes.data?.length ?? 0) === 0) {
      const seedRes = await saveCollegeStateToSupabase(fallbackState, 'full');
      if (seedRes.ok) {
        return { state: fallbackState, source: 'supabase', schemaReady: true };
      }
      return { state: fallbackState, source: 'memory', schemaReady: false };
    }

    const subjectsByExam = new Map<string, ExamSubjectSchedule[]>();
    for (const row of subjectsRes.data ?? []) {
      const exId = String(row.exam_id);
      const list = subjectsByExam.get(exId) ?? [];
      list.push({
        id: String(row.id),
        subjectName: String(row.subject_name ?? ''),
        subjectCode: typeof row.subject_code === 'string' ? row.subject_code : undefined,
        examDate: String(row.exam_date ?? ''),
        startTime: String(row.start_time ?? ''),
        endTime: String(row.end_time ?? ''),
        fullMarks: typeof row.full_marks === 'number' ? row.full_marks : undefined,
      });
      subjectsByExam.set(exId, list);
    }

    const seatsByRoom = new Map<string, ExamSeatAllocation[]>();
    for (const row of seatsRes.data ?? []) {
      const roomId = String(row.room_id);
      const list = seatsByRoom.get(roomId) ?? [];
      list.push({
        studentId: String(row.student_id),
        seatNo: String(row.seat_no ?? ''),
      });
      seatsByRoom.set(roomId, list);
    }

    const roomsByExam = new Map<string, ExamRoomAssignment[]>();
    for (const row of roomsRes.data ?? []) {
      const exId = String(row.exam_id);
      const roomId = String(row.id);
      const list = roomsByExam.get(exId) ?? [];
      list.push({
        id: roomId,
        roomNo: String(row.room_no ?? ''),
        roomName: typeof row.room_name === 'string' ? row.room_name : undefined,
        capacity: Number(row.capacity ?? 30),
        seatsPerBench: Number(row.seats_per_bench ?? 2),
        allocations: seatsByRoom.get(roomId) ?? [],
      });
      roomsByExam.set(exId, list);
    }

    const exams: ExamConfig[] = (examsRes.data ?? []).map((row) => {
      const id = String(row.id);
      return {
        id,
        name: String(row.name ?? ''),
        academicYear: String(row.academic_year ?? ''),
        classIds: Array.isArray(row.class_ids) ? row.class_ids.map(String) : [],
        subjects: subjectsByExam.get(id) ?? [],
        rooms: roomsByExam.get(id) ?? [],
        instructions: typeof row.instructions === 'string' ? row.instructions : undefined,
        createdAt: String(row.created_at ?? ''),
      };
    });

    const loadedState: CollegeState = {
      settings: settingsRes.data
        ? mapSettingsFromRow(settingsRes.data as Record<string, unknown>, fallbackState.settings)
        : fallbackState.settings,
      classes: (classesRes.data ?? []).map((r) => mapClassFromRow(r as Record<string, unknown>)),
      feeRules: (rulesRes.data ?? []).map((r) => mapFeeRuleFromRow(r as Record<string, unknown>)),
      customFeeHeads: (customFeesRes.data ?? []).map((r) =>
        mapCustomFeeFromRow(r as Record<string, unknown>)
      ),
      students: (studentsRes.data ?? []).map((r) =>
        mapStudentFromRow(r as Record<string, unknown>)
      ),
      teachers: (teachersRes.data ?? []).map((r) =>
        mapTeacherFromRow(r as Record<string, unknown>)
      ),
      invoices: (invoicesRes.data ?? []).map((r) =>
        mapInvoiceFromRow(r as Record<string, unknown>)
      ),
      transactions: (txnsRes.data ?? []).map((r) =>
        mapTransactionFromRow(r as Record<string, unknown>)
      ),
      attendance: (attendanceRes.data ?? []).map((r) =>
        mapAttendanceFromRow(r as Record<string, unknown>)
      ),
      exams,
    };

    return {
      state: loadedState,
      source: 'supabase',
      schemaReady: true,
    };
  } catch (err) {
    console.error('Failed to load college state from Supabase:', err);
    return { state: fallbackState, source: 'memory', schemaReady: false };
  }
}

export async function saveCollegeStateToSupabase(
  nextState: CollegeState,
  mode: 'full' | 'staff_sync'
): Promise<{ ok: boolean; schemaMissing?: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  try {
    if (mode === 'staff_sync') {
      await syncTableRows(
        client,
        'attendance_records',
        nextState.attendance.map(mapAttendanceToRow),
        nextState.attendance.map((a) => a.id)
      );
      await syncExamHierarchy(client, nextState.exams);
      return { ok: true };
    }

    // 1. Settings & classes first (parents)
    const { error: settingsErr } = await client
      .from('college_settings')
      .upsert(mapSettingsToRow(nextState.settings), { onConflict: 'id' });
    if (settingsErr) throw new Error(settingsErr.message);

    if (nextState.classes.length > 0) {
      const { error } = await client
        .from('college_classes')
        .upsert(nextState.classes.map(mapClassToRow), { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }

    await syncTableRows(
      client,
      'fee_rules',
      nextState.feeRules.map(mapFeeRuleToRow),
      nextState.feeRules.map((r) => r.id)
    );

    await syncTableRows(
      client,
      'custom_fee_heads',
      nextState.customFeeHeads.map(mapCustomFeeToRow),
      nextState.customFeeHeads.map((f) => f.id)
    );

    // Clean up removed teachers before upserting so unique teacher_code never collides
    await cleanupRemovedIds(
      client,
      'teachers',
      nextState.teachers.map((t) => t.id)
    );
    if (nextState.teachers.length > 0) {
      const { error } = await client
        .from('teachers')
        .upsert(nextState.teachers.map(mapTeacherToRow), { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }

    // Clean up removed child rows & removed students BEFORE upserting students
    // so unique student_code / receipt_no constraints never collide with deleted rows
    const seatKeepIds: string[] = [];
    for (const ex of nextState.exams) {
      for (const rm of ex.rooms) {
        for (const alloc of rm.allocations) {
          seatKeepIds.push(`${rm.id}_${alloc.studentId}`);
        }
      }
    }
    await cleanupRemovedIds(client, 'exam_seat_allocations', seatKeepIds);
    await cleanupRemovedIds(
      client,
      'fee_transactions',
      nextState.transactions.map((t) => t.id)
    );
    await cleanupRemovedIds(
      client,
      'fee_invoices',
      nextState.invoices.map((i) => i.id)
    );
    await cleanupRemovedIds(
      client,
      'students',
      nextState.students.map((s) => s.id)
    );

    // Upsert students, invoices, transactions
    if (nextState.students.length > 0) {
      const { error } = await client
        .from('students')
        .upsert(nextState.students.map(mapStudentToRow), { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }

    if (nextState.invoices.length > 0) {
      const { error } = await client
        .from('fee_invoices')
        .upsert(nextState.invoices.map(mapInvoiceToRow), { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }

    if (nextState.transactions.length > 0) {
      const { error } = await client
        .from('fee_transactions')
        .upsert(nextState.transactions.map(mapTransactionToRow), { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }

    await syncTableRows(
      client,
      'attendance_records',
      nextState.attendance.map(mapAttendanceToRow),
      nextState.attendance.map((a) => a.id)
    );

    await syncExamHierarchy(client, nextState.exams);

    // Cleanup removed classes last (after child rows are updated)
    await cleanupRemovedIds(
      client,
      'college_classes',
      nextState.classes.map((c) => c.id)
    );

    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database sync failed';
    if (
      message.toLowerCase().includes('does not exist') ||
      message.toLowerCase().includes('could not find the table')
    ) {
      return { ok: false, schemaMissing: true, error: 'Database schema is not initialized yet.' };
    }
    console.error('Supabase save error:', err);
    return {
      ok: false,
      error: 'Unable to save changes to the database. Please try again.',
    };
  }
}

export async function syncTeacherPasswordFlagInSupabase(
  teacherCode: string,
  hasPassword: boolean,
  updatedAt: string | null
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  try {
    await client
      .from('teachers')
      .update({
        has_password: hasPassword,
        password_updated_at: updatedAt,
      })
      .eq('teacher_code', teacherCode);
  } catch {
    // Non-fatal
  }
}

export async function loadTeacherCredentialsFromSupabase(): Promise<
  Record<string, ScryptHashPayload> | null
> {
  if (!hasSupabaseServiceRole()) return null;
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from('auth_teacher_credentials')
      .select('teacher_code, salt, hash, updated_at');
    if (error || !data) return null;
    const map: Record<string, ScryptHashPayload> = {};
    for (const row of data) {
      map[String(row.teacher_code).toUpperCase()] = {
        salt: String(row.salt),
        hash: String(row.hash),
        updatedAt: String(row.updated_at),
      };
    }
    return map;
  } catch {
    return null;
  }
}

export async function saveTeacherCredentialInSupabase(
  teacherCode: string,
  cred: ScryptHashPayload
): Promise<void> {
  if (!hasSupabaseServiceRole()) return;
  const client = getSupabaseClient();
  if (!client) return;

  try {
    await client.from('auth_teacher_credentials').upsert(
      {
        teacher_code: teacherCode,
        salt: cred.salt,
        hash: cred.hash,
        updated_at: cred.updatedAt,
      },
      { onConflict: 'teacher_code' }
    );
  } catch {
    // Non-fatal
  }
}

export async function removeTeacherCredentialInSupabase(teacherCode: string): Promise<void> {
  if (!hasSupabaseServiceRole()) return;
  const client = getSupabaseClient();
  if (!client) return;

  try {
    await client
      .from('auth_teacher_credentials')
      .delete()
      .eq('teacher_code', teacherCode);
  } catch {
    // Non-fatal
  }
}

export async function loadAdminCredentialFromSupabase(): Promise<ScryptHashPayload | null> {
  if (!hasSupabaseServiceRole()) return null;
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from('auth_admin_credentials')
      .select('salt, hash, updated_at')
      .eq('id', 'admin')
      .maybeSingle();
    if (error || !data) return null;
    return {
      salt: String(data.salt),
      hash: String(data.hash),
      updatedAt: String(data.updated_at),
    };
  } catch {
    return null;
  }
}

export async function saveAdminCredentialInSupabase(cred: ScryptHashPayload): Promise<void> {
  if (!hasSupabaseServiceRole()) return;
  const client = getSupabaseClient();
  if (!client) return;

  try {
    await client.from('auth_admin_credentials').upsert(
      {
        id: 'admin',
        salt: cred.salt,
        hash: cred.hash,
        updated_at: cred.updatedAt,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Non-fatal
  }
}

