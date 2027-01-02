import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AcademicYearConfig,
  AcademicYearStatus,
  AttendanceRecord,
  AttendanceStatus,
  ClassPromotionLog,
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
  NoticePriority,
  NoticeTarget,
  PaymentMethod,
  PublicWebsiteData,
  QuestionPaper,
  ScrollingNotice,
  Student,
  Teacher,
  WebsiteConfig,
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
  let trimmed = (raw ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^["'](.*)["']$/, '$1')
    .trim();
  trimmed = trimmed.replace(/^Bearer\s+/i, '').replace(/[\r\n\s]+/g, '');
  if (!trimmed) return '';
  if (/^(my[_-]|your[_-]|enter[_-]|replace|changeme|placeholder|undefined|null)/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

function getSupabaseUrl(): string {
  const raw =
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(process.env.VITE_SUPABASE_URL) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL);
  return raw.replace(/\/+$/, '');
}

function extractUrlProjectRef(url: string): string {
  const m = url.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return m ? m[1].toLowerCase() : '';
}

function extractJwtProjectRef(token: string): string {
  const parts = token.split('.');
  if (parts.length !== 3) return '';
  try {
    const json = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as { ref?: unknown };
    return typeof parsed.ref === 'string' ? parsed.ref.toLowerCase() : '';
  } catch {
    return '';
  }
}

interface KeyCandidate {
  key: string;
  role: 'service' | 'anon';
  label: string;
}

function getKeyCandidates(url: string): KeyCandidate[] {
  const rawList: KeyCandidate[] = [
    {
      key: cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY),
      role: 'service',
      label: 'SUPABASE_SERVICE_ROLE_KEY',
    },
    {
      key: cleanEnvValue(process.env.SUPABASE_SECRET_KEY),
      role: 'service',
      label: 'SUPABASE_SECRET_KEY',
    },
    {
      key: cleanEnvValue(process.env.SUPABASE_ANON_KEY),
      role: 'anon',
      label: 'SUPABASE_ANON_KEY',
    },
    {
      key: cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY),
      role: 'anon',
      label: 'VITE_SUPABASE_ANON_KEY',
    },
    {
      key: cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      role: 'anon',
      label: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    },
    {
      key: cleanEnvValue(process.env.SUPABASE_KEY),
      role: 'anon',
      label: 'SUPABASE_KEY',
    },
  ];

  const deduped: KeyCandidate[] = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    if (!item.key || seen.has(item.key)) continue;
    seen.add(item.key);
    deduped.push(item);
  }

  const urlRef = extractUrlProjectRef(url);
  if (urlRef && deduped.length > 1) {
    const matching = deduped.filter((c) => {
      const ref = extractJwtProjectRef(c.key);
      return !ref || ref === urlRef;
    });
    const mismatched = deduped.filter((c) => {
      const ref = extractJwtProjectRef(c.key);
      return Boolean(ref) && ref !== urlRef;
    });
    return [...matching, ...mismatched];
  }

  return deduped;
}

function isInvalidApiKeyError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return msg.includes('invalid api key') || msg.includes('jwt') || msg.includes('no api key found');
}

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';
let verifiedKeyRole: 'service' | 'anon' | null = null;
let lastSupabaseKeyError = '';
let lastServiceRoleError = '';

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  return Boolean(url && getKeyCandidates(url).length > 0);
}

export function hasSupabaseServiceRole(): boolean {
  if (verifiedKeyRole !== null) {
    return verifiedKeyRole === 'service';
  }
  const url = getSupabaseUrl();
  const serviceKey =
    cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    cleanEnvValue(process.env.SUPABASE_SECRET_KEY);
  return Boolean(url && serviceKey);
}

export function getServiceRoleDiagnostic(): string {
  return lastServiceRoleError;
}

export function clearSupabaseClientCache(): void {
  cachedClient = null;
  cachedSignature = '';
  verifiedKeyRole = null;
}

async function getSupabaseClient(): Promise<SupabaseClient | null> {
  const url = getSupabaseUrl();
  const candidates = getKeyCandidates(url);
  if (!url || candidates.length === 0) return null;

  const signature = `${url}::${candidates.map((c) => `${c.role}:${c.key.slice(0, 12)}:${c.key.slice(-6)}`).join('|')}`;
  if (cachedSignature === signature && (cachedClient || lastSupabaseKeyError)) {
    return cachedClient;
  }

  cachedClient = null;
  verifiedKeyRole = null;
  lastSupabaseKeyError = '';
  lastServiceRoleError = '';

  let sawRejectedKey = false;
  let sawNetworkError = false;

  for (const candidate of candidates) {
    const isNewFormatKey =
      candidate.key.startsWith('sb_secret_') || candidate.key.startsWith('sb_publishable_');
    const customFetch: typeof fetch | undefined = isNewFormatKey
      ? (input, init) => {
          const headers = new Headers(init?.headers);
          if (!headers.has('apikey')) {
            headers.set('apikey', candidate.key);
          }
          const authHeader = headers.get('Authorization') || '';
          if (authHeader.trim().toLowerCase() === `bearer ${candidate.key.toLowerCase()}`) {
            headers.delete('Authorization');
          }
          return fetch(input, { ...init, headers });
        }
      : undefined;

    const client = createClient(url, candidate.key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: customFetch ? { fetch: customFetch } : undefined,
    });
    try {
      let error: { code?: string; message: string; hint?: string } | null = null;
      if (isNewFormatKey) {
        // Double-check directly with apikey-only header so no SDK Bearer fallback interferes
        const restUrl = `${url}/rest/v1/college_settings?select=id&limit=1`;
        const resp = await fetch(restUrl, {
          method: 'GET',
          headers: {
            apikey: candidate.key,
            Accept: 'application/json',
          },
        });
        if (!resp.ok) {
          const text = await resp.text().catch(() => '');
          let msg = `HTTP ${resp.status}`;
          let code = String(resp.status);
          try {
            const parsed = JSON.parse(text) as { message?: string; error?: string; code?: string; hint?: string };
            msg = parsed.message || parsed.error || msg;
            code = parsed.code || code;
            error = { code, message: msg, hint: parsed.hint };
          } catch {
            error = { code, message: text.slice(0, 160) || msg };
          }
        }
      } else {
        const res = await client.from('college_settings').select('id').limit(1);
        error = res.error;
      }
      if (!error || !isInvalidApiKeyError(error)) {
        cachedClient = client;
        cachedSignature = signature;
        verifiedKeyRole = candidate.role;
        if (candidate.role === 'service') {
          lastServiceRoleError = '';
        }
        return client;
      }
      sawRejectedKey = true;
      if (candidate.role === 'service') {
        const urlRef = extractUrlProjectRef(url);
        const keyRef = extractJwtProjectRef(candidate.key);
        const keyFormat = candidate.key.startsWith('sb_secret_')
          ? 'sb_secret'
          : candidate.key.startsWith('sb_publishable_')
          ? 'sb_publishable'
          : candidate.key.split('.').length === 3
          ? 'jwt'
          : 'other';
        let hint = 'Make sure it belongs to the same project as SUPABASE_URL and was copied completely.';
        if (candidate.key.startsWith('sb_publishable_')) {
          hint = 'You pasted a Publishable key (sb_publishable_...). Please paste the Secret key (sb_secret_...) or legacy service_role JWT instead.';
        } else if (candidate.key.includes('=')) {
          hint = 'The value contains "=" — paste ONLY the key itself, NOT "SUPABASE_SERVICE_ROLE_KEY=...".';
        } else if (/[•*]|\.{3}/.test(candidate.key)) {
          hint = 'The key looks masked/incomplete (contains dots or asterisks). Click the Copy button in Supabase API Keys instead of copying masked text.';
        } else if (urlRef && keyRef && urlRef !== keyRef) {
          hint = `The key belongs to a different Supabase project (${keyRef}) than SUPABASE_URL (${urlRef}).`;
        } else if (keyFormat === 'other') {
          hint = 'Expected a Supabase sb_secret_... key or legacy service_role eyJ... JWT.';
        }
        lastServiceRoleError = `${candidate.label} rejected [format=${keyFormat}, length=${candidate.key.length}, code=${error.code || 'n/a'}]: ${error.message}. ${hint}`;
      }
      console.warn(`Supabase key candidate ${candidate.label} rejected: ${error.message}`);
    } catch (err) {
      sawNetworkError = true;
      if (candidate.role === 'service') {
        lastServiceRoleError = `Could not verify ${candidate.label}: ${
          err instanceof Error ? err.message : 'Network error'
        }`;
      }
      // Transient network error — do not permanently poison cache
    }
  }

  if (sawRejectedKey && !sawNetworkError) {
    cachedSignature = signature;
    lastSupabaseKeyError =
      'Supabase rejected the configured API key (Invalid API key). Please check SUPABASE_URL and SUPABASE_ANON_KEY (or remove/fix an invalid SUPABASE_SERVICE_ROLE_KEY) in your deployment Environment Variables.';
  } else {
    lastSupabaseKeyError =
      'Unable to reach Supabase right now. Please check network connectivity and retry.';
  }
  return null;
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

function normalizeNotices(raw: unknown): ScrollingNotice[] {
  if (!Array.isArray(raw)) return [];
  const validTargets = new Set<NoticeTarget>(['both', 'teacher', 'student']);
  const validPriorities = new Set<NoticePriority>(['normal', 'important', 'urgent']);
  const out: ScrollingNotice[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
    const message = typeof rec.message === 'string' ? rec.message.trim() : '';
    if (!id || !message) continue;
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const target: NoticeTarget = validTargets.has(rec.target as NoticeTarget)
      ? (rec.target as NoticeTarget)
      : 'both';
    const priority: NoticePriority = validPriorities.has(rec.priority as NoticePriority)
      ? (rec.priority as NoticePriority)
      : 'normal';
    const expiresAt =
      typeof rec.expiresAt === 'string' && rec.expiresAt.trim()
        ? rec.expiresAt.trim()
        : undefined;
    out.push({
      id,
      title,
      message,
      target,
      priority,
      isActive: typeof rec.isActive === 'boolean' ? rec.isActive : true,
      expiresAt,
      createdAt:
        typeof rec.createdAt === 'string' && rec.createdAt
          ? rec.createdAt
          : new Date().toISOString(),
      updatedAt:
        typeof rec.updatedAt === 'string' && rec.updatedAt
          ? rec.updatedAt
          : new Date().toISOString(),
    });
  }
  return out;
}

function normalizeAcademicYears(raw: unknown): AcademicYearConfig[] {
  if (!Array.isArray(raw)) return [];
  const validStatuses = new Set<AcademicYearStatus>(['active', 'upcoming', 'closed']);
  const out: AcademicYearConfig[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!name) continue;
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim()
        : `ay-${name.replace(/[^a-zA-Z0-9-]/g, '-')}`;
    const status: AcademicYearStatus = validStatuses.has(rec.status as AcademicYearStatus)
      ? (rec.status as AcademicYearStatus)
      : 'active';
    out.push({
      id,
      name,
      startDate: typeof rec.startDate === 'string' && rec.startDate ? rec.startDate : undefined,
      endDate: typeof rec.endDate === 'string' && rec.endDate ? rec.endDate : undefined,
      isCurrent: Boolean(rec.isCurrent),
      status,
      createdAt:
        typeof rec.createdAt === 'string' && rec.createdAt
          ? rec.createdAt
          : new Date().toISOString(),
    });
  }
  return out;
}

function normalizePromotionLogs(raw: unknown): ClassPromotionLog[] {
  if (!Array.isArray(raw)) return [];
  const out: ClassPromotionLog[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
    if (!id) continue;
    out.push({
      id,
      fromClassId: String(rec.fromClassId ?? ''),
      fromClassName: String(rec.fromClassName ?? ''),
      fromYear: String(rec.fromYear ?? ''),
      toClassId: String(rec.toClassId ?? ''),
      toClassName: String(rec.toClassName ?? ''),
      toYear: String(rec.toYear ?? ''),
      studentCount: Number(rec.studentCount ?? 0),
      promotedAt: String(rec.promotedAt ?? ''),
    });
  }
  return out;
}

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
    logoUrl: typeof row.logo_url === 'string' ? row.logo_url : fallback.logoUrl,
    principalName:
      typeof row.principal_name === 'string' ? row.principal_name : fallback.principalName,
    principalSignatureUrl:
      typeof row.principal_signature_url === 'string'
        ? row.principal_signature_url
        : fallback.principalSignatureUrl,
    accountsOfficerName:
      typeof row.accounts_officer_name === 'string'
        ? row.accounts_officer_name
        : fallback.accountsOfficerName,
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
    notices: Array.isArray(row.notices_json)
      ? normalizeNotices(row.notices_json)
      : fallback.notices ?? [],
    academicYears: Array.isArray(row.academic_years_json)
      ? normalizeAcademicYears(row.academic_years_json)
      : fallback.academicYears ?? [],
    promotionLogs: Array.isArray(row.promotion_logs_json)
      ? normalizePromotionLogs(row.promotion_logs_json)
      : fallback.promotionLogs ?? [],
    websiteConfig:
      row.website_config_json &&
      typeof row.website_config_json === 'object' &&
      !Array.isArray(row.website_config_json) &&
      Object.keys(stripInternalWebsiteConfigKeys(row.website_config_json)).length > 0
        ? (stripInternalWebsiteConfigKeys(row.website_config_json) as unknown as WebsiteConfig)
        : fallback.websiteConfig,
  };
}

function stripInternalWebsiteConfigKeys(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const copy = { ...(raw as Record<string, unknown>) };
  delete copy._smsOps;
  delete copy._certificates;
  delete copy._securityData;
  delete copy._admissionOtps;
  return copy;
}

const VALID_COLORS = new Set(['blue', 'emerald', 'amber', 'violet', 'teal', 'rose']);
const VALID_CATEGORIES = new Set(['Admission', 'Tuition', 'Exam', 'Lab', 'Library', 'Other']);
const VALID_PAYMENT_METHODS = new Set(['Cash', 'bKash', 'Nagad', 'Bank Transfer', 'Card']);

function safeInt(val: unknown, fallback = 0, min = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.round(num));
}

function mapSettingsToRow(s: CollegeSettings) {
  return {
    id: 'default',
    college_name: (s.collegeName || 'CampusLedger Institution').trim() || 'CampusLedger Institution',
    college_subtitle: s.collegeSubtitle ?? '',
    currency_symbol: s.currencySymbol || '৳',
    academic_session: s.academicSession || '2026-2027',
    address: s.address ?? '',
    phone: s.phone ?? '',
    email: s.email || null,
    website: s.website || null,
    eiin_code: s.eiinCode || null,
    logo_url: s.logoUrl || null,
    principal_name: s.principalName || null,
    principal_signature_url: s.principalSignatureUrl || null,
    accounts_officer_name: s.accountsOfficerName || null,
    receipt_footer_note: s.receiptFooterNote || null,
    late_fine_enabled: Boolean(s.lateFineEnabled),
    late_fine_type: s.lateFineType === 'per_day' ? 'per_day' : 'fixed',
    late_fine_amount: safeInt(s.lateFineAmount, 100),
    late_fine_max_cap: safeInt(s.lateFineMaxCap, 500),
    grace_days: safeInt(s.graceDays, 3),
    notices_json: Array.isArray(s.notices) ? s.notices : [],
    academic_years_json: Array.isArray(s.academicYears) ? s.academicYears : [],
    promotion_logs_json: Array.isArray(s.promotionLogs) ? s.promotionLogs : [],
    website_config_json:
      s.websiteConfig && typeof s.websiteConfig === 'object'
        ? stripInternalWebsiteConfigKeys(s.websiteConfig)
        : {},
  };
}

function mapClassFromRow(row: Record<string, unknown>): CollegeClass {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    code: String(row.code ?? ''),
    department: String(row.department ?? ''),
    academicYear:
      typeof row.academic_year === 'string' && row.academic_year.trim()
        ? row.academic_year.trim()
        : undefined,
    sections: Array.isArray(row.sections) ? row.sections.map(String) : ['A'],
    seatCapacity: Number(row.seat_capacity ?? 50),
    color: (row.color as DepartmentColor) || 'blue',
    admissionFee: Number(row.admission_fee ?? 0),
    monthlyTuition: Number(row.monthly_tuition ?? 0),
    examFee: Number(row.exam_fee ?? 0),
    labFee: Number(row.lab_fee ?? 0),
  };
}

function mapClassToRow(c: CollegeClass, defaultSession = '2026-2027') {
  return {
    id: c.id,
    name: c.name || 'Unnamed Class',
    code: c.code || c.id,
    department: c.department || 'General',
    academic_year: (c.academicYear || defaultSession || '2026-2027').trim(),
    sections: Array.isArray(c.sections) && c.sections.length > 0 ? c.sections : ['A'],
    seat_capacity: safeInt(c.seatCapacity, 50, 1),
    color: VALID_COLORS.has(c.color) ? c.color : 'blue',
    admission_fee: safeInt(c.admissionFee, 0),
    monthly_tuition: safeInt(c.monthlyTuition, 0),
    exam_fee: safeInt(c.examFee, 0),
    lab_fee: safeInt(c.labFee, 0),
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
    faceDescriptor: Array.isArray(row.face_descriptor)
      ? (row.face_descriptor as unknown[])
          .map((n) => Number(n))
          .filter((n) => Number.isFinite(n))
      : undefined,
    faceEnrolledAt:
      typeof row.face_enrolled_at === 'string' ? row.face_enrolled_at : undefined,
    notes: typeof row.notes === 'string' ? row.notes : undefined,
  };
}

function mapStudentToRow(s: Student) {
  const gender = s.gender === 'Female' || s.gender === 'Other' ? s.gender : 'Male';
  const status =
    s.status === 'inactive' || s.status === 'graduated' ? s.status : 'active';
  const validDescriptor =
    Array.isArray(s.faceDescriptor) && s.faceDescriptor.length === 128
      ? s.faceDescriptor.map((n) => Number(Number(n).toFixed(6)))
      : null;
  return {
    id: s.id,
    student_code: s.studentCode.trim() || s.id,
    name: s.name.trim() || 'Unnamed Student',
    father_name: s.fatherName ?? '',
    mother_name: s.motherName ?? '',
    phone: s.phone ?? '',
    guardian_phone: s.guardianPhone ?? '',
    email: s.email ?? '',
    address: s.address ?? '',
    date_of_birth: s.dateOfBirth ?? '',
    gender,
    blood_group: s.bloodGroup || 'O+',
    class_id: s.classId,
    section: s.section || 'A',
    roll_no: safeInt(s.rollNo, 1, 1),
    session: s.session || '2026-2027',
    admission_date: s.admissionDate ?? '',
    status,
    photo_url: s.photoUrl || null,
    face_descriptor: validDescriptor,
    face_enrolled_at: validDescriptor ? s.faceEnrolledAt || new Date().toISOString() : null,
    notes: s.notes || null,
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
    teacher_code: t.teacherCode.trim() || t.id,
    name: t.name.trim() || 'Faculty Member',
    designation: t.designation ?? '',
    department: t.department ?? '',
    subject: t.subject ?? '',
    qualification: t.qualification || null,
    phone: t.phone ?? '',
    emergency_phone: t.emergencyPhone || null,
    email: t.email ?? '',
    address: t.address ?? '',
    blood_group: t.bloodGroup || 'O+',
    date_of_birth: t.dateOfBirth || null,
    joining_date: t.joiningDate ?? '',
    photo_url: t.photoUrl || null,
    status: t.status === 'inactive' ? 'inactive' : 'active',
    has_password: Boolean(t.hasPassword),
    password_updated_at: t.passwordUpdatedAt || null,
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
  const status = inv.status === 'paid' || inv.status === 'partial' ? inv.status : 'due';
  return {
    id: inv.id,
    student_id: inv.studentId,
    class_id: inv.classId,
    title: inv.title || 'Fee Invoice',
    category: VALID_CATEGORIES.has(inv.category) ? inv.category : 'Other',
    billing_month: inv.billingMonth ?? '',
    total_amount: safeInt(inv.totalAmount, 0),
    discount: safeInt(inv.discount, 0),
    paid_amount: safeInt(inv.paidAmount, 0),
    due_date: inv.dueDate ?? '',
    created_at: inv.createdAt ?? '',
    status,
    late_fine_applied: safeInt(inv.lateFineApplied, 0),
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
    receipt_no: txn.receiptNo.trim() || txn.id,
    student_id: txn.studentId,
    invoice_id: txn.invoiceId,
    invoice_title: txn.invoiceTitle || 'Fee Payment',
    amount_paid: safeInt(txn.amountPaid, 0),
    payment_method: VALID_PAYMENT_METHODS.has(txn.paymentMethod) ? txn.paymentMethod : 'Cash',
    paid_at: txn.paidAt ?? '',
    paid_time: txn.paidTime || null,
    collected_by: txn.collectedBy || 'Accounts Desk',
    remarks: txn.remarks || null,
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

function mapExamSubjectFromRow(row: Record<string, unknown>): ExamSubjectSchedule {
  return {
    id: String(row.id),
    subjectName: String(row.subject_name ?? ''),
    subjectCode: typeof row.subject_code === 'string' ? row.subject_code : undefined,
    examDate: String(row.exam_date ?? ''),
    startTime: String(row.start_time ?? ''),
    endTime: String(row.end_time ?? ''),
    fullMarks: typeof row.full_marks === 'number' ? row.full_marks : 100,
    passMarks: typeof row.pass_marks === 'number' ? row.pass_marks : 33,
    assignedTeacherId: typeof row.assigned_teacher_id === 'string' ? row.assigned_teacher_id : undefined,
  };
}

function mapExamConfigFromRow(
  row: Record<string, unknown>,
  subjects: ExamSubjectSchedule[],
  rooms: ExamRoomAssignment[]
): ExamConfig {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    academicYear: String(row.academic_year ?? ''),
    classIds: Array.isArray(row.class_ids) ? row.class_ids.map(String) : [],
    subjects,
    rooms,
    instructions: typeof row.instructions === 'string' ? row.instructions : undefined,
    createdAt: String(row.created_at ?? ''),
    marks: row.marks && typeof row.marks === 'object' ? (row.marks as Record<string, Record<string, number>>) : undefined,
    isPublished: Boolean(row.is_published),
    publishedAt: typeof row.published_at === 'string' ? row.published_at : undefined,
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
    marks: ex.marks ?? null,
    is_published: Boolean(ex.isPublished),
    published_at: ex.publishedAt ?? null,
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
        pass_marks: sub.passMarks ?? 33,
        assigned_teacher_id: sub.assignedTeacherId ?? null,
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
  for (let i = 0; i < removedIds.length; i += 100) {
    const chunk = removedIds.slice(i, i + 100);
    const { error: delErr } = await client.from(table).delete().in('id', chunk);
    if (delErr) {
      throw new Error(`${table} cleanup failed: ${delErr.message}`);
    }
  }
}

// ============================================================================
// Public Repository APIs
// ============================================================================

export async function fetchBrandingFromSupabase(): Promise<Partial<CollegeSettings> | null> {
  const client = await getSupabaseClient();
  if (!client) return null;

  try {
    let { data, error } = await client
      .from('college_settings')
      .select(
        'college_name, college_subtitle, eiin_code, academic_session, address, phone, email, website, logo_url, principal_name, notices_json, website_config_json'
      )
      .eq('id', 'default')
      .maybeSingle();

    if (error && /(principal_name|notices_json|website_config_json)/i.test(error.message)) {
      const legacy = await client
        .from('college_settings')
        .select(
          'college_name, college_subtitle, eiin_code, academic_session, address, phone, email, website, logo_url'
        )
        .eq('id', 'default')
        .maybeSingle();
      data = legacy.data as typeof data;
      error = legacy.error;
    }

    if (error || !data) return null;
    const rec = data as Record<string, unknown>;
    return {
      collegeName: typeof rec.college_name === 'string' ? rec.college_name : undefined,
      collegeSubtitle:
        typeof rec.college_subtitle === 'string' ? rec.college_subtitle : undefined,
      eiinCode: typeof rec.eiin_code === 'string' ? rec.eiin_code : undefined,
      academicSession:
        typeof rec.academic_session === 'string' ? rec.academic_session : undefined,
      address: typeof rec.address === 'string' ? rec.address : undefined,
      phone: typeof rec.phone === 'string' ? rec.phone : undefined,
      email: typeof rec.email === 'string' ? rec.email : undefined,
      website: typeof rec.website === 'string' ? rec.website : undefined,
      logoUrl: typeof rec.logo_url === 'string' ? rec.logo_url : undefined,
      principalName: typeof rec.principal_name === 'string' ? rec.principal_name : undefined,
      notices: Array.isArray(rec.notices_json) ? normalizeNotices(rec.notices_json) : undefined,
      websiteConfig:
        rec.website_config_json &&
        typeof rec.website_config_json === 'object' &&
        !Array.isArray(rec.website_config_json) &&
        Object.keys(stripInternalWebsiteConfigKeys(rec.website_config_json)).length > 0
          ? (stripInternalWebsiteConfigKeys(rec.website_config_json) as unknown as WebsiteConfig)
          : undefined,
    };
  } catch {
    return null;
  }
}

export async function fetchPublicWebsiteDataFromSupabase(): Promise<PublicWebsiteData | null> {
  const client = await getSupabaseClient();
  if (!client) return null;

  try {
    const [studentsCountRes, teachersRes, classesRes, examsRes, examSubjectsRes] = await Promise.all([
      client.from('students').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      client
        .from('teachers')
        .select('id, name, designation, department, subject, photo_url, status')
        .eq('status', 'active')
        .order('teacher_code', { ascending: true })
        .limit(60),
      client.from('college_classes').select('id, name').order('name', { ascending: true }),
      client
        .from('exams')
        .select('id, name, academic_year')
        .order('created_at', { ascending: false })
        .limit(6),
      client
        .from('exam_subjects')
        .select('id, exam_id, subject_name, exam_date, start_time, end_time')
        .order('sort_order', { ascending: true }),
    ]);

    const teachers = (teachersRes.data ?? []).map((t) => ({
      id: String(t.id),
      name: String(t.name ?? ''),
      designation: String(t.designation ?? ''),
      department: String(t.department ?? ''),
      subject: String(t.subject ?? ''),
      photoUrl: typeof t.photo_url === 'string' ? t.photo_url : undefined,
    }));

    const subjectsByExam = new Map<
      string,
      Array<{
        id: string;
        subjectName: string;
        examDate: string;
        startTime: string;
        endTime: string;
      }>
    >();
    for (const row of examSubjectsRes.data ?? []) {
      const exId = String(row.exam_id);
      const list = subjectsByExam.get(exId) ?? [];
      list.push({
        id: String(row.id),
        subjectName: String(row.subject_name ?? ''),
        examDate: String(row.exam_date ?? ''),
        startTime: String(row.start_time ?? ''),
        endTime: String(row.end_time ?? ''),
      });
      subjectsByExam.set(exId, list);
    }

    const exams = (examsRes.data ?? []).map((ex) => ({
      id: String(ex.id),
      name: String(ex.name ?? ''),
      academicYear: String(ex.academic_year ?? ''),
      subjects: subjectsByExam.get(String(ex.id)) ?? [],
    }));

    const classNames = (classesRes.data ?? []).map((c) => String(c.name ?? '')).filter(Boolean);

    return {
      studentCount: studentsCountRes.count ?? 0,
      teacherCount: teachers.length,
      classCount: classNames.length,
      teachers,
      exams,
      classNames,
    };
  } catch {
    return null;
  }
}

async function mergePreservedWebsiteOps(
  client: SupabaseClient,
  nextWebsiteConfig: WebsiteConfig | Record<string, unknown>
): Promise<Record<string, unknown>> {
  const cleanNext = stripInternalWebsiteConfigKeys(nextWebsiteConfig);
  try {
    const { data } = await client
      .from('college_settings')
      .select('website_config_json')
      .eq('id', 'default')
      .maybeSingle();
    const existingRaw =
      data?.website_config_json &&
      typeof data.website_config_json === 'object' &&
      !Array.isArray(data.website_config_json)
        ? (data.website_config_json as Record<string, unknown>)
        : {};
    const merged: Record<string, unknown> = { ...cleanNext };
    if (existingRaw._smsOps && typeof existingRaw._smsOps === 'object') {
      merged._smsOps = existingRaw._smsOps;
    }
    if (Array.isArray(existingRaw._certificates)) {
      merged._certificates = existingRaw._certificates;
    }
    if (existingRaw._securityData && typeof existingRaw._securityData === 'object') {
      merged._securityData = existingRaw._securityData;
    }
    if (Array.isArray(existingRaw._admissionOtps)) {
      merged._admissionOtps = existingRaw._admissionOtps;
    }
    return merged;
  } catch {
    // Non-fatal
  }
  return cleanNext;
}

export async function saveWebsiteConfigInSupabase(
  websiteConfig: WebsiteConfig,
  fallbackCollegeName = 'CampusLedger Institution'
): Promise<boolean> {
  const client = await getSupabaseClient();
  if (!client) return false;
  try {
    const mergedWebsite = await mergePreservedWebsiteOps(client, websiteConfig);
    const { error } = await client
      .from('college_settings')
      .upsert(
        {
          id: 'default',
          college_name: fallbackCollegeName || 'CampusLedger Institution',
          website_config_json: mergedWebsite,
        },
        { onConflict: 'id' }
      );
    return !error;
  } catch {
    return false;
  }
}

export interface SaveWebsiteSettingsResult {
  ok: boolean;
  error?: string;
  missingWebsiteColumn?: boolean;
}

export async function saveWebsiteSettingsInSupabase(
  settings: CollegeSettings
): Promise<SaveWebsiteSettingsResult> {
  const client = await getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: lastSupabaseKeyError || 'Supabase is not configured.',
    };
  }

  const mergedWebsite = await mergePreservedWebsiteOps(
    client,
    settings.websiteConfig && typeof settings.websiteConfig === 'object'
      ? settings.websiteConfig
      : {}
  );
  const fullRow: Record<string, unknown> = {
    id: 'default',
    college_name: (settings.collegeName || 'CampusLedger Institution').trim() || 'CampusLedger Institution',
    college_subtitle: settings.collegeSubtitle ?? '',
    address: settings.address ?? '',
    phone: settings.phone ?? '',
    email: settings.email || null,
    website: settings.website || null,
    eiin_code: settings.eiinCode || null,
    logo_url: settings.logoUrl || null,
    principal_name: settings.principalName || null,
    website_config_json: mergedWebsite,
  };

  try {
    let { error } = await client
      .from('college_settings')
      .upsert(fullRow, { onConflict: 'id' });

    if (error && /website_config_json/i.test(error.message)) {
      return {
        ok: false,
        missingWebsiteColumn: true,
        error:
          "Supabase table 'college_settings' is missing column 'website_config_json'. Run the SQL migration in Supabase SQL Editor to save Hero Banners and Website Settings.",
      };
    }

    if (error && /principal_name/i.test(error.message)) {
      const { principal_name: _pn, ...rowWithoutPrincipal } = fullRow;
      const retry = await client
        .from('college_settings')
        .upsert(rowWithoutPrincipal, { onConflict: 'id' });
      error = retry.error;
      if (error && /website_config_json/i.test(error.message)) {
        return {
          ok: false,
          missingWebsiteColumn: true,
          error:
            "Supabase table 'college_settings' is missing column 'website_config_json'. Run the SQL migration in Supabase SQL Editor to save Hero Banners and Website Settings.",
        };
      }
    }

    if (error) {
      return {
        ok: false,
        error: `Failed to save website settings to Supabase: ${error.message}`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unknown Supabase error while saving website settings.',
    };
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
  const client = await getSupabaseClient();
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
  const client = await getSupabaseClient();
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
  const client = await getSupabaseClient();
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
      ayRes,
      promoRes,
    ] = await Promise.all([
      client.from('college_settings').select('*').eq('id', 'default').maybeSingle(),
      client.from('college_classes').select('*').order('name', { ascending: true }),
      client.from('fee_rules').select('*'),
      client.from('custom_fee_heads').select('*'),
      client.from('students').select('*').order('roll_no', { ascending: true }).limit(5000),
      client.from('teachers').select('*').order('teacher_code', { ascending: true }).limit(1000),
      client.from('fee_invoices').select('*').order('created_at', { ascending: false }),
      client.from('fee_transactions').select('*').order('paid_at', { ascending: false }),
      client.from('attendance_records').select('*'),
      client.from('exams').select('*').order('created_at', { ascending: false }),
      client.from('exam_subjects').select('*').order('sort_order', { ascending: true }),
      client.from('exam_rooms').select('*').order('sort_order', { ascending: true }),
      client.from('exam_seat_allocations').select('*').order('sort_order', { ascending: true }),
      client.from('academic_years').select('*').order('name', { ascending: false }),
      client.from('class_promotions').select('*').order('created_at', { ascending: false }).limit(50),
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
      list.push(mapExamSubjectFromRow(row as Record<string, unknown>));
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
      return mapExamConfigFromRow(
        row as Record<string, unknown>,
        subjectsByExam.get(id) ?? [],
        roomsByExam.get(id) ?? []
      );
    });

    const loadedSettings = settingsRes.data
      ? mapSettingsFromRow(settingsRes.data as Record<string, unknown>, fallbackState.settings)
      : fallbackState.settings;

    if (!ayRes.error && Array.isArray(ayRes.data) && ayRes.data.length > 0) {
      loadedSettings.academicYears = ayRes.data.map((r) => ({
        id: String(r.id),
        name: String(r.name ?? ''),
        startDate: typeof r.start_date === 'string' && r.start_date ? r.start_date : undefined,
        endDate: typeof r.end_date === 'string' && r.end_date ? r.end_date : undefined,
        isCurrent: Boolean(r.is_current),
        status:
          r.status === 'upcoming' || r.status === 'closed'
            ? (r.status as AcademicYearStatus)
            : 'active',
        createdAt: typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
      }));
    }
    if (!promoRes.error && Array.isArray(promoRes.data) && promoRes.data.length > 0) {
      loadedSettings.promotionLogs = promoRes.data.map((r) => ({
        id: String(r.id),
        fromClassId: String(r.from_class_id ?? ''),
        fromClassName: String(r.from_class_name ?? ''),
        fromYear: String(r.from_year ?? ''),
        toClassId: String(r.to_class_id ?? ''),
        toClassName: String(r.to_class_name ?? ''),
        toYear: String(r.to_year ?? ''),
        studentCount: Number(r.student_count ?? 0),
        promotedAt: String(r.promoted_at ?? ''),
      }));
    }

    const loadedState: CollegeState = {
      settings: loadedSettings,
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
      questionPapers: Array.isArray(
        (settingsRes.data as Record<string, unknown> | null)?.question_papers_json
      )
        ? ((settingsRes.data as Record<string, unknown>).question_papers_json as QuestionPaper[])
        : fallbackState.questionPapers ?? [],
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

export async function loadScopedStudentFromSupabase(
  studentId: string,
  studentCode: string,
  fallbackState: CollegeState
): Promise<CollegeState | null> {
  const client = await getSupabaseClient();
  if (!client) return null;

  const trimmedCode = studentCode.trim();
  const compactTarget = trimmedCode.toUpperCase().replace(/[^A-Z0-9]/g, '');

  try {
    let studentRow: Record<string, unknown> | null = null;

    if (studentId) {
      const { data, error } = await client
        .from('students')
        .select('*')
        .eq('id', studentId)
        .maybeSingle();
      if (!error && data) {
        studentRow = data as Record<string, unknown>;
      }
    }

    if (!studentRow && trimmedCode) {
      const { data, error } = await client
        .from('students')
        .select('*')
        .ilike('student_code', trimmedCode)
        .limit(1)
        .maybeSingle();
      if (!error && data) {
        studentRow = data as Record<string, unknown>;
      }
    }

    if (!studentRow && compactTarget) {
      const { data, error } = await client.from('students').select('*').limit(2000);
      if (!error && data) {
        const match = data.find(
          (row) =>
            String((row as Record<string, unknown>).student_code ?? '')
              .trim()
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, '') === compactTarget
        );
        if (match) {
          studentRow = match as Record<string, unknown>;
        }
      }
    }

    if (!studentRow) return null;

    const student = mapStudentFromRow(studentRow);

    const [settingsRes, classesRes, invoicesRes, txnsRes, attendanceRes, examsRes] =
      await Promise.all([
        client.from('college_settings').select('*').eq('id', 'default').maybeSingle(),
        client.from('college_classes').select('*').order('name', { ascending: true }),
        client
          .from('fee_invoices')
          .select('*')
          .eq('student_id', student.id)
          .order('created_at', { ascending: false }),
        client
          .from('fee_transactions')
          .select('*')
          .eq('student_id', student.id)
          .order('paid_at', { ascending: false }),
        client.from('attendance_records').select('*'),
        client.from('exams').select('*').order('created_at', { ascending: false }),
      ]);

    const rawExams =
      !examsRes.error && Array.isArray(examsRes.data) ? examsRes.data : [];
    const relevantExamRows = rawExams.filter((row) => {
      const classIds = Array.isArray(row.class_ids) ? row.class_ids.map(String) : [];
      return classIds.length === 0 || classIds.includes(student.classId);
    });
    const relevantExamIds = relevantExamRows.map((row) => String(row.id));

    const subjectsByExam = new Map<string, ExamSubjectSchedule[]>();
    const roomsByExam = new Map<string, ExamRoomAssignment[]>();

    if (relevantExamIds.length > 0) {
      const [subjectsRes, roomsRes, seatsRes] = await Promise.all([
        client
          .from('exam_subjects')
          .select('*')
          .in('exam_id', relevantExamIds)
          .order('sort_order', { ascending: true }),
        client
          .from('exam_rooms')
          .select('*')
          .in('exam_id', relevantExamIds)
          .order('sort_order', { ascending: true }),
        client
          .from('exam_seat_allocations')
          .select('*')
          .in('exam_id', relevantExamIds)
          .eq('student_id', student.id)
          .order('sort_order', { ascending: true }),
      ]);

      if (!subjectsRes.error && subjectsRes.data) {
        for (const row of subjectsRes.data) {
          const exId = String(row.exam_id);
          const list = subjectsByExam.get(exId) ?? [];
          list.push(mapExamSubjectFromRow(row as Record<string, unknown>));
          subjectsByExam.set(exId, list);
        }
      }

      const seatsByRoom = new Map<string, ExamSeatAllocation[]>();
      if (!seatsRes.error && seatsRes.data) {
        for (const row of seatsRes.data) {
          const roomId = String(row.room_id);
          const list = seatsByRoom.get(roomId) ?? [];
          list.push({
            studentId: String(row.student_id),
            seatNo: String(row.seat_no ?? ''),
          });
          seatsByRoom.set(roomId, list);
        }
      }

      if (!roomsRes.error && roomsRes.data) {
        for (const row of roomsRes.data) {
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
      }
    }

    const mappedAttendance =
      !attendanceRes.error && attendanceRes.data
        ? attendanceRes.data.map((r) => {
            const rec = mapAttendanceFromRow(r as Record<string, unknown>);
            return {
              ...rec,
              entries: rec.entries[student.id] ? { [student.id]: rec.entries[student.id] } : {},
            };
          })
        : [];

    const exams: ExamConfig[] = relevantExamRows.map((row) => {
      const id = String(row.id);
      return mapExamConfigFromRow(
        row as Record<string, unknown>,
        subjectsByExam.get(id) ?? [],
        roomsByExam.get(id) ?? []
      );
    });

    return {
      settings:
        !settingsRes.error && settingsRes.data
          ? mapSettingsFromRow(settingsRes.data as Record<string, unknown>, fallbackState.settings)
          : fallbackState.settings,
      classes:
        !classesRes.error && classesRes.data
          ? classesRes.data.map((r) => mapClassFromRow(r as Record<string, unknown>))
          : fallbackState.classes,
      feeRules: [],
      customFeeHeads: [],
      students: [student],
      teachers: [],
      invoices:
        !invoicesRes.error && invoicesRes.data
          ? invoicesRes.data.map((r) => mapInvoiceFromRow(r as Record<string, unknown>))
          : [],
      transactions:
        !txnsRes.error && txnsRes.data
          ? txnsRes.data.map((r) => mapTransactionFromRow(r as Record<string, unknown>))
          : [],
      attendance: mappedAttendance,
      exams,
    };
  } catch {
    return null;
  }
}

let saveQueue: Promise<unknown> = Promise.resolve();

export async function saveCollegeStateToSupabase(
  nextState: CollegeState,
  mode: 'full' | 'staff_sync'
): Promise<{ ok: boolean; schemaMissing?: boolean; error?: string }> {
  const task = saveQueue.then(() => executeSaveCollegeStateToSupabase(nextState, mode));
  saveQueue = task.catch(() => undefined);
  return task;
}

async function executeSaveCollegeStateToSupabase(
  nextState: CollegeState,
  mode: 'full' | 'staff_sync'
): Promise<{ ok: boolean; schemaMissing?: boolean; error?: string }> {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: lastSupabaseKeyError || 'Supabase is not configured.' };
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
      if (Array.isArray(nextState.questionPapers)) {
        try {
          await client
            .from('college_settings')
            .update({ question_papers_json: nextState.questionPapers })
            .eq('id', 'default');
        } catch {
          // Non-fatal if question_papers_json column hasn't been migrated yet
        }
      }
      return { ok: true };
    }

    // 1. Validate & deduplicate foreign keys / unique codes before writing
    const classIdSet = new Set(nextState.classes.map((c) => c.id));
    const defaultSession = nextState.settings.academicSession || '2026-2027';
    const seenClassCodes = new Set<string>();
    const classRows = nextState.classes.map((c) => {
      const mapped = mapClassToRow(c, defaultSession);
      let code = mapped.code;
      let suffix = 2;
      while (seenClassCodes.has(`${code.toUpperCase()}__${mapped.academic_year.toUpperCase()}`)) {
        code = `${mapped.code}-${suffix}`;
        suffix += 1;
      }
      seenClassCodes.add(`${code.toUpperCase()}__${mapped.academic_year.toUpperCase()}`);
      return { ...mapped, code };
    });

    const validStudents = nextState.students.filter((s) => classIdSet.has(s.classId));
    const studentIdSet = new Set(validStudents.map((s) => s.id));
    const seenStudentCodes = new Set<string>();
    const studentRows = validStudents.map((s) => {
      const mapped = mapStudentToRow(s);
      let code = mapped.student_code;
      let suffix = 2;
      while (seenStudentCodes.has(code.toUpperCase())) {
        code = `${mapped.student_code}-${suffix}`;
        suffix += 1;
      }
      seenStudentCodes.add(code.toUpperCase());
      return { ...mapped, student_code: code };
    });

    const validInvoices = nextState.invoices.filter(
      (i) => studentIdSet.has(i.studentId) && classIdSet.has(i.classId)
    );
    const invoiceIdSet = new Set(validInvoices.map((i) => i.id));
    const invoiceRows = validInvoices.map(mapInvoiceToRow);

    const validTransactions = nextState.transactions.filter(
      (t) => studentIdSet.has(t.studentId) && invoiceIdSet.has(t.invoiceId)
    );
    const seenReceiptNos = new Set<string>();
    const transactionRows = validTransactions.map((t) => {
      const mapped = mapTransactionToRow(t);
      let rcp = mapped.receipt_no;
      let suffix = 2;
      while (seenReceiptNos.has(rcp.toUpperCase())) {
        rcp = `${mapped.receipt_no}-${suffix}`;
        suffix += 1;
      }
      seenReceiptNos.add(rcp.toUpperCase());
      return { ...mapped, receipt_no: rcp };
    });

    const validAttendance = nextState.attendance.filter((a) => classIdSet.has(a.classId));
    const seenTeacherCodes = new Set<string>();
    const teacherRows = nextState.teachers.map((t) => {
      const mapped = mapTeacherToRow(t);
      let code = mapped.teacher_code;
      let suffix = 2;
      while (seenTeacherCodes.has(code.toUpperCase())) {
        code = `${mapped.teacher_code}-${suffix}`;
        suffix += 1;
      }
      seenTeacherCodes.add(code.toUpperCase());
      return { ...mapped, teacher_code: code };
    });

    const seatKeepIds: string[] = [];
    const roomKeepIds: string[] = [];
    const subjectKeepIds: string[] = [];
    for (const ex of nextState.exams) {
      for (const sub of ex.subjects) {
        subjectKeepIds.push(sub.id);
      }
      for (const rm of ex.rooms) {
        roomKeepIds.push(rm.id);
        for (const alloc of rm.allocations) {
          if (studentIdSet.has(alloc.studentId)) {
            seatKeepIds.push(`${rm.id}_${alloc.studentId}`);
          }
        }
      }
    }

    // 2. Clean up removed child rows BEFORE parents so FKs and UNIQUE constraints never collide
    await cleanupRemovedIds(client, 'exam_seat_allocations', seatKeepIds);
    await cleanupRemovedIds(client, 'exam_rooms', roomKeepIds);
    await cleanupRemovedIds(client, 'exam_subjects', subjectKeepIds);
    await cleanupRemovedIds(
      client,
      'exams',
      nextState.exams.map((e) => e.id)
    );
    await cleanupRemovedIds(
      client,
      'fee_transactions',
      transactionRows.map((t) => t.id)
    );
    await cleanupRemovedIds(
      client,
      'fee_invoices',
      invoiceRows.map((i) => i.id)
    );
    await cleanupRemovedIds(
      client,
      'attendance_records',
      validAttendance.map((a) => a.id)
    );
    await cleanupRemovedIds(
      client,
      'students',
      studentRows.map((s) => s.id)
    );
    await cleanupRemovedIds(
      client,
      'college_classes',
      classRows.map((c) => c.id)
    );
    await cleanupRemovedIds(
      client,
      'teachers',
      teacherRows.map((t) => t.id)
    );

    // 3. Upsert settings & parents first, then children (preserve non-secret SMS ops inside website_config_json)
    const mappedSettingsRow = mapSettingsToRow(nextState.settings);
    const mergedWebsiteJson = await mergePreservedWebsiteOps(
      client,
      mappedSettingsRow.website_config_json
    );
    const fullSettingsRow = {
      ...mappedSettingsRow,
      website_config_json: mergedWebsiteJson,
      question_papers_json: Array.isArray(nextState.questionPapers)
        ? nextState.questionPapers
        : [],
    };
    let { error: settingsErr } = await client
      .from('college_settings')
      .upsert(fullSettingsRow, { onConflict: 'id' });
    if (
      settingsErr &&
      /website_config_json/i.test(settingsErr.message) &&
      nextState.settings.websiteConfig &&
      Object.keys(nextState.settings.websiteConfig).length > 0
    ) {
      throw new Error(
        "Supabase table 'college_settings' is missing column 'website_config_json'. Run: ALTER TABLE public.college_settings ADD COLUMN IF NOT EXISTS website_config_json JSONB NOT NULL DEFAULT '{}'::JSONB;"
      );
    }
    if (
      settingsErr &&
      /(principal_name|principal_signature_url|accounts_officer_name|notices_json|academic_years_json|promotion_logs_json|question_papers_json|website_config_json)/i.test(
        settingsErr.message
      )
    ) {
      const {
        principal_name: _pn,
        principal_signature_url: _ps,
        accounts_officer_name: _ao,
        notices_json: _nj,
        academic_years_json: _ayj,
        promotion_logs_json: _plj,
        question_papers_json: _qpj,
        website_config_json: _wcj,
        ...legacySettingsRow
      } = fullSettingsRow;
      const retryRes = await client
        .from('college_settings')
        .upsert(legacySettingsRow, { onConflict: 'id' });
      settingsErr = retryRes.error;
    }
    if (settingsErr) throw new Error(`college_settings upsert failed: ${settingsErr.message}`);

    // Sync relational academic_years & class_promotions tables if migrated
    if (Array.isArray(nextState.settings.academicYears) && nextState.settings.academicYears.length > 0) {
      try {
        const ayRows = nextState.settings.academicYears.map((ay) => ({
          id: ay.id,
          name: ay.name.trim(),
          start_date: ay.startDate ?? null,
          end_date: ay.endDate ?? null,
          is_current: Boolean(ay.isCurrent),
          status: ay.status,
        }));
        const { error: ayErr } = await client.from('academic_years').upsert(ayRows, { onConflict: 'id' });
        if (!ayErr) {
          await cleanupRemovedIds(
            client,
            'academic_years',
            ayRows.map((r) => r.id)
          );
        }
      } catch {
        // Non-fatal if academic_years table hasn't been created yet
      }
    }

    if (Array.isArray(nextState.settings.promotionLogs) && nextState.settings.promotionLogs.length > 0) {
      try {
        const promoRows = nextState.settings.promotionLogs.slice(0, 100).map((pl) => ({
          id: pl.id,
          from_class_id: pl.fromClassId,
          from_class_name: pl.fromClassName,
          from_year: pl.fromYear,
          to_class_id: pl.toClassId,
          to_class_name: pl.toClassName,
          to_year: pl.toYear,
          student_count: safeInt(pl.studentCount, 0),
          promoted_at: pl.promotedAt,
        }));
        await client.from('class_promotions').upsert(promoRows, { onConflict: 'id' });
      } catch {
        // Non-fatal if class_promotions table hasn't been created yet
      }
    }

    if (classRows.length > 0) {
      let { error: clsErr } = await client
        .from('college_classes')
        .upsert(classRows, { onConflict: 'id' });
      if (clsErr && /academic_year/i.test(clsErr.message) && !/constraint/i.test(clsErr.message)) {
        const legacyClassRows = classRows.map(({ academic_year: _ay, ...rest }) => rest);
        const retryCls = await client
          .from('college_classes')
          .upsert(legacyClassRows, { onConflict: 'id' });
        clsErr = retryCls.error;
      }
      if (clsErr && /college_classes_code_key/i.test(clsErr.message)) {
        const seenLegacy = new Set<string>();
        const dedupedLegacy = classRows.map((row) => {
          let code = row.code;
          let suffix = 2;
          while (seenLegacy.has(code.toUpperCase())) {
            code = `${row.code}-${suffix}`;
            suffix += 1;
          }
          seenLegacy.add(code.toUpperCase());
          return { ...row, code };
        });
        const retryCodeRes = await client
          .from('college_classes')
          .upsert(dedupedLegacy, { onConflict: 'id' });
        clsErr = retryCodeRes.error;
      }
      if (clsErr) throw new Error(`college_classes upsert failed: ${clsErr.message}`);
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

    for (let i = 0; i < teacherRows.length; i += 40) {
      const chunk = teacherRows.slice(i, i + 40);
      const { error } = await client
        .from('teachers')
        .upsert(chunk, { onConflict: 'id' });
      if (error) throw new Error(`teachers upsert failed: ${error.message}`);
    }

    for (let i = 0; i < studentRows.length; i += 40) {
      const chunk = studentRows.slice(i, i + 40);
      let { error } = await client
        .from('students')
        .upsert(chunk, { onConflict: 'id' });
      if (
        error &&
        /face_descriptor|face_enrolled_at/i.test(error.message) &&
        chunk.every((r) => r.face_descriptor === null)
      ) {
        const legacyChunk = chunk.map(
          ({ face_descriptor: _fd, face_enrolled_at: _fe, ...rest }) => rest
        );
        const retryRes = await client
          .from('students')
          .upsert(legacyChunk, { onConflict: 'id' });
        error = retryRes.error;
      }
      if (error) throw new Error(`students upsert failed: ${error.message}`);
    }

    if (invoiceRows.length > 0) {
      const { error } = await client
        .from('fee_invoices')
        .upsert(invoiceRows, { onConflict: 'id' });
      if (error) throw new Error(`fee_invoices upsert failed: ${error.message}`);
    }

    if (transactionRows.length > 0) {
      const { error } = await client
        .from('fee_transactions')
        .upsert(transactionRows, { onConflict: 'id' });
      if (error) throw new Error(`fee_transactions upsert failed: ${error.message}`);
    }

    if (validAttendance.length > 0) {
      const { error } = await client
        .from('attendance_records')
        .upsert(validAttendance.map(mapAttendanceToRow), { onConflict: 'id' });
      if (error) throw new Error(`attendance_records upsert failed: ${error.message}`);
    }

    const sanitizedExams = nextState.exams.map((ex) => ({
      ...ex,
      rooms: ex.rooms.map((rm) => ({
        ...rm,
        allocations: rm.allocations.filter((a) => studentIdSet.has(a.studentId)),
      })),
    }));
    await syncExamHierarchy(client, sanitizedExams);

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
      error: `Unable to save changes to the database: ${message.slice(0, 180)}`,
    };
  }
}

export async function upsertSingleStudentInSupabase(
  student: Student
): Promise<{
  ok: boolean;
  schemaMissing?: boolean;
  missingFaceColumns?: boolean;
  error?: string;
}> {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: lastSupabaseKeyError || 'Supabase is not configured.' };
  }

  try {
    const row = mapStudentToRow(student);
    const { error } = await client.from('students').upsert(row, { onConflict: 'id' });
    if (error) {
      if (isMissingSchemaError(error)) {
        return { ok: false, schemaMissing: true, error: 'Database schema is not initialized yet.' };
      }
      if (/face_descriptor|face_enrolled_at/i.test(error.message)) {
        if (!row.face_descriptor) {
          const { face_descriptor: _fd, face_enrolled_at: _fe, ...legacyRow } = row;
          const retryRes = await client
            .from('students')
            .upsert(legacyRow, { onConflict: 'id' });
          if (!retryRes.error) {
            return { ok: true };
          }
        }
        return {
          ok: false,
          missingFaceColumns: true,
          error:
            'Supabase students table is missing face_descriptor / face_enrolled_at columns. Run the Face Attendance SQL migration in Supabase SQL Editor.',
        };
      }
      return { ok: false, error: `Student update failed: ${error.message}` };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Student update failed';
    return { ok: false, error: message };
  }
}

export async function updateStudentFaceInSupabase(
  studentId: string,
  faceDescriptor: number[] | null,
  faceEnrolledAt: string | null,
  fallbackStudent?: Student
): Promise<{
  ok: boolean;
  schemaMissing?: boolean;
  missingFaceColumns?: boolean;
  error?: string;
}> {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: lastSupabaseKeyError || 'Supabase is not configured.' };
  }

  const validDescriptor =
    Array.isArray(faceDescriptor) && faceDescriptor.length === 128
      ? faceDescriptor.map((n) => Number(Number(n).toFixed(6)))
      : null;

  try {
    const { data, error } = await client
      .from('students')
      .update({
        face_descriptor: validDescriptor,
        face_enrolled_at: validDescriptor ? faceEnrolledAt || new Date().toISOString() : null,
      })
      .eq('id', studentId)
      .select('id');

    if (error) {
      if (isMissingSchemaError(error)) {
        return { ok: false, schemaMissing: true, error: 'Database schema is not initialized yet.' };
      }
      if (/face_descriptor|face_enrolled_at/i.test(error.message)) {
        return {
          ok: false,
          missingFaceColumns: true,
          error:
            'Supabase students table is missing face_descriptor / face_enrolled_at columns. Run the Face Attendance SQL migration in Supabase SQL Editor.',
        };
      }
      return { ok: false, error: `Face template save failed: ${error.message}` };
    }

    if ((!data || data.length === 0) && fallbackStudent) {
      return upsertSingleStudentInSupabase({
        ...fallbackStudent,
        faceDescriptor: validDescriptor ?? undefined,
        faceEnrolledAt: validDescriptor ? faceEnrolledAt || new Date().toISOString() : undefined,
      });
    }

    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Face template save failed';
    return { ok: false, error: message };
  }
}

export async function upsertAttendanceEntryInSupabase(params: {
  date: string;
  classId: string;
  section: string;
  studentId: string;
  status: AttendanceStatus;
  updatedAt: string;
}): Promise<{ ok: boolean; schemaMissing?: boolean; error?: string }> {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: lastSupabaseKeyError || 'Supabase is not configured.' };
  }

  const recordId = `${params.date}_${params.classId}_${params.section}`;
  try {
    const { data: existing, error: fetchErr } = await client
      .from('attendance_records')
      .select('entries')
      .eq('id', recordId)
      .maybeSingle();

    if (fetchErr && isMissingSchemaError(fetchErr)) {
      return { ok: false, schemaMissing: true, error: 'Database schema is not initialized yet.' };
    }

    const existingEntries =
      existing?.entries && typeof existing.entries === 'object'
        ? (existing.entries as Record<string, AttendanceStatus>)
        : {};

    const mergedEntries: Record<string, AttendanceStatus> = {
      ...existingEntries,
      [params.studentId]: params.status,
    };

    const { error: upsertErr } = await client.from('attendance_records').upsert(
      {
        id: recordId,
        date: params.date,
        class_id: params.classId,
        section: params.section,
        entries: mergedEntries,
        updated_at: params.updatedAt,
      },
      { onConflict: 'id' }
    );

    if (upsertErr) {
      if (isMissingSchemaError(upsertErr)) {
        return { ok: false, schemaMissing: true, error: 'Database schema is not initialized yet.' };
      }
      return { ok: false, error: `Attendance sync failed: ${upsertErr.message}` };
    }

    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Attendance sync failed';
    return { ok: false, error: message };
  }
}

export async function syncTeacherPasswordFlagInSupabase(
  teacherCode: string,
  hasPassword: boolean,
  updatedAt: string | null
): Promise<void> {
  const client = await getSupabaseClient();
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
  const client = await getSupabaseClient();
  if (!client || !hasSupabaseServiceRole()) return null;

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
  const client = await getSupabaseClient();
  if (!client || !hasSupabaseServiceRole()) return;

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
  const client = await getSupabaseClient();
  if (!client || !hasSupabaseServiceRole()) return;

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
  const client = await getSupabaseClient();
  if (!client || !hasSupabaseServiceRole()) return null;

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
  const client = await getSupabaseClient();
  if (!client || !hasSupabaseServiceRole()) return;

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

export type SmsDbPersistenceReason = 'ok' | 'no_service_role' | 'missing_table' | 'error';

export interface StoredSmsConfigRecord {
  apiKey: string;
  apiSecret: string;
  senderId: string;
  endpointUrl: string;
  campaignEndpointUrl: string;
  authMode: 'bearer' | 'api_key' | 'both';
  autoLateSmsEnabled: boolean;
  autoAbsentSmsEnabled: boolean;
  autoFeePaidSmsEnabled: boolean;
  autoAdmissionSmsEnabled?: boolean;
  lateTemplate: string;
  absentTemplate: string;
  dueTemplate: string;
  feePaidTemplate: string;
  admissionTemplate?: string;
  smsFooter: string;
  lateEntryCutoffTime?: string;
  updatedAt: string | null;
}

function getSmsEncryptionKey(): Buffer | null {
  const seed =
    cleanEnvValue(process.env.SMS_ENCRYPTION_KEY) ||
    cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    cleanEnvValue(process.env.ADMIN_PASSCODE);
  if (!seed) return null;
  return crypto.createHash('sha256').update(`campusledger-sms-v1:${seed}`).digest();
}

function encryptSmsSecret(plaintext: string): string {
  const clean = plaintext.trim();
  if (!clean) return '';
  const key = getSmsEncryptionKey();
  if (!key) return clean;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptSmsSecret(stored: unknown): string {
  if (typeof stored !== 'string') return '';
  const clean = stored.trim();
  if (!clean) return '';
  if (!clean.startsWith('enc:v1:')) return clean;
  const key = getSmsEncryptionKey();
  if (!key) return '';
  const parts = clean.split(':');
  if (parts.length !== 5) return '';
  try {
    const iv = Buffer.from(parts[2], 'hex');
    const tag = Buffer.from(parts[3], 'hex');
    const data = Buffer.from(parts[4], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(data), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return '';
  }
}

function isMissingSmsTableError(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes('sms_gateway_config') &&
    (m.includes('does not exist') ||
      m.includes('could not find the table') ||
      m.includes('schema cache') ||
      m.includes('42p01'))
  );
}

export interface NonSecretSmsSettingsRecord {
  senderId: string;
  endpointUrl: string;
  campaignEndpointUrl: string;
  authMode: 'bearer' | 'api_key' | 'both';
  autoLateSmsEnabled: boolean;
  autoAbsentSmsEnabled: boolean;
  autoFeePaidSmsEnabled: boolean;
  autoAdmissionSmsEnabled?: boolean;
  lateTemplate: string;
  absentTemplate: string;
  dueTemplate: string;
  feePaidTemplate: string;
  admissionTemplate?: string;
  smsFooter: string;
  lateEntryCutoffTime: string;
  updatedAt: string | null;
}

function isMissingSmsSettingsColumnError(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes('sms_settings_json') &&
    (m.includes('does not exist') ||
      m.includes('could not find') ||
      m.includes('schema cache') ||
      m.includes('42703'))
  );
}

function sanitizeNonSecretSmsRecord(
  raw: Record<string, unknown>
): Partial<NonSecretSmsSettingsRecord> {
  const out: Partial<NonSecretSmsSettingsRecord> = {};
  if (typeof raw.senderId === 'string') out.senderId = raw.senderId.trim().slice(0, 60);
  if (typeof raw.endpointUrl === 'string') out.endpointUrl = raw.endpointUrl.trim();
  if (typeof raw.campaignEndpointUrl === 'string') {
    out.campaignEndpointUrl = raw.campaignEndpointUrl.trim();
  }
  if (raw.authMode === 'bearer' || raw.authMode === 'api_key' || raw.authMode === 'both') {
    out.authMode = raw.authMode;
  }
  if (typeof raw.autoLateSmsEnabled === 'boolean') out.autoLateSmsEnabled = raw.autoLateSmsEnabled;
  if (typeof raw.autoAbsentSmsEnabled === 'boolean') {
    out.autoAbsentSmsEnabled = raw.autoAbsentSmsEnabled;
  }
  if (typeof raw.autoFeePaidSmsEnabled === 'boolean') {
    out.autoFeePaidSmsEnabled = raw.autoFeePaidSmsEnabled;
  }
  if (typeof raw.autoAdmissionSmsEnabled === 'boolean') {
    out.autoAdmissionSmsEnabled = raw.autoAdmissionSmsEnabled;
  }
  if (typeof raw.lateTemplate === 'string') out.lateTemplate = raw.lateTemplate.slice(0, 500);
  if (typeof raw.absentTemplate === 'string') out.absentTemplate = raw.absentTemplate.slice(0, 500);
  if (typeof raw.dueTemplate === 'string') out.dueTemplate = raw.dueTemplate.slice(0, 500);
  if (typeof raw.feePaidTemplate === 'string') {
    out.feePaidTemplate = raw.feePaidTemplate.slice(0, 500);
  }
  if (typeof raw.admissionTemplate === 'string') {
    out.admissionTemplate = raw.admissionTemplate.slice(0, 500);
  }
  if (typeof raw.smsFooter === 'string') out.smsFooter = raw.smsFooter.trim().slice(0, 80);
  if (typeof raw.lateEntryCutoffTime === 'string') {
    out.lateEntryCutoffTime = raw.lateEntryCutoffTime.trim();
  }
  if (typeof raw.updatedAt === 'string' || raw.updatedAt === null) {
    out.updatedAt = raw.updatedAt as string | null;
  }
  return out;
}

/**
 * Syncs ONLY non-secret SMS operational settings (lateEntryCutoffTime, footer,
 * templates, auto-SMS toggles, sender/endpoint) via college_settings so every
 * device stays in sync even when SUPABASE_SERVICE_ROLE_KEY is not configured.
 * Raw API keys and secrets are NEVER accepted or stored here.
 */
export async function loadNonSecretSmsSettingsFromSupabase(): Promise<{
  ok: boolean;
  settings?: Partial<NonSecretSmsSettingsRecord>;
  error?: string;
}> {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, error: lastSupabaseKeyError || 'Supabase not configured.' };

  try {
    const primary = await client
      .from('college_settings')
      .select('sms_settings_json, website_config_json')
      .eq('id', 'default')
      .maybeSingle();

    if (!primary.error) {
      const colRaw =
        primary.data?.sms_settings_json &&
        typeof primary.data.sms_settings_json === 'object' &&
        !Array.isArray(primary.data.sms_settings_json)
          ? (primary.data.sms_settings_json as Record<string, unknown>)
          : {};
      if (Object.keys(colRaw).length > 0) {
        return { ok: true, settings: sanitizeNonSecretSmsRecord(colRaw) };
      }
      const webRaw =
        primary.data?.website_config_json &&
        typeof primary.data.website_config_json === 'object' &&
        !Array.isArray(primary.data.website_config_json)
          ? (primary.data.website_config_json as Record<string, unknown>)
          : {};
      const opsRaw =
        webRaw._smsOps && typeof webRaw._smsOps === 'object' && !Array.isArray(webRaw._smsOps)
          ? (webRaw._smsOps as Record<string, unknown>)
          : null;
      return { ok: true, settings: opsRaw ? sanitizeNonSecretSmsRecord(opsRaw) : undefined };
    }

    if (!isMissingSmsSettingsColumnError(primary.error.message)) {
      return { ok: false, error: primary.error.message };
    }

    // Fallback when sms_settings_json column has not been migrated yet
    const legacy = await client
      .from('college_settings')
      .select('website_config_json')
      .eq('id', 'default')
      .maybeSingle();
    if (legacy.error) {
      return { ok: false, error: legacy.error.message };
    }
    const webRaw =
      legacy.data?.website_config_json &&
      typeof legacy.data.website_config_json === 'object' &&
      !Array.isArray(legacy.data.website_config_json)
        ? (legacy.data.website_config_json as Record<string, unknown>)
        : {};
    const opsRaw =
      webRaw._smsOps && typeof webRaw._smsOps === 'object' && !Array.isArray(webRaw._smsOps)
        ? (webRaw._smsOps as Record<string, unknown>)
        : null;
    return { ok: true, settings: opsRaw ? sanitizeNonSecretSmsRecord(opsRaw) : undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected database error' };
  }
}

export async function saveNonSecretSmsSettingsToSupabase(
  settings: NonSecretSmsSettingsRecord,
  fallbackCollegeName = 'CampusLedger Institution'
): Promise<{ ok: boolean; error?: string; usedFallbackColumn?: boolean }> {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, error: lastSupabaseKeyError || 'Supabase not configured.' };

  // Strict allowlist — apiKey & apiSecret can NEVER enter college_settings
  const cleanPayload: NonSecretSmsSettingsRecord = {
    senderId: (settings.senderId || '').trim().slice(0, 60),
    endpointUrl: (settings.endpointUrl || '').trim(),
    campaignEndpointUrl: (settings.campaignEndpointUrl || '').trim(),
    authMode:
      settings.authMode === 'api_key' || settings.authMode === 'both'
        ? settings.authMode
        : 'bearer',
    autoLateSmsEnabled: Boolean(settings.autoLateSmsEnabled),
    autoAbsentSmsEnabled: Boolean(settings.autoAbsentSmsEnabled),
    autoFeePaidSmsEnabled: Boolean(settings.autoFeePaidSmsEnabled),
    autoAdmissionSmsEnabled:
      typeof settings.autoAdmissionSmsEnabled === 'boolean'
        ? settings.autoAdmissionSmsEnabled
        : true,
    lateTemplate: (settings.lateTemplate || '').slice(0, 500),
    absentTemplate: (settings.absentTemplate || '').slice(0, 500),
    dueTemplate: (settings.dueTemplate || '').slice(0, 500),
    feePaidTemplate: (settings.feePaidTemplate || '').slice(0, 500),
    admissionTemplate: (settings.admissionTemplate || '').slice(0, 500),
    smsFooter: (settings.smsFooter || '').trim().slice(0, 80),
    lateEntryCutoffTime: (settings.lateEntryCutoffTime || '').trim(),
    updatedAt: settings.updatedAt || new Date().toISOString(),
  };

  try {
    const upd = await client
      .from('college_settings')
      .update({ sms_settings_json: cleanPayload })
      .eq('id', 'default')
      .select('id');

    if (!upd.error) {
      if (upd.data && upd.data.length > 0) {
        return { ok: true };
      }
      const ins = await client.from('college_settings').upsert(
        {
          id: 'default',
          college_name: fallbackCollegeName || 'CampusLedger Institution',
          sms_settings_json: cleanPayload,
        },
        { onConflict: 'id' }
      );
      if (!ins.error) return { ok: true };
      if (!isMissingSmsSettingsColumnError(ins.error.message)) {
        return { ok: false, error: ins.error.message };
      }
    } else if (!isMissingSmsSettingsColumnError(upd.error.message)) {
      return { ok: false, error: upd.error.message };
    }

    // Fallback when sms_settings_json column has not been migrated yet:
    // store non-secret operational settings under website_config_json._smsOps
    const existing = await client
      .from('college_settings')
      .select('website_config_json')
      .eq('id', 'default')
      .maybeSingle();
    const existingWeb =
      existing.data?.website_config_json &&
      typeof existing.data.website_config_json === 'object' &&
      !Array.isArray(existing.data.website_config_json)
        ? (existing.data.website_config_json as Record<string, unknown>)
        : {};
    const nextWeb = { ...existingWeb, _smsOps: cleanPayload };
    const webUpd = await client
      .from('college_settings')
      .update({ website_config_json: nextWeb })
      .eq('id', 'default')
      .select('id');
    if (webUpd.error) {
      return { ok: false, error: webUpd.error.message };
    }
    if (!webUpd.data || webUpd.data.length === 0) {
      const webIns = await client.from('college_settings').upsert(
        {
          id: 'default',
          college_name: fallbackCollegeName || 'CampusLedger Institution',
          website_config_json: nextWeb,
        },
        { onConflict: 'id' }
      );
      if (webIns.error) return { ok: false, error: webIns.error.message };
    }
    return { ok: true, usedFallbackColumn: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected database error' };
  }
}

export async function loadSmsStoreFromSupabase(forceRetry = false): Promise<{
  ok: boolean;
  reason: SmsDbPersistenceReason;
  error?: string;
  encryptionMismatch?: boolean;
  config?: Partial<StoredSmsConfigRecord>;
  logs?: unknown[];
}> {
  if (forceRetry && lastServiceRoleError) {
    clearSupabaseClientCache();
  }
  const client = await getSupabaseClient();
  if (!client || !hasSupabaseServiceRole()) {
    return {
      ok: false,
      reason: 'no_service_role',
      error: lastServiceRoleError || undefined,
    };
  }

  try {
    const { data, error } = await client
      .from('sms_gateway_config')
      .select('config_json, logs_json, updated_at')
      .eq('id', 'default')
      .maybeSingle();

    if (error) {
      if (isMissingSmsTableError(error.message)) {
        return { ok: false, reason: 'missing_table', error: error.message };
      }
      return { ok: false, reason: 'error', error: error.message };
    }

    if (!data) {
      return { ok: true, reason: 'ok', config: undefined, logs: [] };
    }

    const rawCfg =
      data.config_json && typeof data.config_json === 'object' && !Array.isArray(data.config_json)
        ? (data.config_json as Record<string, unknown>)
        : {};

    const decryptedKey = decryptSmsSecret(rawCfg.apiKey);
    const decryptedSecret = decryptSmsSecret(rawCfg.apiSecret);
    const keyMismatch =
      typeof rawCfg.apiKey === 'string' && rawCfg.apiKey.startsWith('enc:v1:') && !decryptedKey;
    const secretMismatch =
      typeof rawCfg.apiSecret === 'string' &&
      rawCfg.apiSecret.startsWith('enc:v1:') &&
      !decryptedSecret;

    return {
      ok: true,
      reason: 'ok',
      encryptionMismatch: keyMismatch || secretMismatch,
      error:
        keyMismatch || secretMismatch
          ? 'Stored SMS credentials could not be decrypted on this server (encryption key changed). Re-enter and save API Key & Secret once, or set SMS_ENCRYPTION_KEY in Secrets.'
          : undefined,
      config: {
        ...(rawCfg as Partial<StoredSmsConfigRecord>),
        apiKey: decryptedKey,
        apiSecret: decryptedSecret,
        updatedAt:
          typeof rawCfg.updatedAt === 'string'
            ? rawCfg.updatedAt
            : typeof data.updated_at === 'string'
            ? data.updated_at
            : null,
      },
      logs: Array.isArray(data.logs_json) ? data.logs_json : [],
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Unexpected database error',
    };
  }
}

export async function saveSmsStoreToSupabase(
  config: StoredSmsConfigRecord,
  logs: unknown[],
  options?: { clearApiKey?: boolean; clearApiSecret?: boolean }
): Promise<{
  ok: boolean;
  reason: SmsDbPersistenceReason;
  error?: string;
}> {
  const client = await getSupabaseClient();
  if (!client || !hasSupabaseServiceRole()) {
    return {
      ok: false,
      reason: 'no_service_role',
      error: lastServiceRoleError || undefined,
    };
  }

  try {
    let preservedApiKey = '';
    let preservedApiSecret = '';

    // Never allow a stale instance, toggle switch, or log clear to overwrite stored credentials with ""
    const needExistingKey = !config.apiKey.trim() && !options?.clearApiKey;
    const needExistingSecret = !config.apiSecret.trim() && !options?.clearApiSecret;
    if (needExistingKey || needExistingSecret) {
      const existing = await client
        .from('sms_gateway_config')
        .select('config_json')
        .eq('id', 'default')
        .maybeSingle();
      if (existing.error && isMissingSmsTableError(existing.error.message)) {
        return { ok: false, reason: 'missing_table', error: existing.error.message };
      }
      const existingCfg =
        existing.data?.config_json &&
        typeof existing.data.config_json === 'object' &&
        !Array.isArray(existing.data.config_json)
          ? (existing.data.config_json as Record<string, unknown>)
          : {};
      if (needExistingKey && typeof existingCfg.apiKey === 'string' && existingCfg.apiKey.trim()) {
        preservedApiKey = existingCfg.apiKey.trim();
      }
      if (
        needExistingSecret &&
        typeof existingCfg.apiSecret === 'string' &&
        existingCfg.apiSecret.trim()
      ) {
        preservedApiSecret = existingCfg.apiSecret.trim();
      }
    }

    const encryptedConfig = {
      ...config,
      apiKey: config.apiKey.trim()
        ? encryptSmsSecret(config.apiKey)
        : options?.clearApiKey
        ? ''
        : preservedApiKey,
      apiSecret: config.apiSecret.trim()
        ? encryptSmsSecret(config.apiSecret)
        : options?.clearApiSecret
        ? ''
        : preservedApiSecret,
    };

    const { error } = await client.from('sms_gateway_config').upsert(
      {
        id: 'default',
        config_json: encryptedConfig,
        logs_json: logs.slice(0, 500),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (error) {
      if (isMissingSmsTableError(error.message)) {
        return { ok: false, reason: 'missing_table', error: error.message };
      }
      return { ok: false, reason: 'error', error: error.message };
    }
    return { ok: true, reason: 'ok' };
  } catch (err) {
    return {
      ok: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Unexpected database error',
    };
  }
}

export interface DatabaseSyncStampResult {
  stamp: string;
  brandingStamp: string;
}

export async function fetchDatabaseSyncStampFromSupabase(): Promise<DatabaseSyncStampResult | null> {
  const client = await getSupabaseClient();
  if (!client) return null;

  try {
    const [
      settingsRes,
      studentsCountRes,
      latestFaceRes,
      teachersCountRes,
      classesCountRes,
      attendanceCountRes,
      latestAttendanceRes,
      invoicesCountRes,
      txnsCountRes,
      latestTxnRes,
      examsCountRes,
      latestExamRes,
    ] = await Promise.all([
      client
        .from('college_settings')
        .select('college_name, college_subtitle, eiin_code, academic_session, notices_json, website_config_json')
        .eq('id', 'default')
        .maybeSingle(),
      client.from('students').select('id', { count: 'exact', head: true }),
      client
        .from('students')
        .select('id, face_enrolled_at')
        .not('face_enrolled_at', 'is', null)
        .order('face_enrolled_at', { ascending: false })
        .limit(1),
      client.from('teachers').select('id', { count: 'exact', head: true }),
      client.from('college_classes').select('id', { count: 'exact', head: true }),
      client.from('attendance_records').select('id', { count: 'exact', head: true }),
      client
        .from('attendance_records')
        .select('id, updated_at')
        .order('updated_at', { ascending: false })
        .limit(1),
      client.from('fee_invoices').select('id', { count: 'exact', head: true }),
      client.from('fee_transactions').select('id', { count: 'exact', head: true }),
      client
        .from('fee_transactions')
        .select('id, paid_at')
        .order('paid_at', { ascending: false })
        .limit(1),
      client.from('exams').select('id', { count: 'exact', head: true }),
      client
        .from('exams')
        .select('id, created_at')
        .order('created_at', { ascending: false })
        .limit(1),
    ]);

    const brandingPayload = JSON.stringify({
      s: settingsRes.data ?? null,
      sc: studentsCountRes.count ?? 0,
      tc: teachersCountRes.count ?? 0,
      cc: classesCountRes.count ?? 0,
      ec: examsCountRes.count ?? 0,
      le: latestExamRes.data?.[0] ?? null,
    });
    const brandingStamp = crypto
      .createHash('sha1')
      .update(brandingPayload)
      .digest('hex')
      .slice(0, 16);

    const statePayload = JSON.stringify({
      b: brandingStamp,
      lf: latestFaceRes.data?.[0] ?? null,
      ac: attendanceCountRes.count ?? 0,
      la: latestAttendanceRes.data?.[0] ?? null,
      ic: invoicesCountRes.count ?? 0,
      xc: txnsCountRes.count ?? 0,
      lx: latestTxnRes.data?.[0] ?? null,
    });
    const stamp = crypto
      .createHash('sha1')
      .update(statePayload)
      .digest('hex')
      .slice(0, 16);

    return { stamp, brandingStamp };
  } catch {
    return null;
  }
}

export async function loadCertificatesFromSupabase(): Promise<{
  ok: boolean;
  certificates: Record<string, unknown>[];
  error?: string;
}> {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, certificates: [], error: lastSupabaseKeyError || 'Supabase not configured.' };
  }
  try {
    const { data, error } = await client
      .from('college_settings')
      .select('website_config_json')
      .eq('id', 'default')
      .maybeSingle();
    if (error) {
      return { ok: false, certificates: [], error: error.message };
    }
    const webRaw =
      data?.website_config_json &&
      typeof data.website_config_json === 'object' &&
      !Array.isArray(data.website_config_json)
        ? (data.website_config_json as Record<string, unknown>)
        : {};
    const rawList = Array.isArray(webRaw._certificates) ? webRaw._certificates : [];
    return {
      ok: true,
      certificates: rawList.filter(
        (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
      ),
    };
  } catch (err) {
    return {
      ok: false,
      certificates: [],
      error: err instanceof Error ? err.message : 'Unexpected database error',
    };
  }
}

export async function saveCertificatesToSupabase(
  certificates: unknown[],
  fallbackCollegeName = 'CampusLedger Institution'
): Promise<{ ok: boolean; error?: string }> {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, error: lastSupabaseKeyError || 'Supabase not configured.' };
  try {
    const { data, error: readErr } = await client
      .from('college_settings')
      .select('website_config_json')
      .eq('id', 'default')
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const webRaw =
      data?.website_config_json &&
      typeof data.website_config_json === 'object' &&
      !Array.isArray(data.website_config_json)
        ? { ...(data.website_config_json as Record<string, unknown>) }
        : {};
    webRaw._certificates = certificates.slice(0, 500);

    if (data) {
      const { error: updErr } = await client
        .from('college_settings')
        .update({ website_config_json: webRaw, updated_at: new Date().toISOString() })
        .eq('id', 'default');
      if (updErr) return { ok: false, error: updErr.message };
    } else {
      const { error: insErr } = await client.from('college_settings').upsert(
        {
          id: 'default',
          college_name: fallbackCollegeName,
          website_config_json: webRaw,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (insErr) return { ok: false, error: insErr.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected database error' };
  }
}

export async function loadSecurityDataFromSupabase(): Promise<{
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
}> {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: lastSupabaseKeyError || 'Supabase not configured.' };
  }
  try {
    const { data, error } = await client
      .from('college_settings')
      .select('website_config_json')
      .eq('id', 'default')
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    const webRaw =
      data?.website_config_json &&
      typeof data.website_config_json === 'object' &&
      !Array.isArray(data.website_config_json)
        ? (data.website_config_json as Record<string, unknown>)
        : {};
    const secRaw =
      webRaw._securityData &&
      typeof webRaw._securityData === 'object' &&
      !Array.isArray(webRaw._securityData)
        ? (webRaw._securityData as Record<string, unknown>)
        : undefined;
    return { ok: true, data: secRaw };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected database error' };
  }
}

export async function saveSecurityDataToSupabase(
  securityData: Record<string, unknown>,
  fallbackCollegeName = 'CampusLedger Institution'
): Promise<{ ok: boolean; error?: string }> {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, error: lastSupabaseKeyError || 'Supabase not configured.' };
  try {
    const { data, error: readErr } = await client
      .from('college_settings')
      .select('website_config_json')
      .eq('id', 'default')
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const webRaw =
      data?.website_config_json &&
      typeof data.website_config_json === 'object' &&
      !Array.isArray(data.website_config_json)
        ? { ...(data.website_config_json as Record<string, unknown>) }
        : {};
    webRaw._securityData = securityData;

    if (data) {
      const { error: updErr } = await client
        .from('college_settings')
        .update({ website_config_json: webRaw, updated_at: new Date().toISOString() })
        .eq('id', 'default');
      if (updErr) return { ok: false, error: updErr.message };
    } else {
      const { error: insErr } = await client.from('college_settings').upsert(
        {
          id: 'default',
          college_name: fallbackCollegeName,
          website_config_json: webRaw,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (insErr) return { ok: false, error: insErr.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected database error' };
  }
}

export async function loadAdmissionOtpsFromSupabase(): Promise<{
  ok: boolean;
  data?: unknown[];
  error?: string;
}> {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: lastSupabaseKeyError || 'Supabase not configured.' };
  }
  try {
    const { data, error } = await client
      .from('college_settings')
      .select('website_config_json')
      .eq('id', 'default')
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    const webRaw =
      data?.website_config_json &&
      typeof data.website_config_json === 'object' &&
      !Array.isArray(data.website_config_json)
        ? (data.website_config_json as Record<string, unknown>)
        : {};
    const list = Array.isArray(webRaw._admissionOtps) ? webRaw._admissionOtps : [];
    return { ok: true, data: list };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected database error' };
  }
}

export async function saveAdmissionOtpsToSupabase(
  otps: unknown[],
  fallbackCollegeName = 'CampusLedger Institution'
): Promise<{ ok: boolean; error?: string }> {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, error: lastSupabaseKeyError || 'Supabase not configured.' };
  try {
    const { data, error: readErr } = await client
      .from('college_settings')
      .select('website_config_json')
      .eq('id', 'default')
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const webRaw =
      data?.website_config_json &&
      typeof data.website_config_json === 'object' &&
      !Array.isArray(data.website_config_json)
        ? { ...(data.website_config_json as Record<string, unknown>) }
        : {};
    webRaw._admissionOtps = otps;

    if (data) {
      const { error: updErr } = await client
        .from('college_settings')
        .update({ website_config_json: webRaw, updated_at: new Date().toISOString() })
        .eq('id', 'default');
      if (updErr) return { ok: false, error: updErr.message };
    } else {
      const { error: insErr } = await client.from('college_settings').upsert(
        {
          id: 'default',
          college_name: fallbackCollegeName,
          website_config_json: webRaw,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (insErr) return { ok: false, error: insErr.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected database error' };
  }
}


