import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface SecurityEvent {
  id: string;
  at: string;
  type:
    | 'waf_block'
    | 'rate_limit'
    | 'ip_banned'
    | 'scanner_probe'
    | 'csrf_block'
    | 'manual_ban'
    | 'device_blocked';
  ip: string;
  method: string;
  path: string;
  reason: string;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

interface BanRecord {
  until: number;
  reason: string;
  createdAt: string;
  manual: boolean;
}

interface StrikeRecord {
  count: number;
  resetAt: number;
}

const MAX_MAP_ENTRIES = 10_000;
const MAX_EVENTS = 150;
const STRIKE_WINDOW_MS = 10 * 60 * 1000;
const STRIKE_BAN_THRESHOLD = 5;
const AUTO_BAN_MS = 15 * 60 * 1000;
const MANUAL_BAN_MS = 24 * 60 * 60 * 1000;
const MAX_JSON_DEPTH = 18;
const MAX_URL_LENGTH = 2048;

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

// Well-known automated vulnerability scanner & exploit probe paths
const SCANNER_PATH_REGEX =
  /(?:^|\/)(?:\.env(?:\.|$)|\.git(?:\/|$)|\.svn(?:\/|$)|\.htaccess|\.htpasswd|\.aws(?:\/|$)|\.ssh(?:\/|$)|wp-admin(?:\/|$)|wp-login\.php|wp-content(?:\/|$)|xmlrpc\.php|phpmyadmin(?:\/|$)|pma(?:\/|$)|adminer\.php|config\.php|shell\.php|cmd\.php|eval-stdin\.php|vendor\/phpunit|actuator(?:\/|$)|server-status|cgi-bin(?:\/|$)|etc\/passwd|proc\/self|web\.config|backup\.sql|dump\.sql)(?:$|[/?#])/i;

// Common admin panel URL probes — return 404 on non-API routes so SPA catch-all never returns 200
const ADMIN_PROBE_PATH_REGEX =
  /^\/(?:admin|administrator|admin-panel|admin-login|adminpanel|admincp|backend|cpanel|controlpanel|dashboard|manage|manager|modcp|panel|root|signin|superadmin|webadmin|webmail|login|user\/login|auth\/login)(?:\/|$)/i;

const PATH_TRAVERSAL_REGEX = /(?:\.\.[\\/]|%2e%2e|%252e%252e|%00|\0)/i;

// High-confidence SQLi / XSS / command-injection signatures (crafted to avoid false positives on Bangla/English prose)
const SQLI_REGEX =
  /(?:(?:\bunion\b[\s/*+]+\bselect\b)|(?:\bselect\b[\s/*+]+.+\bfrom\b[\s/*+]+(?:information_schema|pg_catalog|pg_tables|mysql|sqlite_master))|(?:;\s*(?:drop|truncate|alter|delete)\s+(?:table|database|schema)\b)|(?:\bwaitfor\s+delay\b)|(?:\bbenchmark\s*\(\s*\d+)|(?:\bpg_sleep\s*\(\s*\d+)|(?:'\s*or\s+'?\d+'?\s*=\s*'?\d+)|(?:"\s*or\s+"?\d+"?\s*=\s*"?\d+))/i;

const XSS_REGEX =
  /(?:<\s*script\b|<\s*iframe\b|<\s*object\b|<\s*embed\b|<\s*svg\b[^>]*\bon\w+\s*=|javascript\s*:|vbscript\s*:|\bon(?:error|load|mouseover|focus|click|animationstart)\s*=\s*["']?[^"'\s>]*\()/i;

const CMDI_REGEX = /(?:;\s*(?:cat|curl|wget|bash|sh|nc|netcat|python|perl|rm\s+-rf)\s+|`[^`]{2,120}`|\$\([^)]{2,120}\))/i;

// Field names that legitimately contain arbitrary user secrets or rich data URIs / URLs / certificate prose
const SKIP_INSPECTION_KEYS = new Set([
  'password',
  'newPassword',
  'currentPassword',
  'passcode',
  'apiKey',
  'apiSecret',
  'token',
  'secret',
  'photoUrl',
  'logoUrl',
  'imageUrl',
  'signatureUrl',
  'principalSignatureUrl',
  'chairmanPhotoUrl',
  'principalPhotoUrl',
  'aboutImageUrl',
  'faceDescriptor',
  'descriptor',
]);

// Dangerous object keys used in prototype pollution attacks
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const globalBuckets = new Map<string, RateBucket>();
const authBuckets = new Map<string, RateBucket>();
const publicFormBuckets = new Map<string, RateBucket>();
const smsBuckets = new Map<string, RateBucket>();
const campaignBuckets = new Map<string, RateBucket>();
const certificateBuckets = new Map<string, RateBucket>();
const bannedIps = new Map<string, BanRecord>();
const ipStrikes = new Map<string, StrikeRecord>();
const sseByIp = new Map<string, number>();

const securityEvents: SecurityEvent[] = [];
const counters = {
  totalRequestsInspected: 0,
  totalBlocked: 0,
  totalRateLimited: 0,
  totalScannerProbes: 0,
  totalWafBlocks: 0,
  totalCsrfBlocks: 0,
  startedAt: new Date().toISOString(),
};

function pruneMapIfNeeded<T extends { resetAt?: number; until?: number }>(
  map: Map<string, T>,
  now: number
): void {
  if (map.size < MAX_MAP_ENTRIES) return;
  for (const [k, v] of map.entries()) {
    const expiry = v.until ?? v.resetAt ?? 0;
    if (now > expiry) map.delete(k);
  }
  if (map.size >= MAX_MAP_ENTRIES) {
    // Evict oldest 10%
    const dropCount = Math.ceil(MAX_MAP_ENTRIES * 0.1);
    let i = 0;
    for (const k of map.keys()) {
      map.delete(k);
      i += 1;
      if (i >= dropCount) break;
    }
  }
}

export function getClientIp(req: Request): string {
  const ip = (req.ip || req.socket?.remoteAddress || 'unknown').trim();
  return ip.replace(/^::ffff:/i, '');
}

export function maskIpForDisplay(ip: string): string {
  if (!ip || ip === 'unknown') return 'unknown';
  if (ip.includes(':')) {
    const parts = ip.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}:****`;
  }
  const parts = ip.split('.');
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.${parts[2]}.***`;
  }
  return ip;
}

function recordSecurityEvent(
  type: SecurityEvent['type'],
  ip: string,
  req: Request,
  reason: string
): void {
  const event: SecurityEvent = {
    id: `sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    type,
    ip: maskIpForDisplay(ip),
    method: String(req.method || 'GET').slice(0, 10),
    path: String(req.originalUrl || req.path || '/').slice(0, 140),
    reason: reason.slice(0, 160),
  };
  securityEvents.unshift(event);
  if (securityEvents.length > MAX_EVENTS) {
    securityEvents.length = MAX_EVENTS;
  }
}

function addStrikeAndMaybeBan(ip: string, req: Request, reason: string): boolean {
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') {
    return false;
  }
  const now = Date.now();
  pruneMapIfNeeded(ipStrikes, now);
  const existing = ipStrikes.get(ip);
  if (!existing || now > existing.resetAt) {
    ipStrikes.set(ip, { count: 1, resetAt: now + STRIKE_WINDOW_MS });
    return false;
  }
  existing.count += 1;
  if (existing.count >= STRIKE_BAN_THRESHOLD) {
    pruneMapIfNeeded(bannedIps, now);
    bannedIps.set(ip, {
      until: now + AUTO_BAN_MS,
      reason: `Auto-banned after ${existing.count} blocked attempts (${reason})`,
      createdAt: new Date().toISOString(),
      manual: false,
    });
    ipStrikes.delete(ip);
    recordSecurityEvent('ip_banned', ip, req, `IP temporarily blocked (15m): ${reason}`);
    notifySecurityStateMutated();
    return true;
  }
  return false;
}

function getActiveBan(ip: string): BanRecord | null {
  const rec = bannedIps.get(ip);
  if (!rec) return null;
  if (Date.now() > rec.until) {
    bannedIps.delete(ip);
    return null;
  }
  return rec;
}

function checkBucket(
  map: Map<string, RateBucket>,
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  pruneMapIfNeeded(map, now);
  const existing = map.get(key);
  if (!existing || now > existing.resetAt) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSec: 0 };
  }
  if (existing.count >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSec: 0,
  };
}

export function createRateLimiter(options: {
  name: string;
  bucketMap: Map<string, RateBucket>;
  maxRequests: number;
  windowMs: number;
  message: string;
  strikeOnHit?: boolean;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const result = checkBucket(options.bucketMap, ip, options.maxRequests, options.windowMs);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      counters.totalBlocked += 1;
      counters.totalRateLimited += 1;
      res.setHeader('Retry-After', String(result.retryAfterSec));
      recordSecurityEvent('rate_limit', ip, req, `${options.name} limit exceeded`);
      if (options.strikeOnHit) {
        addStrikeAndMaybeBan(ip, req, options.name);
      }
      res.status(429).json({ error: options.message });
      return;
    }
    next();
  };
}

export const globalApiRateLimiter = createRateLimiter({
  name: 'Global API Shield',
  bucketMap: globalBuckets,
  maxRequests: 240,
  windowMs: 60 * 1000,
  message: 'Too many requests detected. Please slow down and try again shortly.',
  strikeOnHit: true,
});

export const authRateLimiter = createRateLimiter({
  name: 'Auth Brute-Force Shield',
  bucketMap: authBuckets,
  maxRequests: 20,
  windowMs: 10 * 60 * 1000,
  message: 'Too many login attempts. Please wait a few minutes and try again.',
  strikeOnHit: true,
});

export const publicFormRateLimiter = createRateLimiter({
  name: 'Admission Form Spam Shield',
  bucketMap: publicFormBuckets,
  maxRequests: 8,
  windowMs: 10 * 60 * 1000,
  message: 'Too many admission submissions from this connection. Please wait 10 minutes.',
  strikeOnHit: true,
});

export const smsRateLimiter = createRateLimiter({
  name: 'SMS Gateway Abuse Shield',
  bucketMap: smsBuckets,
  maxRequests: 30,
  windowMs: 60 * 1000,
  message: 'SMS rate limit reached. Please wait a minute before sending more alerts.',
});

export const campaignRateLimiter = createRateLimiter({
  name: 'SMS Campaign Shield',
  bucketMap: campaignBuckets,
  maxRequests: 6,
  windowMs: 10 * 60 * 1000,
  message: 'Too many bulk campaigns triggered quickly. Please wait a few minutes.',
});

export const certificateRateLimiter = createRateLimiter({
  name: 'Certificate Issue Shield',
  bucketMap: certificateBuckets,
  maxRequests: 25,
  windowMs: 5 * 60 * 1000,
  message: 'Too many certificate requests in a short window. Please wait a moment.',
});

export function tryAcquireSseSlot(ip: string, maxPerIp = 10, maxTotal = 200): boolean {
  let total = 0;
  for (const count of sseByIp.values()) total += count;
  if (total >= maxTotal) return false;
  const current = sseByIp.get(ip) ?? 0;
  if (current >= maxPerIp) return false;
  sseByIp.set(ip, current + 1);
  return true;
}

export function releaseSseSlot(ip: string): void {
  const current = sseByIp.get(ip) ?? 0;
  if (current <= 1) {
    sseByIp.delete(ip);
  } else {
    sseByIp.set(ip, current - 1);
  }
}

function getRequestHost(req: Request): string {
  return String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
}

function isPreviewOrLocalHost(host: string): boolean {
  const bare = host.split(':')[0];
  return (
    bare === 'localhost' ||
    bare === '127.0.0.1' ||
    bare.endsWith('.run.app') ||
    bare.endsWith('.google.com') ||
    bare.endsWith('.googleusercontent.com')
  );
}

function getAllowedOriginsSet(): Set<string> {
  const raw = String(process.env.ALLOWED_ORIGINS || '').trim();
  const set = new Set<string>();
  if (!raw) return set;
  for (const part of raw.split(',')) {
    const cleaned = part.trim().replace(/\/+$/, '').toLowerCase();
    if (cleaned) set.add(cleaned);
  }
  return set;
}

export function applySecurityHeaders(req: Request, res: Response, next: NextFunction): void {
  const isDev = process.env.NODE_ENV !== 'production';
  const reqHost = getRequestHost(req);
  const previewHost = isPreviewOrLocalHost(reqHost);

  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  // Camera allowed for same-origin Face Attendance; block unused powerful APIs
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), geolocation=(), microphone=(), payment=(), usb=(), interest-cohort=()'
  );

  // Strict Content-Security-Policy (blocks XSS & unauthorized framing while keeping app features working)
  const frameAncestors = previewHost
    ? "'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com"
    : "'self'";
  const scriptSrc = isDev ? "'self' 'unsafe-inline' 'unsafe-eval'" : "'self' 'unsafe-inline'";
  const connectSrc = isDev
    ? "'self' ws: wss: https://*.supabase.co wss://*.supabase.co https://*.googleapis.com https://cdn.jsdelivr.net"
    : "'self' https://*.supabase.co wss://*.supabase.co https://*.googleapis.com https://cdn.jsdelivr.net";

  const cspDirectives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: data:",
    `connect-src ${connectSrc}`,
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors}`,
  ];
  res.setHeader('Content-Security-Policy', cspDirectives.join('; '));

  // Clickjacking header on standalone custom domains (preview iframe uses CSP frame-ancestors above)
  if (!previewHost) {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  }

  // HSTS only on HTTPS connections
  const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
  if (req.secure || proto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  next();
}

export function enforceStrictCors(req: Request, res: Response, next: NextFunction): void {
  // Never emit wildcard Access-Control-Allow-Origin headers
  res.removeHeader('Access-Control-Allow-Origin');
  res.setHeader('Vary', 'Origin');

  const originHeader = String(req.headers.origin || '').trim();
  if (!originHeader) {
    next();
    return;
  }

  let originNormalized = '';
  let originHost = '';
  try {
    const parsed = new URL(originHeader);
    originNormalized = parsed.origin.toLowerCase();
    originHost = parsed.host.toLowerCase();
  } catch {
    res.status(403).json({ error: 'Invalid Origin header.' });
    return;
  }

  const reqHost = getRequestHost(req);
  const allowedEnvOrigins = getAllowedOriginsSet();
  const isSameHost = Boolean(reqHost && originHost === reqHost);
  const isExplicitlyAllowed = allowedEnvOrigins.has(originNormalized);

  if (isSameHost || isExplicitlyAllowed) {
    res.setHeader('Access-Control-Allow-Origin', originHeader);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
    return;
  }

  // Block unauthorized cross-origin preflight and API access
  if (req.path.startsWith('/api') || req.originalUrl.startsWith('/api')) {
    const ip = getClientIp(req);
    counters.totalBlocked += 1;
    counters.totalCsrfBlocks += 1;
    recordSecurityEvent('csrf_block', ip, req, `Disallowed CORS origin: ${originHost}`);
    res.status(403).json({ error: 'Cross-origin request denied by CORS policy.' });
    return;
  }

  next();
}

export function checkAdminIpAllowlist(req: Request, res: Response, next: NextFunction): void {
  const raw = String(process.env.ADMIN_IP_ALLOWLIST || '').trim();
  if (!raw) {
    next();
    return;
  }
  const allowlist = raw
    .split(',')
    .map((ip) => ip.trim().replace(/^::ffff:/i, ''))
    .filter(Boolean);
  if (allowlist.length === 0) {
    next();
    return;
  }
  const clientIp = getClientIp(req);
  if (allowlist.includes(clientIp)) {
    next();
    return;
  }
  counters.totalBlocked += 1;
  counters.totalWafBlocks += 1;
  recordSecurityEvent('waf_block', clientIp, req, 'Admin endpoint blocked by IP allowlist');
  res.status(403).json({ error: 'Admin access is restricted to approved IP addresses.' });
}

function inspectStringValue(value: string): string | null {
  if (value.length > 20_000) return null; // Skip giant base64 image payloads
  if (value.startsWith('data:image/') || value.startsWith('data:application/pdf')) return null;
  if (SQLI_REGEX.test(value)) return 'SQL injection signature blocked';
  if (XSS_REGEX.test(value)) return 'Script injection signature blocked';
  if (CMDI_REGEX.test(value)) return 'Command injection signature blocked';
  return null;
}

function sanitizeAndInspectPayload(
  value: unknown,
  depth = 0
): { ok: boolean; reason?: string } {
  if (depth > MAX_JSON_DEPTH) {
    return { ok: false, reason: 'Deeply nested JSON payload rejected' };
  }
  if (typeof value === 'string') {
    const hit = inspectStringValue(value);
    return hit ? { ok: false, reason: hit } : { ok: true };
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const res = sanitizeAndInspectPayload(value[i], depth + 1);
      if (!res.ok) return res;
    }
    return { ok: true };
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      if (DANGEROUS_KEYS.has(key)) {
        delete obj[key];
        continue;
      }
      if (SKIP_INSPECTION_KEYS.has(key)) {
        continue;
      }
      const res = sanitizeAndInspectPayload(obj[key], depth + 1);
      if (!res.ok) return res;
    }
  }
  return { ok: true };
}

export function wafMiddleware(req: Request, res: Response, next: NextFunction): void {
  const ip = getClientIp(req);
  counters.totalRequestsInspected += 1;

  // 1. Check active temporary or manual IP ban
  const ban = getActiveBan(ip);
  if (ban) {
    counters.totalBlocked += 1;
    res.status(403).json({
      error: 'Access temporarily blocked by the security firewall.',
    });
    return;
  }

  // 1b. Check active Device ID / Device Fingerprint ban (blocks even if attacker changes IP/VPN!)
  const devBan = getActiveDeviceBan(req);
  if (devBan) {
    counters.totalBlocked += 1;
    recordSecurityEvent(
      'device_blocked',
      ip,
      req,
      `Blocked device attempted access (${devBan.deviceId}: ${devBan.deviceLabel})`
    );
    res.status(403).json({
      error: 'This device has been blocked by the administrator.',
    });
    return;
  }

  // 2. Method allowlist
  const method = String(req.method || '').toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    counters.totalBlocked += 1;
    counters.totalWafBlocks += 1;
    recordSecurityEvent('waf_block', ip, req, `Disallowed HTTP method: ${method}`);
    res.status(405).type('text/plain').send('Method Not Allowed');
    return;
  }

  // 3. URL length guard
  const rawUrl = String(req.originalUrl || req.url || '/');
  if (rawUrl.length > MAX_URL_LENGTH) {
    counters.totalBlocked += 1;
    counters.totalWafBlocks += 1;
    recordSecurityEvent('waf_block', ip, req, 'Oversized request URL blocked');
    addStrikeAndMaybeBan(ip, req, 'Oversized URL');
    res.status(414).json({ error: 'Request URL is too long.' });
    return;
  }

  let decodedUrl = rawUrl;
  try {
    decodedUrl = decodeURIComponent(rawUrl);
  } catch {
    decodedUrl = rawUrl;
  }

  // 4. Automated vulnerability scanner & sensitive dotfile probes
  if (SCANNER_PATH_REGEX.test(decodedUrl)) {
    counters.totalBlocked += 1;
    counters.totalScannerProbes += 1;
    recordSecurityEvent('scanner_probe', ip, req, 'Blocked automated scanner / sensitive path probe');
    addStrikeAndMaybeBan(ip, req, 'Scanner probe');
    res.status(403).type('text/plain').send('Forbidden');
    return;
  }

  // 4b. Cloak common admin panel URL probes with 404 (prevents SPA catch-all returning 200)
  const cleanPathname = (req.path || '/').toLowerCase();
  if (!cleanPathname.startsWith('/api/') && ADMIN_PROBE_PATH_REGEX.test(cleanPathname)) {
    counters.totalBlocked += 1;
    counters.totalScannerProbes += 1;
    recordSecurityEvent('scanner_probe', ip, req, `Hidden admin probe path: ${cleanPathname}`);
    res.status(404).type('text/plain').send('Not Found');
    return;
  }

  // 5. Path traversal & null byte probes
  if (PATH_TRAVERSAL_REGEX.test(rawUrl) || PATH_TRAVERSAL_REGEX.test(decodedUrl)) {
    counters.totalBlocked += 1;
    counters.totalWafBlocks += 1;
    recordSecurityEvent('waf_block', ip, req, 'Path traversal or null-byte attempt blocked');
    addStrikeAndMaybeBan(ip, req, 'Path traversal');
    res.status(403).json({ error: 'Blocked by security firewall.' });
    return;
  }

  // 6. Inspect query string on API endpoints (avoid blocking normal SPA asset routes)
  if (req.path.startsWith('/api')) {
    const qIdx = decodedUrl.indexOf('?');
    if (qIdx >= 0) {
      const qs = decodedUrl.slice(qIdx + 1);
      const qsHit = inspectStringValue(qs);
      if (qsHit) {
        counters.totalBlocked += 1;
        counters.totalWafBlocks += 1;
        recordSecurityEvent('waf_block', ip, req, `${qsHit} (query)`);
        addStrikeAndMaybeBan(ip, req, 'Malicious query');
        res.status(403).json({ error: 'Request blocked by security firewall.' });
        return;
      }
    }
  }

  next();
}

export function wafBodyInspector(req: Request, res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object') {
    next();
    return;
  }
  // Skip deep payload inspection on trusted admin-only bulk state/backup & certificate wording routes
  // (still strip prototype-pollution keys safely!)
  const p = req.path;
  if (
    p === '/college/state' ||
    p === '/college/website-config' ||
    p === '/admin/certificates' ||
    p.endsWith('/face')
  ) {
    stripDangerousKeysOnly(req.body, 0);
    next();
    return;
  }

  const check = sanitizeAndInspectPayload(req.body, 0);
  if (!check.ok) {
    const ip = getClientIp(req);
    counters.totalBlocked += 1;
    counters.totalWafBlocks += 1;
    recordSecurityEvent('waf_block', ip, req, check.reason || 'Suspicious request payload blocked');
    addStrikeAndMaybeBan(ip, req, check.reason || 'Suspicious payload');
    res.status(403).json({ error: 'Suspicious input blocked by security firewall.' });
    return;
  }
  next();
}

function stripDangerousKeysOnly(value: unknown, depth: number): void {
  if (depth > 24 || !value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      stripDangerousKeysOnly(value[i], depth + 1);
    }
    return;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (DANGEROUS_KEYS.has(key)) {
      delete obj[key];
      continue;
    }
    stripDangerousKeysOnly(obj[key], depth + 1);
  }
}

export function verifyCookieCsrfOrigin(req: Request, res: Response, next: NextFunction): void {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  // Requests with explicit Authorization: Bearer header are immune to ambient cookie CSRF
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  // Public unauthenticated routes don't rely on cookie auth
  if (
    req.path.startsWith('/auth/login') ||
    req.path === '/auth/admin/setup' ||
    req.path === '/auth/logout' ||
    req.path === '/public/admission-inquiry'
  ) {
    next();
    return;
  }
  const cookieHeader = String(req.headers.cookie || '');
  if (!cookieHeader.includes('campusledger_session=')) {
    next();
    return;
  }

  // Require matching Origin / Referer host (or explicit X-Requested-With header) on cookie-authenticated writes
  if (req.headers['x-requested-with']) {
    next();
    return;
  }
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const originRaw = String(req.headers.origin || req.headers.referer || '').trim();
  if (!originRaw || !expectedHost) {
    next();
    return;
  }
  try {
    const parsedHost = new URL(originRaw).host.toLowerCase();
    if (parsedHost !== expectedHost) {
      const ip = getClientIp(req);
      counters.totalBlocked += 1;
      counters.totalCsrfBlocks += 1;
      recordSecurityEvent('csrf_block', ip, req, `Cross-origin write blocked from ${parsedHost}`);
      res.status(403).json({ error: 'Cross-site request blocked by security firewall.' });
      return;
    }
  } catch {
    const ip = getClientIp(req);
    counters.totalBlocked += 1;
    counters.totalCsrfBlocks += 1;
    recordSecurityEvent('csrf_block', ip, req, 'Invalid Origin header on cookie request');
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  next();
}

export function getFirewallStatus() {
  const now = Date.now();
  const activeBans: {
    ipKey: string;
    maskedIp: string;
    reason: string;
    expiresAt: string;
    manual: boolean;
  }[] = [];

  for (const [ip, rec] of bannedIps.entries()) {
    if (now > rec.until) {
      bannedIps.delete(ip);
      continue;
    }
    activeBans.push({
      ipKey: ip,
      maskedIp: maskIpForDisplay(ip),
      reason: rec.reason,
      expiresAt: new Date(rec.until).toISOString(),
      manual: rec.manual,
    });
  }

  let activeSseConnections = 0;
  for (const count of sseByIp.values()) activeSseConnections += count;

  return {
    ok: true,
    firewallActive: true,
    startedAt: counters.startedAt,
    stats: {
      totalRequestsInspected: counters.totalRequestsInspected,
      totalBlocked: counters.totalBlocked,
      totalRateLimited: counters.totalRateLimited,
      totalScannerProbes: counters.totalScannerProbes,
      totalWafBlocks: counters.totalWafBlocks,
      totalCsrfBlocks: counters.totalCsrfBlocks,
      activeBannedIps: activeBans.length,
      activeSseConnections,
    },
    protections: [
      {
        id: 'ddos_shield',
        label: 'DDoS & Rate Limiting Shield',
        detail: '240 API req/min, 20 login tries/10m, 8 form submits/10m, SSE connection cap',
        enabled: true,
      },
      {
        id: 'waf_inspector',
        label: 'Web Application Firewall (WAF)',
        detail: 'Blocks SQLi, XSS, command injection, path traversal & prototype pollution',
        enabled: true,
      },
      {
        id: 'scanner_blocker',
        label: 'Bot & Vulnerability Scanner Blocker',
        detail: 'Auto-blocks probes to .env, .git, wp-admin, phpmyadmin & config files',
        enabled: true,
      },
      {
        id: 'auto_ip_ban',
        label: 'Automatic IP Ban System',
        detail: 'Temporarily blocks IPs for 15 minutes after 5 suspicious or abusive strikes',
        enabled: true,
      },
      {
        id: 'security_headers',
        label: 'CSP, Clickjacking & HSTS Headers',
        detail: 'Enforces Content-Security-Policy, frame-ancestors, nosniff, HSTS & hides server header',
        enabled: true,
      },
      {
        id: 'strict_cors',
        label: 'Strict Same-Origin CORS Policy',
        detail: 'No wildcard (*) CORS allowed; blocks unauthorized cross-site API origins',
        enabled: true,
      },
      {
        id: 'admin_cloak',
        label: 'Admin Route Cloaking & IP Allowlist',
        detail: 'Hides /admin, /cpanel, /dashboard probes with 404; supports ADMIN_IP_ALLOWLIST',
        enabled: true,
      },
    ],
    activeBans,
    blockedDevices: listBlockedDevices(),
    events: securityEvents.slice(0, 60),
  };
}

export function banIpManually(rawIp: string, reason: string, requesterIp: string): { ok: boolean; error?: string } {
  const clean = rawIp.trim().replace(/^::ffff:/i, '');
  if (!clean || !/^[a-fA-F0-9:.]{3,45}$/.test(clean)) {
    return { ok: false, error: 'Please enter a valid IPv4 or IPv6 address.' };
  }
  if (clean === requesterIp || clean === '127.0.0.1' || clean === '::1') {
    return { ok: false, error: 'Cannot block your own current IP address or localhost.' };
  }
  bannedIps.set(clean, {
    until: Date.now() + MANUAL_BAN_MS,
    reason: reason.trim().slice(0, 120) || 'Manually blocked by Admin',
    createdAt: new Date().toISOString(),
    manual: true,
  });
  notifySecurityStateMutated();
  return { ok: true };
}

export function unbanIp(rawIp: string): boolean {
  const clean = rawIp.trim().replace(/^::ffff:/i, '');
  ipStrikes.delete(clean);
  const removed = bannedIps.delete(clean);
  if (removed) notifySecurityStateMutated();
  return removed;
}

export function clearSecurityEvents(): void {
  securityEvents.length = 0;
}

// =========================================================================
// ACTIVE LOGIN SESSIONS, DEVICE TRACKING & DEVICE BLOCKING (Admin-only)
// =========================================================================
export type TrackedUserRole = 'admin' | 'teacher' | 'student';
export type DeviceKind = 'mobile' | 'tablet' | 'desktop' | 'api';

export interface ActiveSessionRecord {
  sid: string;
  userId: string;
  role: TrackedUserRole;
  userCode: string;
  userName: string;
  ip: string;
  site: string;
  device: string;
  deviceId: string;
  deviceKind: DeviceKind;
  deviceFingerprint: string;
  loggedInAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface LoginHistoryEntry {
  id: string;
  at: string;
  status: 'success' | 'failed' | 'logout' | 'revoked';
  role: TrackedUserRole;
  userCode: string;
  userName: string;
  ip: string;
  site: string;
  device: string;
  deviceId: string;
  deviceKind: DeviceKind;
  deviceFingerprint: string;
  note?: string;
}

export interface DeviceBanRecord {
  deviceId: string;
  fingerprint: string;
  deviceLabel: string;
  deviceKind: DeviceKind;
  reason: string;
  createdAt: string;
  expiresAt: string;
  until: number;
}

const DEVICE_COOKIE_NAME = 'cl_did';
const MAX_ACTIVE_SESSIONS = 250;
const MAX_LOGIN_HISTORY = 250;
const MAX_REVOKED_SIDS = 500;
const MAX_BLOCKED_DEVICES = 300;
const SESSION_TOUCH_INTERVAL_MS = 30 * 1000;
const DEFAULT_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_DEVICE_BAN_MS = 24 * 60 * 60 * 1000;

const activeSessions = new Map<string, ActiveSessionRecord>();
const revokedSids = new Map<string, number>();
const blockedDevices = new Map<string, DeviceBanRecord>();
const loginHistory: LoginHistoryEntry[] = [];

let onSecurityStateMutated: (() => void) | null = null;

export function setSecurityStateMutatedHandler(cb: (() => void) | null): void {
  onSecurityStateMutated = cb;
}

function notifySecurityStateMutated(): void {
  try {
    onSecurityStateMutated?.();
  } catch {
    // Persistence errors must never interrupt request handling
  }
}

function parseSimpleCookie(req: Request, name: string): string {
  const header = String(req.headers.cookie || '');
  if (!header) return '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

function parseClientSite(req: Request): string {
  const originRaw = String(req.headers.origin || req.headers.referer || '').trim();
  if (originRaw) {
    try {
      return new URL(originRaw).host.slice(0, 120);
    } catch {
      // fall through
    }
  }
  const host = getRequestHost(req);
  return host ? host.slice(0, 120) : 'direct';
}

function parseClientDeviceInfo(req: Request): { label: string; kind: DeviceKind } {
  const ua = String(req.headers['user-agent'] || '').trim();
  if (!ua) return { label: 'Unknown Device', kind: 'desktop' };

  let kind: DeviceKind = 'desktop';
  let os = 'Unknown OS';
  if (/iPhone/i.test(ua)) {
    kind = 'mobile';
    os = 'iPhone';
  } else if (/iPad/i.test(ua)) {
    kind = 'tablet';
    os = 'iPad';
  } else if (/Android/i.test(ua)) {
    const isTablet = !/Mobile/i.test(ua);
    kind = isTablet ? 'tablet' : 'mobile';
    const modelMatch = ua.match(/Android\s+[\d.]+;\s*([^;)]+?)(?:\s+Build\/|\))/i);
    const model = modelMatch?.[1]?.trim();
    if (model && model.length <= 28 && !/^wv$/i.test(model)) {
      os = `Android (${model})`;
    } else {
      os = isTablet ? 'Android Tablet' : 'Android Phone';
    }
  } else if (/Windows NT 10/i.test(ua)) {
    os = 'Windows 10/11 PC';
  } else if (/Windows NT/i.test(ua)) {
    os = 'Windows PC';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'Mac';
  } else if (/CrOS/i.test(ua)) {
    os = 'Chromebook';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux PC';
  }

  let browser = 'Browser';
  let ver = '';
  const edg = ua.match(/Edg\/(\d+)/i);
  const opr = ua.match(/(?:OPR|Opera)\/(\d+)/i);
  const sam = ua.match(/SamsungBrowser\/(\d+)/i);
  const ff = ua.match(/Firefox\/(\d+)/i);
  const ch = ua.match(/Chrome\/(\d+)/i);
  const saf = ua.match(/Version\/(\d+).*Safari\//i);

  if (edg) {
    browser = 'Edge';
    ver = edg[1];
  } else if (opr) {
    browser = 'Opera';
    ver = opr[1];
  } else if (sam) {
    browser = 'Samsung Browser';
    ver = sam[1];
  } else if (ff) {
    browser = 'Firefox';
    ver = ff[1];
  } else if (ch && !/Chromium/i.test(ua)) {
    browser = 'Chrome';
    ver = ch[1];
  } else if (saf) {
    browser = 'Safari';
    ver = saf[1];
  } else if (/curl|wget|python|postman|bot/i.test(ua)) {
    kind = 'api';
    browser = 'API Client';
  }

  return {
    label: `${browser}${ver ? ` ${ver}` : ''} · ${os}`,
    kind,
  };
}

export function computeDeviceFingerprint(req: Request): string {
  const parts = [
    String(req.headers['user-agent'] || '').trim(),
    String(req.headers['accept-language'] || '').trim(),
    String(req.headers['sec-ch-ua'] || '').trim(),
    String(req.headers['sec-ch-ua-platform'] || '').trim(),
    String(req.headers['sec-ch-ua-mobile'] || '').trim(),
  ].join('|');
  const hash = crypto.createHash('sha256').update(parts).digest('hex').slice(0, 12).toUpperCase();
  return `FP-${hash}`;
}

export function getRequestDeviceId(req: Request): string {
  const cookieDid = parseSimpleCookie(req, DEVICE_COOKIE_NAME);
  if (/^DEV-[A-F0-9]{10}$/.test(cookieDid)) {
    return cookieDid;
  }
  const fp = computeDeviceFingerprint(req);
  return `DEV-${fp.slice(3, 13)}`;
}

export function ensureDeviceCookie(req: Request, res: Response): string {
  const existing = parseSimpleCookie(req, DEVICE_COOKIE_NAME);
  if (/^DEV-[A-F0-9]{10}$/.test(existing)) {
    return existing;
  }
  const newDid = `DEV-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
  const secure = req.secure || proto === 'https';
  const cookieParts = [
    `${DEVICE_COOKIE_NAME}=${newDid}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=31536000',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) cookieParts.push('Secure', 'Partitioned');
  const prevSetCookie = res.getHeader('Set-Cookie');
  if (!prevSetCookie) {
    res.setHeader('Set-Cookie', cookieParts.join('; '));
  } else if (Array.isArray(prevSetCookie)) {
    res.setHeader('Set-Cookie', [...prevSetCookie, cookieParts.join('; ')]);
  } else {
    res.setHeader('Set-Cookie', [String(prevSetCookie), cookieParts.join('; ')]);
  }
  return newDid;
}

function getActiveDeviceBan(req: Request): DeviceBanRecord | null {
  if (blockedDevices.size === 0) return null;
  const now = Date.now();
  const reqDid = parseSimpleCookie(req, DEVICE_COOKIE_NAME);
  const reqFp = computeDeviceFingerprint(req);

  for (const [key, rec] of blockedDevices.entries()) {
    if (now > rec.until) {
      blockedDevices.delete(key);
      continue;
    }
    if (reqDid && rec.deviceId === reqDid) return rec;
    if (rec.fingerprint && rec.fingerprint === reqFp) return rec;
  }
  return null;
}

export function listBlockedDevices(): DeviceBanRecord[] {
  const now = Date.now();
  const list: DeviceBanRecord[] = [];
  for (const [key, rec] of blockedDevices.entries()) {
    if (now > rec.until) {
      blockedDevices.delete(key);
      continue;
    }
    list.push(rec);
  }
  return list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function banDevice(params: {
  deviceId: string;
  deviceFingerprint?: string;
  deviceLabel?: string;
  deviceKind?: DeviceKind;
  reason?: string;
  durationHours?: number;
  requesterDeviceId?: string;
  requesterFingerprint?: string;
}): { ok: boolean; error?: string; revokedSessions?: number } {
  const cleanId = (params.deviceId || '').trim().toUpperCase().slice(0, 32);
  const cleanFp = (params.deviceFingerprint || '').trim().toUpperCase().slice(0, 32);
  if (!cleanId && !cleanFp) {
    return { ok: false, error: 'Device ID or fingerprint is required.' };
  }
  if (
    (params.requesterDeviceId && cleanId && cleanId === params.requesterDeviceId) ||
    (!cleanId && params.requesterFingerprint && cleanFp === params.requesterFingerprint)
  ) {
    return { ok: false, error: 'Cannot block your own current admin device.' };
  }

  const key = cleanId || cleanFp;
  const hours = Math.min(720, Math.max(1, Number(params.durationHours) || 24));
  const until = Date.now() + hours * 60 * 60 * 1000;

  if (blockedDevices.size >= MAX_BLOCKED_DEVICES) {
    const oldest = blockedDevices.keys().next().value;
    if (oldest) blockedDevices.delete(oldest);
  }

  blockedDevices.set(key, {
    deviceId: key,
    fingerprint: cleanFp,
    deviceLabel: (params.deviceLabel || 'Blocked Device').trim().slice(0, 120),
    deviceKind: params.deviceKind || 'desktop',
    reason: (params.reason || 'Blocked manually by Admin').trim().slice(0, 140),
    createdAt: new Date().toISOString(),
    expiresAt: new Date(until).toISOString(),
    until,
  });

  // Immediately revoke every active session belonging to this blocked device
  let revokedSessions = 0;
  for (const [sid, rec] of activeSessions.entries()) {
    const matchesId = cleanId && rec.deviceId === cleanId;
    const matchesFp = cleanFp && rec.deviceFingerprint === cleanFp;
    if (matchesId || matchesFp) {
      revokeSessionById(sid);
      revokedSessions += 1;
    }
  }

  notifySecurityStateMutated();
  return { ok: true, revokedSessions };
}

export function unbanDevice(deviceId: string): boolean {
  const clean = deviceId.trim().toUpperCase();
  const removed = blockedDevices.delete(clean);
  if (removed) notifySecurityStateMutated();
  return removed;
}

function pushLoginHistory(entry: Omit<LoginHistoryEntry, 'id' | 'at'>): void {
  loginHistory.unshift({
    id: `lgn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    ...entry,
  });
  if (loginHistory.length > MAX_LOGIN_HISTORY) {
    loginHistory.length = MAX_LOGIN_HISTORY;
  }
}

export function registerActiveSession(
  req: Request,
  user: { id: string; role: TrackedUserRole; code: string; name: string },
  ttlMs = DEFAULT_SESSION_TTL_MS,
  explicitDeviceId?: string
): string {
  const sid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const now = Date.now();
  const ip = getClientIp(req);
  const site = parseClientSite(req);
  const devInfo = parseClientDeviceInfo(req);
  const deviceFingerprint = computeDeviceFingerprint(req);
  const deviceId = explicitDeviceId || getRequestDeviceId(req);

  if (activeSessions.size >= MAX_ACTIVE_SESSIONS) {
    const oldestKey = activeSessions.keys().next().value;
    if (oldestKey) activeSessions.delete(oldestKey);
  }

  activeSessions.set(sid, {
    sid,
    userId: user.id,
    role: user.role,
    userCode: user.code,
    userName: user.name,
    ip,
    site,
    device: devInfo.label,
    deviceId,
    deviceKind: devInfo.kind,
    deviceFingerprint,
    loggedInAt: new Date(now).toISOString(),
    lastActiveAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlMs).toISOString(),
  });

  pushLoginHistory({
    status: 'success',
    role: user.role,
    userCode: user.code,
    userName: user.name,
    ip,
    site,
    device: devInfo.label,
    deviceId,
    deviceKind: devInfo.kind,
    deviceFingerprint,
    note: 'Signed in',
  });

  notifySecurityStateMutated();
  return sid;
}

export function touchActiveSession(
  sid: string | undefined,
  req: Request,
  fallbackUser?: { id: string; role: TrackedUserRole; code: string; name: string; exp: number },
  explicitDeviceId?: string
): boolean {
  if (!sid) return false;
  const now = Date.now();
  const existing = activeSessions.get(sid);
  if (existing) {
    const lastMs = Date.parse(existing.lastActiveAt) || 0;
    if (now - lastMs >= SESSION_TOUCH_INTERVAL_MS) {
      const devInfo = parseClientDeviceInfo(req);
      existing.lastActiveAt = new Date(now).toISOString();
      existing.ip = getClientIp(req);
      existing.site = parseClientSite(req);
      existing.device = devInfo.label;
      existing.deviceKind = devInfo.kind;
      existing.deviceFingerprint = computeDeviceFingerprint(req);
      if (explicitDeviceId) {
        existing.deviceId = explicitDeviceId;
      }
    }
    return false;
  }
  // Re-hydrate active session in memory if server restarted or session pre-dated sid tracking
  if (fallbackUser && fallbackUser.exp > now && !isSessionRevoked(sid)) {
    const ip = getClientIp(req);
    const site = parseClientSite(req);
    const devInfo = parseClientDeviceInfo(req);
    const deviceFingerprint = computeDeviceFingerprint(req);
    const deviceId = explicitDeviceId || getRequestDeviceId(req);

    if (activeSessions.size >= MAX_ACTIVE_SESSIONS) {
      const oldestKey = activeSessions.keys().next().value;
      if (oldestKey) activeSessions.delete(oldestKey);
    }

    activeSessions.set(sid, {
      sid,
      userId: fallbackUser.id,
      role: fallbackUser.role,
      userCode: fallbackUser.code,
      userName: fallbackUser.name,
      ip,
      site,
      device: devInfo.label,
      deviceId,
      deviceKind: devInfo.kind,
      deviceFingerprint,
      loggedInAt: new Date(now).toISOString(),
      lastActiveAt: new Date(now).toISOString(),
      expiresAt: new Date(fallbackUser.exp).toISOString(),
    });

    // Record history entry once per 10-minute window for this user+IP+device so restarts don't spam duplicates
    const dedupeCutoff = now - 10 * 60 * 1000;
    const alreadyLogged = loginHistory.some(
      (entry) =>
        entry.status === 'success' &&
        entry.userCode === fallbackUser.code &&
        entry.ip === ip &&
        entry.deviceId === deviceId &&
        (Date.parse(entry.at) || 0) >= dedupeCutoff
    );
    if (!alreadyLogged) {
      pushLoginHistory({
        status: 'success',
        role: fallbackUser.role,
        userCode: fallbackUser.code,
        userName: fallbackUser.name,
        ip,
        site,
        device: devInfo.label,
        deviceId,
        deviceKind: devInfo.kind,
        deviceFingerprint,
        note: 'Active session detected',
      });
    }

    notifySecurityStateMutated();
    return true;
  }
  return false;
}

export function isSessionRevoked(sid?: string): boolean {
  if (!sid) return false;
  const exp = revokedSids.get(sid);
  if (!exp) return false;
  if (Date.now() > exp) {
    revokedSids.delete(sid);
    return false;
  }
  return true;
}

export function revokeSessionById(sid: string): { ok: boolean; error?: string } {
  const clean = sid.trim();
  if (!clean) return { ok: false, error: 'Session ID is required.' };
  const rec = activeSessions.get(clean);
  const expMs = rec
    ? Date.parse(rec.expiresAt) || Date.now() + DEFAULT_SESSION_TTL_MS
    : Date.now() + DEFAULT_SESSION_TTL_MS;
  if (revokedSids.size >= MAX_REVOKED_SIDS) {
    const oldest = revokedSids.keys().next().value;
    if (oldest) revokedSids.delete(oldest);
  }
  revokedSids.set(clean, expMs);
  if (rec) {
    activeSessions.delete(clean);
    pushLoginHistory({
      status: 'revoked',
      role: rec.role,
      userCode: rec.userCode,
      userName: rec.userName,
      ip: rec.ip,
      site: rec.site,
      device: rec.device,
      deviceId: rec.deviceId,
      deviceKind: rec.deviceKind,
      deviceFingerprint: rec.deviceFingerprint,
      note: 'Force logged out by Admin',
    });
  }
  notifySecurityStateMutated();
  return { ok: true };
}

export function markSessionLogout(sid: string | undefined, req: Request): void {
  if (!sid) return;
  const rec = activeSessions.get(sid);
  revokedSids.set(
    sid,
    rec ? Date.parse(rec.expiresAt) || Date.now() + DEFAULT_SESSION_TTL_MS : Date.now() + DEFAULT_SESSION_TTL_MS
  );
  activeSessions.delete(sid);
  if (rec) {
    pushLoginHistory({
      status: 'logout',
      role: rec.role,
      userCode: rec.userCode,
      userName: rec.userName,
      ip: getClientIp(req),
      site: rec.site,
      device: rec.device,
      deviceId: rec.deviceId,
      deviceKind: rec.deviceKind,
      deviceFingerprint: rec.deviceFingerprint,
      note: 'Signed out',
    });
  }
  notifySecurityStateMutated();
}

export function recordFailedLogin(
  req: Request,
  role: TrackedUserRole,
  attemptedCode: string,
  note: string
): void {
  const devInfo = parseClientDeviceInfo(req);
  pushLoginHistory({
    status: 'failed',
    role,
    userCode: (attemptedCode || role.toUpperCase()).slice(0, 40),
    userName: role === 'admin' ? 'Admin Attempt' : attemptedCode || 'Unknown',
    ip: getClientIp(req),
    site: parseClientSite(req),
    device: devInfo.label,
    deviceId: getRequestDeviceId(req),
    deviceKind: devInfo.kind,
    deviceFingerprint: computeDeviceFingerprint(req),
    note: note.slice(0, 120),
  });
  notifySecurityStateMutated();
}

export function getActiveSessionsAndHistory(currentAdminSid?: string, currentAdminDeviceId?: string) {
  const now = Date.now();
  const blocked = listBlockedDevices();
  const blockedIds = new Set(blocked.map((d) => d.deviceId));
  const blockedFps = new Set(blocked.map((d) => d.fingerprint).filter(Boolean));

  const sessions: (ActiveSessionRecord & { isCurrent: boolean; isCurrentDevice: boolean })[] = [];
  let activeAdmins = 0;
  let activeTeachers = 0;
  let activeStudents = 0;

  for (const [sid, rec] of activeSessions.entries()) {
    const expMs = Date.parse(rec.expiresAt) || 0;
    if (now > expMs || isSessionRevoked(sid)) {
      activeSessions.delete(sid);
      continue;
    }
    if (rec.role === 'admin') activeAdmins += 1;
    else if (rec.role === 'teacher') activeTeachers += 1;
    else activeStudents += 1;
    sessions.push({
      ...rec,
      isCurrent: Boolean(currentAdminSid && sid === currentAdminSid),
      isCurrentDevice: Boolean(currentAdminDeviceId && rec.deviceId === currentAdminDeviceId),
    });
  }

  sessions.sort((a, b) => Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt));

  const dayAgo = now - 24 * 60 * 60 * 1000;
  const failedLast24h = loginHistory.filter(
    (entry) => entry.status === 'failed' && (Date.parse(entry.at) || 0) >= dayAgo
  ).length;

  return {
    ok: true,
    stats: {
      totalActive: sessions.length,
      activeAdmins,
      activeTeachers,
      activeStudents,
      failedLast24h,
      blockedDevicesCount: blocked.length,
      totalHistory: loginHistory.length,
    },
    activeSessions: sessions,
    blockedDevices: blocked,
    loginHistory: loginHistory.slice(0, 120).map((entry) => ({
      ...entry,
      isDeviceBlocked:
        blockedIds.has(entry.deviceId) ||
        Boolean(entry.deviceFingerprint && blockedFps.has(entry.deviceFingerprint)),
    })),
  };
}

export function clearLoginHistory(): void {
  loginHistory.length = 0;
  notifySecurityStateMutated();
}

export function hydrateSecurityState(raw?: Record<string, unknown>): void {
  if (!raw || typeof raw !== 'object') return;
  const now = Date.now();

  if (Array.isArray(raw.loginHistory)) {
    const existingIds = new Set(loginHistory.map((item) => item.id));
    for (const candidate of raw.loginHistory) {
      if (!candidate || typeof candidate !== 'object') continue;
      const item = candidate as Partial<LoginHistoryEntry>;
      if (typeof item.id !== 'string' || !item.id || existingIds.has(item.id)) continue;
      if (typeof item.at !== 'string' || !item.at) continue;
      const status = item.status;
      if (status !== 'success' && status !== 'failed' && status !== 'logout' && status !== 'revoked') continue;
      const role = item.role;
      if (role !== 'admin' && role !== 'teacher' && role !== 'student') continue;
      const kind = item.deviceKind;
      const deviceKind: DeviceKind =
        kind === 'mobile' || kind === 'tablet' || kind === 'desktop' || kind === 'api' ? kind : 'desktop';
      existingIds.add(item.id);
      loginHistory.push({
        id: item.id.slice(0, 64),
        at: item.at,
        status,
        role,
        userCode: String(item.userCode || '').slice(0, 40),
        userName: String(item.userName || '').slice(0, 80),
        ip: String(item.ip || 'unknown').slice(0, 60),
        site: String(item.site || 'direct').slice(0, 120),
        device: String(item.device || 'Unknown Device').slice(0, 120),
        deviceId: String(item.deviceId || '').slice(0, 32),
        deviceKind,
        deviceFingerprint: String(item.deviceFingerprint || '').slice(0, 32),
        note: typeof item.note === 'string' ? item.note.slice(0, 120) : undefined,
      });
    }
    loginHistory.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
    if (loginHistory.length > MAX_LOGIN_HISTORY) {
      loginHistory.length = MAX_LOGIN_HISTORY;
    }
  }

  if (Array.isArray(raw.blockedDevices)) {
    for (const candidate of raw.blockedDevices) {
      if (!candidate || typeof candidate !== 'object') continue;
      const rec = candidate as Partial<DeviceBanRecord>;
      const deviceId = typeof rec.deviceId === 'string' ? rec.deviceId.trim().toUpperCase().slice(0, 32) : '';
      const until = typeof rec.until === 'number' && Number.isFinite(rec.until) ? rec.until : Date.parse(String(rec.expiresAt || ''));
      if (!deviceId || !Number.isFinite(until) || now > until) continue;
      if (blockedDevices.has(deviceId)) continue;
      if (blockedDevices.size >= MAX_BLOCKED_DEVICES) break;
      const kind = rec.deviceKind;
      const deviceKind: DeviceKind =
        kind === 'mobile' || kind === 'tablet' || kind === 'desktop' || kind === 'api' ? kind : 'desktop';
      blockedDevices.set(deviceId, {
        deviceId,
        fingerprint: String(rec.fingerprint || '').trim().toUpperCase().slice(0, 32),
        deviceLabel: String(rec.deviceLabel || 'Blocked Device').slice(0, 120),
        deviceKind,
        reason: String(rec.reason || 'Blocked manually by Admin').slice(0, 140),
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
        expiresAt: new Date(until).toISOString(),
        until,
      });
    }
  }

  if (Array.isArray(raw.bannedIps)) {
    for (const candidate of raw.bannedIps) {
      if (!candidate || typeof candidate !== 'object') continue;
      const rec = candidate as { ip?: unknown; until?: unknown; reason?: unknown; createdAt?: unknown; manual?: unknown };
      const ip = typeof rec.ip === 'string' ? rec.ip.trim().replace(/^::ffff:/i, '') : '';
      const until = typeof rec.until === 'number' && Number.isFinite(rec.until) ? rec.until : 0;
      if (!ip || !/^[a-fA-F0-9:.]{3,45}$/.test(ip) || now > until) continue;
      if (bannedIps.has(ip)) continue;
      if (bannedIps.size >= 200) break;
      bannedIps.set(ip, {
        until,
        reason: String(rec.reason || 'Blocked').slice(0, 140),
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
        manual: Boolean(rec.manual),
      });
    }
  }

  if (Array.isArray(raw.revokedSids)) {
    for (const candidate of raw.revokedSids) {
      if (!candidate || typeof candidate !== 'object') continue;
      const rec = candidate as { sid?: unknown; exp?: unknown };
      const sid = typeof rec.sid === 'string' ? rec.sid.trim().slice(0, 64) : '';
      const exp = typeof rec.exp === 'number' && Number.isFinite(rec.exp) ? rec.exp : 0;
      if (!sid || now > exp || revokedSids.has(sid)) continue;
      if (revokedSids.size >= MAX_REVOKED_SIDS) break;
      revokedSids.set(sid, exp);
    }
  }
}

export function serializeSecurityState(): Record<string, unknown> {
  const now = Date.now();
  const activeBannedIps: { ip: string; until: number; reason: string; createdAt: string; manual: boolean }[] = [];
  for (const [ip, rec] of bannedIps.entries()) {
    if (now > rec.until) {
      bannedIps.delete(ip);
      continue;
    }
    if (activeBannedIps.length >= 200) break;
    activeBannedIps.push({
      ip,
      until: rec.until,
      reason: rec.reason,
      createdAt: rec.createdAt,
      manual: rec.manual,
    });
  }

  const activeRevokedSids: { sid: string; exp: number }[] = [];
  for (const [sid, exp] of revokedSids.entries()) {
    if (now > exp) {
      revokedSids.delete(sid);
      continue;
    }
    if (activeRevokedSids.length >= 300) break;
    activeRevokedSids.push({ sid, exp });
  }

  return {
    loginHistory: loginHistory.slice(0, 150),
    blockedDevices: listBlockedDevices().slice(0, MAX_BLOCKED_DEVICES),
    bannedIps: activeBannedIps,
    revokedSids: activeRevokedSids,
    updatedAt: new Date(now).toISOString(),
  };
}

// Keep unused constant referenced cleanly
void DEFAULT_DEVICE_BAN_MS;

// Periodic memory hygiene cleanup every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const map of [
    globalBuckets,
    authBuckets,
    publicFormBuckets,
    smsBuckets,
    campaignBuckets,
    certificateBuckets,
    ipStrikes,
  ]) {
    for (const [k, v] of map.entries()) {
      if (now > v.resetAt) map.delete(k);
    }
  }
  for (const [k, v] of bannedIps.entries()) {
    if (now > v.until) bannedIps.delete(k);
  }
  for (const [k, v] of blockedDevices.entries()) {
    if (now > v.until) blockedDevices.delete(k);
  }
  for (const [sid, rec] of activeSessions.entries()) {
    if (now > (Date.parse(rec.expiresAt) || 0)) activeSessions.delete(sid);
  }
  for (const [sid, exp] of revokedSids.entries()) {
    if (now > exp) revokedSids.delete(sid);
  }
}, 5 * 60 * 1000).unref?.();

