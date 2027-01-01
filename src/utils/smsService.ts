import type {
  SmsBalanceInfo,
  SmsCampaignRecipient,
  SmsCampaignResult,
  SmsConfigPublic,
  SmsConfigUpdatePayload,
  SmsLogEntry,
  SmsLogType,
  SmsSendResult,
  SmsSendersInfo,
  SmsStatusPublic,
  Student,
} from '../types/college';

export const DEFAULT_LATE_SMS_TEMPLATE =
  'Dear Guardian, [Student Name] (ID: [ID]) arrived late at college on [Date] at [Time].';
export const DEFAULT_ABSENT_SMS_TEMPLATE =
  'Dear Guardian, [Student Name] (ID: [ID]) was absent from college on [Date].';
export const DEFAULT_DUE_SMS_TEMPLATE =
  'Dear [Student Name], your college fee due is [Due Amount] BDT. Please clear it as soon as possible.';
export const DEFAULT_FEE_PAID_SMS_TEMPLATE =
  'Dear Guardian, fee payment of [Paid Amount] BDT received for [Student Name] (ID: [ID]) on [Date] at [Time]. Receipt: [Receipt No]. Remaining Due: [Due Amount] BDT.';
export const DEFAULT_ADMISSION_SMS_TEMPLATE =
  'Dear [Guardian Name], online admission request for [Student Name] (Class: [Class]) has been received on [Date] at [Time]. Ref: [Ref ID].';

export type AppToastTone = 'success' | 'error' | 'info';

export interface AppToastEvent {
  id: string;
  message: string;
  tone: AppToastTone;
}

type ToastListener = (event: AppToastEvent) => void;
const toastListeners = new Set<ToastListener>();

let activeAuthTokenGetter: (() => string | undefined) | null = null;

export function registerSmsAuthTokenGetter(getter: () => string | undefined): void {
  activeAuthTokenGetter = getter;
}

export function subscribeAppToast(listener: ToastListener): () => void {
  toastListeners.add(listener);
  return () => {
    toastListeners.delete(listener);
  };
}

export function emitAppToast(message: string, tone: AppToastTone = 'info'): void {
  const event: AppToastEvent = {
    id: `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    message,
    tone,
  };
  toastListeners.forEach((listener) => listener(event));
}

function buildHeaders(authToken?: string): Record<string, string> {
  const token = authToken ?? activeAuthTokenGetter?.();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export interface SmsPartsInfo {
  chars: number;
  isUnicode: boolean;
  encodingLabel: 'Bangla / Unicode' | 'English / GSM';
  singleLimit: number;
  multiLimit: number;
  parts: number;
  remainingInPart: number;
}

/**
 * Live SMS segment counter:
 * - English / GSM-7: 160 chars = 1 SMS (153 chars/SMS when multi-part)
 * - Bangla / Unicode: 70 chars = 1 SMS (67 chars/SMS when multi-part)
 */
export function calculateSmsParts(text: string): SmsPartsInfo {
  const chars = text.length;
  const isUnicode = /[^\x00-\x7F]/.test(text);
  const singleLimit = isUnicode ? 70 : 160;
  const multiLimit = isUnicode ? 67 : 153;

  if (chars === 0) {
    return {
      chars: 0,
      isUnicode,
      encodingLabel: isUnicode ? 'Bangla / Unicode' : 'English / GSM',
      singleLimit,
      multiLimit,
      parts: 0,
      remainingInPart: singleLimit,
    };
  }

  const parts = chars <= singleLimit ? 1 : Math.ceil(chars / multiLimit);
  const cap = parts === 1 ? singleLimit : parts * multiLimit;
  return {
    chars,
    isUnicode,
    encodingLabel: isUnicode ? 'Bangla / Unicode' : 'English / GSM',
    singleLimit,
    multiLimit,
    parts,
    remainingInPart: Math.max(0, cap - chars),
  };
}

export function getStudentPreferredPhone(student: Pick<Student, 'guardianPhone' | 'phone'>): string {
  return (student.guardianPhone || student.phone || '').trim();
}

export function appendSmsFooter(message: string, footer?: string): string {
  const cleanMsg = message.trim();
  const cleanFooter = (footer ?? '').trim();
  if (!cleanMsg || !cleanFooter) return cleanMsg;
  if (cleanMsg.toLowerCase().includes(cleanFooter.toLowerCase())) {
    return cleanMsg;
  }
  return `${cleanMsg} - ${cleanFooter}`;
}

function applySchoolPlaceholder(text: string, schoolName?: string): string {
  const name = (schoolName ?? '').trim();
  if (!name) return text;
  return text.replace(/\[(?:School|College|Institution) Name\]/gi, name);
}

export const BD_TIME_ZONE = 'Asia/Dhaka';

let serverClockOffsetMs = 0;

/**
 * Calibrates the client clock against the authoritative server timestamp so
 * even a device with a wrong clock or non-BD timezone uses official BST (UTC+6).
 */
export function syncBdServerClock(serverNowMs?: number): void {
  if (typeof serverNowMs === 'number' && Number.isFinite(serverNowMs) && serverNowMs > 0) {
    serverClockOffsetMs = serverNowMs - Date.now();
  }
}

export function getBdNow(): Date {
  return new Date(Date.now() + serverClockOffsetMs);
}

export function formatCurrentTime12h(date: Date = getBdNow()): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: BD_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatBdTime12hWithSeconds(date: Date = getBdNow()): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: BD_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatBdDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: BD_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatCutoffTime12h(cutoffHHmm?: string): string {
  const clean = (cutoffHHmm ?? '').trim();
  const match = clean.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return '';
  const hour24 = Number(match[1]);
  const minute = match[2];
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(hour12).padStart(2, '0')}:${minute} ${period}`;
}

export function getLocalTodayIsoDate(date: Date = getBdNow()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BD_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '';
  const m = parts.find((p) => p.type === 'month')?.value ?? '';
  const d = parts.find((p) => p.type === 'day')?.value ?? '';
  return `${y}-${m}-${d}`;
}

export const getBdTodayIsoDate = getLocalTodayIsoDate;

export function getBdHourMinute(date: Date = getBdNow()): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: BD_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return { hour, minute };
}

export function isAfterCutoffTime(
  cutoffHHmm?: string,
  attendanceDate?: string,
  now: Date = getBdNow()
): boolean {
  const clean = (cutoffHHmm ?? '').trim();
  const match = clean.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return false;
  if (attendanceDate && attendanceDate !== getBdTodayIsoDate(now)) return false;
  const cutoffMinutes = Number(match[1]) * 60 + Number(match[2]);
  const { hour, minute } = getBdHourMinute(now);
  const nowMinutes = hour * 60 + minute;
  return nowMinutes > cutoffMinutes;
}

function appendTimeIfMissing(rendered: string, hasTimePlaceholder: boolean, timeStr: string): string {
  const cleanTime = timeStr.trim();
  if (!cleanTime || hasTimePlaceholder) return rendered;
  if (rendered.toLowerCase().includes(cleanTime.toLowerCase())) return rendered;
  const base = rendered.replace(/\.+$/, '');
  return `${base} (Time: ${cleanTime}).`;
}

export function formatLateSmsMessage(
  template: string,
  student: Pick<Student, 'name' | 'studentCode' | 'rollNo'>,
  dateStr: string,
  schoolName?: string,
  timeStr?: string
): string {
  const tpl = template.trim() || DEFAULT_LATE_SMS_TEMPLATE;
  const resolvedTime = (timeStr ?? '').trim() || formatCurrentTime12h();
  const hasTimePlaceholder = /\[Time\]/i.test(tpl);
  const rendered = applySchoolPlaceholder(
    tpl
      .replace(/\[Student Name\]/gi, student.name)
      .replace(/\[ID\]/gi, student.studentCode || String(student.rollNo))
      .replace(/\[Roll\]/gi, String(student.rollNo))
      .replace(/\[Date\]/gi, dateStr)
      .replace(/\[Time\]/gi, resolvedTime),
    schoolName
  );
  return appendTimeIfMissing(rendered, hasTimePlaceholder, resolvedTime);
}

export function formatAbsentSmsMessage(
  template: string,
  student: Pick<Student, 'name' | 'studentCode' | 'rollNo'>,
  dateStr: string,
  schoolName?: string,
  timeStr?: string
): string {
  const tpl = template.trim() || DEFAULT_ABSENT_SMS_TEMPLATE;
  const resolvedTime = (timeStr ?? '').trim() || formatCurrentTime12h();
  return applySchoolPlaceholder(
    tpl
      .replace(/\[Student Name\]/gi, student.name)
      .replace(/\[ID\]/gi, student.studentCode || String(student.rollNo))
      .replace(/\[Roll\]/gi, String(student.rollNo))
      .replace(/\[Date\]/gi, dateStr)
      .replace(/\[Time\]/gi, resolvedTime),
    schoolName
  );
}

export function formatDueSmsMessage(
  template: string,
  student: Pick<Student, 'name' | 'studentCode' | 'rollNo'>,
  dueAmount: number,
  schoolName?: string
): string {
  const tpl = template.trim() || DEFAULT_DUE_SMS_TEMPLATE;
  const formattedDue = Math.round(dueAmount).toLocaleString('en-US');
  return applySchoolPlaceholder(
    tpl
      .replace(/\[Student Name\]/gi, student.name)
      .replace(/\[ID\]/gi, student.studentCode || String(student.rollNo))
      .replace(/\[Due Amount\]/gi, formattedDue),
    schoolName
  );
}

export function formatAdmissionSmsMessage(
  template: string,
  details: {
    studentName: string;
    guardianName: string;
    applyingClass: string;
    refId: string;
    dateStr: string;
    timeStr?: string;
    schoolName?: string;
  }
): string {
  const tpl = template.trim() || DEFAULT_ADMISSION_SMS_TEMPLATE;
  const resolvedTime = (details.timeStr ?? '').trim() || formatCurrentTime12h();
  const hasTimePlaceholder = /\[Time\]/i.test(tpl);
  const rendered = applySchoolPlaceholder(
    tpl
      .replace(/\[Student Name\]/gi, details.studentName)
      .replace(/\[Guardian Name\]/gi, details.guardianName)
      .replace(/\[Class\]/gi, details.applyingClass)
      .replace(/\[Ref ID\]/gi, details.refId)
      .replace(/\[Date\]/gi, details.dateStr)
      .replace(/\[Time\]/gi, resolvedTime),
    details.schoolName
  );
  return appendTimeIfMissing(rendered, hasTimePlaceholder, resolvedTime);
}

export function formatFeePaidSmsMessage(
  template: string,
  student: Pick<Student, 'name' | 'studentCode' | 'rollNo'>,
  details: {
    paidAmount: number;
    remainingDue: number;
    receiptNo: string;
    dateStr: string;
    timeStr?: string;
    title?: string;
    schoolName?: string;
  }
): string {
  const tpl = template.trim() || DEFAULT_FEE_PAID_SMS_TEMPLATE;
  const formattedPaid = Math.round(details.paidAmount).toLocaleString('en-US');
  const formattedDue = Math.round(Math.max(0, details.remainingDue)).toLocaleString('en-US');
  const resolvedTime = (details.timeStr ?? '').trim() || formatCurrentTime12h();
  const hasTimePlaceholder = /\[Time\]/i.test(tpl);
  const rendered = applySchoolPlaceholder(
    tpl
      .replace(/\[Student Name\]/gi, student.name)
      .replace(/\[ID\]/gi, student.studentCode || String(student.rollNo))
      .replace(/\[Roll\]/gi, String(student.rollNo))
      .replace(/\[Paid Amount\]/gi, formattedPaid)
      .replace(/\[Amount\]/gi, formattedPaid)
      .replace(/\[Due Amount\]/gi, formattedDue)
      .replace(/\[Receipt No\]/gi, details.receiptNo || 'N/A')
      .replace(/\[Date\]/gi, details.dateStr)
      .replace(/\[Time\]/gi, resolvedTime)
      .replace(/\[Title\]/gi, details.title || 'College Fee'),
    details.schoolName
  );
  return appendTimeIfMissing(rendered, hasTimePlaceholder, resolvedTime);
}

export async function fetchSmsStatus(authToken?: string): Promise<SmsStatusPublic | null> {
  try {
    const res = await fetch('/api/sms/status', {
      method: 'GET',
      credentials: 'include',
      headers: buildHeaders(authToken),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const status = (await res.json()) as SmsStatusPublic;
    syncBdServerClock(status.serverNowMs);
    return status;
  } catch {
    return null;
  }
}

export async function fetchSmsConfig(
  authToken?: string,
  forceRefresh = false
): Promise<{ ok: true; config: SmsConfigPublic } | { ok: false; error: string }> {
  try {
    const res = await fetch(forceRefresh ? '/api/sms/config?refresh=1' : '/api/sms/config', {
      method: 'GET',
      credentials: 'include',
      headers: buildHeaders(authToken),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as Partial<SmsConfigPublic> & {
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Could not load SMS settings.' };
    }
    syncBdServerClock(data.serverNowMs);
    return { ok: true, config: data as SmsConfigPublic };
  } catch {
    return { ok: false, error: 'Network error while loading SMS settings.' };
  }
}

export async function saveSmsConfig(
  payload: SmsConfigUpdatePayload,
  authToken?: string
): Promise<{ ok: true; config: SmsConfigPublic } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/sms/config', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      config?: SmsConfigPublic;
      error?: string;
    };
    if (!res.ok || !data.config) {
      return { ok: false, error: data.error || 'Failed to save SMS settings.' };
    }
    return { ok: true, config: data.config };
  } catch {
    return { ok: false, error: 'Network error while saving SMS settings.' };
  }
}

export async function fetchSmsLogs(
  authToken?: string
): Promise<{ ok: true; logs: SmsLogEntry[] } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/sms/logs', {
      method: 'GET',
      credentials: 'include',
      headers: buildHeaders(authToken),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      logs?: SmsLogEntry[];
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Could not load SMS logs.' };
    }
    return { ok: true, logs: Array.isArray(data.logs) ? data.logs : [] };
  } catch {
    return { ok: false, error: 'Network error while loading SMS logs.' };
  }
}

export async function clearSmsLogs(
  authToken?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/sms/logs', {
      method: 'DELETE',
      credentials: 'include',
      headers: buildHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Could not clear SMS logs.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while clearing SMS logs.' };
  }
}

export async function fetchSmsBalance(authToken?: string): Promise<SmsBalanceInfo> {
  try {
    const res = await fetch('/api/sms/balance', {
      method: 'GET',
      credentials: 'include',
      headers: buildHeaders(authToken),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as SmsBalanceInfo;
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Could not fetch SMS wallet balance.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Network error while fetching SMS balance.' };
  }
}

export async function fetchSmsSenders(authToken?: string): Promise<SmsSendersInfo> {
  try {
    const res = await fetch('/api/sms/senders', {
      method: 'GET',
      credentials: 'include',
      headers: buildHeaders(authToken),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as Partial<SmsSendersInfo>;
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        senders: [],
        error: data.error || 'Could not fetch Sender IDs from gateway.',
      };
    }
    return {
      ok: true,
      default_sender: data.default_sender,
      senders: Array.isArray(data.senders) ? data.senders : [],
    };
  } catch {
    return { ok: false, senders: [], error: 'Network error while fetching Sender IDs.' };
  }
}

export interface SendSmsOptions {
  type?: SmsLogType;
  recipientName?: string;
  authToken?: string;
  silent?: boolean;
}

/**
 * Reusable SMS sender wired through the server-side proxy (/api/sms/send)
 * so credentials stay off the browser and cross-origin blocks never happen.
 */
export async function sendSMS(
  to: string,
  message: string,
  options: SendSmsOptions = {}
): Promise<SmsSendResult> {
  const cleanTo = to.trim();
  const cleanMessage = message.trim();
  const type = options.type ?? 'test';

  if (!cleanTo || !cleanMessage) {
    const err = 'Phone number and message are required to send SMS.';
    if (!options.silent) emitAppToast(err, 'error');
    return { ok: false, error: err };
  }

  try {
    const res = await fetch('/api/sms/send', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(options.authToken),
      body: JSON.stringify({
        to: cleanTo,
        message: cleanMessage,
        type,
        recipientName: options.recipientName,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as SmsSendResult;
    if (!res.ok || !data.ok) {
      const errorMsg = data.error || 'Failed to send SMS.';
      const attemptSuffix =
        data.attempts && data.attempts > 1 ? ` (after ${data.attempts} attempts)` : '';
      if (!options.silent) {
        emitAppToast(`SMS failed (${cleanTo})${attemptSuffix}: ${errorMsg}`, 'error');
      }
      return { ...data, ok: false, error: errorMsg };
    }

    if (!options.silent) {
      const retryNote =
        data.attempts && data.attempts > 1 ? ` (retried ${data.attempts - 1}×)` : '';
      emitAppToast(
        options.recipientName
          ? `SMS sent to ${options.recipientName} (${cleanTo})${retryNote}.`
          : `SMS sent to ${cleanTo}${retryNote}.`,
        'success'
      );
    }
    return { ...data, ok: true };
  } catch {
    const errorMsg = 'Unable to reach server SMS proxy.';
    if (!options.silent) emitAppToast(`SMS failed (${cleanTo}): ${errorMsg}`, 'error');
    return { ok: false, error: errorMsg };
  }
}

export interface SendCampaignPayload {
  title?: string;
  message: string;
  type?: 'campaign' | 'due';
  recipients: Array<SmsCampaignRecipient & { message?: string }>;
}

export async function sendSMSCampaign(
  payload: SendCampaignPayload,
  authToken?: string
): Promise<SmsCampaignResult> {
  try {
    const res = await fetch('/api/sms/campaign', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(authToken),
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<SmsCampaignResult>;
    const result: SmsCampaignResult = {
      ok: Boolean(res.ok && data.ok),
      total: Number(data.total ?? payload.recipients.length),
      sent: Number(data.sent ?? 0),
      failed: Number(data.failed ?? 0),
      usedCampaignEndpoint: Boolean(data.usedCampaignEndpoint),
      error: data.error,
      logs: Array.isArray(data.logs) ? data.logs : [],
    };

    if (result.ok) {
      emitAppToast(
        result.failed > 0
          ? `SMS batch finished: ${result.sent} sent, ${result.failed} failed.`
          : `SMS campaign sent successfully to ${result.sent} recipient(s).`,
        result.failed > 0 ? 'info' : 'success'
      );
    } else {
      emitAppToast(result.error || 'SMS campaign could not be sent.', 'error');
    }

    return result;
  } catch {
    const error = 'Network error while sending SMS campaign.';
    emitAppToast(error, 'error');
    return {
      ok: false,
      total: payload.recipients.length,
      sent: 0,
      failed: payload.recipients.length,
      usedCampaignEndpoint: false,
      error,
      logs: [],
    };
  }
}
