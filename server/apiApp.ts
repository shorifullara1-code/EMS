import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import { INITIAL_COLLEGE_STATE } from '../src/data/seedData.ts';
import type { CollegeState } from '../src/types/college.ts';
import {
  fetchAuthDirectoryFromSupabase,
  fetchBrandingFromSupabase,
  isSupabaseConfigured,
  loadAdminCredentialFromSupabase,
  loadCollegeStateFromSupabase,
  loadTeacherCredentialsFromSupabase,
  removeTeacherCredentialInSupabase,
  saveAdminCredentialInSupabase,
  saveCollegeStateToSupabase,
  saveTeacherCredentialInSupabase,
  syncTeacherPasswordFlagInSupabase,
} from './supabaseDb.ts';

type UserRole = 'admin' | 'teacher' | 'student';

interface ScryptHashRecord {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface StudentAuthRecord {
  id: string;
  studentCode: string;
  name: string;
  status: 'active' | 'inactive' | 'graduated';
  phoneSalt: string;
  phoneHashes: string[];
}

interface TeacherDirectoryRecord {
  id: string;
  teacherCode: string;
  name: string;
  department: string;
  designation: string;
  status: 'active' | 'inactive';
}

interface ServerAuthStore {
  adminHash: ScryptHashRecord | null;
  teacherPasswords: Record<string, ScryptHashRecord>;
  teacherDirectory: Record<string, TeacherDirectoryRecord>;
  studentDirectory: Record<string, StudentAuthRecord>;
}

interface SessionPayload {
  sub: string;
  role: UserRole;
  code: string;
  name: string;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: SessionPayload;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const AUTH_STORE_FILE = path.join(os.tmpdir(), 'campusledger-auth-store.json');

function normalizeCode(val: string): string {
  return val.trim().toUpperCase();
}

function normalizePhoneDigits(val: string): string {
  return val.replace(/\D/g, '');
}

function hashPhoneWithSalt(digits: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${digits}`).digest('hex');
}

function buildStudentPhoneRecord(
  id: string,
  studentCode: string,
  name: string,
  status: 'active' | 'inactive' | 'graduated',
  phones: string[]
): StudentAuthRecord {
  const phoneSalt = crypto.randomBytes(16).toString('hex');
  const uniqueDigits = new Set<string>();
  for (const p of phones) {
    const d = normalizePhoneDigits(p);
    if (d.length >= 6) {
      uniqueDigits.add(d);
      if (d.length > 10) {
        uniqueDigits.add(d.slice(-10));
      }
      if (d.length === 10) {
        uniqueDigits.add(`0${d}`);
      }
    }
  }
  const phoneHashes = Array.from(uniqueDigits).map((d) =>
    hashPhoneWithSalt(d, phoneSalt)
  );
  return {
    id,
    studentCode: normalizeCode(studentCode),
    name,
    status,
    phoneSalt,
    phoneHashes,
  };
}

function hashPasswordScrypt(password: string): ScryptHashRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return {
    salt,
    hash: derived,
    updatedAt: new Date().toISOString(),
  };
}

function verifyPasswordScrypt(password: string, record: ScryptHashRecord): boolean {
  const expectedBuf = Buffer.from(record.hash, 'hex');
  const derivedBuf = crypto.scryptSync(password, record.salt, 64);
  if (expectedBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

function getConfiguredAdminPasscode(): string {
  const raw = (process.env.ADMIN_PASSCODE ?? '').trim();
  const unquoted = raw.replace(/^["'](.*)["']$/, '$1').trim();
  if (!unquoted) return '';
  if (/^(my[_-]|your[_-]|enter[_-]|changeme|placeholder|undefined|null)/i.test(unquoted)) {
    return '';
  }
  return unquoted;
}

function verifyEnvPasscode(input: string, envPasscode: string): boolean {
  const inputDigest = crypto.createHash('sha256').update(input).digest();
  const envDigest = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(inputDigest, envDigest);
}

function signSessionToken(payload: Omit<SessionPayload, 'iat' | 'exp'>): string {
  const now = Date.now();
  const fullPayload: SessionPayload = {
    ...payload,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const INITIAL_SEED_STUDENTS: Array<{
  id: string;
  studentCode: string;
  name: string;
  phone: string;
  guardianPhone: string;
  status: 'active' | 'inactive' | 'graduated';
}> = [
  { id: 'stu_01', studentCode: 'CL-2026-101', name: 'Tanvir Hasan', phone: '01712-345101', guardianPhone: '01812-900101', status: 'active' },
  { id: 'stu_02', studentCode: 'CL-2026-102', name: 'Nusrat Jahan', phone: '01715-221102', guardianPhone: '01911-440102', status: 'active' },
  { id: 'stu_03', studentCode: 'CL-2026-103', name: 'Mehedi Hassan', phone: '01614-887103', guardianPhone: '01711-887103', status: 'active' },
  { id: 'stu_04', studentCode: 'CL-2026-104', name: 'Tasnim Tabassum', phone: '01819-773104', guardianPhone: '01716-773104', status: 'active' },
  { id: 'stu_05', studentCode: 'CL-2026-201', name: 'Sakib Al Mahmud', phone: '01722-510201', guardianPhone: '01822-510201', status: 'active' },
  { id: 'stu_06', studentCode: 'CL-2026-202', name: 'Farhana Yasmin', phone: '01914-633202', guardianPhone: '01714-633202', status: 'active' },
  { id: 'stu_07', studentCode: 'CL-2026-203', name: 'Imran Hossain', phone: '01733-921203', guardianPhone: '01713-921203', status: 'active' },
  { id: 'stu_08', studentCode: 'CL-2025-301', name: 'Sadia Afrin', phone: '01811-234301', guardianPhone: '01711-234301', status: 'active' },
  { id: 'stu_09', studentCode: 'CL-2025-302', name: 'Rafiqul Islam', phone: '01745-612302', guardianPhone: '01945-612302', status: 'active' },
  { id: 'stu_10', studentCode: 'CL-2025-303', name: 'Maliha Chowdhury', phone: '01678-119303', guardianPhone: '01778-119303', status: 'active' },
  { id: 'stu_11', studentCode: 'CL-2026-401', name: 'Zayed Bin Karim', phone: '01755-801401', guardianPhone: '01855-801401', status: 'active' },
  { id: 'stu_12', studentCode: 'CL-2026-402', name: 'Anika Tabassum', phone: '01921-409402', guardianPhone: '01721-409402', status: 'active' },
  { id: 'stu_13', studentCode: 'CL-2026-403', name: 'Nafis Ahmed', phone: '01799-312403', guardianPhone: '01899-312403', status: 'active' },
  { id: 'stu_14', studentCode: 'CL-2026-501', name: 'Raisa Rahman', phone: '01844-550501', guardianPhone: '01744-550501', status: 'active' },
  { id: 'stu_15', studentCode: 'CL-2026-502', name: 'Fardeen Kabir', phone: '01766-190502', guardianPhone: '01666-190502', status: 'active' },
];

const INITIAL_SEED_TEACHERS: TeacherDirectoryRecord[] = [
  { id: 'tch_01', teacherCode: 'TCH-2026-01', name: 'Prof. Dr. Mahmudul Hasan', department: 'Physics', designation: 'Principal & Professor', status: 'active' },
  { id: 'tch_02', teacherCode: 'TCH-2026-02', name: 'Farzana Akter Chowdhury', department: 'Computer Science', designation: 'Associate Professor', status: 'active' },
  { id: 'tch_03', teacherCode: 'TCH-2026-03', name: 'Md. Shafiqul Islam', department: 'Science', designation: 'Assistant Professor', status: 'active' },
  { id: 'tch_04', teacherCode: 'TCH-2026-04', name: 'Nusrat Sultana', department: 'English', designation: 'Senior Lecturer', status: 'active' },
  { id: 'tch_05', teacherCode: 'TCH-2026-05', name: 'Kamrul Ahsan Bhuiyan', department: 'Business', designation: 'Senior Lecturer', status: 'active' },
  { id: 'tch_06', teacherCode: 'TCH-2026-06', name: 'Tahmidul Karim', department: 'Mathematics', designation: 'Lecturer', status: 'active' },
];

function createDefaultStore(): ServerAuthStore {
  const studentDirectory: Record<string, StudentAuthRecord> = {};
  for (const stu of INITIAL_SEED_STUDENTS) {
    const rec = buildStudentPhoneRecord(
      stu.id,
      stu.studentCode,
      stu.name,
      stu.status,
      [stu.phone, stu.guardianPhone]
    );
    studentDirectory[rec.studentCode] = rec;
  }

  const teacherDirectory: Record<string, TeacherDirectoryRecord> = {};
  for (const tch of INITIAL_SEED_TEACHERS) {
    teacherDirectory[normalizeCode(tch.teacherCode)] = {
      ...tch,
      teacherCode: normalizeCode(tch.teacherCode),
    };
  }

  return {
    adminHash: null,
    teacherPasswords: {},
    teacherDirectory,
    studentDirectory,
  };
}

function loadAuthStore(): ServerAuthStore {
  const fallback = createDefaultStore();
  try {
    if (!fs.existsSync(AUTH_STORE_FILE)) {
      return fallback;
    }
    const raw = fs.readFileSync(AUTH_STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ServerAuthStore>;
    return {
      adminHash: parsed.adminHash ?? null,
      teacherPasswords: parsed.teacherPasswords ?? {},
      teacherDirectory:
        parsed.teacherDirectory && Object.keys(parsed.teacherDirectory).length > 0
          ? parsed.teacherDirectory
          : fallback.teacherDirectory,
      studentDirectory:
        parsed.studentDirectory && Object.keys(parsed.studentDirectory).length > 0
          ? parsed.studentDirectory
          : fallback.studentDirectory,
    };
  } catch {
    return fallback;
  }
}

const authStore: ServerAuthStore = loadAuthStore();
let memoryCollegeState: CollegeState = structuredClone(INITIAL_COLLEGE_STATE);

function persistAuthStore(): void {
  try {
    fs.writeFileSync(AUTH_STORE_FILE, JSON.stringify(authStore), { mode: 0o600 });
  } catch {
    // Non-fatal in read-only or restricted temp filesystems
  }
}

function syncMemoryDirectoryFromState(state: CollegeState): void {
  if (Array.isArray(state.students) && state.students.length > 0) {
    const nextStudents: Record<string, StudentAuthRecord> = {};
    for (const s of state.students) {
      const rec = buildStudentPhoneRecord(
        s.id,
        s.studentCode,
        s.name,
        s.status,
        [s.phone, s.guardianPhone]
      );
      nextStudents[rec.studentCode] = rec;
    }
    authStore.studentDirectory = nextStudents;
  }

  if (Array.isArray(state.teachers) && state.teachers.length > 0) {
    const nextTeachers: Record<string, TeacherDirectoryRecord> = {};
    for (const t of state.teachers) {
      const code = normalizeCode(t.teacherCode);
      nextTeachers[code] = {
        id: t.id,
        teacherCode: code,
        name: t.name,
        department: t.department,
        designation: t.designation,
        status: t.status,
      };
    }
    authStore.teacherDirectory = nextTeachers;
  }
}

async function ensureAdminHashLoaded(): Promise<void> {
  if (authStore.adminHash !== null) return;
  const remoteAdmin = await loadAdminCredentialFromSupabase();
  if (remoteAdmin) {
    authStore.adminHash = remoteAdmin;
    persistAuthStore();
  }
}

async function refreshAuthFromSupabase(): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const dir = await fetchAuthDirectoryFromSupabase();
  if (dir) {
    if (dir.students.length > 0) {
      const nextStudents: Record<string, StudentAuthRecord> = {};
      for (const s of dir.students) {
        const rec = buildStudentPhoneRecord(
          s.id,
          s.studentCode,
          s.name,
          s.status,
          [s.phone, s.guardianPhone]
        );
        nextStudents[rec.studentCode] = rec;
      }
      authStore.studentDirectory = nextStudents;
    }
    if (dir.teachers.length > 0) {
      const nextTeachers: Record<string, TeacherDirectoryRecord> = {};
      for (const t of dir.teachers) {
        const code = normalizeCode(t.teacherCode);
        nextTeachers[code] = {
          id: t.id,
          teacherCode: code,
          name: t.name,
          department: t.department,
          designation: t.designation,
          status: t.status,
        };
      }
      authStore.teacherDirectory = nextTeachers;
    }
  }

  const remoteCreds = await loadTeacherCredentialsFromSupabase();
  if (remoteCreds) {
    authStore.teacherPasswords = {
      ...authStore.teacherPasswords,
      ...remoteCreds,
    };
  }
}

function scopeCollegeStateForRole(
  fullState: CollegeState,
  authUser: SessionPayload
): CollegeState {
  if (authUser.role === 'admin') {
    return {
      ...fullState,
      teachers: fullState.teachers.map((t) => {
        const passRec = authStore.teacherPasswords[normalizeCode(t.teacherCode)];
        return {
          ...t,
          hasPassword: Boolean(passRec) || Boolean(t.hasPassword),
          passwordUpdatedAt: passRec?.updatedAt ?? t.passwordUpdatedAt,
        };
      }),
    };
  }

  if (authUser.role === 'teacher') {
    return {
      ...fullState,
      feeRules: [],
      customFeeHeads: [],
      invoices: [],
      transactions: [],
      teachers: fullState.teachers.map((t) => ({
        ...t,
        hasPassword: undefined,
        passwordUpdatedAt: undefined,
      })),
    };
  }

  const targetId = authUser.sub;
  const ownStudent =
    fullState.students.find((s) => s.id === targetId) ??
    fullState.students.find((s) => normalizeCode(s.studentCode) === normalizeCode(authUser.code));
  const resolvedId = ownStudent?.id ?? targetId;

  return {
    ...fullState,
    feeRules: [],
    customFeeHeads: [],
    teachers: [],
    students: ownStudent ? [ownStudent] : [],
    invoices: fullState.invoices.filter((inv) => inv.studentId === resolvedId),
    transactions: fullState.transactions.filter((txn) => txn.studentId === resolvedId),
    attendance: fullState.attendance.map((rec) => ({
      ...rec,
      entries: rec.entries[resolvedId] ? { [resolvedId]: rec.entries[resolvedId] } : {},
    })),
    exams: ownStudent
      ? fullState.exams.filter(
          (ex) => ex.classIds.length === 0 || ex.classIds.includes(ownStudent.classId)
        )
      : [],
  };
}

// Simple per-IP sliding window rate limiter for auth endpoints
const attemptMap = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxAttempts = 40;
  const entry = attemptMap.get(ip);

  if (!entry || now > entry.resetAt) {
    attemptMap.set(ip, { count: 1, resetAt: now + windowMs });
    next();
    return;
  }

  if (entry.count >= maxAttempts) {
    res.status(429).json({
      error: 'Too many login attempts. Please wait a few minutes and try again.',
    });
    return;
  }

  entry.count += 1;
  next();
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.authUser = payload;
  next();
}

function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  requireAuth(req, res, () => {
    if (req.authUser?.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required for this operation.' });
      return;
    }
    next();
  });
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Auth status endpoint (public non-sensitive metadata only)
  app.get('/api/auth/status', async (_req: Request, res: Response) => {
    await ensureAdminHashLoaded();
    const envPasscode = getConfiguredAdminPasscode();
    const adminEnvConfigured = envPasscode.length > 0;
    const adminClaimed = authStore.adminHash !== null;
    res.json({
      adminEnvConfigured,
      adminClaimed,
      requiresAdminSetup: !adminEnvConfigured && !adminClaimed,
      teacherPasswordCount: Object.keys(authStore.teacherPasswords).length,
    });
  });

  // First-run Admin Setup / Claim route (locks automatically once claimed or env var set)
  app.post('/api/auth/admin/setup', checkRateLimit, async (req: Request, res: Response) => {
    await ensureAdminHashLoaded();
    const envPasscode = getConfiguredAdminPasscode();
    if (envPasscode.length > 0 || authStore.adminHash !== null) {
      res.status(409).json({
        error: 'Admin password is already configured. Please use the Admin Login form.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.trim().length < 6) {
      res.status(400).json({
        error: 'Admin password must be at least 6 characters long.',
      });
      return;
    }

    const hashed = hashPasswordScrypt(password);
    authStore.adminHash = hashed;
    persistAuthStore();
    await saveAdminCredentialInSupabase(hashed);

    const user = {
      role: 'admin' as const,
      id: 'admin',
      code: 'ADMIN',
      name: 'Campus Administrator',
    };
    const token = signSessionToken({
      sub: user.id,
      role: user.role,
      code: user.code,
      name: user.name,
    });

    res.json({ token, user });
  });

  // Admin Login
  app.post('/api/auth/login/admin', checkRateLimit, async (req: Request, res: Response) => {
    await ensureAdminHashLoaded();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Please enter the Admin password.' });
      return;
    }

    const envPasscode = getConfiguredAdminPasscode();
    let verified = false;

    if (envPasscode.length > 0) {
      verified = verifyEnvPasscode(password, envPasscode);
    } else if (authStore.adminHash) {
      verified = verifyPasswordScrypt(password, authStore.adminHash);
    } else {
      res.status(409).json({
        error: 'Admin password has not been set up yet. Please complete first-run setup.',
      });
      return;
    }

    if (!verified) {
      res.status(401).json({ error: 'Invalid Admin password.' });
      return;
    }

    const user = {
      role: 'admin' as const,
      id: 'admin',
      code: 'ADMIN',
      name: 'Campus Administrator',
    };
    const token = signSessionToken({
      sub: user.id,
      role: user.role,
      code: user.code,
      name: user.name,
    });

    res.json({ token, user });
  });

  // Admin: Change claimed Admin password (when not overridden by ADMIN_PASSCODE env secret)
  app.post(
    '/api/auth/admin/change-password',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      if (getConfiguredAdminPasscode().length > 0) {
        res.status(409).json({
          error:
            'Admin passcode is managed via the ADMIN_PASSCODE environment secret. Update it in Settings -> Secrets.',
        });
        return;
      }

      await ensureAdminHashLoaded();
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (newPassword.trim().length < 6) {
        res.status(400).json({
          error: 'New Admin password must be at least 6 characters long.',
        });
        return;
      }

      if (
        authStore.adminHash &&
        !verifyPasswordScrypt(currentPassword, authStore.adminHash)
      ) {
        res.status(401).json({ error: 'Current Admin password is incorrect.' });
        return;
      }

      const hashed = hashPasswordScrypt(newPassword);
      authStore.adminHash = hashed;
      persistAuthStore();
      await saveAdminCredentialInSupabase(hashed);
      res.json({ ok: true });
    }
  );

  // Teacher Login (Staff ID + Admin-assigned Password)
  app.post('/api/auth/login/teacher', checkRateLimit, async (req: Request, res: Response) => {
    await refreshAuthFromSupabase();
    const rawStaffId = typeof req.body?.staffId === 'string' ? req.body.staffId : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const staffCode = normalizeCode(rawStaffId);
    if (!staffCode || !password) {
      res.status(400).json({ error: 'Please enter both Staff ID and Password.' });
      return;
    }

    const teacher = authStore.teacherDirectory[staffCode];
    if (!teacher || teacher.status !== 'active') {
      res.status(401).json({
        error: 'Staff ID not found or inactive. Please check your Teacher ID.',
      });
      return;
    }

    const passRecord = authStore.teacherPasswords[staffCode];
    if (!passRecord) {
      res.status(403).json({
        error:
          'No login password has been assigned for this Staff ID yet. Ask the Admin to set your password.',
      });
      return;
    }

    if (!verifyPasswordScrypt(password, passRecord)) {
      res.status(401).json({ error: 'Incorrect Staff ID or password.' });
      return;
    }

    const user = {
      role: 'teacher' as const,
      id: teacher.id,
      code: teacher.teacherCode,
      name: teacher.name,
    };
    const token = signSessionToken({
      sub: user.id,
      role: user.role,
      code: user.code,
      name: user.name,
    });

    res.json({ token, user });
  });

  // Student Login (Student ID + Phone Number)
  app.post('/api/auth/login/student', checkRateLimit, async (req: Request, res: Response) => {
    await refreshAuthFromSupabase();
    const rawStudentId =
      typeof req.body?.studentId === 'string' ? req.body.studentId : '';
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';

    const studentCode = normalizeCode(rawStudentId);
    const digits = normalizePhoneDigits(rawPhone);

    if (!studentCode || digits.length < 6) {
      res.status(400).json({
        error: 'Please enter a valid Student ID and registered Phone Number.',
      });
      return;
    }

    const student = authStore.studentDirectory[studentCode];
    if (!student || student.status !== 'active') {
      res.status(401).json({
        error: 'Student ID not found or account is inactive.',
      });
      return;
    }

    const candidateHash = hashPhoneWithSalt(digits, student.phoneSalt);
    const tailHash =
      digits.length > 10
        ? hashPhoneWithSalt(digits.slice(-10), student.phoneSalt)
        : candidateHash;

    const matched = student.phoneHashes.some((storedHash) => {
      const storedBuf = Buffer.from(storedHash, 'hex');
      const candBuf = Buffer.from(candidateHash, 'hex');
      const tailBuf = Buffer.from(tailHash, 'hex');
      return (
        (storedBuf.length === candBuf.length &&
          crypto.timingSafeEqual(storedBuf, candBuf)) ||
        (storedBuf.length === tailBuf.length &&
          crypto.timingSafeEqual(storedBuf, tailBuf))
      );
    });

    if (!matched) {
      res.status(401).json({
        error: 'Phone number does not match this Student ID.',
      });
      return;
    }

    const user = {
      role: 'student' as const,
      id: student.id,
      code: student.studentCode,
      name: student.name,
    };
    const token = signSessionToken({
      sub: user.id,
      role: user.role,
      code: user.code,
      name: user.name,
    });

    res.json({ token, user });
  });

  // Admin: Set or reset a teacher's login password
  app.post(
    '/api/auth/teacher/set-password',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const rawCode =
        typeof req.body?.teacherCode === 'string' ? req.body.teacherCode : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const id = typeof req.body?.id === 'string' ? req.body.id : '';
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const department =
        typeof req.body?.department === 'string' ? req.body.department : '';
      const designation =
        typeof req.body?.designation === 'string' ? req.body.designation : '';

      const teacherCode = normalizeCode(rawCode);
      if (!teacherCode) {
        res.status(400).json({ error: 'Teacher Staff ID is required.' });
        return;
      }
      if (password.trim().length < 6) {
        res.status(400).json({
          error: 'Teacher password must be at least 6 characters long.',
        });
        return;
      }

      if (id && name) {
        authStore.teacherDirectory[teacherCode] = {
          id,
          teacherCode,
          name,
          department,
          designation,
          status: 'active',
        };
      }

      const hashed = hashPasswordScrypt(password);
      authStore.teacherPasswords[teacherCode] = hashed;
      persistAuthStore();
      await Promise.all([
        saveTeacherCredentialInSupabase(teacherCode, hashed),
        syncTeacherPasswordFlagInSupabase(teacherCode, true, hashed.updatedAt),
      ]);

      res.json({
        ok: true,
        teacherCode,
        updatedAt: hashed.updatedAt,
      });
    }
  );

  // Admin: Remove a teacher's login password
  app.post(
    '/api/auth/teacher/remove-password',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const rawCode =
        typeof req.body?.teacherCode === 'string' ? req.body.teacherCode : '';
      const teacherCode = normalizeCode(rawCode);
      if (teacherCode && authStore.teacherPasswords[teacherCode]) {
        delete authStore.teacherPasswords[teacherCode];
        persistAuthStore();
      }
      if (teacherCode) {
        await Promise.all([
          removeTeacherCredentialInSupabase(teacherCode),
          syncTeacherPasswordFlagInSupabase(teacherCode, false, null),
        ]);
      }
      res.json({ ok: true });
    }
  );

  // Admin: Sync student & teacher directory for login verification
  app.post(
    '/api/auth/directory/sync',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const incomingStudents = Array.isArray(req.body?.students)
        ? req.body.students
        : [];
      const incomingTeachers = Array.isArray(req.body?.teachers)
        ? req.body.teachers
        : [];

      if (incomingStudents.length > 0) {
        const nextStudents: Record<string, StudentAuthRecord> = {};
        for (const s of incomingStudents) {
          if (!s || typeof s.studentCode !== 'string' || typeof s.id !== 'string') {
            continue;
          }
          const rec = buildStudentPhoneRecord(
            s.id,
            s.studentCode,
            typeof s.name === 'string' ? s.name : 'Student',
            s.status === 'inactive' || s.status === 'graduated' ? s.status : 'active',
            [
              typeof s.phone === 'string' ? s.phone : '',
              typeof s.guardianPhone === 'string' ? s.guardianPhone : '',
            ]
          );
          nextStudents[rec.studentCode] = rec;
        }
        authStore.studentDirectory = nextStudents;
      }

      if (incomingTeachers.length > 0) {
        const nextTeachers: Record<string, TeacherDirectoryRecord> = {};
        for (const t of incomingTeachers) {
          if (!t || typeof t.teacherCode !== 'string' || typeof t.id !== 'string') {
            continue;
          }
          const code = normalizeCode(t.teacherCode);
          nextTeachers[code] = {
            id: t.id,
            teacherCode: code,
            name: typeof t.name === 'string' ? t.name : 'Faculty Member',
            department: typeof t.department === 'string' ? t.department : '',
            designation: typeof t.designation === 'string' ? t.designation : '',
            status: t.status === 'inactive' ? 'inactive' : 'active',
          };
        }
        authStore.teacherDirectory = nextTeachers;
      }

      persistAuthStore();

      const teacherPasswordStatus: Record<string, string> = {};
      for (const [code, rec] of Object.entries(authStore.teacherPasswords)) {
        teacherPasswordStatus[code] = rec.updatedAt;
      }

      res.json({
        ok: true,
        teacherPasswordStatus,
      });
    }
  );

  // Verify current session
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const authUser = req.authUser!;
    res.json({
      user: {
        role: authUser.role,
        id: authUser.sub,
        code: authUser.code,
        name: authUser.name,
      },
    });
  });

  // Public non-sensitive college branding for login screen
  app.get('/api/college/branding', async (_req: Request, res: Response) => {
    const remoteBranding = await fetchBrandingFromSupabase();
    const base = memoryCollegeState.settings;
    res.json({
      collegeName: remoteBranding?.collegeName ?? base.collegeName,
      collegeSubtitle: remoteBranding?.collegeSubtitle ?? base.collegeSubtitle,
      eiinCode: remoteBranding?.eiinCode ?? base.eiinCode,
      logoUrl: remoteBranding?.logoUrl ?? base.logoUrl,
    });
  });

  // Load full or role-scoped college state from Supabase (with safe fallback)
  app.get('/api/college/state', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const loaded = await loadCollegeStateFromSupabase(memoryCollegeState);
    if (loaded.source === 'supabase' && loaded.schemaReady) {
      memoryCollegeState = loaded.state;
      syncMemoryDirectoryFromState(loaded.state);
    }

    const scopedState = scopeCollegeStateForRole(loaded.state, req.authUser!);
    res.json({
      state: scopedState,
      source: loaded.source,
      schemaReady: loaded.schemaReady,
    });
  });

  // Persist state mutations (Admin: full state; Teacher: attendance & exams only; Student: forbidden)
  app.put('/api/college/state', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const authUser = req.authUser!;
    if (authUser.role === 'student') {
      res.status(403).json({ error: 'Students have read-only portal access.' });
      return;
    }

    const incoming = req.body?.state as Partial<CollegeState> | undefined;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Invalid college state payload.' });
      return;
    }

    if (authUser.role === 'teacher') {
      const loaded = await loadCollegeStateFromSupabase(memoryCollegeState);
      const baseState = loaded.source === 'supabase' ? loaded.state : memoryCollegeState;
      const mergedState: CollegeState = {
        ...baseState,
        attendance: Array.isArray(incoming.attendance)
          ? incoming.attendance
          : baseState.attendance,
        exams: Array.isArray(incoming.exams) ? incoming.exams : baseState.exams,
      };
      memoryCollegeState = mergedState;

      if (isSupabaseConfigured()) {
        const result = await saveCollegeStateToSupabase(mergedState, 'staff_sync');
        if (!result.ok && !result.schemaMissing) {
          res.status(500).json({ error: result.error || 'Failed to sync teacher updates.' });
          return;
        }
        res.json({ ok: true, syncedToSupabase: result.ok });
        return;
      }

      res.json({ ok: true, syncedToSupabase: false });
      return;
    }

    // Admin full state save
    if (
      !Array.isArray(incoming.classes) ||
      !Array.isArray(incoming.students) ||
      !Array.isArray(incoming.invoices) ||
      !Array.isArray(incoming.transactions) ||
      !Array.isArray(incoming.attendance) ||
      !incoming.settings
    ) {
      res.status(400).json({ error: 'Incomplete college state payload.' });
      return;
    }

    const fullState: CollegeState = {
      settings: incoming.settings,
      classes: incoming.classes,
      feeRules: Array.isArray(incoming.feeRules) ? incoming.feeRules : [],
      customFeeHeads: Array.isArray(incoming.customFeeHeads) ? incoming.customFeeHeads : [],
      students: incoming.students,
      teachers: Array.isArray(incoming.teachers) ? incoming.teachers : [],
      invoices: incoming.invoices,
      transactions: incoming.transactions,
      attendance: incoming.attendance,
      exams: Array.isArray(incoming.exams) ? incoming.exams : [],
    };

    memoryCollegeState = fullState;
    syncMemoryDirectoryFromState(fullState);

    if (isSupabaseConfigured()) {
      const result = await saveCollegeStateToSupabase(fullState, 'full');
      if (!result.ok && !result.schemaMissing) {
        res.status(500).json({ error: result.error || 'Failed to persist data to Supabase.' });
        return;
      }
      res.json({ ok: true, syncedToSupabase: result.ok });
      return;
    }

    res.json({ ok: true, syncedToSupabase: false });
  });

  // Admin: Reset demo data in memory & Supabase
  app.post('/api/college/reset', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const resetState = structuredClone(INITIAL_COLLEGE_STATE);
    memoryCollegeState = resetState;
    syncMemoryDirectoryFromState(resetState);

    if (isSupabaseConfigured()) {
      const result = await saveCollegeStateToSupabase(resetState, 'full');
      if (!result.ok && !result.schemaMissing) {
        res.status(500).json({ error: result.error || 'Failed to reset Supabase database.' });
        return;
      }
      res.json({ ok: true, state: resetState, syncedToSupabase: result.ok });
      return;
    }

    res.json({ ok: true, state: resetState, syncedToSupabase: false });
  });

  // Catch-all JSON 404 for unknown /api/* routes so clients never receive HTML
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
