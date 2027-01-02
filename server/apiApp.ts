import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import { INITIAL_COLLEGE_STATE } from '../src/data/seedData.ts';
import type {
  CollegeState,
  IssuedCertificateRecord,
  PublicWebsiteData,
  ScrollingNotice,
  SmsAuthMode,
  SmsConfigPublic,
  SmsLogEntry,
  SmsLogType,
  WebsiteAdmissionInquiry,
} from '../src/types/college.ts';
import { resolveWebsiteConfig } from '../src/utils/websiteDefaults.ts';
import {
  fetchAuthDirectoryFromSupabase,
  fetchBrandingFromSupabase,
  fetchDatabaseSyncStampFromSupabase,
  fetchPublicWebsiteDataFromSupabase,
  findStudentsForLoginInSupabase,
  getServiceRoleDiagnostic,
  hasSupabaseServiceRole,
  isSupabaseConfigured,
  loadAdminCredentialFromSupabase,
  loadAdmissionOtpsFromSupabase,
  loadCertificatesFromSupabase,
  loadCollegeStateFromSupabase,
  loadNonSecretSmsSettingsFromSupabase,
  loadScopedStudentFromSupabase,
  loadSecurityDataFromSupabase,
  loadSmsStoreFromSupabase,
  loadTeacherCredentialsFromSupabase,
  removeTeacherCredentialInSupabase,
  saveAdminCredentialInSupabase,
  saveAdmissionOtpsToSupabase,
  saveCertificatesToSupabase,
  saveCollegeStateToSupabase,
  saveNonSecretSmsSettingsToSupabase,
  saveSecurityDataToSupabase,
  saveSmsStoreToSupabase,
  saveTeacherCredentialInSupabase,
  saveWebsiteConfigInSupabase,
  saveWebsiteSettingsInSupabase,
  syncTeacherPasswordFlagInSupabase,
  updateStudentFaceInSupabase,
  upsertAttendanceEntryInSupabase,
  upsertSingleStudentInSupabase,
} from './supabaseDb.ts';
import {
  applySecurityHeaders,
  authRateLimiter,
  banDevice,
  banIpManually,
  campaignRateLimiter,
  certificateRateLimiter,
  checkAdminIpAllowlist,
  clearLoginHistory,
  clearSecurityEvents,
  computeDeviceFingerprint,
  enforceStrictCors,
  ensureDeviceCookie,
  getActiveSessionsAndHistory,
  getClientIp,
  getFirewallStatus,
  getRequestDeviceId,
  globalApiRateLimiter,
  hydrateSecurityState,
  isSessionRevoked,
  markSessionLogout,
  publicFormRateLimiter,
  recordFailedLogin,
  registerActiveSession,
  releaseSseSlot,
  revokeSessionById,
  serializeSecurityState,
  setSecurityStateMutatedHandler,
  smsRateLimiter,
  touchActiveSession,
  tryAcquireSseSlot,
  unbanDevice,
  unbanIp,
  verifyCookieCsrfOrigin,
  wafBodyInspector,
  wafMiddleware,
} from './securityFirewall.ts';

type UserRole = 'admin' | 'teacher' | 'student';

interface ScryptHashRecord {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface StudentAuthRecord {
  id: string;
  studentCode: string;
  rollNo?: number;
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
  sid?: string;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: SessionPayload;
  authToken?: string;
  deviceId?: string;
}

function deriveEffectiveSid(token: string, sid?: string): string {
  if (sid && sid.trim()) return sid.trim();
  return `s_tok_${crypto.createHash('sha256').update(token).digest('hex').slice(0, 12)}`;
}

let securityDataLoaded = false;
let securityDataLoadPromise: Promise<void> | null = null;
let securityPersistTimer: ReturnType<typeof setTimeout> | null = null;

async function ensureSecurityDataLoaded(): Promise<void> {
  if (securityDataLoaded) return;
  if (!securityDataLoadPromise) {
    securityDataLoadPromise = (async () => {
      try {
        const res = await loadSecurityDataFromSupabase();
        if (res.ok && res.data) {
          hydrateSecurityState(res.data);
        }
        if (res.ok) {
          securityDataLoaded = true;
        }
      } catch {
        // Ignore startup load errors; retry on next call
      } finally {
        securityDataLoadPromise = null;
      }
    })();
  }
  await securityDataLoadPromise;
}

function schedulePersistSecurityData(): void {
  if (securityPersistTimer) clearTimeout(securityPersistTimer);
  securityPersistTimer = setTimeout(() => {
    securityPersistTimer = null;
    void (async () => {
      try {
        if (!securityDataLoaded) {
          await ensureSecurityDataLoaded();
        }
        await saveSecurityDataToSupabase(
          serializeSecurityState(),
          memoryCollegeState.settings.collegeName || 'CampusLedger Institution'
        );
      } catch {
        // Persistence errors must never interrupt request handling
      }
    })();
  }, 600);
  securityPersistTimer.unref?.();
}

setSecurityStateMutatedHandler(schedulePersistSecurityData);

// =========================================================================
// ONLINE ADMISSION 5-MINUTE SMS OTP VERIFICATION STORE (Hashed, Supabase-backed)
// =========================================================================
const ADMISSION_OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes validity
const ADMISSION_OTP_RESEND_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes resend cooldown
const ADMISSION_OTP_MAX_ATTEMPTS = 5;
const ADMISSION_OTP_PHONE_WINDOW_MS = 60 * 60 * 1000; // 60 minutes window
const ADMISSION_OTP_MAX_PER_PHONE = 5;

const BANGLA_DIGITS_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function normalizeOtpDigits(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw)
    .replace(/[০-৯]/g, (d) => BANGLA_DIGITS_MAP[d] ?? d)
    .replace(/\D/g, '');
}

function formatWaitDuration(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s >= 60) {
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  }
  return `${s}s`;
}

interface AdmissionOtpRecord {
  otpId: string;
  phone: string;
  normalizedPhone: string;
  salt: string;
  otpHash: string;
  attempts: number;
  createdAt: number;
  expiresAt: number;
  resendAvailableAt?: number;
  consumed?: boolean;
  payload: {
    studentName: string;
    guardianName: string;
    phone: string;
    applyingClass: string;
    previousSchool: string;
    message: string;
  };
}

let admissionOtpStore: AdmissionOtpRecord[] = [];
let admissionOtpsLoaded = false;
const admissionOtpPhoneHits = new Map<string, number[]>();

function hashAdmissionOtp(salt: string, otp: string): string {
  return crypto.createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

function verifyAdmissionOtpHash(salt: string, expectedHash: string, candidateOtp: string): boolean {
  const actualBuf = Buffer.from(hashAdmissionOtp(salt, candidateOtp), 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function maskPhoneForOtpDisplay(phone: string): string {
  const digits = normalizeOtpDigits(phone);
  if (digits.length < 6) return '***';
  return `${digits.slice(0, 3)}${'*'.repeat(Math.max(3, digits.length - 6))}${digits.slice(-3)}`;
}

function getOtpRecordRetentionEnd(rec: Partial<AdmissionOtpRecord>): number {
  const exp = typeof rec.expiresAt === 'number' ? rec.expiresAt : 0;
  const resendAt = typeof rec.resendAvailableAt === 'number' ? rec.resendAvailableAt : 0;
  return Math.max(exp, resendAt);
}

function pruneExpiredAdmissionOtps(): boolean {
  const now = Date.now();
  const prevLen = admissionOtpStore.length;
  admissionOtpStore = admissionOtpStore.filter(
    (rec) => rec && typeof rec.otpId === 'string' && getOtpRecordRetentionEnd(rec) > now
  );
  if (admissionOtpStore.length > 200) {
    admissionOtpStore.sort((a, b) => b.createdAt - a.createdAt);
    admissionOtpStore.length = 200;
  }
  return admissionOtpStore.length !== prevLen;
}

async function ensureAdmissionOtpsLoaded(force = false): Promise<void> {
  if (admissionOtpsLoaded && !force) {
    pruneExpiredAdmissionOtps();
    return;
  }
  if (!isSupabaseConfigured()) {
    admissionOtpsLoaded = true;
    pruneExpiredAdmissionOtps();
    return;
  }
  try {
    const res = await loadAdmissionOtpsFromSupabase();
    if (res.ok && Array.isArray(res.data)) {
      const now = Date.now();
      const map = new Map<string, AdmissionOtpRecord>();
      for (const item of res.data) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Partial<AdmissionOtpRecord>;
        if (
          typeof rec.otpId === 'string' &&
          typeof rec.salt === 'string' &&
          typeof rec.otpHash === 'string' &&
          typeof rec.expiresAt === 'number' &&
          getOtpRecordRetentionEnd(rec) > now &&
          rec.payload &&
          typeof rec.payload.studentName === 'string'
        ) {
          map.set(rec.otpId, rec as AdmissionOtpRecord);
        }
      }
      // Keep any in-memory active challenges created concurrently
      for (const local of admissionOtpStore) {
        if (getOtpRecordRetentionEnd(local) > now && !map.has(local.otpId)) {
          map.set(local.otpId, local);
        }
      }
      admissionOtpStore = Array.from(map.values()).slice(0, 200);
      admissionOtpsLoaded = true;
    }
  } catch {
    // Non-fatal; fallback to in-memory store
  }
  pruneExpiredAdmissionOtps();
}

async function persistAdmissionOtps(): Promise<void> {
  pruneExpiredAdmissionOtps();
  if (!isSupabaseConfigured()) return;
  try {
    await saveAdmissionOtpsToSupabase(
      admissionOtpStore,
      memoryCollegeState.settings.collegeName || 'CampusLedger Institution'
    );
  } catch {
    // Never interrupt OTP flow on transient save error
  }
}

function getOtpPhoneThrottle(normalizedPhone: string): {
  allowed: boolean;
  retryAfterSec?: number;
  error?: string;
} {
  const now = Date.now();
  // Check persisted OTP records first so 10-minute resend cooldown survives server restarts
  let latestCreatedAt = 0;
  for (const rec of admissionOtpStore) {
    if (rec.normalizedPhone === normalizedPhone && rec.createdAt > latestCreatedAt) {
      latestCreatedAt = rec.createdAt;
    }
  }
  const hits = (admissionOtpPhoneHits.get(normalizedPhone) ?? []).filter(
    (ts) => now - ts < ADMISSION_OTP_PHONE_WINDOW_MS
  );
  if (hits.length > 0 && hits[hits.length - 1] > latestCreatedAt) {
    latestCreatedAt = hits[hits.length - 1];
  }
  if (latestCreatedAt > 0) {
    const diff = now - latestCreatedAt;
    if (diff < ADMISSION_OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((ADMISSION_OTP_RESEND_COOLDOWN_MS - diff) / 1000));
      return {
        allowed: false,
        retryAfterSec: waitSec,
        error: `Please wait ${formatWaitDuration(waitSec)} before requesting a new OTP (10-minute limit).`,
      };
    }
  }
  if (hits.length >= ADMISSION_OTP_MAX_PER_PHONE) {
    const oldest = hits[0];
    const waitSec = Math.max(1, Math.ceil((ADMISSION_OTP_PHONE_WINDOW_MS - (now - oldest)) / 1000));
    return {
      allowed: false,
      retryAfterSec: waitSec,
      error: `Too many OTP requests for this phone number. Please try again in ${formatWaitDuration(waitSec)}.`,
    };
  }
  admissionOtpPhoneHits.set(normalizedPhone, hits);
  return { allowed: true };
}

function recordOtpPhoneHit(normalizedPhone: string): void {
  const now = Date.now();
  const hits = (admissionOtpPhoneHits.get(normalizedPhone) ?? []).filter(
    (ts) => now - ts < ADMISSION_OTP_PHONE_WINDOW_MS
  );
  hits.push(now);
  admissionOtpPhoneHits.set(normalizedPhone, hits);
}

const SESSION_COOKIE_NAME = 'campusledger_session';
const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;
const SESSION_KEY_FILE = path.join(os.tmpdir(), 'campusledger-session.key');
const AUTH_STORE_FILE = path.join(os.tmpdir(), 'campusledger-auth-store.json');
const STATE_STORE_FILE = path.join(os.tmpdir(), 'campusledger-state.json');
const SMS_STORE_FILE = path.join(os.tmpdir(), 'campusledger-sms-store.json');

interface ServerSmsConfig {
  apiKey: string;
  apiSecret: string;
  senderId: string;
  endpointUrl: string;
  campaignEndpointUrl: string;
  authMode: SmsAuthMode;
  autoLateSmsEnabled: boolean;
  autoAbsentSmsEnabled: boolean;
  autoFeePaidSmsEnabled: boolean;
  autoAdmissionSmsEnabled: boolean;
  lateTemplate: string;
  absentTemplate: string;
  dueTemplate: string;
  feePaidTemplate: string;
  admissionTemplate: string;
  smsFooter: string;
  lateEntryCutoffTime: string;
  updatedAt: string | null;
}

interface ServerSmsStore {
  config: ServerSmsConfig;
  logs: SmsLogEntry[];
}

const DEFAULT_SMS_ENDPOINT_URL = 'https://sms.cloudwavebd.com/api/send';
const DEFAULT_LATE_SMS_TEMPLATE =
  'Dear Guardian, [Student Name] (ID: [ID]) arrived late at college on [Date] at [Time].';
const DEFAULT_ABSENT_SMS_TEMPLATE =
  'Dear Guardian, [Student Name] (ID: [ID]) was absent from college on [Date].';
const DEFAULT_DUE_SMS_TEMPLATE =
  'Dear [Student Name], your college fee due is [Due Amount] BDT. Please clear it as soon as possible.';
const DEFAULT_FEE_PAID_SMS_TEMPLATE =
  'Dear Guardian, fee payment of [Paid Amount] BDT received for [Student Name] (ID: [ID]) on [Date] at [Time]. Receipt: [Receipt No]. Remaining Due: [Due Amount] BDT.';
const DEFAULT_ADMISSION_SMS_TEMPLATE =
  'Dear [Guardian Name], online admission request for [Student Name] (Class: [Class]) has been received on [Date] at [Time]. Ref: [Ref ID].';

function sanitizeCutoffTime(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim();
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(clean) ? clean : '';
}

function isCloudWaveEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return host === 'sms.cloudwavebd.com' || host.endsWith('.cloudwavebd.com');
  } catch {
    return false;
  }
}

function getCloudWaveBaseUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return 'https://sms.cloudwavebd.com';
  }
}

function isLegacyDroppedEndpoint(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'giosms.com' || host.endsWith('.giosms.com');
  } catch {
    return false;
  }
}

function createDefaultSmsStore(): ServerSmsStore {
  return {
    config: {
      apiKey: '',
      apiSecret: '',
      senderId: '',
      endpointUrl: DEFAULT_SMS_ENDPOINT_URL,
      campaignEndpointUrl: '',
      authMode: 'bearer',
      autoLateSmsEnabled: true,
      autoAbsentSmsEnabled: true,
      autoFeePaidSmsEnabled: true,
      autoAdmissionSmsEnabled: true,
      lateTemplate: DEFAULT_LATE_SMS_TEMPLATE,
      absentTemplate: DEFAULT_ABSENT_SMS_TEMPLATE,
      dueTemplate: DEFAULT_DUE_SMS_TEMPLATE,
      feePaidTemplate: DEFAULT_FEE_PAID_SMS_TEMPLATE,
      admissionTemplate: DEFAULT_ADMISSION_SMS_TEMPLATE,
      smsFooter: '',
      lateEntryCutoffTime: '',
      updatedAt: null,
    },
    logs: [],
  };
}

function loadSmsStore(): ServerSmsStore {
  try {
    if (fs.existsSync(SMS_STORE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SMS_STORE_FILE, 'utf8')) as Partial<ServerSmsStore>;
      const defaults = createDefaultSmsStore();
      const cfg = raw.config ?? defaults.config;
      const authMode: SmsAuthMode =
        cfg.authMode === 'api_key' || cfg.authMode === 'both' ? cfg.authMode : 'bearer';
      const rawEndpoint = typeof cfg.endpointUrl === 'string' ? cfg.endpointUrl.trim() : '';
      const resolvedEndpoint =
        rawEndpoint && !isLegacyDroppedEndpoint(rawEndpoint)
          ? rawEndpoint
          : DEFAULT_SMS_ENDPOINT_URL;
      return {
        config: {
          apiKey: typeof cfg.apiKey === 'string' ? cfg.apiKey : '',
          apiSecret: typeof cfg.apiSecret === 'string' ? cfg.apiSecret : '',
          senderId:
            rawEndpoint && isLegacyDroppedEndpoint(rawEndpoint)
              ? ''
              : typeof cfg.senderId === 'string'
              ? cfg.senderId
              : '',
          endpointUrl: resolvedEndpoint,
          campaignEndpointUrl:
            typeof cfg.campaignEndpointUrl === 'string' ? cfg.campaignEndpointUrl : '',
          authMode,
          autoLateSmsEnabled:
            typeof cfg.autoLateSmsEnabled === 'boolean' ? cfg.autoLateSmsEnabled : true,
          autoAbsentSmsEnabled:
            typeof cfg.autoAbsentSmsEnabled === 'boolean' ? cfg.autoAbsentSmsEnabled : true,
          autoFeePaidSmsEnabled:
            typeof cfg.autoFeePaidSmsEnabled === 'boolean' ? cfg.autoFeePaidSmsEnabled : true,
          autoAdmissionSmsEnabled:
            typeof cfg.autoAdmissionSmsEnabled === 'boolean' ? cfg.autoAdmissionSmsEnabled : true,
          lateTemplate:
            typeof cfg.lateTemplate === 'string' && cfg.lateTemplate.trim()
              ? cfg.lateTemplate.trim().slice(0, 500)
              : DEFAULT_LATE_SMS_TEMPLATE,
          absentTemplate:
            typeof cfg.absentTemplate === 'string' && cfg.absentTemplate.trim()
              ? cfg.absentTemplate.trim().slice(0, 500)
              : DEFAULT_ABSENT_SMS_TEMPLATE,
          dueTemplate:
            typeof cfg.dueTemplate === 'string' && cfg.dueTemplate.trim()
              ? cfg.dueTemplate.trim().slice(0, 500)
              : DEFAULT_DUE_SMS_TEMPLATE,
          feePaidTemplate:
            typeof cfg.feePaidTemplate === 'string' && cfg.feePaidTemplate.trim()
              ? cfg.feePaidTemplate.trim().slice(0, 500)
              : DEFAULT_FEE_PAID_SMS_TEMPLATE,
          admissionTemplate:
            typeof cfg.admissionTemplate === 'string' && cfg.admissionTemplate.trim()
              ? cfg.admissionTemplate.trim().slice(0, 500)
              : DEFAULT_ADMISSION_SMS_TEMPLATE,
          smsFooter: typeof cfg.smsFooter === 'string' ? cfg.smsFooter.trim().slice(0, 80) : '',
          lateEntryCutoffTime: sanitizeCutoffTime(cfg.lateEntryCutoffTime),
          updatedAt: typeof cfg.updatedAt === 'string' ? cfg.updatedAt : null,
        },
        logs: Array.isArray(raw.logs) ? raw.logs.slice(0, 500) : [],
      };
    }
  } catch {
    // Fall back to empty defaults if store file cannot be parsed
  }
  return createDefaultSmsStore();
}

const smsStore: ServerSmsStore = loadSmsStore();

const smsDbState: {
  loaded: boolean;
  lastAttemptAt: number;
  settingsLastAttemptAt: number;
  settingsSyncedToDb: boolean;
  encryptionMismatch: boolean;
  reason: 'unknown' | 'ok' | 'no_service_role' | 'missing_table' | 'error';
  lastError: string;
  syncTimer: NodeJS.Timeout | null;
} = {
  loaded: false,
  lastAttemptAt: 0,
  settingsLastAttemptAt: 0,
  settingsSyncedToDb: false,
  encryptionMismatch: false,
  reason: 'unknown',
  lastError: '',
  syncTimer: null,
};

function sanitizeLoadedSmsConfig(
  cfg: Partial<ServerSmsConfig> | undefined,
  fallback: ServerSmsConfig
): ServerSmsConfig {
  const src = cfg ?? {};
  const authMode: SmsAuthMode =
    src.authMode === 'api_key' || src.authMode === 'both' ? src.authMode : 'bearer';
  const rawEndpoint = typeof src.endpointUrl === 'string' ? src.endpointUrl.trim() : '';
  const resolvedEndpoint =
    rawEndpoint && !isLegacyDroppedEndpoint(rawEndpoint)
      ? rawEndpoint
      : fallback.endpointUrl || DEFAULT_SMS_ENDPOINT_URL;
  return {
    apiKey: typeof src.apiKey === 'string' ? src.apiKey : fallback.apiKey,
    apiSecret: typeof src.apiSecret === 'string' ? src.apiSecret : fallback.apiSecret,
    senderId:
      rawEndpoint && isLegacyDroppedEndpoint(rawEndpoint)
        ? ''
        : typeof src.senderId === 'string'
        ? src.senderId
        : fallback.senderId,
    endpointUrl: resolvedEndpoint,
    campaignEndpointUrl:
      typeof src.campaignEndpointUrl === 'string'
        ? src.campaignEndpointUrl
        : fallback.campaignEndpointUrl,
    authMode,
    autoLateSmsEnabled:
      typeof src.autoLateSmsEnabled === 'boolean'
        ? src.autoLateSmsEnabled
        : fallback.autoLateSmsEnabled,
    autoAbsentSmsEnabled:
      typeof src.autoAbsentSmsEnabled === 'boolean'
        ? src.autoAbsentSmsEnabled
        : fallback.autoAbsentSmsEnabled,
    autoFeePaidSmsEnabled:
      typeof src.autoFeePaidSmsEnabled === 'boolean'
        ? src.autoFeePaidSmsEnabled
        : fallback.autoFeePaidSmsEnabled,
    autoAdmissionSmsEnabled:
      typeof src.autoAdmissionSmsEnabled === 'boolean'
        ? src.autoAdmissionSmsEnabled
        : fallback.autoAdmissionSmsEnabled,
    lateTemplate:
      typeof src.lateTemplate === 'string' && src.lateTemplate.trim()
        ? src.lateTemplate.trim().slice(0, 500)
        : fallback.lateTemplate || DEFAULT_LATE_SMS_TEMPLATE,
    absentTemplate:
      typeof src.absentTemplate === 'string' && src.absentTemplate.trim()
        ? src.absentTemplate.trim().slice(0, 500)
        : fallback.absentTemplate || DEFAULT_ABSENT_SMS_TEMPLATE,
    dueTemplate:
      typeof src.dueTemplate === 'string' && src.dueTemplate.trim()
        ? src.dueTemplate.trim().slice(0, 500)
        : fallback.dueTemplate || DEFAULT_DUE_SMS_TEMPLATE,
    feePaidTemplate:
      typeof src.feePaidTemplate === 'string' && src.feePaidTemplate.trim()
        ? src.feePaidTemplate.trim().slice(0, 500)
        : fallback.feePaidTemplate || DEFAULT_FEE_PAID_SMS_TEMPLATE,
    admissionTemplate:
      typeof src.admissionTemplate === 'string' && src.admissionTemplate.trim()
        ? src.admissionTemplate.trim().slice(0, 500)
        : fallback.admissionTemplate || DEFAULT_ADMISSION_SMS_TEMPLATE,
    smsFooter:
      typeof src.smsFooter === 'string' ? src.smsFooter.trim().slice(0, 80) : fallback.smsFooter,
    lateEntryCutoffTime:
      typeof src.lateEntryCutoffTime === 'string'
        ? sanitizeCutoffTime(src.lateEntryCutoffTime)
        : fallback.lateEntryCutoffTime,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : fallback.updatedAt,
  };
}

function removeLegacyTempSmsFile(): void {
  try {
    if (fs.existsSync(SMS_STORE_FILE)) {
      fs.unlinkSync(SMS_STORE_FILE);
    }
  } catch {
    // Non-fatal
  }
}

function buildNonSecretSmsSettings(cfg: ServerSmsConfig) {
  return {
    senderId: cfg.senderId,
    endpointUrl: cfg.endpointUrl,
    campaignEndpointUrl: cfg.campaignEndpointUrl,
    authMode: cfg.authMode,
    autoLateSmsEnabled: cfg.autoLateSmsEnabled,
    autoAbsentSmsEnabled: cfg.autoAbsentSmsEnabled,
    autoFeePaidSmsEnabled: cfg.autoFeePaidSmsEnabled,
    autoAdmissionSmsEnabled: cfg.autoAdmissionSmsEnabled,
    lateTemplate: cfg.lateTemplate,
    absentTemplate: cfg.absentTemplate,
    dueTemplate: cfg.dueTemplate,
    feePaidTemplate: cfg.feePaidTemplate,
    admissionTemplate: cfg.admissionTemplate,
    smsFooter: cfg.smsFooter,
    lateEntryCutoffTime: cfg.lateEntryCutoffTime,
    updatedAt: cfg.updatedAt,
  };
}

function applyNonSecretSmsSettings(
  remote: Partial<ReturnType<typeof buildNonSecretSmsSettings>>,
  base: ServerSmsConfig
): ServerSmsConfig {
  const sanitized = sanitizeLoadedSmsConfig(
    {
      ...base,
      senderId: remote.senderId ?? base.senderId,
      endpointUrl: remote.endpointUrl ?? base.endpointUrl,
      campaignEndpointUrl: remote.campaignEndpointUrl ?? base.campaignEndpointUrl,
      authMode: remote.authMode ?? base.authMode,
      autoLateSmsEnabled:
        typeof remote.autoLateSmsEnabled === 'boolean'
          ? remote.autoLateSmsEnabled
          : base.autoLateSmsEnabled,
      autoAbsentSmsEnabled:
        typeof remote.autoAbsentSmsEnabled === 'boolean'
          ? remote.autoAbsentSmsEnabled
          : base.autoAbsentSmsEnabled,
      autoFeePaidSmsEnabled:
        typeof remote.autoFeePaidSmsEnabled === 'boolean'
          ? remote.autoFeePaidSmsEnabled
          : base.autoFeePaidSmsEnabled,
      autoAdmissionSmsEnabled:
        typeof remote.autoAdmissionSmsEnabled === 'boolean'
          ? remote.autoAdmissionSmsEnabled
          : base.autoAdmissionSmsEnabled,
      lateTemplate: remote.lateTemplate ?? base.lateTemplate,
      absentTemplate: remote.absentTemplate ?? base.absentTemplate,
      dueTemplate: remote.dueTemplate ?? base.dueTemplate,
      feePaidTemplate: remote.feePaidTemplate ?? base.feePaidTemplate,
      admissionTemplate: remote.admissionTemplate ?? base.admissionTemplate,
      smsFooter: remote.smsFooter ?? base.smsFooter,
      lateEntryCutoffTime:
        typeof remote.lateEntryCutoffTime === 'string'
          ? remote.lateEntryCutoffTime
          : base.lateEntryCutoffTime,
      updatedAt: remote.updatedAt ?? base.updatedAt,
    },
    base
  );
  // Never overwrite credentials from non-secret sync
  return {
    ...sanitized,
    apiKey: base.apiKey,
    apiSecret: base.apiSecret,
  };
}

async function ensureSmsStoreLoaded(force = false): Promise<void> {
  const now = Date.now();
  const shouldFetchPrivate =
    force ||
    (smsDbState.reason === 'no_service_role' && hasSupabaseServiceRole()) ||
    (smsDbState.loaded && smsDbState.reason === 'ok'
      ? now - smsDbState.lastAttemptAt >= 10_000
      : smsDbState.lastAttemptAt === 0 || now - smsDbState.lastAttemptAt >= 15_000);
  const shouldFetchNonSecret =
    force ||
    smsDbState.settingsLastAttemptAt === 0 ||
    now - smsDbState.settingsLastAttemptAt >= 10_000;

  if (!shouldFetchPrivate && !shouldFetchNonSecret) return;

  const [remote, remoteSettings] = await Promise.all([
    shouldFetchPrivate
      ? ((smsDbState.lastAttemptAt = now), loadSmsStoreFromSupabase(force))
      : Promise.resolve(null),
    shouldFetchNonSecret
      ? ((smsDbState.settingsLastAttemptAt = now), loadNonSecretSmsSettingsFromSupabase())
      : Promise.resolve(null),
  ]);

  if (remote) {
    smsDbState.reason = remote.reason;
    smsDbState.encryptionMismatch = Boolean(remote.encryptionMismatch);
    smsDbState.lastError = remote.error || '';
    smsDbState.loaded = true;
    if (remote.ok) {
      let remoteHasAnyCredential = false;
      if (remote.config) {
        const localTime = smsStore.config.updatedAt ? Date.parse(smsStore.config.updatedAt) : 0;
        const remoteTime = remote.config.updatedAt ? Date.parse(remote.config.updatedAt) : 0;
        const sanitized = sanitizeLoadedSmsConfig(remote.config, createDefaultSmsStore().config);
        const hasRemoteKey = Boolean(sanitized.apiKey);
        const hasRemoteSecret = Boolean(sanitized.apiSecret);
        remoteHasAnyCredential = hasRemoteKey || hasRemoteSecret;
        const shouldReplace =
          !smsStore.config.updatedAt ||
          remoteTime > localTime ||
          (remoteTime === localTime &&
            hasRemoteKey &&
            !smsStore.config.apiKey);
        if (shouldReplace) {
          // Never wipe already-loaded valid local credentials on empty remote or mismatch
          smsStore.config = {
            ...sanitized,
            apiKey: hasRemoteKey ? sanitized.apiKey : smsStore.config.apiKey,
            apiSecret: hasRemoteSecret ? sanitized.apiSecret : smsStore.config.apiSecret,
          };
        } else {
          // Always hydrate missing local credentials from Supabase even if non-secret updatedAt is newer
          if (hasRemoteKey && !smsStore.config.apiKey) {
            smsStore.config.apiKey = sanitized.apiKey;
          }
          if (hasRemoteSecret && !smsStore.config.apiSecret) {
            smsStore.config.apiSecret = sanitized.apiSecret;
          }
        }
      }
      if (Array.isArray(remote.logs) && remote.logs.length > 0 && smsStore.logs.length === 0) {
        smsStore.logs = (remote.logs as SmsLogEntry[]).slice(0, 500);
      }

      const localHasAnyCredential = Boolean(smsStore.config.apiKey || smsStore.config.apiSecret);
      if (!remoteHasAnyCredential && !remote.encryptionMismatch && localHasAnyCredential) {
        const migrated = await saveSmsStoreToSupabase(smsStore.config, smsStore.logs);
        if (migrated.ok) {
          removeLegacyTempSmsFile();
        } else {
          smsDbState.reason = migrated.reason;
          smsDbState.lastError = migrated.error || smsDbState.lastError;
        }
      } else {
        removeLegacyTempSmsFile();
      }
    }
  }

  if (remoteSettings) {
    smsDbState.settingsSyncedToDb = remoteSettings.ok;
    if (remoteSettings.ok && remoteSettings.settings) {
      const localTime = smsStore.config.updatedAt ? Date.parse(smsStore.config.updatedAt) : 0;
      const remoteTime = remoteSettings.settings.updatedAt
        ? Date.parse(remoteSettings.settings.updatedAt)
        : 0;
      if (!smsStore.config.updatedAt || remoteTime >= localTime) {
        smsStore.config = applyNonSecretSmsSettings(remoteSettings.settings, smsStore.config);
      }
    }
  }
}

function scheduleSmsDbSync(): void {
  if (smsDbState.reason !== 'ok' && !hasSupabaseServiceRole()) return;
  if (smsDbState.syncTimer) return;
  smsDbState.syncTimer = setTimeout(() => {
    smsDbState.syncTimer = null;
    void saveSmsStoreToSupabase(smsStore.config, smsStore.logs).then((res) => {
      smsDbState.reason = res.reason;
      smsDbState.lastError = res.error || '';
      if (res.ok) removeLegacyTempSmsFile();
    });
  }, 250);
}

function persistSmsStore(): void {
  smsStore.logs = smsStore.logs.slice(0, 500);
  if (smsDbState.reason === 'ok') {
    removeLegacyTempSmsFile();
    scheduleSmsDbSync();
    return;
  }
  try {
    fs.writeFileSync(SMS_STORE_FILE, JSON.stringify(smsStore), { mode: 0o600 });
  } catch {
    // Keep in-memory SMS store active even if temp fs is read-only
  }
  if (hasSupabaseServiceRole()) {
    scheduleSmsDbSync();
  }
}

function getEffectiveSmsConfig(): ServerSmsConfig & {
  envOverrides: SmsConfigPublic['envOverrides'];
} {
  const envApiKey = process.env.SMS_API_KEY?.trim() || '';
  const envApiSecret = process.env.SMS_API_SECRET?.trim() || '';
  const envSenderId = process.env.SMS_SENDER_ID?.trim() || '';
  const envEndpoint = process.env.SMS_ENDPOINT_URL?.trim() || '';
  const envCampaignEndpoint = process.env.SMS_CAMPAIGN_ENDPOINT_URL?.trim() || '';

  return {
    apiKey: smsStore.config.apiKey || envApiKey,
    apiSecret: smsStore.config.apiSecret || envApiSecret,
    senderId: smsStore.config.senderId || envSenderId,
    endpointUrl: smsStore.config.endpointUrl || envEndpoint || DEFAULT_SMS_ENDPOINT_URL,
    campaignEndpointUrl: smsStore.config.campaignEndpointUrl || envCampaignEndpoint,
    authMode: smsStore.config.authMode,
    autoLateSmsEnabled: smsStore.config.autoLateSmsEnabled,
    autoAbsentSmsEnabled: smsStore.config.autoAbsentSmsEnabled,
    autoFeePaidSmsEnabled: smsStore.config.autoFeePaidSmsEnabled,
    autoAdmissionSmsEnabled: smsStore.config.autoAdmissionSmsEnabled,
    lateTemplate: smsStore.config.lateTemplate || DEFAULT_LATE_SMS_TEMPLATE,
    absentTemplate: smsStore.config.absentTemplate || DEFAULT_ABSENT_SMS_TEMPLATE,
    dueTemplate: smsStore.config.dueTemplate || DEFAULT_DUE_SMS_TEMPLATE,
    feePaidTemplate: smsStore.config.feePaidTemplate || DEFAULT_FEE_PAID_SMS_TEMPLATE,
    admissionTemplate: smsStore.config.admissionTemplate || DEFAULT_ADMISSION_SMS_TEMPLATE,
    smsFooter: smsStore.config.smsFooter || '',
    lateEntryCutoffTime: smsStore.config.lateEntryCutoffTime || '',
    updatedAt: smsStore.config.updatedAt,
    envOverrides: {
      apiKey: Boolean(envApiKey && !smsStore.config.apiKey),
      apiSecret: Boolean(envApiSecret && !smsStore.config.apiSecret),
      senderId: Boolean(envSenderId && !smsStore.config.senderId),
      endpointUrl: Boolean(envEndpoint && !smsStore.config.endpointUrl),
      campaignEndpointUrl: Boolean(envCampaignEndpoint && !smsStore.config.campaignEndpointUrl),
    },
  };
}

function maskSmsSecret(secret: string): string {
  const clean = secret.trim();
  if (!clean) return '';
  if (clean.length <= 8) return `${'*'.repeat(Math.max(4, clean.length))}`;
  return `${clean.slice(0, 4)}${'*'.repeat(Math.min(12, clean.length - 8))}${clean.slice(-4)}`;
}

function redactSmsSecrets(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) {
    const clean = secret.trim();
    if (clean.length >= 4) {
      out = out.split(clean).join('[REDACTED]');
    }
  }
  return out;
}

function toPublicSmsConfig(): SmsConfigPublic {
  const eff = getEffectiveSmsConfig();
  const envApiKey = Boolean(process.env.SMS_API_KEY?.trim());
  const envApiSecret = Boolean(process.env.SMS_API_SECRET?.trim());
  const requiresSecret = isCloudWaveEndpoint(eff.endpointUrl);
  const envReady = envApiKey && (!requiresSecret || envApiSecret);
  const persistenceMode: 'env' | 'supabase' | 'temporary' = envReady
    ? 'env'
    : smsDbState.reason === 'ok'
    ? 'supabase'
    : 'temporary';
  return {
    hasApiKey: Boolean(eff.apiKey),
    maskedApiKey: maskSmsSecret(eff.apiKey),
    hasApiSecret: Boolean(eff.apiSecret),
    maskedApiSecret: maskSmsSecret(eff.apiSecret),
    senderId: eff.senderId,
    endpointUrl: eff.endpointUrl,
    campaignEndpointUrl: eff.campaignEndpointUrl,
    authMode: eff.authMode,
    autoLateSmsEnabled: eff.autoLateSmsEnabled,
    autoAbsentSmsEnabled: eff.autoAbsentSmsEnabled,
    autoFeePaidSmsEnabled: eff.autoFeePaidSmsEnabled,
    autoAdmissionSmsEnabled: eff.autoAdmissionSmsEnabled,
    lateTemplate: eff.lateTemplate,
    absentTemplate: eff.absentTemplate,
    dueTemplate: eff.dueTemplate,
    feePaidTemplate: eff.feePaidTemplate,
    admissionTemplate: eff.admissionTemplate,
    smsFooter: eff.smsFooter,
    lateEntryCutoffTime: eff.lateEntryCutoffTime,
    envOverrides: eff.envOverrides,
    persistenceMode,
    supabaseReady: smsDbState.reason === 'ok',
    supabaseNeedsSql: smsDbState.reason === 'missing_table',
    hasServiceRole: hasSupabaseServiceRole(),
    envApiKeySet: envApiKey,
    envApiSecretSet: envApiSecret,
    settingsSyncedToDb: smsDbState.settingsSyncedToDb,
    hasEncryptionMismatch: smsDbState.encryptionMismatch,
    supabaseError: smsDbState.lastError || getServiceRoleDiagnostic() || undefined,
    serverNowMs: Date.now(),
    updatedAt: eff.updatedAt,
  };
}

function isBlockedPrivateHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host === '169.254.170.2'
  ) {
    return true;
  }
  // Block single-integer / hex / octal IPv4 obfuscations (e.g. 2130706433, 0x7f000001)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host) || /^0[0-7]+(\.0?[0-7]+){0,3}$/.test(host)) {
    return true;
  }
  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
  const v4Mapped = host.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  const ipv4Candidate = v4Mapped ? v4Mapped[1] : host;
  const ipv4Match = ipv4Candidate.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true; // multicast / reserved
  }
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:') || host.startsWith('::ffff:')) {
    return true;
  }
  return false;
}

function validateSmsEndpointUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: true, url: '' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Please enter a valid API endpoint URL starting with https:// or http://.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'API endpoint URL must use https:// or http://.' };
  }
  if (isBlockedPrivateHostname(parsed.hostname)) {
    return { ok: false, error: 'API endpoint URL must point to a public SMS gateway address.' };
  }
  return { ok: true, url: parsed.toString() };
}

function normalizeSmsPhone(rawPhone: string, forBangladesh = false): string {
  const stripped = rawPhone.replace(/[^\d+]/g, '').trim();
  if (!stripped) return '';
  if (forBangladesh) {
    const bdMatch = stripped.match(/^(?:\+?88|0088)?(01\d{9})$/);
    if (bdMatch) return bdMatch[1];
  }
  if (stripped.startsWith('+')) {
    return stripped;
  }
  if (stripped.startsWith('00')) {
    return `+${stripped.slice(2)}`;
  }
  return stripped;
}

function extractGatewayErrorText(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return value
      .map((item) => extractGatewayErrorText(item))
      .filter(Boolean)
      .join('; ');
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const parts: string[] = [];
    if (obj.message) {
      const m = extractGatewayErrorText(obj.message);
      if (m) parts.push(m);
    }
    if (obj.code && typeof obj.code === 'string') {
      parts.push(`[${obj.code}]`);
    }
    if (obj.field && typeof obj.field === 'string' && !parts.some((p) => p.includes(String(obj.field)))) {
      parts.push(`field: ${obj.field}`);
    }
    if (obj.details) {
      const d = extractGatewayErrorText(obj.details);
      if (d && !parts.includes(d)) parts.push(d);
    }
    if (obj.errors) {
      const e = extractGatewayErrorText(obj.errors);
      if (e && !parts.includes(e)) parts.push(e);
    }
    if (obj.error && obj.error !== value) {
      const nested = extractGatewayErrorText(obj.error);
      if (nested && !parts.includes(nested)) parts.push(nested);
    }
    if (parts.length > 0) {
      return parts.join(' — ');
    }
    try {
      return JSON.stringify(obj);
    } catch {
      return '';
    }
  }
  return '';
}

function parseGatewayResponse(params: {
  ok: boolean;
  status: number;
  rawText: string;
  secrets: string[];
  cloudWave: boolean;
}): { ok: boolean; error?: string; safePreview: string } {
  const safePreview = redactSmsSecrets(params.rawText, params.secrets).slice(0, 400);

  if (!params.ok) {
    let message = `Gateway returned HTTP ${params.status}`;
    if (params.rawText) {
      try {
        const parsed = JSON.parse(params.rawText) as Record<string, unknown>;
        const detail =
          (params.cloudWave
            ? extractGatewayErrorText(parsed.message) || extractGatewayErrorText(parsed.error)
            : extractGatewayErrorText(parsed.error) ||
              extractGatewayErrorText(parsed.message) ||
              extractGatewayErrorText(parsed.errors) ||
              extractGatewayErrorText(parsed.detail)) || safePreview;
        if (detail) {
          message = `HTTP ${params.status}: ${detail}`;
        }
      } catch {
        if (safePreview) message = `${message}: ${safePreview}`;
      }
    }
    return {
      ok: false,
      error: redactSmsSecrets(message, params.secrets).slice(0, 320),
      safePreview,
    };
  }

  if (params.rawText) {
    try {
      const parsed = JSON.parse(params.rawText) as Record<string, unknown>;

      if (params.cloudWave) {
        if (parsed.ok === false) {
          const errText =
            extractGatewayErrorText(parsed.message) ||
            extractGatewayErrorText(parsed.error) ||
            'CloudWave BD rejected the SMS request.';
          return {
            ok: false,
            error: redactSmsSecrets(errText, params.secrets).slice(0, 320),
            safePreview,
          };
        }

        const statusLabel = typeof parsed.status === 'string' ? parsed.status : 'sent';
        const parts: string[] = [];
        if (parsed.campaign_id !== undefined && parsed.campaign_id !== null) {
          parts.push(`Campaign #${String(parsed.campaign_id)}`);
        }
        if (typeof parsed.parts === 'number') {
          parts.push(`${parsed.parts} part${parsed.parts === 1 ? '' : 's'}`);
        }
        if (typeof parsed.total_cost === 'number') {
          parts.push(`Cost: ${parsed.total_cost} BDT`);
        }
        if (typeof parsed.balance_after === 'number') {
          parts.push(`Bal: ${parsed.balance_after} BDT`);
        }
        if (typeof parsed.skipped_invalid === 'number' && parsed.skipped_invalid > 0) {
          parts.push(`Skipped invalid: ${parsed.skipped_invalid}`);
        }
        const summary =
          parts.length > 0
            ? `CloudWave ${statusLabel} (${parts.join(', ')})`
            : `CloudWave ${statusLabel}`;
        return { ok: true, safePreview: summary };
      }

      if (
        parsed.success === false ||
        parsed.ok === false ||
        parsed.status === 'error' ||
        parsed.status === 'failed'
      ) {
        const errText =
          extractGatewayErrorText(parsed.error) ||
          extractGatewayErrorText(parsed.message) ||
          extractGatewayErrorText(parsed.detail) ||
          'SMS gateway rejected request.';
        return {
          ok: false,
          error: redactSmsSecrets(errText, params.secrets).slice(0, 320),
          safePreview,
        };
      }
    } catch {
      // Plain-text 2xx response counts as success
    }
  }

  return { ok: true, safePreview };
}

function countSmsSegments(text: string): number {
  if (!text) return 0;
  const isUnicode = /[^\x00-\x7F]/.test(text);
  const singleLimit = isUnicode ? 70 : 160;
  const multiLimit = isUnicode ? 67 : 153;
  return text.length <= singleLimit ? 1 : Math.ceil(text.length / multiLimit);
}

function appendSmsLog(entry: Omit<SmsLogEntry, 'id' | 'createdAt' | 'parts'>): SmsLogEntry {
  const record: SmsLogEntry = {
    ...entry,
    id: `sms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    parts: countSmsSegments(entry.message),
  };
  smsStore.logs = [record, ...smsStore.logs].slice(0, 500);
  persistSmsStore();
  return record;
}

function appendSmsFooterToMessage(message: string, footer: string, type?: SmsLogType): string {
  const cleanMsg = message.trim();
  const cleanFooter = footer.trim();
  if (!cleanMsg || !cleanFooter || type === 'test') return cleanMsg;
  if (cleanMsg.toLowerCase().includes(cleanFooter.toLowerCase())) {
    return cleanMsg;
  }
  return `${cleanMsg} - ${cleanFooter}`.slice(0, 1000);
}

function isTransientSmsHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function dispatchSingleSms(params: {
  to: string;
  message: string;
  logMessage?: string;
  type: SmsLogType;
  recipientName?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  providerResponse?: string;
  attempts?: number;
  log: SmsLogEntry;
}> {
  const eff = getEffectiveSmsConfig();
  const finalMessage = appendSmsFooterToMessage(params.message, eff.smsFooter, params.type);
  const safeLogMessage = params.logMessage?.trim() || finalMessage;
  const secrets = [eff.apiKey, eff.apiSecret].filter(Boolean);
  const endpointCheck = validateSmsEndpointUrl(eff.endpointUrl);
  const useCloudWave =
    endpointCheck.ok && endpointCheck.url ? isCloudWaveEndpoint(endpointCheck.url) : false;
  const normalizedTo = normalizeSmsPhone(params.to, useCloudWave);

  if (normalizedTo.replace(/\D/g, '').length < 6) {
    const err = 'Invalid recipient phone number.';
    const log = appendSmsLog({
      to: params.to.trim() || '—',
      recipientName: params.recipientName,
      message: safeLogMessage,
      type: params.type,
      status: 'failed',
      error: err,
    });
    return { ok: false, error: err, log };
  }

  if (!eff.apiKey) {
    const err = 'SMS API key is not configured. Open SMS Settings to save your key.';
    const log = appendSmsLog({
      to: normalizedTo,
      recipientName: params.recipientName,
      message: safeLogMessage,
      type: params.type,
      status: 'failed',
      error: err,
    });
    return { ok: false, error: err, log };
  }

  if (useCloudWave && !eff.apiSecret) {
    const err =
      'CloudWave BD API Secret is missing. Open SMS Settings, paste your API Secret, and click Save.';
    const log = appendSmsLog({
      to: normalizedTo,
      recipientName: params.recipientName,
      message: safeLogMessage,
      type: params.type,
      status: 'failed',
      error: err,
    });
    return { ok: false, error: err, log };
  }

  if (!endpointCheck.ok || !endpointCheck.url) {
    const err = endpointCheck.ok
      ? 'SMS API Endpoint URL is not configured. Open SMS Settings to save it.'
      : endpointCheck.error;
    const log = appendSmsLog({
      to: normalizedTo,
      recipientName: params.recipientName,
      message: safeLogMessage,
      type: params.type,
      status: 'failed',
      error: err,
    });
    return { ok: false, error: err, log };
  }

  const gatewayMessage = finalMessage;
  const logMessage = safeLogMessage;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain, */*',
  };

  let bodyPayload: Record<string, unknown>;
  if (useCloudWave) {
    headers['X-Api-Key'] = eff.apiKey;
    headers['X-Api-Secret'] = eff.apiSecret;
    bodyPayload = {
      message: gatewayMessage,
      to: normalizedTo,
      campaign: `campus-${params.type}`,
    };
    if (eff.senderId) {
      bodyPayload.sender_id = eff.senderId;
    }
  } else {
    if (eff.authMode === 'bearer' || eff.authMode === 'both') {
      headers.Authorization = `Bearer ${eff.apiKey}`;
    }
    bodyPayload = {
      to: normalizedTo,
      number: normalizedTo,
      recipient: normalizedTo,
      message: gatewayMessage,
      text: gatewayMessage,
    };
    if (eff.senderId) {
      bodyPayload.sender_id = eff.senderId;
      bodyPayload.senderid = eff.senderId;
      bodyPayload.from = eff.senderId;
    }
    if (eff.authMode === 'api_key' || eff.authMode === 'both') {
      bodyPayload.api_key = eff.apiKey;
    }
  }

  const maxAttempts = 3; // 1 initial attempt + 2 automatic retries on transient errors
  const retryDelaysMs = [400, 1000];
  let lastStatus: number | undefined;
  let lastError = 'Could not reach SMS gateway.';
  let lastPreview = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(endpointCheck.url, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(10000),
      });

      const rawText = await response.text().catch(() => '');
      const parsed = parseGatewayResponse({
        ok: response.ok,
        status: response.status,
        rawText,
        secrets,
        cloudWave: useCloudWave,
      });

      lastStatus = response.status;
      lastPreview = parsed.safePreview || '';

      if (parsed.ok) {
        const log = appendSmsLog({
          to: normalizedTo,
          recipientName: params.recipientName,
          message: logMessage,
          type: params.type,
          status: 'sent',
          httpStatus: response.status,
          providerResponse: lastPreview || undefined,
          attempts: attempt,
        });
        return {
          ok: true,
          status: response.status,
          providerResponse: lastPreview,
          attempts: attempt,
          log,
        };
      }

      lastError = parsed.error || `HTTP ${response.status} error from SMS gateway.`;
      // Retry only transient gateway statuses (408, 429, 5xx)
      if (!isTransientSmsHttpStatus(response.status) || attempt === maxAttempts) {
        const log = appendSmsLog({
          to: normalizedTo,
          recipientName: params.recipientName,
          message: logMessage,
          type: params.type,
          status: 'failed',
          httpStatus: response.status,
          providerResponse: lastPreview || undefined,
          error: lastError,
          attempts: attempt,
        });
        return {
          ok: false,
          status: response.status,
          error: lastError,
          providerResponse: lastPreview,
          attempts: attempt,
          log,
        };
      }
    } catch (err) {
      lastStatus = undefined;
      lastPreview = '';
      lastError =
        err instanceof Error
          ? redactSmsSecrets(err.message, secrets).slice(0, 220)
          : 'Could not reach SMS gateway.';
      if (attempt === maxAttempts) {
        const log = appendSmsLog({
          to: normalizedTo,
          recipientName: params.recipientName,
          message: logMessage,
          type: params.type,
          status: 'failed',
          error: lastError,
          attempts: attempt,
        });
        return { ok: false, error: lastError, attempts: attempt, log };
      }
    }

    await waitMs(retryDelaysMs[attempt - 1] ?? 1000);
  }

  const fallbackLog = appendSmsLog({
    to: normalizedTo,
    recipientName: params.recipientName,
    message: logMessage,
    type: params.type,
    status: 'failed',
    httpStatus: lastStatus,
    providerResponse: lastPreview || undefined,
    error: lastError,
    attempts: maxAttempts,
  });
  return {
    ok: false,
    status: lastStatus,
    error: lastError,
    providerResponse: lastPreview,
    attempts: maxAttempts,
    log: fallbackLog,
  };
}

async function dispatchCampaignViaEndpoint(params: {
  endpointUrl: string;
  title: string;
  message: string;
  recipients: Array<{ to: string; name?: string }>;
  type?: SmsLogType;
}): Promise<{ ok: boolean; status?: number; error?: string; providerResponse?: string; finalMessage: string }> {
  const eff = getEffectiveSmsConfig();
  const finalMessage = appendSmsFooterToMessage(params.message, eff.smsFooter, params.type);
  const secrets = [eff.apiKey, eff.apiSecret].filter(Boolean);
  const useCloudWave = isCloudWaveEndpoint(params.endpointUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain, */*',
  };

  const numbers = params.recipients.map((r) => normalizeSmsPhone(r.to, useCloudWave));
  let bodyPayload: Record<string, unknown>;

  if (useCloudWave) {
    if (!eff.apiSecret) {
      return {
        ok: false,
        error:
          'CloudWave BD API Secret is missing. Open SMS Settings, paste your API Secret, and click Save.',
        finalMessage,
      };
    }
    headers['X-Api-Key'] = eff.apiKey;
    headers['X-Api-Secret'] = eff.apiSecret;
    bodyPayload = {
      message: finalMessage,
      to: numbers,
      campaign: params.title,
      allow_duplicates: false,
    };
    if (eff.senderId) {
      bodyPayload.sender_id = eff.senderId;
    }
  } else {
    if (eff.authMode === 'bearer' || eff.authMode === 'both') {
      headers.Authorization = `Bearer ${eff.apiKey}`;
    }
    bodyPayload = {
      title: params.title,
      name: params.title,
      recipients: numbers,
      numbers,
      to: numbers,
      message: finalMessage,
      text: finalMessage,
    };
    if (eff.senderId) {
      bodyPayload.sender_id = eff.senderId;
      bodyPayload.senderid = eff.senderId;
      bodyPayload.from = eff.senderId;
    }
    if (eff.authMode === 'api_key' || eff.authMode === 'both') {
      bodyPayload.api_key = eff.apiKey;
    }
  }

  try {
    const response = await fetch(params.endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(20000),
    });
    const rawText = await response.text().catch(() => '');
    const parsed = parseGatewayResponse({
      ok: response.ok,
      status: response.status,
      rawText,
      secrets,
      cloudWave: useCloudWave,
    });

    return {
      ok: parsed.ok,
      status: response.status,
      error: parsed.error,
      providerResponse: parsed.safePreview,
      finalMessage,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? redactSmsSecrets(err.message, secrets).slice(0, 220)
          : 'Failed to reach campaign endpoint.',
      finalMessage,
    };
  }
}

function resolveSessionSigningKey(): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return explicit;
  }

  const privateEnvSecret = [
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '',
    getConfiguredAdminPasscode(),
  ]
    .filter(Boolean)
    .join('|');
  if (privateEnvSecret) {
    return crypto
      .createHmac('sha256', privateEnvSecret)
      .update('campusledger-session-signing-v1')
      .digest('hex');
  }

  try {
    if (fs.existsSync(SESSION_KEY_FILE)) {
      const saved = fs.readFileSync(SESSION_KEY_FILE, 'utf8').trim();
      if (saved.length >= 32) {
        return saved;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_KEY_FILE, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SIGNING_KEY = resolveSessionSigningKey();

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header || typeof header !== 'string') return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_TTL_SECONDS}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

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
  phones: string[],
  rollNo?: number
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
    rollNo,
    name,
    status,
    phoneSalt,
    phoneHashes,
  };
}

function compactAlnumCode(val: string): string {
  return val.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function doesPhoneMatchStudentRecord(digits: string, student: StudentAuthRecord): boolean {
  const candidateHash = hashPhoneWithSalt(digits, student.phoneSalt);
  const tailHash =
    digits.length > 10
      ? hashPhoneWithSalt(digits.slice(-10), student.phoneSalt)
      : candidateHash;

  return student.phoneHashes.some((storedHash) => {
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
}> = [];

const INITIAL_SEED_TEACHERS: TeacherDirectoryRecord[] = [];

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

function loadMemoryState(): { state: CollegeState; hasSettingsUpdate: boolean } {
  const fallback = structuredClone(INITIAL_COLLEGE_STATE);
  try {
    if (!fs.existsSync(STATE_STORE_FILE)) {
      return { state: fallback, hasSettingsUpdate: false };
    }
    const raw = fs.readFileSync(STATE_STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      state?: Partial<CollegeState>;
      hasSettingsUpdate?: boolean;
    };
    const st = parsed?.state;
    if (
      !st ||
      !Array.isArray(st.classes) ||
      !Array.isArray(st.students) ||
      !Array.isArray(st.invoices) ||
      !Array.isArray(st.transactions) ||
      !Array.isArray(st.attendance) ||
      !st.settings
    ) {
      return { state: fallback, hasSettingsUpdate: false };
    }
    return {
      state: {
        classes: st.classes,
        students: st.students,
        teachers: Array.isArray(st.teachers) ? st.teachers : fallback.teachers,
        invoices: st.invoices,
        transactions: st.transactions,
        attendance: st.attendance,
        feeRules: Array.isArray(st.feeRules) ? st.feeRules : fallback.feeRules,
        customFeeHeads: Array.isArray(st.customFeeHeads)
          ? st.customFeeHeads
          : fallback.customFeeHeads,
        exams: Array.isArray(st.exams) ? st.exams : fallback.exams,
        questionPapers: Array.isArray(st.questionPapers)
          ? st.questionPapers
          : fallback.questionPapers ?? [],
        settings: {
          ...fallback.settings,
          ...st.settings,
        },
      },
      hasSettingsUpdate: Boolean(parsed.hasSettingsUpdate),
    };
  } catch {
    return { state: fallback, hasSettingsUpdate: false };
  }
}

const authStore: ServerAuthStore = loadAuthStore();
const initialMemoryBundle = loadMemoryState();
let memoryCollegeState: CollegeState = initialMemoryBundle.state;
let hasMemorySettingsUpdate = initialMemoryBundle.hasSettingsUpdate;

let authPersistTimer: NodeJS.Timeout | null = null;
function persistAuthStore(): void {
  if (authPersistTimer) clearTimeout(authPersistTimer);
  authPersistTimer = setTimeout(() => {
    authPersistTimer = null;
    void fs.promises
      .writeFile(AUTH_STORE_FILE, JSON.stringify(authStore), { mode: 0o600 })
      .catch(() => undefined);
  }, 200);
}

let statePersistTimer: NodeJS.Timeout | null = null;
function persistMemoryState(): void {
  if (statePersistTimer) clearTimeout(statePersistTimer);
  statePersistTimer = setTimeout(() => {
    statePersistTimer = null;
    void fs.promises
      .writeFile(
        STATE_STORE_FILE,
        JSON.stringify({
          state: memoryCollegeState,
          hasSettingsUpdate: hasMemorySettingsUpdate,
        }),
        { mode: 0o600 }
      )
      .catch(() => undefined);
  }, 250);
}

let serverSyncVersion = Date.now();
let serverBrandingVersion = Date.now();
let cachedDbStamp: { stamp: string; brandingStamp: string; expiresAt: number } | null = null;
const syncSseClients = new Set<Response>();

function applyNoCacheHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

function broadcastSyncEvent(scope: 'state' | 'branding' | 'both'): void {
  if (syncSseClients.size === 0) return;
  const payload = JSON.stringify({
    version: serverSyncVersion,
    brandingVersion: serverBrandingVersion,
    scope,
    at: Date.now(),
  });
  const frame = `event: sync\ndata: ${payload}\n\n`;
  for (const clientRes of Array.from(syncSseClients)) {
    try {
      if (clientRes.writableEnded || clientRes.destroyed) {
        syncSseClients.delete(clientRes);
        continue;
      }
      clientRes.write(frame);
    } catch {
      syncSseClients.delete(clientRes);
    }
  }
}

function invalidateReadCaches(scope: 'state' | 'branding' | 'both' = 'both'): void {
  cachedDbStamp = null;
  serverSyncVersion += 1;
  if (scope === 'branding' || scope === 'both') {
    serverBrandingVersion += 1;
  }
  broadcastSyncEvent(scope);
}

function syncMemoryDirectoryFromState(state: CollegeState): void {
  if (Array.isArray(state.students)) {
    const nextStudents: Record<string, StudentAuthRecord> = {};
    for (const s of state.students) {
      const rec = buildStudentPhoneRecord(
        s.id,
        s.studentCode,
        s.name,
        s.status,
        [s.phone, s.guardianPhone],
        s.rollNo
      );
      nextStudents[rec.studentCode] = rec;
    }
    authStore.studentDirectory = nextStudents;
  }

  if (Array.isArray(state.teachers)) {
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
  if (isSupabaseConfigured()) {
    const dir = await fetchAuthDirectoryFromSupabase();
    if (dir) {
      if (
        dir.studentsOk &&
        (dir.students.length > 0 ||
          memoryCollegeState.students.length === 0 ||
          Object.keys(authStore.studentDirectory).length === 0)
      ) {
        const nextStudents: Record<string, StudentAuthRecord> = {};
        for (const s of dir.students) {
          const rec = buildStudentPhoneRecord(
            s.id,
            s.studentCode,
            s.name,
            s.status,
            [s.phone, s.guardianPhone],
            s.rollNo
          );
          nextStudents[rec.studentCode] = rec;
        }
        authStore.studentDirectory = nextStudents;
        persistAuthStore();
      }

      if (dir.teachersOk && (dir.teachers.length > 0 || Object.keys(authStore.teacherDirectory).length === 0)) {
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
  }

  // Ensure all memoryCollegeState students are present in authStore.studentDirectory
  for (const ms of memoryCollegeState.students) {
    const norm = normalizeCode(ms.studentCode);
    if (!authStore.studentDirectory[norm]) {
      authStore.studentDirectory[norm] = buildStudentPhoneRecord(
        ms.id,
        ms.studentCode,
        ms.name,
        ms.status,
        [ms.phone, ms.guardianPhone],
        ms.rollNo
      );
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

function scopeNoticesForRole(
  notices: ScrollingNotice[] | undefined,
  role: UserRole
): ScrollingNotice[] {
  const list = Array.isArray(notices) ? notices : [];
  if (role === 'admin') return list;
  const todayStr = new Date().toISOString().slice(0, 10);
  return list.filter((notice) => {
    if (!notice || !notice.isActive) return false;
    if (notice.expiresAt && notice.expiresAt < todayStr) return false;
    if (role === 'teacher') {
      return notice.target === 'teacher' || notice.target === 'both';
    }
    if (role === 'student') {
      return notice.target === 'student' || notice.target === 'both';
    }
    return false;
  });
}

function scopeCollegeStateForRole(
  fullState: CollegeState,
  authUser: SessionPayload
): CollegeState {
  if (authUser.role === 'admin') {
    return {
      ...fullState,
      settings: {
        ...fullState.settings,
        notices: scopeNoticesForRole(fullState.settings.notices, 'admin'),
      },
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
      settings: {
        ...fullState.settings,
        notices: scopeNoticesForRole(fullState.settings.notices, 'teacher'),
      },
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
    settings: {
      ...fullState.settings,
      notices: scopeNoticesForRole(fullState.settings.notices, 'student'),
    },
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
  let token = '';
  if (header && header.startsWith('Bearer ')) {
    token = header.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req);
    token = cookies[SESSION_COOKIE_NAME] ?? '';
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const payload = verifySessionToken(token);
  const effectiveSid = payload ? deriveEffectiveSid(token, payload.sid) : '';
  if (!payload || isSessionRevoked(effectiveSid)) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  if (!securityDataLoaded) {
    void ensureSecurityDataLoaded();
  }
  const did = ensureDeviceCookie(req, res);
  touchActiveSession(
    effectiveSid,
    req,
    {
      id: payload.sub,
      role: payload.role,
      code: payload.code,
      name: payload.name,
      exp: payload.exp,
    },
    did
  );
  req.authUser = { ...payload, sid: effectiveSid };
  req.authToken = token;
  req.deviceId = did;
  next();
}

function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  checkAdminIpAllowlist(req, res, () => {
    requireAuth(req, res, () => {
      if (req.authUser?.role !== 'admin') {
        res.status(403).json({ error: 'Admin access required for this operation.' });
        return;
      }
      next();
    });
  });
}

export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  // Load persisted blocked IPs, blocked devices, revoked sessions & login history on boot
  void ensureSecurityDataLoaded();

  // Security Firewall, Strict CSP/Clickjacking/MIME Headers & Strict CORS
  app.use(applySecurityHeaders);
  app.use(enforceStrictCors);
  app.use(wafMiddleware);

  // Global DDoS / Rate Limit Shield + CSRF Origin Verification for /api routes
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/sync/events') {
      next();
      return;
    }
    globalApiRateLimiter(req, res, () => {
      verifyCookieCsrfOrigin(req, res, next);
    });
  });

  // Strict per-route body size limits (15mb only for image/state sync routes, 256kb everywhere else)
  const bulkJsonParser = express.json({ limit: '15mb' });
  const strictJsonParser = express.json({ limit: '256kb' });
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const isBulkRoute =
      req.path === '/college/state' ||
      req.path === '/college/website-config' ||
      (req.path.startsWith('/students/') && req.path.endsWith('/face'));
    const parser = isBulkRoute ? bulkJsonParser : strictJsonParser;
    parser(req, res, (err) => {
      if (err) {
        const status = (err as { status?: number }).status === 413 ? 413 : 400;
        res.status(status).json({
          error:
            status === 413
              ? 'Request payload exceeds the allowed size limit.'
              : 'Invalid JSON request payload.',
        });
        return;
      }
      wafBodyInspector(req, res, next);
    });
  });

  // Gzip compression for large JSON API payloads (>= 4 KB) to cut network transfer 65-80%
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/sync/events') {
      next();
      return;
    }
    const accept = String(req.headers['accept-encoding'] ?? '');
    if (!accept.includes('gzip')) {
      next();
      return;
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.headersSent) return res;
      let serialized: string;
      try {
        serialized = JSON.stringify(body);
      } catch {
        return origJson(body);
      }
      if (!serialized || serialized.length < 4096) {
        return origJson(body);
      }
      zlib.gzip(Buffer.from(serialized, 'utf8'), (err, compressed) => {
        if (err || res.headersSent) {
          origJson(body);
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.end(compressed);
      });
      return res;
    }) as Response['json'];
    next();
  });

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
  app.post('/api/auth/admin/setup', checkAdminIpAllowlist, authRateLimiter, async (req: Request, res: Response) => {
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
    const did = ensureDeviceCookie(req, res);
    const sid = registerActiveSession(req, user, SESSION_TTL_MS, did);
    const token = signSessionToken({
      sub: user.id,
      role: user.role,
      code: user.code,
      name: user.name,
      sid,
    });

    setSessionCookie(req, res, token);
    res.json({ token, user });
  });

  // Admin Login
  app.post('/api/auth/login/admin', checkAdminIpAllowlist, authRateLimiter, async (req: Request, res: Response) => {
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
      recordFailedLogin(req, 'admin', 'ADMIN', 'Invalid Admin password');
      res.status(401).json({ error: 'Invalid Admin password.' });
      return;
    }

    const user = {
      role: 'admin' as const,
      id: 'admin',
      code: 'ADMIN',
      name: 'Campus Administrator',
    };
    const did = ensureDeviceCookie(req, res);
    const sid = registerActiveSession(req, user, SESSION_TTL_MS, did);
    const token = signSessionToken({
      sub: user.id,
      role: user.role,
      code: user.code,
      name: user.name,
      sid,
    });

    setSessionCookie(req, res, token);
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
  app.post('/api/auth/login/teacher', authRateLimiter, async (req: Request, res: Response) => {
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
      recordFailedLogin(req, 'teacher', staffCode, 'Incorrect Staff ID or password');
      res.status(401).json({ error: 'Incorrect Staff ID or password.' });
      return;
    }

    const user = {
      role: 'teacher' as const,
      id: teacher.id,
      code: teacher.teacherCode,
      name: teacher.name,
    };
    const did = ensureDeviceCookie(req, res);
    const sid = registerActiveSession(req, user, SESSION_TTL_MS, did);
    const token = signSessionToken({
      sub: user.id,
      role: user.role,
      code: user.code,
      name: user.name,
      sid,
    });

    setSessionCookie(req, res, token);
    res.json({ token, user });
  });

  // Student Login (Student ID or Roll No + Registered Phone Number)
  app.post('/api/auth/login/student', authRateLimiter, async (req: Request, res: Response) => {
    await refreshAuthFromSupabase();
    const rawStudentId =
      typeof req.body?.studentId === 'string' ? req.body.studentId : '';
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';

    const studentCode = normalizeCode(rawStudentId);
    const compactInput = compactAlnumCode(rawStudentId);
    const digits = normalizePhoneDigits(rawPhone);

    if (!studentCode || digits.length < 6) {
      res.status(400).json({
        error: 'Please enter a valid Student ID and registered Phone Number.',
      });
      return;
    }

    // Also include any students currently in memoryCollegeState if not in authStore yet
    for (const ms of memoryCollegeState.students) {
      const norm = normalizeCode(ms.studentCode);
      if (!authStore.studentDirectory[norm]) {
        authStore.studentDirectory[norm] = buildStudentPhoneRecord(
          ms.id,
          ms.studentCode,
          ms.name,
          ms.status,
          [ms.phone, ms.guardianPhone],
          ms.rollNo
        );
      }
    }

    const candidates: StudentAuthRecord[] = [];
    const seenIds = new Set<string>();
    const pushCandidate = (rec: StudentAuthRecord | undefined) => {
      if (!rec || seenIds.has(rec.id)) return;
      seenIds.add(rec.id);
      candidates.push(rec);
    };

    pushCandidate(authStore.studentDirectory[studentCode]);

    if (candidates.length === 0) {
      for (const rec of Object.values(authStore.studentDirectory)) {
        if (
          normalizeCode(rec.studentCode) === studentCode ||
          compactAlnumCode(rec.studentCode) === compactInput
        ) {
          pushCandidate(rec);
        }
      }
    }

    if (candidates.length === 0 && /^\d+$/.test(rawStudentId.trim())) {
      const rollNum = Number(rawStudentId.trim());
      for (const rec of Object.values(authStore.studentDirectory)) {
        if (rec.rollNo === rollNum) {
          pushCandidate(rec);
        }
      }
    }

    if (candidates.length === 0 && isSupabaseConfigured()) {
      const directMatches = await findStudentsForLoginInSupabase(rawStudentId);
      for (const directStudent of directMatches) {
        const rec = buildStudentPhoneRecord(
          directStudent.id,
          directStudent.studentCode,
          directStudent.name,
          directStudent.status,
          [directStudent.phone, directStudent.guardianPhone],
          directStudent.rollNo
        );
        authStore.studentDirectory[rec.studentCode] = rec;
        pushCandidate(rec);
      }
      if (directMatches.length > 0) {
        persistAuthStore();
      }
    }

    if (candidates.length === 0) {
      res.status(401).json({
        error: 'Student ID not found. Please check your Student ID (e.g. CL-2026-101).',
      });
      return;
    }

    const activeCandidates = candidates.filter((c) => c.status === 'active');
    if (activeCandidates.length === 0) {
      res.status(401).json({
        error: 'This student account is inactive or graduated. Please contact the office.',
      });
      return;
    }

    const matchedStudent = activeCandidates.find((c) =>
      doesPhoneMatchStudentRecord(digits, c)
    );

    if (!matchedStudent) {
      recordFailedLogin(req, 'student', studentCode, 'Phone mismatch for Student ID');
      res.status(401).json({
        error: 'Phone number does not match this Student ID.',
      });
      return;
    }

    const user = {
      role: 'student' as const,
      id: matchedStudent.id,
      code: matchedStudent.studentCode,
      name: matchedStudent.name,
    };
    const did = ensureDeviceCookie(req, res);
    const sid = registerActiveSession(req, user, SESSION_TTL_MS, did);
    const token = signSessionToken({
      sub: user.id,
      role: user.role,
      code: user.code,
      name: user.name,
      sid,
    });

    setSessionCookie(req, res, token);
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
      invalidateReadCaches('state');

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
        invalidateReadCaches('state');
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

      if (Array.isArray(req.body?.students)) {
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
            ],
            typeof s.rollNo === 'number' ? s.rollNo : undefined
          );
          nextStudents[rec.studentCode] = rec;
        }
        authStore.studentDirectory = nextStudents;
      }

      if (Array.isArray(req.body?.teachers)) {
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

  // Verify & restore current session (Bearer token or HttpOnly session cookie)
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = req.authUser!;
    res.json({
      token: req.authToken,
      user: {
        role: authUser.role,
        id: authUser.sub,
        code: authUser.code,
        name: authUser.name,
      },
    });
  });

  // Explicit Sign Out revokes active session & clears the HttpOnly session cookie
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authHeader = req.headers.authorization;
    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice('Bearer '.length).trim();
    } else {
      token = parseCookies(req)[SESSION_COOKIE_NAME] ?? '';
    }
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        markSessionLogout(deriveEffectiveSid(token, payload.sid), req);
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Live SSE sync stream for instant cross-device updates (connection-capped against DDoS)
  app.get('/api/sync/events', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!tryAcquireSseSlot(ip, 10, 200)) {
      res.status(429).json({ error: 'Too many live sync connections.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    syncSseClients.add(res);
    const hello = JSON.stringify({
      version: serverSyncVersion,
      brandingVersion: serverBrandingVersion,
      scope: 'init',
      at: Date.now(),
    });
    res.write(`event: sync\ndata: ${hello}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        if (!res.writableEnded && !res.destroyed) {
          res.write(': keepalive\n\n');
        }
      } catch {
        clearInterval(keepAlive);
        syncSseClients.delete(res);
        releaseSseSlot(ip);
      }
    }, 25_000);

    let released = false;
    req.on('close', () => {
      clearInterval(keepAlive);
      syncSseClients.delete(res);
      if (!released) {
        released = true;
        releaseSseSlot(ip);
      }
    });
  });

  // Lightweight cross-device / multi-worker database version check
  app.get('/api/sync/version', async (_req: Request, res: Response) => {
    applyNoCacheHeaders(res);
    let dbStamp: string | null = null;
    let brandingStamp: string | null = null;

    if (isSupabaseConfigured()) {
      if (cachedDbStamp && Date.now() < cachedDbStamp.expiresAt) {
        dbStamp = cachedDbStamp.stamp;
        brandingStamp = cachedDbStamp.brandingStamp;
      } else {
        const freshStamp = await fetchDatabaseSyncStampFromSupabase();
        if (freshStamp) {
          dbStamp = freshStamp.stamp;
          brandingStamp = freshStamp.brandingStamp;
          cachedDbStamp = {
            stamp: freshStamp.stamp,
            brandingStamp: freshStamp.brandingStamp,
            expiresAt: Date.now() + 1200,
          };
        }
      }
    }

    res.json({
      version: serverSyncVersion,
      brandingVersion: serverBrandingVersion,
      dbStamp,
      brandingStamp,
    });
  });

  // Public non-sensitive college branding, website config, public faculty/exam schedule & notices (always live)
  app.get('/api/college/branding', async (_req: Request, res: Response) => {
    applyNoCacheHeaders(res);

    const [remoteBranding, remotePublicData] = await Promise.all([
      fetchBrandingFromSupabase(),
      fetchPublicWebsiteDataFromSupabase(),
    ]);

    const buildMemoryPublicData = (): PublicWebsiteData => {
      const activeTeachers = memoryCollegeState.teachers
        .filter((t) => t.status === 'active')
        .map((t) => ({
          id: t.id,
          name: t.name,
          designation: t.designation,
          department: t.department,
          subject: t.subject,
          photoUrl: t.photoUrl,
        }));
      const classNames = memoryCollegeState.classes.map((c) => c.name).filter(Boolean);
      const exams = memoryCollegeState.exams.slice(0, 6).map((ex) => ({
        id: ex.id,
        name: ex.name,
        academicYear: ex.academicYear,
        subjects: ex.subjects.map((sub) => ({
          id: sub.id,
          subjectName: sub.subjectName,
          examDate: sub.examDate,
          startTime: sub.startTime,
          endTime: sub.endTime,
        })),
      }));
      return {
        studentCount: memoryCollegeState.students.filter((s) => s.status === 'active').length,
        teacherCount: activeTeachers.length,
        classCount: classNames.length,
        teachers: activeTeachers,
        exams,
        classNames,
      };
    };

    const publicData = remotePublicData ?? buildMemoryPublicData();

    let responsePayload: unknown;
    if (remoteBranding) {
      const fallbackWebsiteConfig =
        hasMemorySettingsUpdate && memoryCollegeState.settings.websiteConfig
          ? memoryCollegeState.settings.websiteConfig
          : undefined;
      const resolvedNotices = scopeNoticesForRole(
        remoteBranding.notices ?? memoryCollegeState.settings.notices,
        'student'
      );
      responsePayload = {
        source: 'supabase',
        collegeName: remoteBranding.collegeName,
        collegeSubtitle: remoteBranding.collegeSubtitle,
        eiinCode: remoteBranding.eiinCode,
        academicSession: remoteBranding.academicSession,
        address: remoteBranding.address,
        phone: remoteBranding.phone,
        email: remoteBranding.email,
        website: remoteBranding.website,
        logoUrl: remoteBranding.logoUrl,
        principalName: remoteBranding.principalName ?? memoryCollegeState.settings.principalName,
        notices: resolvedNotices,
        websiteConfig: remoteBranding.websiteConfig ?? fallbackWebsiteConfig,
        publicData,
      };
    } else if (hasMemorySettingsUpdate) {
      const base = memoryCollegeState.settings;
      responsePayload = {
        source: 'memory',
        collegeName: base.collegeName,
        collegeSubtitle: base.collegeSubtitle,
        eiinCode: base.eiinCode,
        academicSession: base.academicSession,
        address: base.address,
        phone: base.phone,
        email: base.email,
        website: base.website,
        logoUrl: base.logoUrl,
        principalName: base.principalName,
        notices: scopeNoticesForRole(base.notices, 'student'),
        websiteConfig: base.websiteConfig,
        publicData,
      };
    } else {
      responsePayload = { source: 'default', publicData };
    }

    res.json(responsePayload);
  });

  // Step 1: Send 5-minute SMS OTP for Online Admission Inquiry verification
  app.post('/api/public/admission-inquiry/send-otp', publicFormRateLimiter, async (req: Request, res: Response) => {
    const studentName =
      typeof req.body?.studentName === 'string' ? req.body.studentName.trim().slice(0, 120) : '';
    const guardianName =
      typeof req.body?.guardianName === 'string' ? req.body.guardianName.trim().slice(0, 120) : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 40) : '';
    const applyingClass =
      typeof req.body?.applyingClass === 'string' ? req.body.applyingClass.trim().slice(0, 80) : '';
    const previousSchool =
      typeof req.body?.previousSchool === 'string' ? req.body.previousSchool.trim().slice(0, 150) : '';
    const message =
      typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 500) : '';

    if (!studentName || !guardianName || phone.replace(/\D/g, '').length < 8 || !applyingClass) {
      res.status(400).json({
        error: 'Please enter Student Name, Guardian Name, valid Mobile Number, and Applying Class.',
      });
      return;
    }

    await ensureSmsStoreLoaded();
    const eff = getEffectiveSmsConfig();
    const requiresSecret = isCloudWaveEndpoint(eff.endpointUrl);
    const gatewayReady = Boolean(
      eff.apiKey && eff.endpointUrl && (!requiresSecret || eff.apiSecret)
    );
    if (!gatewayReady) {
      res.status(503).json({
        error:
          'SMS verification service is not configured yet. Please contact the campus office or ask Admin to configure SMS Settings.',
      });
      return;
    }

    const useCloudWave = isCloudWaveEndpoint(eff.endpointUrl);
    const normalizedPhone = normalizeSmsPhone(phone, useCloudWave);
    await ensureAdmissionOtpsLoaded();
    const throttle = getOtpPhoneThrottle(normalizedPhone);
    if (!throttle.allowed) {
      res.status(429).json({
        error: throttle.error,
        retryAfterSeconds: throttle.retryAfterSec,
      });
      return;
    }

    const currentBranding = await fetchBrandingFromSupabase().catch(() => null);
    const schoolName =
      eff.smsFooter.trim() ||
      memoryCollegeState.settings.collegeName ||
      currentBranding?.collegeName ||
      'Our School';

    const otp = crypto.randomInt(100000, 1000000).toString();
    const salt = crypto.randomBytes(16).toString('hex');
    const otpHash = hashAdmissionOtp(salt, otp);
    const now = Date.now();
    const expiresAt = now + ADMISSION_OTP_TTL_MS;
    const resendAvailableAt = now + ADMISSION_OTP_RESEND_COOLDOWN_MS;
    const otpId = `otp_${now.toString(36)}_${crypto.randomBytes(6).toString('hex')}`;

    const smsBody = `Your online admission verification OTP for ${schoolName} is ${otp}. Valid for 5 minutes. Do not share this code.`;
    const maskedSmsLog = `Your online admission verification OTP for ${schoolName} is ******. Valid for 5 minutes.`;

    const smsRes = await dispatchSingleSms({
      to: phone,
      message: smsBody,
      logMessage: maskedSmsLog,
      type: 'admission',
      recipientName: studentName,
    });

    if (!smsRes.ok) {
      res.status(502).json({
        error:
          smsRes.error || 'Could not send verification OTP SMS. Please check your phone number and try again.',
      });
      return;
    }

    recordOtpPhoneHit(normalizedPhone);
    // Replace any previous pending OTP challenge for the same phone number
    admissionOtpStore = admissionOtpStore.filter((rec) => rec.normalizedPhone !== normalizedPhone);
    admissionOtpStore.unshift({
      otpId,
      phone,
      normalizedPhone,
      salt,
      otpHash,
      attempts: 0,
      createdAt: now,
      expiresAt,
      resendAvailableAt,
      consumed: false,
      payload: {
        studentName,
        guardianName,
        phone,
        applyingClass,
        previousSchool,
        message,
      },
    });
    await persistAdmissionOtps();

    res.json({
      ok: true,
      otpId,
      maskedPhone: maskPhoneForOtpDisplay(phone),
      expiresAt: new Date(expiresAt).toISOString(),
      expiresInSeconds: Math.floor(ADMISSION_OTP_TTL_MS / 1000),
      resendCooldownSeconds: Math.floor(ADMISSION_OTP_RESEND_COOLDOWN_MS / 1000),
    });
  });

  // Step 2: Verify 5-minute SMS OTP from database, then save Online Admission Inquiry & send confirmation SMS
  app.post('/api/public/admission-inquiry/verify-otp', publicFormRateLimiter, async (req: Request, res: Response) => {
    const otpId = typeof req.body?.otpId === 'string' ? req.body.otpId.trim().slice(0, 80) : '';
    const rawOtp = normalizeOtpDigits(req.body?.otp);

    if (!otpId || !/^\d{6}$/.test(rawOtp)) {
      res.status(400).json({ error: 'Please enter the 6-digit OTP code sent to your phone.' });
      return;
    }

    await ensureAdmissionOtpsLoaded();
    let idx = admissionOtpStore.findIndex((rec) => rec.otpId === otpId);
    if (idx === -1) {
      // Force reload once in case another instance saved the OTP
      await ensureAdmissionOtpsLoaded(true);
      idx = admissionOtpStore.findIndex((rec) => rec.otpId === otpId);
    }

    if (idx === -1) {
      res.status(400).json({
        code: 'OTP_NOT_FOUND',
        error: 'OTP expired or invalid. Please wait for resend timer and request a new OTP.',
      });
      return;
    }

    const challenge = admissionOtpStore[idx];
    const now = Date.now();
    if (challenge.consumed) {
      res.status(400).json({
        code: 'OTP_USED',
        error: 'This OTP has already been used.',
      });
      return;
    }

    if (now > challenge.expiresAt) {
      const waitSec = challenge.resendAvailableAt
        ? Math.max(0, Math.ceil((challenge.resendAvailableAt - now) / 1000))
        : 0;
      res.status(400).json({
        code: 'OTP_EXPIRED',
        retryAfterSeconds: waitSec,
        error:
          waitSec > 0
            ? `OTP has expired (5-minute limit). You can request a new OTP in ${formatWaitDuration(waitSec)}.`
            : 'OTP has expired (5-minute limit). Please click Resend OTP to get a new code.',
      });
      return;
    }

    if (challenge.attempts >= ADMISSION_OTP_MAX_ATTEMPTS) {
      const waitSec = challenge.resendAvailableAt
        ? Math.max(0, Math.ceil((challenge.resendAvailableAt - now) / 1000))
        : 0;
      challenge.consumed = true;
      await persistAdmissionOtps();
      res.status(400).json({
        code: 'OTP_LOCKED',
        retryAfterSeconds: waitSec,
        error:
          waitSec > 0
            ? `Too many wrong OTP attempts. Please request a new OTP after ${formatWaitDuration(waitSec)}.`
            : 'Too many wrong OTP attempts. Please request a new verification OTP.',
      });
      return;
    }

    const matches = verifyAdmissionOtpHash(challenge.salt, challenge.otpHash, rawOtp);
    if (!matches) {
      challenge.attempts += 1;
      const remaining = Math.max(0, ADMISSION_OTP_MAX_ATTEMPTS - challenge.attempts);
      if (remaining === 0) {
        const waitSec = challenge.resendAvailableAt
          ? Math.max(0, Math.ceil((challenge.resendAvailableAt - now) / 1000))
          : 0;
        challenge.consumed = true;
        await persistAdmissionOtps();
        res.status(400).json({
          code: 'OTP_LOCKED',
          retryAfterSeconds: waitSec,
          error:
            waitSec > 0
              ? `Too many wrong OTP attempts. Please request a new OTP after ${formatWaitDuration(waitSec)}.`
              : 'Too many wrong OTP attempts. Please request a new verification OTP.',
        });
        return;
      }
      await persistAdmissionOtps();
      res.status(400).json({
        code: 'OTP_INVALID',
        remainingAttempts: remaining,
        error: `Invalid OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      });
      return;
    }

    // Valid OTP — mark consumed immediately (single-use) while retaining cooldown timestamp until resendAvailableAt
    const verifiedPayload = challenge.payload;
    challenge.consumed = true;
    challenge.expiresAt = Math.min(challenge.expiresAt, now);
    await persistAdmissionOtps();

    const verifiedAt = new Date(now).toISOString();
    const inquiry: WebsiteAdmissionInquiry = {
      id: `inq_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      studentName: verifiedPayload.studentName,
      guardianName: verifiedPayload.guardianName,
      phone: verifiedPayload.phone,
      applyingClass: verifiedPayload.applyingClass,
      previousSchool: verifiedPayload.previousSchool || undefined,
      message: verifiedPayload.message || undefined,
      createdAt: verifiedAt,
      status: 'new',
      phoneVerified: true,
      verifiedAt,
    };

    const currentBranding = await fetchBrandingFromSupabase();
    const baseConfig = resolveWebsiteConfig({
      ...memoryCollegeState.settings,
      ...(currentBranding ?? {}),
      websiteConfig:
        currentBranding?.websiteConfig ?? memoryCollegeState.settings.websiteConfig,
    });

    const nextConfig = {
      ...baseConfig,
      inquiries: [inquiry, ...(baseConfig.inquiries ?? [])].slice(0, 100),
    };

    memoryCollegeState = {
      ...memoryCollegeState,
      settings: {
        ...memoryCollegeState.settings,
        websiteConfig: nextConfig,
      },
    };
    hasMemorySettingsUpdate = true;
    persistMemoryState();

    if (isSupabaseConfigured()) {
      await saveWebsiteConfigInSupabase(nextConfig, memoryCollegeState.settings.collegeName);
    }

    invalidateReadCaches('both');

    // Send confirmation SMS after OTP verification (never blocks inquiry save)
    let smsSent = false;
    try {
      await ensureSmsStoreLoaded();
      const eff = getEffectiveSmsConfig();
      const requiresSecret = isCloudWaveEndpoint(eff.endpointUrl);
      const gatewayReady = Boolean(
        eff.apiKey && eff.endpointUrl && (!requiresSecret || eff.apiSecret)
      );
      if (eff.autoAdmissionSmsEnabled && gatewayReady) {
        const useCloudWave = isCloudWaveEndpoint(eff.endpointUrl);
        const normalizedPhone = normalizeSmsPhone(verifiedPayload.phone, useCloudWave);
        const twoMinAgo = Date.now() - 2 * 60 * 1000;
        const recentlySent = smsStore.logs.some(
          (entry) =>
            entry.type === 'admission' &&
            entry.status === 'sent' &&
            !/verification OTP/i.test(entry.message || '') &&
            normalizeSmsPhone(entry.to, useCloudWave) === normalizedPhone &&
            Date.parse(entry.createdAt) >= twoMinAgo
        );
        if (!recentlySent) {
          const dt = new Date();
          const dateStr = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Dhaka',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }).format(dt);
          const timeStr = new Intl.DateTimeFormat('en-US', {
            timeZone: 'Asia/Dhaka',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          }).format(dt);
          const refId = inquiry.id.slice(-6).toUpperCase();
          const schoolName =
            eff.smsFooter.trim() ||
            memoryCollegeState.settings.collegeName ||
            currentBranding?.collegeName ||
            'Our School';
          const tpl = eff.admissionTemplate.trim() || DEFAULT_ADMISSION_SMS_TEMPLATE;
          let msg = tpl
            .replace(/\[Student Name\]/gi, verifiedPayload.studentName)
            .replace(/\[Guardian Name\]/gi, verifiedPayload.guardianName)
            .replace(/\[Class\]/gi, verifiedPayload.applyingClass)
            .replace(/\[Ref ID\]/gi, refId)
            .replace(/\[Date\]/gi, dateStr)
            .replace(/\[Time\]/gi, timeStr)
            .replace(/\[School Name\]/gi, schoolName);
          if (!/\[Time\]/i.test(tpl) && !msg.toLowerCase().includes(timeStr.toLowerCase())) {
            msg = `${msg.replace(/\.+$/, '')} (Time: ${timeStr}).`;
          }
          const smsRes = await dispatchSingleSms({
            to: verifiedPayload.phone,
            message: msg,
            type: 'admission',
            recipientName: verifiedPayload.studentName,
          });
          smsSent = smsRes.ok;
        }
      }
    } catch {
      // Never fail admission submission if confirmation SMS encounters an error
    }

    res.json({ ok: true, inquiry, smsSent });
  });

  // Legacy unverified direct submission blocked — OTP verification is mandatory
  app.post('/api/public/admission-inquiry', publicFormRateLimiter, (_req: Request, res: Response) => {
    res.status(400).json({
      code: 'OTP_REQUIRED',
      error: 'Phone OTP verification is required before submitting the online admission form.',
    });
  });

  // Admin: Fetch latest online admission inquiries directly from Supabase
  app.get(
    '/api/admin/admission-inquiries',
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response) => {
      applyNoCacheHeaders(res);
      const currentBranding = await fetchBrandingFromSupabase();
      const baseConfig = resolveWebsiteConfig({
        ...memoryCollegeState.settings,
        ...(currentBranding ?? {}),
        websiteConfig:
          currentBranding?.websiteConfig ?? memoryCollegeState.settings.websiteConfig,
      });
      res.json({ ok: true, inquiries: baseConfig.inquiries ?? [] });
    }
  );

  // Admin: Approve online admission inquiry with a visit date and send SMS notification
  app.post(
    '/api/admin/admission-inquiries/:id/approve',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const visitDate =
        typeof req.body?.visitDate === 'string' ? req.body.visitDate.trim() : '';
      const visitTime =
        typeof req.body?.visitTime === 'string' ? req.body.visitTime.trim().slice(0, 40) : '';
      const approvalNote =
        typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 220) : '';

      if (!id) {
        res.status(400).json({ error: 'Invalid inquiry ID.' });
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) {
        res.status(400).json({ error: 'Please select a valid college visit date.' });
        return;
      }

      const currentBranding = await fetchBrandingFromSupabase();
      const baseConfig = resolveWebsiteConfig({
        ...memoryCollegeState.settings,
        ...(currentBranding ?? {}),
        websiteConfig:
          currentBranding?.websiteConfig ?? memoryCollegeState.settings.websiteConfig,
      });
      const existingList = baseConfig.inquiries ?? [];
      const target = existingList.find((item) => item.id === id);
      if (!target) {
        res.status(404).json({ error: 'Admission application not found.' });
        return;
      }

      // Format visitDate nicely (e.g. 15 Jan 2027)
      const [yy, mm, dd] = visitDate.split('-').map(Number);
      const formattedVisitDate = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(new Date(Date.UTC(yy, mm - 1, dd, 6, 0, 0)));

      await ensureSmsStoreLoaded();
      const eff = getEffectiveSmsConfig();
      const refId = target.id.slice(-6).toUpperCase();
      const schoolName =
        eff.smsFooter.trim() ||
        memoryCollegeState.settings.collegeName ||
        currentBranding?.collegeName ||
        'our college';

      const timePart = visitTime ? ` at ${visitTime}` : '';
      const notePart = approvalNote ? ` Note: ${approvalNote}` : '';
      const message = `Congratulations ${target.guardianName}! Online admission application for ${target.studentName} (Class: ${target.applyingClass}, Ref: ${refId}) is APPROVED. Please visit ${schoolName} on ${formattedVisitDate}${timePart} to complete admission.${notePart}`;

      let smsSent = false;
      let smsError: string | undefined;
      try {
        const smsRes = await dispatchSingleSms({
          to: target.phone,
          message,
          type: 'admission',
          recipientName: target.studentName,
        });
        smsSent = smsRes.ok;
        smsError = smsRes.ok ? undefined : smsRes.error;
      } catch (err) {
        smsError = err instanceof Error ? err.message : 'SMS gateway error.';
      }

      const updatedInquiry: WebsiteAdmissionInquiry = {
        ...target,
        status: 'approved',
        approvedAt: new Date().toISOString(),
        visitDate,
        visitTime: visitTime || undefined,
        approvalNote: approvalNote || undefined,
        approvalSmsSent: smsSent,
      };
      const nextInquiries = existingList.map((item) => (item.id === id ? updatedInquiry : item));
      const nextConfig = {
        ...baseConfig,
        inquiries: nextInquiries,
      };

      memoryCollegeState = {
        ...memoryCollegeState,
        settings: {
          ...memoryCollegeState.settings,
          websiteConfig: nextConfig,
        },
      };
      hasMemorySettingsUpdate = true;
      persistMemoryState();

      if (isSupabaseConfigured()) {
        await saveWebsiteConfigInSupabase(nextConfig, memoryCollegeState.settings.collegeName);
      }

      invalidateReadCaches('both');
      res.json({
        ok: true,
        inquiry: updatedInquiry,
        inquiries: nextInquiries,
        smsSent,
        smsError,
      });
    }
  );

  // Admin: Mark online admission inquiry as reviewed
  app.post(
    '/api/admin/admission-inquiries/:id/review',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const currentBranding = await fetchBrandingFromSupabase();
      const baseConfig = resolveWebsiteConfig({
        ...memoryCollegeState.settings,
        ...(currentBranding ?? {}),
        websiteConfig:
          currentBranding?.websiteConfig ?? memoryCollegeState.settings.websiteConfig,
      });
      const existingList = baseConfig.inquiries ?? [];
      if (!existingList.some((item) => item.id === id)) {
        res.status(404).json({ error: 'Admission application not found.' });
        return;
      }
      const nextInquiries = existingList.map((item) =>
        item.id === id ? { ...item, status: 'reviewed' as const } : item
      );
      const nextConfig = { ...baseConfig, inquiries: nextInquiries };
      memoryCollegeState = {
        ...memoryCollegeState,
        settings: {
          ...memoryCollegeState.settings,
          websiteConfig: nextConfig,
        },
      };
      hasMemorySettingsUpdate = true;
      persistMemoryState();
      if (isSupabaseConfigured()) {
        await saveWebsiteConfigInSupabase(nextConfig, memoryCollegeState.settings.collegeName);
      }
      invalidateReadCaches('both');
      res.json({ ok: true, inquiries: nextInquiries });
    }
  );

  // Admin: Delete an online admission inquiry
  app.delete(
    '/api/admin/admission-inquiries/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const currentBranding = await fetchBrandingFromSupabase();
      const baseConfig = resolveWebsiteConfig({
        ...memoryCollegeState.settings,
        ...(currentBranding ?? {}),
        websiteConfig:
          currentBranding?.websiteConfig ?? memoryCollegeState.settings.websiteConfig,
      });
      const nextInquiries = (baseConfig.inquiries ?? []).filter((item) => item.id !== id);
      const nextConfig = { ...baseConfig, inquiries: nextInquiries };
      memoryCollegeState = {
        ...memoryCollegeState,
        settings: {
          ...memoryCollegeState.settings,
          websiteConfig: nextConfig,
        },
      };
      hasMemorySettingsUpdate = true;
      persistMemoryState();
      if (isSupabaseConfigured()) {
        await saveWebsiteConfigInSupabase(nextConfig, memoryCollegeState.settings.collegeName);
      }
      invalidateReadCaches('both');
      res.json({ ok: true, inquiries: nextInquiries });
    }
  );

  // =========================================================================
  // CERTIFICATES: Prottoyon Potro (Testimonial) & TC Paper (Transfer Cert)
  // =========================================================================
  let memoryCertificates: IssuedCertificateRecord[] = [];

  async function readLatestCertificates(): Promise<IssuedCertificateRecord[]> {
    if (isSupabaseConfigured()) {
      const loaded = await loadCertificatesFromSupabase();
      if (loaded.ok) {
        memoryCertificates = loaded.certificates as unknown as IssuedCertificateRecord[];
      }
    }
    return memoryCertificates;
  }

  function buildCertificateSmsMessage(
    cert: IssuedCertificateRecord,
    schoolName: string,
    timeStr: string
  ): string {
    const typeLabel =
      cert.type === 'tc' ? 'Transfer Certificate (TC)' : 'Prottoyon Potro (Testimonial)';
    const extra =
      cert.type === 'tc' && cert.leavingDate
        ? ` Leaving Date: ${cert.leavingDate}.`
        : '';
    return `Dear Guardian, ${typeLabel} (Ref: ${cert.serialNo}) for ${cert.studentName} (ID: ${cert.studentCode}, Class: ${cert.className}${cert.section ? ` - ${cert.section}` : ''}, Roll: ${cert.rollNo}) has been issued from ${schoolName} on ${cert.issueDate} at ${timeStr}.${extra} Please collect it from the office.`;
  }

  app.get('/api/admin/certificates', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    applyNoCacheHeaders(res);
    const list = await readLatestCertificates();
    res.json({ ok: true, certificates: list });
  });

  app.post('/api/admin/certificates', requireAdmin, certificateRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const certType = body.type === 'tc' ? 'tc' : 'prottoyon';
    const language = body.language === 'en' ? 'en' : 'bn';
    const studentName =
      typeof body.studentName === 'string' ? body.studentName.trim().slice(0, 120) : '';
    const serialNo =
      typeof body.serialNo === 'string' ? body.serialNo.trim().slice(0, 60) : '';
    const issueDate =
      typeof body.issueDate === 'string' ? body.issueDate.trim().slice(0, 20) : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : '';
    const sendSmsFlag = body.sendSms !== false;

    if (!studentName || !serialNo || !issueDate) {
      res.status(400).json({ error: 'Student Name, Serial/Ref No, and Issue Date are required.' });
      return;
    }

    const existing = await readLatestCertificates();
    const record: IssuedCertificateRecord = {
      id: `cert_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type: certType,
      language,
      serialNo,
      issueDate,
      studentId: typeof body.studentId === 'string' ? body.studentId.trim().slice(0, 80) : '',
      studentCode: typeof body.studentCode === 'string' ? body.studentCode.trim().slice(0, 60) : '',
      studentName,
      fatherName: typeof body.fatherName === 'string' ? body.fatherName.trim().slice(0, 120) : '',
      motherName: typeof body.motherName === 'string' ? body.motherName.trim().slice(0, 120) : '',
      className: typeof body.className === 'string' ? body.className.trim().slice(0, 80) : '',
      section: typeof body.section === 'string' ? body.section.trim().slice(0, 40) : '',
      rollNo: Number.isFinite(Number(body.rollNo)) ? Number(body.rollNo) : 0,
      session: typeof body.session === 'string' ? body.session.trim().slice(0, 40) : '',
      dateOfBirth: typeof body.dateOfBirth === 'string' ? body.dateOfBirth.trim().slice(0, 40) : '',
      phone,
      conduct: typeof body.conduct === 'string' ? body.conduct.trim().slice(0, 80) : 'Good',
      academicResult:
        typeof body.academicResult === 'string'
          ? body.academicResult.trim().slice(0, 200)
          : undefined,
      customBody:
        typeof body.customBody === 'string' ? body.customBody.trim().slice(0, 1800) : undefined,
      admissionDate:
        typeof body.admissionDate === 'string'
          ? body.admissionDate.trim().slice(0, 40)
          : undefined,
      leavingDate:
        typeof body.leavingDate === 'string' ? body.leavingDate.trim().slice(0, 40) : undefined,
      reasonForLeaving:
        typeof body.reasonForLeaving === 'string'
          ? body.reasonForLeaving.trim().slice(0, 200)
          : undefined,
      duesStatus:
        typeof body.duesStatus === 'string' ? body.duesStatus.trim().slice(0, 120) : undefined,
      promotionStatus:
        typeof body.promotionStatus === 'string'
          ? body.promotionStatus.trim().slice(0, 200)
          : undefined,
      remarks: typeof body.remarks === 'string' ? body.remarks.trim().slice(0, 300) : undefined,
      smsSent: false,
      createdAt: new Date().toISOString(),
    };

    let smsSent = false;
    let smsError: string | undefined;
    if (sendSmsFlag && phone.replace(/\D/g, '').length >= 6) {
      await ensureSmsStoreLoaded();
      const eff = getEffectiveSmsConfig();
      const schoolName =
        eff.smsFooter.trim() || memoryCollegeState.settings.collegeName || 'Our School';
      const timeStr = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Dhaka',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(new Date());
      const smsMsg = buildCertificateSmsMessage(record, schoolName, timeStr);
      try {
        const smsRes = await dispatchSingleSms({
          to: phone,
          message: smsMsg,
          type: 'certificate',
          recipientName: studentName,
        });
        smsSent = smsRes.ok;
        smsError = smsRes.ok ? undefined : smsRes.error;
      } catch (err) {
        smsError = err instanceof Error ? err.message : 'SMS gateway error.';
      }
    } else if (sendSmsFlag) {
      smsError = 'No valid phone number saved for this student.';
    }

    record.smsSent = smsSent;
    if (smsError) record.smsError = smsError;

    const nextList = [record, ...existing].slice(0, 500);
    memoryCertificates = nextList;
    if (isSupabaseConfigured()) {
      await saveCertificatesToSupabase(nextList, memoryCollegeState.settings.collegeName);
    }

    res.json({
      ok: true,
      certificate: record,
      certificates: nextList,
      smsSent,
      smsError,
    });
  });

  app.post(
    '/api/admin/certificates/:id/resend-sms',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const existing = await readLatestCertificates();
      const target = existing.find((c) => c.id === id);
      if (!target) {
        res.status(404).json({ error: 'Certificate record not found.' });
        return;
      }
      if (!target.phone || target.phone.replace(/\D/g, '').length < 6) {
        res.status(400).json({ error: 'No valid phone number saved for this certificate.' });
        return;
      }

      await ensureSmsStoreLoaded();
      const eff = getEffectiveSmsConfig();
      const schoolName =
        eff.smsFooter.trim() || memoryCollegeState.settings.collegeName || 'Our School';
      const timeStr = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Dhaka',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(new Date());
      const smsMsg = buildCertificateSmsMessage(target, schoolName, timeStr);
      const smsRes = await dispatchSingleSms({
        to: target.phone,
        message: smsMsg,
        type: 'certificate',
        recipientName: target.studentName,
      });

      const updated: IssuedCertificateRecord = {
        ...target,
        smsSent: smsRes.ok,
        smsError: smsRes.ok ? undefined : smsRes.error,
      };
      const nextList = existing.map((c) => (c.id === id ? updated : c));
      memoryCertificates = nextList;
      if (isSupabaseConfigured()) {
        await saveCertificatesToSupabase(nextList, memoryCollegeState.settings.collegeName);
      }
      res.json({
        ok: smsRes.ok,
        certificate: updated,
        certificates: nextList,
        smsSent: smsRes.ok,
        error: smsRes.ok ? undefined : smsRes.error,
      });
    }
  );

  app.delete(
    '/api/admin/certificates/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const existing = await readLatestCertificates();
      const nextList = existing.filter((c) => c.id !== id);
      memoryCertificates = nextList;
      if (isSupabaseConfigured()) {
        await saveCertificatesToSupabase(nextList, memoryCollegeState.settings.collegeName);
      }
      res.json({ ok: true, certificates: nextList });
    }
  );

  // Fast, dedicated Website Control & Branding save (avoids full-state payload and reports missing column clearly)
  app.put('/api/college/website-config', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const incomingSettings = req.body?.settings as Partial<CollegeState['settings']> | undefined;
    if (!incomingSettings || typeof incomingSettings !== 'object') {
      res.status(400).json({ error: 'Valid settings payload is required.' });
      return;
    }

    const mergedSettings: CollegeState['settings'] = {
      ...memoryCollegeState.settings,
      ...incomingSettings,
    };

    memoryCollegeState = {
      ...memoryCollegeState,
      settings: mergedSettings,
    };
    hasMemorySettingsUpdate = true;
    persistMemoryState();

    if (isSupabaseConfigured()) {
      const result = await saveWebsiteSettingsInSupabase(mergedSettings);
      invalidateReadCaches('both');
      if (!result.ok) {
        res.status(500).json({
          error: result.error || 'Failed to save website settings to Supabase.',
          missingWebsiteColumn: Boolean(result.missingWebsiteColumn),
        });
        return;
      }
      res.json({ ok: true, syncedToSupabase: true, settings: mergedSettings });
      return;
    }

    invalidateReadCaches('both');
    res.json({ ok: true, syncedToSupabase: false, settings: mergedSettings });
  });

  // Load full or role-scoped college state directly from Supabase (zero stale read cache)
  app.get('/api/college/state', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    applyNoCacheHeaders(res);

    const loaded = await loadCollegeStateFromSupabase(memoryCollegeState);
    const loadedSource = loaded.source;
    const loadedSchemaReady = loaded.schemaReady;
    const baseState = loaded.state;
    if (loaded.source === 'supabase' && loaded.schemaReady) {
      memoryCollegeState = loaded.state;
      hasMemorySettingsUpdate = true;
      persistMemoryState();
      syncMemoryDirectoryFromState(loaded.state);
      persistAuthStore();
    }

    let scopedState = scopeCollegeStateForRole(baseState, req.authUser!);
    let resolvedSource = loadedSource;
    let resolvedSchemaReady = loadedSchemaReady;

    if (req.authUser!.role === 'student' && scopedState.students.length === 0) {
      if (isSupabaseConfigured()) {
        const directScoped = await loadScopedStudentFromSupabase(
          req.authUser!.sub,
          req.authUser!.code,
          scopedState
        );
        if (directScoped) {
          scopedState = {
            ...directScoped,
            settings: {
              ...directScoped.settings,
              notices: scopeNoticesForRole(directScoped.settings.notices, 'student'),
            },
          };
          resolvedSource = 'supabase';
          resolvedSchemaReady = true;
        }
      }

      if (scopedState.students.length === 0 && memoryCollegeState.students.length > 0) {
        const memScoped = scopeCollegeStateForRole(memoryCollegeState, req.authUser!);
        if (memScoped.students.length > 0) {
          scopedState = memScoped;
        }
      }
    }

    res.json({
      state: scopedState,
      source: resolvedSource,
      schemaReady: resolvedSchemaReady,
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
        questionPapers: Array.isArray(incoming.questionPapers)
          ? incoming.questionPapers
          : baseState.questionPapers ?? [],
      };
      memoryCollegeState = mergedState;
      persistMemoryState();

      if (isSupabaseConfigured()) {
        const result = await saveCollegeStateToSupabase(mergedState, 'staff_sync');
        invalidateReadCaches('both');
        if (!result.ok && !result.schemaMissing) {
          res.status(500).json({ error: result.error || 'Failed to sync teacher updates.' });
          return;
        }
        res.json({ ok: true, syncedToSupabase: result.ok });
        return;
      }

      invalidateReadCaches('both');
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
      questionPapers: Array.isArray(incoming.questionPapers) ? incoming.questionPapers : [],
    };

    memoryCollegeState = fullState;
    hasMemorySettingsUpdate = true;
    persistMemoryState();
    syncMemoryDirectoryFromState(fullState);
    persistAuthStore();

    if (isSupabaseConfigured()) {
      const result = await saveCollegeStateToSupabase(fullState, 'full');
      invalidateReadCaches('both');
      if (!result.ok && !result.schemaMissing) {
        res.status(500).json({ error: result.error || 'Failed to persist data to Supabase.' });
        return;
      }
      res.json({ ok: true, syncedToSupabase: result.ok });
      return;
    }

    invalidateReadCaches('both');
    res.json({ ok: true, syncedToSupabase: false });
  });

  // Fast single-student upsert (for photo uploads & profile updates without full-state payload)
  app.patch('/api/students/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const studentId = String(req.params.id ?? '').trim();
    const incomingStudent = req.body?.student as CollegeState['students'][number] | undefined;
    if (!studentId || !incomingStudent || incomingStudent.id !== studentId) {
      res.status(400).json({ error: 'Valid student record is required.' });
      return;
    }

    const exists = memoryCollegeState.students.some((s) => s.id === studentId);
    const updatedStudents = exists
      ? memoryCollegeState.students.map((s) => (s.id === studentId ? incomingStudent : s))
      : [incomingStudent, ...memoryCollegeState.students];

    memoryCollegeState = {
      ...memoryCollegeState,
      students: updatedStudents,
    };
    hasMemorySettingsUpdate = true;
    persistMemoryState();
    syncMemoryDirectoryFromState(memoryCollegeState);
    persistAuthStore();

    if (isSupabaseConfigured()) {
      const result = await upsertSingleStudentInSupabase(incomingStudent);
      invalidateReadCaches('state');
      if (!result.ok && !result.schemaMissing) {
        res.status(500).json({
          error: result.error || 'Failed to save student to database.',
          missingFaceColumns: Boolean(result.missingFaceColumns),
        });
        return;
      }
      res.json({ ok: true, student: incomingStudent, syncedToSupabase: result.ok });
      return;
    }

    invalidateReadCaches('state');
    res.json({ ok: true, student: incomingStudent, syncedToSupabase: false });
  });

  // Ultra-lightweight student face descriptor endpoint (saves ~1.5 KB vector only, never uploads images)
  app.patch('/api/students/:id/face', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const studentId = String(req.params.id ?? '').trim();
    const rawDescriptor = req.body?.faceDescriptor;
    const faceEnrolledAt =
      typeof req.body?.faceEnrolledAt === 'string' && req.body.faceEnrolledAt.trim()
        ? req.body.faceEnrolledAt.trim()
        : new Date().toISOString();

    if (!studentId) {
      res.status(400).json({ error: 'Student ID is required.' });
      return;
    }

    const isClear = rawDescriptor === null || rawDescriptor === undefined;
    const validDescriptor =
      !isClear &&
      Array.isArray(rawDescriptor) &&
      rawDescriptor.length === 128 &&
      rawDescriptor.every((n) => typeof n === 'number' && Number.isFinite(n))
        ? rawDescriptor.map((n) => Number(Number(n).toFixed(6)))
        : null;

    if (!isClear && !validDescriptor) {
      res.status(400).json({ error: 'Valid 128-value numeric faceDescriptor or null is required.' });
      return;
    }

    const existing = memoryCollegeState.students.find((s) => s.id === studentId);
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const updatedStudent = {
      ...existing,
      faceDescriptor: validDescriptor ?? undefined,
      faceEnrolledAt: validDescriptor ? faceEnrolledAt : undefined,
    };

    memoryCollegeState = {
      ...memoryCollegeState,
      students: memoryCollegeState.students.map((s) =>
        s.id === studentId ? updatedStudent : s
      ),
    };
    hasMemorySettingsUpdate = true;
    persistMemoryState();

    if (isSupabaseConfigured()) {
      const result = await updateStudentFaceInSupabase(
        studentId,
        validDescriptor,
        validDescriptor ? faceEnrolledAt : null,
        updatedStudent
      );
      invalidateReadCaches('state');
      if (!result.ok && !result.schemaMissing) {
        res.status(500).json({
          error: result.error || 'Failed to save face template to database.',
          missingFaceColumns: Boolean(result.missingFaceColumns),
        });
        return;
      }
      res.json({
        ok: true,
        syncedToSupabase: result.ok,
        faceEnrolledAt: updatedStudent.faceEnrolledAt ?? null,
      });
      return;
    }

    invalidateReadCaches('state');
    res.json({
      ok: true,
      syncedToSupabase: false,
      faceEnrolledAt: updatedStudent.faceEnrolledAt ?? null,
    });
  });

  // Fast face-verification attendance mark (single-row upsert, minimal payload for zero queue delay)
  app.post(
    '/api/attendance/face-mark',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      if (authUser.role === 'student') {
        res.status(403).json({ error: 'Only Admin or Teachers can mark face attendance.' });
        return;
      }

      const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
      const classId = typeof req.body?.classId === 'string' ? req.body.classId.trim() : '';
      const section = typeof req.body?.section === 'string' ? req.body.section.trim() : '';
      const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : '';
      const rawStatus = req.body?.status;
      const status =
        rawStatus === 'late' || rawStatus === 'absent' || rawStatus === 'present'
          ? rawStatus
          : 'present';

      if (!date || !classId || !section || !studentId) {
        res
          .status(400)
          .json({ error: 'date, classId, section, and studentId are required.' });
        return;
      }

      const recordId = `${date}_${classId}_${section}`;
      const updatedAt = new Date().toISOString();
      const idx = memoryCollegeState.attendance.findIndex((r) => r.id === recordId);
      const nextAttendance = [...memoryCollegeState.attendance];

      if (idx === -1) {
        nextAttendance.push({
          id: recordId,
          date,
          classId,
          section,
          entries: { [studentId]: status },
          updatedAt,
        });
      } else {
        nextAttendance[idx] = {
          ...nextAttendance[idx],
          entries: {
            ...nextAttendance[idx].entries,
            [studentId]: status,
          },
          updatedAt,
        };
      }

      memoryCollegeState = {
        ...memoryCollegeState,
        attendance: nextAttendance,
      };
      persistMemoryState();

      if (isSupabaseConfigured()) {
        const result = await upsertAttendanceEntryInSupabase({
          date,
          classId,
          section,
          studentId,
          status,
          updatedAt,
        });
        invalidateReadCaches('state');
        if (!result.ok && !result.schemaMissing) {
          res.status(500).json({
            error: result.error || 'Failed to save attendance to database.',
          });
          return;
        }
        res.json({ ok: true, syncedToSupabase: result.ok, updatedAt });
        return;
      }

      invalidateReadCaches('state');
      res.json({ ok: true, syncedToSupabase: false, updatedAt });
    }
  );

  // Admin: Reset demo data in memory & Supabase
  app.post('/api/college/reset', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const resetState = structuredClone(INITIAL_COLLEGE_STATE);
    memoryCollegeState = resetState;
    hasMemorySettingsUpdate = false;
    persistMemoryState();
    syncMemoryDirectoryFromState(resetState);
    authStore.teacherPasswords = {};
    persistAuthStore();

    if (isSupabaseConfigured()) {
      const result = await saveCollegeStateToSupabase(resetState, 'full');
      invalidateReadCaches('both');
      if (!result.ok && !result.schemaMissing) {
        res.status(500).json({ error: result.error || 'Failed to reset Supabase database.' });
        return;
      }
      res.json({ ok: true, state: resetState, syncedToSupabase: result.ok });
      return;
    }

    invalidateReadCaches('both');
    res.json({ ok: true, state: resetState, syncedToSupabase: false });
  });

  // =========================================================================
  // SMS GATEWAY PROXY, SETTINGS, CAMPAIGNS & LOGS (API key stays server-side)
  // =========================================================================

  // Non-secret SMS status flags for authenticated admin/teacher attendance triggers
  app.get('/api/sms/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    applyNoCacheHeaders(res);
    if (req.authUser?.role === 'student') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    await ensureSmsStoreLoaded();
    const eff = getEffectiveSmsConfig();
    const requiresSecret = isCloudWaveEndpoint(eff.endpointUrl);
    res.json({
      configured: Boolean(eff.apiKey && eff.endpointUrl && (!requiresSecret || eff.apiSecret)),
      autoLateSmsEnabled: eff.autoLateSmsEnabled,
      autoAbsentSmsEnabled: eff.autoAbsentSmsEnabled,
      autoFeePaidSmsEnabled: eff.autoFeePaidSmsEnabled,
      autoAdmissionSmsEnabled: eff.autoAdmissionSmsEnabled,
      lateTemplate: eff.lateTemplate,
      absentTemplate: eff.absentTemplate,
      dueTemplate: eff.dueTemplate,
      feePaidTemplate: eff.feePaidTemplate,
      admissionTemplate: eff.admissionTemplate,
      smsFooter: eff.smsFooter,
      lateEntryCutoffTime: eff.lateEntryCutoffTime,
      serverNowMs: Date.now(),
    });
  });

  // Admin: Read masked SMS configuration (never returns raw API key or secret)
  app.get('/api/sms/config', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    applyNoCacheHeaders(res);
    const force = req.query.refresh === '1' || req.query.refresh === 'true';
    await ensureSmsStoreLoaded(force);
    res.json(toPublicSmsConfig());
  });

  // Admin: Save SMS configuration (preserves stored key/secret when left blank unless cleared)
  app.post('/api/sms/config', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    await ensureSmsStoreLoaded(true);
    const body = (req.body ?? {}) as Record<string, unknown>;

    if (typeof body.endpointUrl === 'string') {
      const check = validateSmsEndpointUrl(body.endpointUrl);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      smsStore.config.endpointUrl = check.url || DEFAULT_SMS_ENDPOINT_URL;
    }

    if (typeof body.campaignEndpointUrl === 'string') {
      const check = validateSmsEndpointUrl(body.campaignEndpointUrl);
      if (!check.ok) {
        if (isCloudWaveEndpoint(smsStore.config.endpointUrl)) {
          smsStore.config.campaignEndpointUrl = '';
        } else {
          res.status(400).json({ error: `Campaign URL: ${check.error}` });
          return;
        }
      } else {
        smsStore.config.campaignEndpointUrl = check.url;
      }
    }

    if (body.clearApiKey === true) {
      smsStore.config.apiKey = '';
    } else if (typeof body.apiKey === 'string' && body.apiKey.trim().length > 0) {
      smsStore.config.apiKey = body.apiKey.trim().slice(0, 512);
    }

    if (body.clearApiSecret === true) {
      smsStore.config.apiSecret = '';
    } else if (typeof body.apiSecret === 'string' && body.apiSecret.trim().length > 0) {
      smsStore.config.apiSecret = body.apiSecret.trim().slice(0, 512);
    }

    if (typeof body.senderId === 'string') {
      smsStore.config.senderId = body.senderId.trim().slice(0, 60);
    }

    if (body.authMode === 'bearer' || body.authMode === 'api_key' || body.authMode === 'both') {
      smsStore.config.authMode = body.authMode;
    }

    if (typeof body.autoLateSmsEnabled === 'boolean') {
      smsStore.config.autoLateSmsEnabled = body.autoLateSmsEnabled;
    }

    if (typeof body.autoAbsentSmsEnabled === 'boolean') {
      smsStore.config.autoAbsentSmsEnabled = body.autoAbsentSmsEnabled;
    }

    if (typeof body.autoFeePaidSmsEnabled === 'boolean') {
      smsStore.config.autoFeePaidSmsEnabled = body.autoFeePaidSmsEnabled;
    }

    if (typeof body.autoAdmissionSmsEnabled === 'boolean') {
      smsStore.config.autoAdmissionSmsEnabled = body.autoAdmissionSmsEnabled;
    }

    if (typeof body.lateTemplate === 'string') {
      smsStore.config.lateTemplate =
        body.lateTemplate.trim().slice(0, 500) || DEFAULT_LATE_SMS_TEMPLATE;
    }

    if (typeof body.absentTemplate === 'string') {
      smsStore.config.absentTemplate =
        body.absentTemplate.trim().slice(0, 500) || DEFAULT_ABSENT_SMS_TEMPLATE;
    }

    if (typeof body.dueTemplate === 'string') {
      smsStore.config.dueTemplate =
        body.dueTemplate.trim().slice(0, 500) || DEFAULT_DUE_SMS_TEMPLATE;
    }

    if (typeof body.feePaidTemplate === 'string') {
      smsStore.config.feePaidTemplate =
        body.feePaidTemplate.trim().slice(0, 500) || DEFAULT_FEE_PAID_SMS_TEMPLATE;
    }

    if (typeof body.admissionTemplate === 'string') {
      smsStore.config.admissionTemplate =
        body.admissionTemplate.trim().slice(0, 500) || DEFAULT_ADMISSION_SMS_TEMPLATE;
    }

    if (typeof body.smsFooter === 'string') {
      smsStore.config.smsFooter = body.smsFooter.trim().slice(0, 80);
    }

    if (typeof body.lateEntryCutoffTime === 'string') {
      smsStore.config.lateEntryCutoffTime = sanitizeCutoffTime(body.lateEntryCutoffTime);
    }

    smsStore.config.updatedAt = new Date().toISOString();
    const explicitClearApiKey = body.clearApiKey === true;
    const explicitClearApiSecret = body.clearApiSecret === true;
    const [dbSave, settingsSave] = await Promise.all([
      saveSmsStoreToSupabase(smsStore.config, smsStore.logs, {
        clearApiKey: explicitClearApiKey,
        clearApiSecret: explicitClearApiSecret,
      }),
      saveNonSecretSmsSettingsToSupabase(
        buildNonSecretSmsSettings(smsStore.config),
        memoryCollegeState.settings.collegeName || 'CampusLedger Institution'
      ),
    ]);
    smsDbState.loaded = true;
    smsDbState.reason = dbSave.reason;
    if (
      dbSave.ok &&
      ((typeof body.apiKey === 'string' && body.apiKey.trim().length > 0) ||
        explicitClearApiKey ||
        Boolean(smsStore.config.apiKey))
    ) {
      smsDbState.encryptionMismatch = false;
    }
    smsDbState.settingsSyncedToDb = settingsSave.ok;
    smsDbState.settingsLastAttemptAt = Date.now();
    smsDbState.lastAttemptAt = Date.now();
    smsDbState.lastError = dbSave.error || (!settingsSave.ok ? settingsSave.error || '' : '');
    if (dbSave.ok) {
      removeLegacyTempSmsFile();
    } else {
      persistSmsStore();
    }
    res.json({ ok: true, config: toPublicSmsConfig() });
  });

  // Admin: Fetch CloudWave BD wallet balance via server proxy
  app.get('/api/sms/balance', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    applyNoCacheHeaders(res);
    await ensureSmsStoreLoaded();
    const eff = getEffectiveSmsConfig();
    const secrets = [eff.apiKey, eff.apiSecret].filter(Boolean);
    const endpointCheck = validateSmsEndpointUrl(eff.endpointUrl);
    if (!endpointCheck.ok || !endpointCheck.url) {
      res.status(400).json({ ok: false, error: 'SMS API Endpoint URL is invalid or missing.' });
      return;
    }
    if (!isCloudWaveEndpoint(endpointCheck.url)) {
      res.status(400).json({
        ok: false,
        error: 'Wallet balance lookup is available for CloudWave BD endpoints.',
      });
      return;
    }
    if (!eff.apiKey || !eff.apiSecret) {
      res.status(400).json({
        ok: false,
        error: 'Save both your CloudWave BD API Key and API Secret first.',
      });
      return;
    }

    try {
      const baseUrl = getCloudWaveBaseUrl(endpointCheck.url);
      const response = await fetch(`${baseUrl}/api/balance`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-Api-Key': eff.apiKey,
          'X-Api-Secret': eff.apiSecret,
        },
        signal: AbortSignal.timeout(12000),
      });
      const rawText = await response.text().catch(() => '');
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        // Non-JSON response handled below
      }

      if (!response.ok || parsed.ok === false) {
        const detail =
          extractGatewayErrorText(parsed.message) ||
          extractGatewayErrorText(parsed.error) ||
          `HTTP ${response.status} while checking balance.`;
        res.status(response.status >= 400 && response.status < 600 ? response.status : 502).json({
          ok: false,
          error: redactSmsSecrets(detail, secrets).slice(0, 260),
        });
        return;
      }

      const clientObj =
        parsed.client && typeof parsed.client === 'object'
          ? (parsed.client as Record<string, unknown>)
          : {};
      res.json({
        ok: true,
        balance: typeof parsed.balance === 'number' ? parsed.balance : Number(parsed.balance ?? 0),
        currency: typeof parsed.currency === 'string' ? parsed.currency : 'BDT',
        clientEmail: typeof clientObj.email === 'string' ? clientObj.email : undefined,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? redactSmsSecrets(err.message, secrets).slice(0, 220)
          : 'Could not reach CloudWave BD balance endpoint.';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  // Admin: Fetch allowed CloudWave BD Sender IDs and rates via server proxy
  app.get('/api/sms/senders', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    applyNoCacheHeaders(res);
    await ensureSmsStoreLoaded();
    const eff = getEffectiveSmsConfig();
    const secrets = [eff.apiKey, eff.apiSecret].filter(Boolean);
    const endpointCheck = validateSmsEndpointUrl(eff.endpointUrl);
    if (!endpointCheck.ok || !endpointCheck.url) {
      res.status(400).json({ ok: false, error: 'SMS API Endpoint URL is invalid or missing.' });
      return;
    }
    if (!isCloudWaveEndpoint(endpointCheck.url)) {
      res.status(400).json({
        ok: false,
        error: 'Sender ID lookup is available for CloudWave BD endpoints.',
      });
      return;
    }
    if (!eff.apiKey || !eff.apiSecret) {
      res.status(400).json({
        ok: false,
        error: 'Save both your CloudWave BD API Key and API Secret first.',
      });
      return;
    }

    try {
      const baseUrl = getCloudWaveBaseUrl(endpointCheck.url);
      const response = await fetch(`${baseUrl}/api/senders`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-Api-Key': eff.apiKey,
          'X-Api-Secret': eff.apiSecret,
        },
        signal: AbortSignal.timeout(12000),
      });
      const rawText = await response.text().catch(() => '');
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        // Non-JSON response handled below
      }

      if (!response.ok || parsed.ok === false) {
        const detail =
          extractGatewayErrorText(parsed.message) ||
          extractGatewayErrorText(parsed.error) ||
          `HTTP ${response.status} while loading Sender IDs.`;
        res.status(response.status >= 400 && response.status < 600 ? response.status : 502).json({
          ok: false,
          senders: [],
          error: redactSmsSecrets(detail, secrets).slice(0, 260),
        });
        return;
      }

      const rawSenders = Array.isArray(parsed.senders) ? parsed.senders : [];
      const senders = rawSenders
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const row = item as Record<string, unknown>;
          const id = typeof row.sender_id === 'string' ? row.sender_id.trim() : '';
          if (!id) return null;
          return {
            sender_id: id,
            rate_bdt: typeof row.rate_bdt === 'number' ? row.rate_bdt : undefined,
            unicode: typeof row.unicode === 'boolean' ? row.unicode : undefined,
          };
        })
        .filter((s): s is NonNullable<typeof s> => Boolean(s));

      res.json({
        ok: true,
        default_sender:
          typeof parsed.default_sender === 'string' ? parsed.default_sender : undefined,
        senders,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? redactSmsSecrets(err.message, secrets).slice(0, 220)
          : 'Could not reach CloudWave BD senders endpoint.';
      res.status(502).json({ ok: false, senders: [], error: msg });
    }
  });

  // Admin & Teacher: Send single SMS via server proxy (avoids CORS & hides API key)
  app.post('/api/sms/send', requireAuth, smsRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    await ensureSmsStoreLoaded();
    const role = req.authUser?.role;
    if (role !== 'admin' && role !== 'teacher') {
      res.status(403).json({ error: 'Only Admin or Teachers can send SMS alerts.' });
      return;
    }

    const rawTo = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const recipientName =
      typeof req.body?.recipientName === 'string'
        ? req.body.recipientName.trim().slice(0, 120)
        : undefined;
    const rawType = req.body?.type;
    const type: SmsLogType =
      rawType === 'late' ||
      rawType === 'absent' ||
      rawType === 'due' ||
      rawType === 'fee' ||
      rawType === 'admission' ||
      rawType === 'certificate' ||
      rawType === 'campaign' ||
      rawType === 'test'
        ? rawType
        : 'test';

    if (role === 'teacher' && type !== 'late' && type !== 'absent') {
      res
        .status(403)
        .json({ error: 'Teachers can only trigger Late or Absent Attendance SMS alerts.' });
      return;
    }

    if (!rawTo || !message) {
      res.status(400).json({ error: 'Recipient phone number and message are required.' });
      return;
    }

    if (message.length > 1000) {
      res.status(400).json({ error: 'SMS message exceeds the 1000-character limit.' });
      return;
    }

    const result = await dispatchSingleSms({ to: rawTo, message, type, recipientName });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  // Admin: Send bulk SMS or Create Campaign
  app.post('/api/sms/campaign', requireAdmin, campaignRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    await ensureSmsStoreLoaded();
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 120)
        : `College Campaign ${new Date().toISOString().slice(0, 10)}`;
    const rawType = req.body?.type;
    const type: SmsLogType = rawType === 'due' ? 'due' : 'campaign';
    const rawRecipients = Array.isArray(req.body?.recipients) ? req.body.recipients : [];

    if (!message) {
      res.status(400).json({ error: 'Campaign message is required.' });
      return;
    }
    if (message.length > 1000) {
      res.status(400).json({ error: 'Message exceeds the 1000-character limit.' });
      return;
    }
    if (rawRecipients.length === 0) {
      res.status(400).json({ error: 'At least one valid recipient is required.' });
      return;
    }
    if (rawRecipients.length > 500) {
      res.status(400).json({ error: 'Please send at most 500 recipients per campaign batch.' });
      return;
    }

    const eff = getEffectiveSmsConfig();
    const campaignUrlCheck = validateSmsEndpointUrl(eff.campaignEndpointUrl);
    const sendUrlCheck = validateSmsEndpointUrl(eff.endpointUrl);
    const targetBatchUrl =
      campaignUrlCheck.ok && campaignUrlCheck.url
        ? campaignUrlCheck.url
        : sendUrlCheck.ok && sendUrlCheck.url && isCloudWaveEndpoint(sendUrlCheck.url)
        ? sendUrlCheck.url
        : '';
    const batchUsesCloudWave = Boolean(targetBatchUrl && isCloudWaveEndpoint(targetBatchUrl));
    const hasCustomPerRecipientMessage = rawRecipients.some(
      (item: unknown) =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as Record<string, unknown>).message === 'string' &&
            ((item as Record<string, unknown>).message as string).trim().length > 0
        )
    );

    const deduped = new Map<string, { to: string; name?: string }>();
    for (const item of rawRecipients) {
      const rawPhone =
        typeof item === 'string'
          ? item
          : typeof item?.to === 'string'
          ? item.to
          : '';
      const normalized = normalizeSmsPhone(
        rawPhone,
        batchUsesCloudWave || (sendUrlCheck.ok && isCloudWaveEndpoint(sendUrlCheck.url))
      );
      if (normalized.replace(/\D/g, '').length < 6) continue;
      if (!deduped.has(normalized)) {
        const name =
          typeof item?.name === 'string' ? item.name.trim().slice(0, 120) : undefined;
        deduped.set(normalized, { to: normalized, name });
      }
    }

    const recipients = Array.from(deduped.values());
    if (recipients.length === 0) {
      res.status(400).json({ error: 'No valid phone numbers found in recipient list.' });
      return;
    }

    if (!eff.apiKey || (batchUsesCloudWave && !eff.apiSecret)) {
      res.status(400).json({
        ok: false,
        total: recipients.length,
        sent: 0,
        failed: recipients.length,
        usedCampaignEndpoint: false,
        error: !eff.apiKey
          ? 'SMS API key is not configured. Open SMS Settings to save your key.'
          : 'CloudWave BD API Secret is missing. Open SMS Settings to save your secret.',
        logs: [],
      });
      return;
    }

    // Use dedicated campaign endpoint OR CloudWave BD native batch to[] when sending a uniform message
    if (type === 'campaign' && targetBatchUrl && !hasCustomPerRecipientMessage) {
      const campRes = await dispatchCampaignViaEndpoint({
        endpointUrl: targetBatchUrl,
        title,
        message,
        recipients,
        type,
      });

      const createdLogs: SmsLogEntry[] = [];
      for (const r of recipients) {
        createdLogs.push(
          appendSmsLog({
            to: r.to,
            recipientName: r.name,
            message: campRes.finalMessage,
            type,
            status: campRes.ok ? 'sent' : 'failed',
            httpStatus: campRes.status,
            providerResponse: campRes.providerResponse,
            error: campRes.error,
          })
        );
      }

      if (!campRes.ok) {
        res.status(400).json({
          ok: false,
          total: recipients.length,
          sent: 0,
          failed: recipients.length,
          usedCampaignEndpoint: true,
          error: campRes.error,
          logs: createdLogs,
        });
        return;
      }

      res.json({
        ok: true,
        total: recipients.length,
        sent: recipients.length,
        failed: 0,
        usedCampaignEndpoint: true,
        logs: createdLogs,
      });
      return;
    }

    // Sequential batch send using the single SMS endpoint (supports per-student personalized text)
    const logs: SmsLogEntry[] = [];
    let sent = 0;
    let failed = 0;
    let firstError: string | undefined;

    for (const r of recipients) {
      const rawCustomMessage =
        typeof (rawRecipients as Array<Record<string, unknown>>).find(
          (item) => normalizeSmsPhone(String(item?.to ?? item ?? '')) === r.to
        )?.message === 'string'
          ? String(
              (rawRecipients as Array<Record<string, unknown>>).find(
                (item) => normalizeSmsPhone(String(item?.to ?? item ?? '')) === r.to
              )?.message
            ).trim()
          : '';
      const resolvedMsg = (rawCustomMessage || message).slice(0, 1000);
      const sendRes = await dispatchSingleSms({
        to: r.to,
        message: resolvedMsg,
        type,
        recipientName: r.name,
      });
      logs.push(sendRes.log);
      if (sendRes.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (!firstError) firstError = sendRes.error;
      }
    }

    res.json({
      ok: sent > 0,
      total: recipients.length,
      sent,
      failed,
      usedCampaignEndpoint: false,
      error: sent === 0 ? firstError || 'All SMS deliveries failed.' : undefined,
      logs,
    });
  });

  // Admin: Read SMS history logs
  app.get('/api/sms/logs', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    applyNoCacheHeaders(res);
    await ensureSmsStoreLoaded();
    res.json({ logs: smsStore.logs });
  });

  // Admin: Clear SMS history logs
  app.delete('/api/sms/logs', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    await ensureSmsStoreLoaded(true);
    smsStore.logs = [];
    const dbSave = await saveSmsStoreToSupabase(smsStore.config, smsStore.logs);
    smsDbState.reason = dbSave.reason;
    if (dbSave.ok) {
      removeLegacyTempSmsFile();
    } else {
      persistSmsStore();
    }
    res.json({ ok: true, logs: [] });
  });

  // =========================================================================
  // ADMIN SECURITY FIREWALL & DDOS MONITOR
  // =========================================================================
  app.get('/api/admin/security/status', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    applyNoCacheHeaders(res);
    await ensureSecurityDataLoaded();
    res.json(getFirewallStatus());
  });

  app.post('/api/admin/security/ban', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    await ensureSecurityDataLoaded();
    const ip = typeof req.body?.ip === 'string' ? req.body.ip : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    const result = banIpManually(ip, reason, getClientIp(req));
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json(getFirewallStatus());
  });

  app.post('/api/admin/security/unban', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    await ensureSecurityDataLoaded();
    const ip = typeof req.body?.ip === 'string' ? req.body.ip : '';
    unbanIp(ip);
    res.json(getFirewallStatus());
  });

  app.post('/api/admin/security/clear-events', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    clearSecurityEvents();
    res.json(getFirewallStatus());
  });

  app.get('/api/admin/security/sessions', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    applyNoCacheHeaders(res);
    await ensureSecurityDataLoaded();
    res.json(getActiveSessionsAndHistory(req.authUser?.sid, req.deviceId || getRequestDeviceId(req)));
  });

  app.post('/api/admin/security/sessions/revoke', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    await ensureSecurityDataLoaded();
    const sid = typeof req.body?.sid === 'string' ? req.body.sid : '';
    const result = revokeSessionById(sid);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json(getActiveSessionsAndHistory(req.authUser?.sid, req.deviceId || getRequestDeviceId(req)));
  });

  app.post('/api/admin/security/sessions/clear-history', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    await ensureSecurityDataLoaded();
    clearLoginHistory();
    res.json(getActiveSessionsAndHistory(req.authUser?.sid, req.deviceId || getRequestDeviceId(req)));
  });

  app.post('/api/admin/security/devices/ban', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    await ensureSecurityDataLoaded();
    const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId : '';
    const deviceFingerprint =
      typeof req.body?.deviceFingerprint === 'string' ? req.body.deviceFingerprint : undefined;
    const deviceLabel =
      typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel : undefined;
    const rawKind = req.body?.deviceKind;
    const deviceKind =
      rawKind === 'mobile' || rawKind === 'tablet' || rawKind === 'desktop' || rawKind === 'api'
        ? rawKind
        : 'desktop';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const durationHours = Number(req.body?.durationHours) || 24;

    const currentDeviceId = req.deviceId || getRequestDeviceId(req);
    const result = banDevice({
      deviceId,
      deviceFingerprint,
      deviceLabel,
      deviceKind,
      reason,
      durationHours,
      requesterDeviceId: currentDeviceId,
      requesterFingerprint: computeDeviceFingerprint(req),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      ...getActiveSessionsAndHistory(req.authUser?.sid, currentDeviceId),
      revokedSessions: result.revokedSessions ?? 0,
    });
  });

  app.post('/api/admin/security/devices/unban', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    await ensureSecurityDataLoaded();
    const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId : '';
    unbanDevice(deviceId);
    res.json(getActiveSessionsAndHistory(req.authUser?.sid, req.deviceId || getRequestDeviceId(req)));
  });

  // Catch-all JSON 404 for unknown /api/* routes so clients never receive HTML
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
